import { auth } from "@/lib/auth";
import {
  applyAuthorGapRenumbering,
  buildAuthorBlocks,
  buildSectionBlocks,
  listOrganizationRows,
  organizationRowsToCsv,
  planAuthorGapRenumbering,
  suggestNumberingForAuthor,
} from "@/lib/shelf-organization";
import { getAppSettings, updateAppSettings } from "@/lib/settings";
import { denyUnlessAdmin, denyUnlessStaff } from "@/lib/staff-access";
import { NextResponse } from "next/server";
import { z } from "zod";

const settingsPatchSchema = z.object({
  shelfScaleRenumberingEnabled: z.boolean().optional(),
  authorNumberingGap: z.number().int().min(0).max(100).optional(),
});

export async function GET(request: Request) {
  const session = await auth();
  const denied = denyUnlessStaff(session);
  if (denied) return denied;

  const { searchParams } = new URL(request.url);
  const format = searchParams.get("format");
  const author = searchParams.get("author")?.trim() ?? "";
  const authorGroup = searchParams.get("authorGroup")?.trim() || null;

  // Consulta de numeração para o cadastro de nova obra
  if (author) {
    const suggestion = await suggestNumberingForAuthor({ author, authorGroup });
    return NextResponse.json(suggestion);
  }

  const [rows, settings, blocks] = await Promise.all([
    listOrganizationRows(),
    getAppSettings(),
    buildAuthorBlocks(),
  ]);

  if (format === "csv") {
    const csv = organizationRowsToCsv(rows);
    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition":
          'attachment; filename="template-organizacao-acervo.csv"',
      },
    });
  }

  const sections = buildSectionBlocks(rows);

  return NextResponse.json({
    rows,
    totalRows: rows.length,
    totalWorks: new Set(rows.map((r) => r.bookId)).size,
    settings: {
      shelfScaleRenumberingEnabled: settings.shelfScaleRenumberingEnabled,
      authorNumberingGap: settings.authorNumberingGap,
    },
    sections,
    authorBlocks: blocks.map((b) => ({
      authorLabel: b.authorLabel,
      authorGroup: b.authorGroup,
      works: b.workIds.length,
      firstWorkNumber: b.firstWorkNumber,
      lastWorkNumber: b.lastWorkNumber,
      reservedUntil: b.reservedUntil,
      freeSlots: b.freeSlots.length,
    })),
  });
}

export async function PATCH(request: Request) {
  const session = await auth();
  const denied = denyUnlessAdmin(session);
  if (denied) return denied;

  const body = await request.json();
  const parsed = settingsPatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos" },
      { status: 400 },
    );
  }

  const current = await getAppSettings();
  const updated = await updateAppSettings({
    ...current,
    shelfScaleRenumberingEnabled:
      parsed.data.shelfScaleRenumberingEnabled ?? current.shelfScaleRenumberingEnabled,
    authorNumberingGap: parsed.data.authorNumberingGap ?? current.authorNumberingGap,
  });

  return NextResponse.json({
    shelfScaleRenumberingEnabled: updated.shelfScaleRenumberingEnabled,
    authorNumberingGap: updated.authorNumberingGap,
  });
}

export async function POST(request: Request) {
  const session = await auth();
  const denied = denyUnlessAdmin(session);
  if (denied) return denied;

  const body = await request.json().catch(() => ({}));
  const action = (body as { action?: string }).action ?? "plan";
  const gapRaw = (body as { gap?: number }).gap;
  const gap =
    typeof gapRaw === "number" && Number.isFinite(gapRaw) ? Math.trunc(gapRaw) : undefined;

  if (action === "plan") {
    const plan = await planAuthorGapRenumbering(gap);
    return NextResponse.json({
      action: "plan",
      gap: gap ?? (await getAppSettings()).authorNumberingGap,
      changes: plan.filter((p) => p.fromWorkNumber !== p.toWorkNumber).length,
      total: plan.length,
      preview: plan.slice(0, 30),
    });
  }

  if (action === "apply") {
    try {
      const result = await applyAuthorGapRenumbering(gap);
      return NextResponse.json({ action: "apply", ...result });
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof Error ? error.message : "Falha ao aplicar renumeração" },
        { status: 400 },
      );
    }
  }

  return NextResponse.json({ error: "Ação inválida" }, { status: 400 });
}
