import { auth } from "@/lib/auth";
import { bookInputToPrismaData } from "@/lib/books";
import { prisma } from "@/lib/prisma";
import {
  bookAuthorGroupSchema,
  bookSchema,
  bookWorkNumberSchema,
} from "@/lib/validations";
import { sanitizeCoverImageUrl } from "@/lib/safe-image-url";
import { denyUnlessAdmin, denyUnlessStaff, maybeQueueApproval } from "@/lib/staff-access";
import { NextResponse } from "next/server";

type Params = { params: Promise<{ id: string }> };

async function syncCopyCodesForWorkNumber(
  bookId: string,
  workNumber: number | null,
) {
  const copies = await prisma.copy.findMany({
    where: { bookId },
    orderBy: [{ legacyNumber: "asc" }, { code: "asc" }],
  });

  if (copies.length === 0) return;

  if (workNumber == null) {
    for (const copy of copies) {
      await prisma.copy.update({
        where: { id: copy.id },
        data: { code: `__free_${copy.id}` },
      });
    }
    return;
  }

  const catalog = String(workNumber);
  if (copies.length === 1) {
    await prisma.copy.update({
      where: { id: copies[0].id },
      data: { code: catalog },
    });
    return;
  }

  for (let i = 0; i < copies.length; i++) {
    await prisma.copy.update({
      where: { id: copies[i].id },
      data: { code: `${catalog}.${i + 1}` },
    });
  }
}

export async function GET(request: Request, { params }: Params) {
  const { searchParams } = new URL(request.url);
  const { id } = await params;
  const publicOnly = searchParams.get("public") === "true";
  const session = publicOnly ? null : await auth();

  const book = await prisma.book.findUnique({
    where: { id },
    include: {
      copies: { orderBy: { code: "asc" } },
      categories: true,
    },
  });

  if (!book) {
    return NextResponse.json({ error: "Livro não encontrado" }, { status: 404 });
  }

  if (!publicOnly && !session?.user) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }

  if (publicOnly) {
    return NextResponse.json({
      id: book.id,
      title: book.title,
      subtitle: book.subtitle,
      author: book.author,
      medium: book.medium,
      synopsis: book.synopsis,
      year: book.year,
      collection: book.collection,
      coverImageUrl: sanitizeCoverImageUrl(book.coverImageUrl),
      availableCopies: book.copies.filter((copy) => copy.status === "AVAILABLE").length,
    });
  }

  return NextResponse.json({ ...book, coverImageUrl: sanitizeCoverImageUrl(book.coverImageUrl) });
}

export async function PUT(request: Request, { params }: Params) {
  const session = await auth();
  const denied = denyUnlessStaff(session);
  if (denied) return denied;

  const { id } = await params;
  const body = await request.json();
  const parsed = bookSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos" },
      { status: 400 }
    );
  }

  const queued = await maybeQueueApproval({
    session: session!,
    type: "BOOK_UPDATE",
    payload: { bookId: id, data: parsed.data },
    summary: `Editar livro: ${parsed.data.title}`,
    entityId: id,
  });
  if (queued) return queued;

  const prismaData = bookInputToPrismaData(parsed.data);
  const { categories, ...bookData } = prismaData;

  const book = await prisma.book.update({
    where: { id },
    data: {
      ...bookData,
      categories: categories
        ? {
            set: [],
            connectOrCreate: categories.connectOrCreate,
          }
        : undefined,
    },
    include: { copies: true, categories: true },
  });

  return NextResponse.json({
    ...book,
    coverImageUrl: sanitizeCoverImageUrl(book.coverImageUrl),
  });
}

/** Patch admin: grupo autor e/ou número da obra (nunca sobrescreve número ocupado). */
export async function PATCH(request: Request, { params }: Params) {
  const session = await auth();
  const denied = denyUnlessAdmin(session);
  if (denied) return denied;

  const { id } = await params;
  const body = await request.json().catch(() => ({}));

  if ("workNumber" in body) {
    const parsed = bookWorkNumberSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados inválidos" },
        { status: 400 },
      );
    }

    const existing = await prisma.book.findUnique({
      where: { id },
      select: { id: true, title: true, workNumber: true, catalogNumber: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Livro não encontrado" }, { status: 404 });
    }

    const nextNumber = parsed.data.workNumber;

    if (nextNumber != null) {
      const occupied = await prisma.book.findFirst({
        where: {
          OR: [{ workNumber: nextNumber }, { catalogNumber: String(nextNumber) }],
          NOT: { id },
        },
        select: { id: true, title: true, workNumber: true },
      });

      if (occupied) {
        return NextResponse.json(
          {
            error: `O número ${nextNumber} já está em uso pela obra "${occupied.title}". Liberte esse número na obra atual antes de reatribuí-lo — nunca sobrescrevemos números ocupados.`,
            occupiedBy: {
              id: occupied.id,
              title: occupied.title,
              workNumber: occupied.workNumber,
            },
          },
          { status: 409 },
        );
      }
    }

    // Libera primeiro workNumber/catalogNumber, depois codes — evita UNIQUE em código.
    await prisma.book.update({
      where: { id },
      data: {
        workNumber: null,
        catalogNumber: null,
      },
    });
    await syncCopyCodesForWorkNumber(id, null);

    if (nextNumber != null) {
      await prisma.book.update({
        where: { id },
        data: {
          workNumber: nextNumber,
          catalogNumber: String(nextNumber),
        },
      });
      await syncCopyCodesForWorkNumber(id, nextNumber);
    }

    const book = await prisma.book.findUnique({
      where: { id },
      include: { copies: true, categories: true },
    });

    return NextResponse.json({
      ...book,
      coverImageUrl: sanitizeCoverImageUrl(book?.coverImageUrl),
    });
  }

  const parsed = bookAuthorGroupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos" },
      { status: 400 },
    );
  }

  const existing = await prisma.book.findUnique({
    where: { id },
    select: { id: true, title: true, authorGroup: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Livro não encontrado" }, { status: 404 });
  }

  const book = await prisma.book.update({
    where: { id },
    data: { authorGroup: parsed.data.authorGroup },
    include: { copies: true, categories: true },
  });

  return NextResponse.json({
    ...book,
    coverImageUrl: sanitizeCoverImageUrl(book.coverImageUrl),
  });
}

export async function DELETE(_request: Request, { params }: Params) {
  const session = await auth();
  const denied = denyUnlessStaff(session);
  if (denied) return denied;

  const { id } = await params;

  const existing = await prisma.book.findUnique({ where: { id }, select: { title: true } });
  if (!existing) {
    return NextResponse.json({ error: "Livro não encontrado" }, { status: 404 });
  }

  const queued = await maybeQueueApproval({
    session: session!,
    type: "BOOK_DELETE",
    payload: { bookId: id },
    summary: `Excluir livro: ${existing.title}`,
    entityId: id,
  });
  if (queued) return queued;

  await prisma.book.delete({ where: { id } });
  return NextResponse.json({ success: true });
}
