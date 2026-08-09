/**
 * Gera template de organização física do acervo FEABE.
 *
 * Coluna 1 = número legado (número original da planilha).
 * Linhas ordenadas por autor (mesmo critério do catálogo: grupo → autor → título → médium).
 *
 * Uso:
 *   node scripts/with-env.mjs npx tsx scripts/generate-organization-template.ts
 *   node scripts/with-env.mjs npx tsx scripts/generate-organization-template.ts --blank
 */
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "../src/generated/prisma";
import {
  normalizeText,
  resolveAuthorRegistry,
} from "../src/lib/catalog-feabe";

const prisma = new PrismaClient();

const OUT_DIR = path.join(process.cwd(), "data");
const OUT_FILLED = path.join(OUT_DIR, "template-organizacao-acervo.csv");
const OUT_BLANK = path.join(OUT_DIR, "template-organizacao-acervo-em-branco.csv");

const HEADERS = [
  "numero_legado",
  "secao",
  "grupo_autor",
  "autor",
  "medium",
  "titulo",
  "numero_obra",
  "numero_exemplar",
  "ordem_estante",
  "status_exemplar",
  "conferido",
  "etiqueta_nova",
  "posicao_estante",
  "observacao",
] as const;

function csvEscape(value: string | number | null | undefined): string {
  const raw = value == null ? "" : String(value);
  if (/[;"\n\r]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

function sortableLabel(value: string): string {
  return normalizeText(value).replace(/^[^a-z0-9]+/, "");
}

type TemplateRow = {
  legacyNumber: number | null;
  section: string;
  authorGroup: string;
  author: string;
  medium: string;
  title: string;
  workNumber: number | null;
  copyCode: string;
  shelfOrder: number | null;
  status: string;
};

function compareRows(a: TemplateRow, b: TemplateRow): number {
  // Preferir a numeração de obra já aplicada no banco (organização oficial por autor).
  const workA = a.workNumber ?? Number.MAX_SAFE_INTEGER;
  const workB = b.workNumber ?? Number.MAX_SAFE_INTEGER;
  if (workA !== workB) return workA - workB;

  const group = sortableLabel(a.authorGroup).localeCompare(
    sortableLabel(b.authorGroup),
    "pt-BR"
  );
  if (group !== 0) return group;

  const author = sortableLabel(a.author).localeCompare(
    sortableLabel(b.author),
    "pt-BR"
  );
  if (author !== 0) return author;

  const title = sortableLabel(a.title).localeCompare(
    sortableLabel(b.title),
    "pt-BR"
  );
  if (title !== 0) return title;

  const medium = sortableLabel(a.medium).localeCompare(
    sortableLabel(b.medium),
    "pt-BR"
  );
  if (medium !== 0) return medium;

  return (
    (a.legacyNumber ?? Number.MAX_SAFE_INTEGER) -
    (b.legacyNumber ?? Number.MAX_SAFE_INTEGER)
  );
}

function writeCsv(filePath: string, rows: string[][]): void {
  const body = rows.map((cols) => cols.map(csvEscape).join(";")).join("\n");
  fs.writeFileSync(filePath, `\uFEFF${body}\n`, "utf8");
}

function writeBlankTemplate(): void {
  writeCsv(OUT_BLANK, [
    [...HEADERS],
    [
      "1045",
      "COD",
      "Allan Kardec — Codificação",
      "Allan Kardec",
      "",
      "A Obsessão",
      "1",
      "1",
      "1045",
      "AVAILABLE",
      "",
      "",
      "",
      "exemplo — apague esta linha",
    ],
  ]);
}

async function loadFromDb(): Promise<TemplateRow[]> {
  const copies = await prisma.copy.findMany({
    include: {
      book: {
        select: {
          workNumber: true,
          title: true,
          author: true,
          authorGroup: true,
          medium: true,
        },
      },
    },
  });

  return copies.map((copy) => {
    const registry = resolveAuthorRegistry(
      copy.book.author,
      copy.book.medium
    );
    return {
      legacyNumber: copy.legacyNumber,
      section: registry.section,
      authorGroup:
        copy.book.authorGroup?.trim() || registry.group || copy.book.author,
      author: copy.book.author,
      medium: copy.book.medium?.trim() || "",
      title: copy.book.title,
      workNumber: copy.book.workNumber,
      copyCode: copy.code,
      shelfOrder: copy.shelfOrder,
      status: copy.status,
    };
  });
}

async function main() {
  const blankOnly = process.argv.includes("--blank");
  fs.mkdirSync(OUT_DIR, { recursive: true });
  writeBlankTemplate();

  if (blankOnly) {
    console.log(`Template em branco: ${OUT_BLANK}`);
    return;
  }

  const rows = (await loadFromDb()).sort(compareRows);

  const csvRows: string[][] = [[...HEADERS]];
  for (const row of rows) {
    csvRows.push([
      row.legacyNumber == null ? "" : String(row.legacyNumber),
      row.section,
      row.authorGroup,
      row.author,
      row.medium,
      row.title,
      row.workNumber == null ? "" : String(row.workNumber),
      row.copyCode,
      row.shelfOrder == null ? "" : String(row.shelfOrder),
      row.status,
      "", // conferido
      "", // etiqueta_nova
      "", // posicao_estante
      "", // observacao
    ]);
  }

  writeCsv(OUT_FILLED, csvRows);

  const withLegacy = rows.filter((r) => r.legacyNumber != null).length;
  const groups = new Set(rows.map((r) => r.authorGroup));
  console.log(`Exemplares: ${rows.length}`);
  console.log(`Com nº legado: ${withLegacy}`);
  console.log(`Grupos de autor: ${groups.size}`);
  console.log(`Template preenchido: ${OUT_FILLED}`);
  console.log(`Template em branco: ${OUT_BLANK}`);
  console.log(
    "Ordem: numero_obra (por autor FEABE) — nº legado na 1ª coluna"
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
