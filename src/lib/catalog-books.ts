import type { Prisma } from "@/generated/prisma";
import { prisma } from "@/lib/prisma";

const catalogBookInclude = {
  copies: true,
  categories: true,
  _count: { select: { copies: true } },
} as const;

type CatalogBookRow = Prisma.BookGetPayload<{ include: typeof catalogBookInclude }>;

/**
 * Lista o catálogo público priorizando obras com capa e sinopse.
 * Sem busca: ordenação no Postgres. Com busca: filtra via Prisma e ordena a página.
 */
export async function listPublicCatalogBooks(
  where: Prisma.BookWhereInput | undefined,
  skip: number,
  limit: number,
): Promise<{ books: CatalogBookRow[]; total: number }> {
  const total = await prisma.book.count({ where });
  if (total === 0) {
    return { books: [], total: 0 };
  }

  const pageIds = where
    ? await listIdsWithFilter(where, skip, limit)
    : await listIdsOrdered(skip, limit);

  if (pageIds.length === 0) {
    return { books: [], total };
  }

  const books = await prisma.book.findMany({
    where: { id: { in: pageIds } },
    include: catalogBookInclude,
  });

  const byId = new Map(books.map((book) => [book.id, book]));
  const ordered = pageIds
    .map((id) => byId.get(id))
    .filter((book): book is CatalogBookRow => book != null);

  return { books: ordered, total };
}

async function listIdsOrdered(skip: number, limit: number): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id
    FROM "Book"
    ORDER BY
      CASE
        WHEN COALESCE(TRIM("coverImageUrl"), '') <> ''
         AND COALESCE(TRIM(synopsis), '') <> '' THEN 0
        WHEN COALESCE(TRIM("coverImageUrl"), '') <> ''
          OR COALESCE(TRIM(synopsis), '') <> '' THEN 1
        ELSE 2
      END ASC,
      title ASC
    LIMIT ${limit}
    OFFSET ${skip}
  `;
  return rows.map((row) => row.id);
}

async function listIdsWithFilter(
  where: Prisma.BookWhereInput,
  skip: number,
  limit: number,
): Promise<string[]> {
  const candidates = await prisma.book.findMany({
    where,
    select: {
      id: true,
      title: true,
      coverImageUrl: true,
      synopsis: true,
    },
  });

  candidates.sort((a, b) => {
    const rankA = presentationRank(a);
    const rankB = presentationRank(b);
    if (rankA !== rankB) return rankA - rankB;
    return a.title.localeCompare(b.title, "pt-BR", { sensitivity: "base" });
  });

  return candidates.slice(skip, skip + limit).map((book) => book.id);
}

function presentationRank(book: {
  coverImageUrl?: string | null;
  synopsis?: string | null;
}): number {
  const hasCover = Boolean(book.coverImageUrl?.trim());
  const hasSynopsis = Boolean(book.synopsis?.trim());
  if (hasCover && hasSynopsis) return 0;
  if (hasCover || hasSynopsis) return 1;
  return 2;
}
