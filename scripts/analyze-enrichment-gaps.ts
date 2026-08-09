/**
 * Relatório das pendências de sinopse/capa no acervo.
 * Uso: node scripts/with-env.mjs npx tsx scripts/analyze-enrichment-gaps.ts
 */
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "../src/generated/prisma";
import { loadResults } from "../src/lib/book-enrichment";

const prisma = new PrismaClient();

type GapKind = "both" | "synopsis_only" | "cover_only";

function gapKind(hasSyn: boolean, hasCover: boolean): GapKind | null {
  if (hasSyn && hasCover) return null;
  if (!hasSyn && !hasCover) return "both";
  if (!hasSyn) return "synopsis_only";
  return "cover_only";
}

async function main() {
  const books = await prisma.book.findMany({
    select: {
      workNumber: true,
      title: true,
      author: true,
      medium: true,
      authorGroup: true,
      isbn: true,
      synopsis: true,
      coverImageUrl: true,
    },
    orderBy: { workNumber: "asc" },
  });

  const results = loadResults();

  const pending = books.filter(
    (b) => !b.synopsis?.trim() || !b.coverImageUrl?.trim()
  );

  const byGap: Record<GapKind, typeof pending> = {
    both: [],
    synopsis_only: [],
    cover_only: [],
  };

  const byStatus: Record<string, number> = {};
  const byMedium: Record<string, number> = {};
  const withIsbnMissing = { both: 0, synopsis_only: 0, cover_only: 0 };
  const samples: Record<GapKind, Array<Record<string, unknown>>> = {
    both: [],
    synopsis_only: [],
    cover_only: [],
  };

  for (const b of pending) {
    const hasSyn = Boolean(b.synopsis?.trim());
    const hasCover = Boolean(b.coverImageUrl?.trim());
    const kind = gapKind(hasSyn, hasCover)!;
    byGap[kind].push(b);

    const mediumKey = b.medium?.trim() || "(sem médium)";
    byMedium[mediumKey] = (byMedium[mediumKey] ?? 0) + 1;

    const wn = b.workNumber;
    const result = wn != null ? results[String(wn)] : undefined;
    const status = result?.status ?? "nunca_pesquisado";
    byStatus[status] = (byStatus[status] ?? 0) + 1;

    if (b.isbn?.trim()) withIsbnMissing[kind] += 1;

    if (samples[kind].length < 12) {
      samples[kind].push({
        workNumber: b.workNumber,
        title: b.title,
        author: b.author,
        medium: b.medium,
        isbn: b.isbn,
        enrichmentStatus: status,
        reason: result?.reason ?? null,
        confidence: result?.confidence ?? null,
      });
    }
  }

  const mediumTop = Object.entries(byMedium)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15);

  const report = {
    generatedAt: new Date().toISOString(),
    acervo: books.length,
    completos: books.length - pending.length,
    pendentes: pending.length,
    porTipo: {
      ambos: byGap.both.length,
      soSinopse: byGap.synopsis_only.length,
      soCapa: byGap.cover_only.length,
    },
    porStatusEnriquecimento: byStatus,
    comIsbnAindaPendentes: withIsbnMissing,
    topMediunsPendentes: mediumTop.map(([medium, count]) => ({ medium, count })),
    amostras: samples,
  };

  const outPath = path.join(process.cwd(), "data", "pendencias-enrichment.json");
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2), "utf8");

  // CSV resumido das pendências
  const csvLines = [
    "workNumber;titulo;autor;medium;falta;statusEnrichment;isbn",
    ...pending.map((b) => {
      const hasSyn = Boolean(b.synopsis?.trim());
      const hasCover = Boolean(b.coverImageUrl?.trim());
      const kind = gapKind(hasSyn, hasCover)!;
      const falta =
        kind === "both"
          ? "sinopse+capa"
          : kind === "synopsis_only"
            ? "sinopse"
            : "capa";
      const status =
        b.workNumber != null
          ? (results[String(b.workNumber)]?.status ?? "nunca_pesquisado")
          : "sem_workNumber";
      const esc = (v: string | null | undefined) =>
        `"${(v ?? "").replace(/"/g, '""')}"`;
      return [
        b.workNumber ?? "",
        esc(b.title),
        esc(b.author),
        esc(b.medium),
        falta,
        status,
        esc(b.isbn),
      ].join(";");
    }),
  ];
  const csvPath = path.join(process.cwd(), "data", "pendencias-enrichment.csv");
  fs.writeFileSync(csvPath, csvLines.join("\n"), "utf8");

  console.log(JSON.stringify(report, null, 2));
  console.log(`\nJSON: ${outPath}`);
  console.log(`CSV:  ${csvPath}`);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
