import { FEABE_SECTIONS, resolveAuthorRegistry, type FeabeSection } from "@/lib/catalog-feabe";
import { prisma } from "@/lib/prisma";
import { getAppSettings } from "@/lib/settings";

export const DEFAULT_AUTHOR_NUMBERING_GAP = 10;

export type OrganizationRow = {
  bookId: string;
  copyId: string;
  workNumber: number | null;
  catalogNumber: string | null;
  copyCode: string;
  copyIndex: number | null;
  legacyNumber: number | null;
  shelfOrder: number | null;
  authorGroup: string | null;
  sectionCode: FeabeSection;
  sectionLabel: string;
  title: string;
  subtitle: string | null;
  author: string;
  medium: string | null;
  collection: string | null;
  edition: string | null;
  year: number | null;
  copyStatus: string;
};

export type SectionBlock = {
  code: FeabeSection;
  label: string;
  works: number;
  copies: number;
  firstWorkNumber: number | null;
  lastWorkNumber: number | null;
  authorLabels: string[];
};

export type AuthorBlock = {
  authorKey: string;
  authorGroup: string | null;
  authorLabel: string;
  workIds: string[];
  workNumbers: number[];
  firstWorkNumber: number | null;
  lastWorkNumber: number | null;
  reservedUntil: number | null;
  freeSlots: number[];
};

function authorKeyOf(book: {
  authorGroup: string | null;
  author: string;
}): string {
  const group = book.authorGroup?.trim();
  if (group) return `group:${group.toLowerCase()}`;
  return `author:${book.author.trim().toLowerCase()}`;
}

function authorLabelOf(book: {
  authorGroup: string | null;
  author: string;
}): string {
  return book.authorGroup?.trim() || book.author.trim();
}

function resolveSection(author: string, medium: string | null): {
  sectionCode: FeabeSection;
  sectionLabel: string;
} {
  const registry = resolveAuthorRegistry(author, medium);
  const sectionCode = (registry.section in FEABE_SECTIONS
    ? registry.section
    : "OUT") as FeabeSection;
  return {
    sectionCode,
    sectionLabel: FEABE_SECTIONS[sectionCode],
  };
}

const SECTION_ORDER = Object.keys(FEABE_SECTIONS) as FeabeSection[];

export function buildSectionBlocks(rows: OrganizationRow[]): SectionBlock[] {
  const byCode = new Map<FeabeSection, OrganizationRow[]>();
  for (const row of rows) {
    const list = byCode.get(row.sectionCode) ?? [];
    list.push(row);
    byCode.set(row.sectionCode, list);
  }

  return SECTION_ORDER.filter((code) => byCode.has(code)).map((code) => {
    const sectionRows = byCode.get(code)!;
    const workNumbers = sectionRows
      .map((r) => r.workNumber)
      .filter((n): n is number => n != null);
    const workIds = new Set(sectionRows.map((r) => r.bookId));
    const authors = [
      ...new Set(sectionRows.map((r) => r.authorGroup?.trim() || r.author.trim())),
    ].sort((a, b) => a.localeCompare(b, "pt-BR"));

    return {
      code,
      label: FEABE_SECTIONS[code],
      works: workIds.size,
      copies: sectionRows.length,
      firstWorkNumber: workNumbers.length ? Math.min(...workNumbers) : null,
      lastWorkNumber: workNumbers.length ? Math.max(...workNumbers) : null,
      authorLabels: authors,
    };
  });
}

export function groupRowsBySection(rows: OrganizationRow[]): Array<{
  code: FeabeSection;
  label: string;
  rows: OrganizationRow[];
}> {
  const byCode = new Map<FeabeSection, OrganizationRow[]>();
  for (const row of rows) {
    const list = byCode.get(row.sectionCode) ?? [];
    list.push(row);
    byCode.set(row.sectionCode, list);
  }

  return SECTION_ORDER.filter((code) => byCode.has(code)).map((code) => ({
    code,
    label: FEABE_SECTIONS[code],
    rows: byCode.get(code)!,
  }));
}

export async function listOrganizationRows(): Promise<OrganizationRow[]> {
  const books = await prisma.book.findMany({
    include: {
      copies: {
        orderBy: [{ shelfOrder: "asc" }, { code: "asc" }],
      },
    },
    orderBy: [{ workNumber: "asc" }, { title: "asc" }],
  });

  const rows: OrganizationRow[] = [];

  for (const book of books) {
    const { sectionCode, sectionLabel } = resolveSection(book.author, book.medium);
    const copies = book.copies.length > 0 ? book.copies : [null];
    copies.forEach((copy, index) => {
      rows.push({
        bookId: book.id,
        copyId: copy?.id ?? "",
        workNumber: book.workNumber,
        catalogNumber: book.catalogNumber,
        copyCode: copy?.code ?? book.catalogNumber ?? "",
        copyIndex: book.copies.length > 1 ? index + 1 : null,
        legacyNumber: copy?.legacyNumber ?? null,
        shelfOrder: copy?.shelfOrder ?? null,
        authorGroup: book.authorGroup,
        sectionCode,
        sectionLabel,
        title: book.title,
        subtitle: book.subtitle,
        author: book.author,
        medium: book.medium,
        collection: book.collection,
        edition: book.edition,
        year: book.year,
        copyStatus: copy?.status ?? "—",
      });
    });
  }

  return rows.sort((a, b) => {
    const sectionCmp =
      SECTION_ORDER.indexOf(a.sectionCode) - SECTION_ORDER.indexOf(b.sectionCode);
    if (sectionCmp !== 0) return sectionCmp;
    const aw = a.workNumber ?? Number.MAX_SAFE_INTEGER;
    const bw = b.workNumber ?? Number.MAX_SAFE_INTEGER;
    if (aw !== bw) return aw - bw;
    const ai = a.copyIndex ?? 0;
    const bi = b.copyIndex ?? 0;
    if (ai !== bi) return ai - bi;
    return a.title.localeCompare(b.title, "pt-BR");
  });
}

export async function buildAuthorBlocks(gap?: number): Promise<AuthorBlock[]> {
  const settings = await getAppSettings();
  const authorGap = gap ?? settings.authorNumberingGap ?? DEFAULT_AUTHOR_NUMBERING_GAP;

  const books = await prisma.book.findMany({
    select: {
      id: true,
      workNumber: true,
      authorGroup: true,
      author: true,
    },
    orderBy: [{ workNumber: "asc" }, { title: "asc" }],
  });

  const numbered = books
    .filter((b) => b.workNumber != null)
    .sort((a, b) => (a.workNumber ?? 0) - (b.workNumber ?? 0));

  const blocks: AuthorBlock[] = [];
  for (const book of numbered) {
    const key = authorKeyOf(book);
    const last = blocks[blocks.length - 1];
    if (!last || last.authorKey !== key) {
      blocks.push({
        authorKey: key,
        authorGroup: book.authorGroup,
        authorLabel: authorLabelOf(book),
        workIds: [book.id],
        workNumbers: [book.workNumber!],
        firstWorkNumber: book.workNumber!,
        lastWorkNumber: book.workNumber!,
        reservedUntil: null,
        freeSlots: [],
      });
      continue;
    }
    last.workIds.push(book.id);
    last.workNumbers.push(book.workNumber!);
    last.lastWorkNumber = book.workNumber!;
  }

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    const nextStart = blocks[i + 1]?.firstWorkNumber;
    const reservedUntil =
      nextStart != null
        ? nextStart - 1
        : (block.lastWorkNumber ?? 0) + authorGap;
    block.reservedUntil = reservedUntil;

    const freeSlots: number[] = [];
    const occupied = new Set(block.workNumbers);
    const from = block.firstWorkNumber ?? (block.lastWorkNumber ?? 0) + 1;
    for (let n = from; n <= reservedUntil; n++) {
      if (!occupied.has(n)) freeSlots.push(n);
    }
    block.freeSlots = freeSlots;
  }

  return blocks;
}

/**
 * Sugere/aloca o próximo nº de obra para um autor/grupo.
 * Com renumeração em escala desligada, usa apenas as lacunas reservadas
 * (gap entre autores) ou o fim da fila — sem deslocar números existentes.
 */
export async function allocateWorkNumber(input: {
  authorGroup?: string | null;
  author: string;
}): Promise<{ workNumber: number; catalogNumber: string; usedGapSlot: boolean }> {
  const settings = await getAppSettings();
  const authorGap = settings.authorNumberingGap ?? DEFAULT_AUTHOR_NUMBERING_GAP;
  const blocks = await buildAuthorBlocks(authorGap);
  const key = authorKeyOf({
    authorGroup: input.authorGroup ?? null,
    author: input.author,
  });

  const block = blocks.find((b) => b.authorKey === key);
  if (block?.freeSlots.length) {
    const workNumber = block.freeSlots[0];
    return {
      workNumber,
      catalogNumber: String(workNumber),
      usedGapSlot: true,
    };
  }

  if (block?.lastWorkNumber != null && block.reservedUntil != null) {
    const candidate = block.lastWorkNumber + 1;
    if (candidate <= block.reservedUntil) {
      return {
        workNumber: candidate,
        catalogNumber: String(candidate),
        usedGapSlot: true,
      };
    }
  }

  const maxWork =
    (
      await prisma.book.aggregate({
        _max: { workNumber: true },
      })
    )._max.workNumber ?? 0;

  if (block) {
    // Autor conhecido sem lacuna livre: anexa ao fim global sem deslocar a escala.
    const workNumber = maxWork + 1;
    return {
      workNumber,
      catalogNumber: String(workNumber),
      usedGapSlot: false,
    };
  }

  // Autor/grupo novo: começa após a reserva do último bloco (ou após o máximo).
  const lastReserved = blocks[blocks.length - 1]?.reservedUntil ?? maxWork;
  const workNumber = Math.max(maxWork, lastReserved) + 1;
  return {
    workNumber,
    catalogNumber: String(workNumber),
    usedGapSlot: false,
  };
}

export type NumberingSuggestion = {
  authorKey: string;
  authorLabel: string;
  matchedBlock: boolean;
  firstWorkNumber: number | null;
  lastWorkNumber: number | null;
  reservedUntil: number | null;
  worksInBlock: number;
  availableNumbers: number[];
  suggestedWorkNumber: number;
};

/**
 * Consulta o bloco do autor/grupo e lista números disponíveis para o cadastrante escolher.
 */
export async function suggestNumberingForAuthor(input: {
  author: string;
  authorGroup?: string | null;
}): Promise<NumberingSuggestion> {
  const author = input.author.trim();
  const authorGroup = input.authorGroup?.trim() || null;
  const allocation = await allocateWorkNumber({ author, authorGroup });
  const blocks = await buildAuthorBlocks();
  const key = authorKeyOf({ author, authorGroup });
  const block = blocks.find((b) => b.authorKey === key);

  const availableNumbers = block?.freeSlots?.length
    ? [...block.freeSlots]
    : [allocation.workNumber];

  if (!availableNumbers.includes(allocation.workNumber)) {
    availableNumbers.unshift(allocation.workNumber);
  }

  return {
    authorKey: key,
    authorLabel: authorLabelOf({ author, authorGroup }),
    matchedBlock: Boolean(block),
    firstWorkNumber: block?.firstWorkNumber ?? null,
    lastWorkNumber: block?.lastWorkNumber ?? null,
    reservedUntil: block?.reservedUntil ?? null,
    worksInBlock: block?.workIds.length ?? 0,
    availableNumbers: availableNumbers.slice(0, 100),
    suggestedWorkNumber: allocation.workNumber,
  };
}

export type GapPlanItem = {
  bookId: string;
  title: string;
  author: string;
  authorGroup: string | null;
  fromWorkNumber: number | null;
  toWorkNumber: number;
};

/**
 * Plano de renumeração com `gap` números livres entre grupos de autores.
 * Só deve ser aplicado quando `shelfScaleRenumberingEnabled` estiver true.
 */
export async function planAuthorGapRenumbering(
  gap = DEFAULT_AUTHOR_NUMBERING_GAP,
): Promise<GapPlanItem[]> {
  const books = await prisma.book.findMany({
    select: {
      id: true,
      title: true,
      author: true,
      authorGroup: true,
      workNumber: true,
    },
    orderBy: [{ workNumber: "asc" }, { title: "asc" }],
  });

  // Ordena por numeração atual; obras sem número vão ao final, por autor/título.
  const ordered = [...books].sort((a, b) => {
    if (a.workNumber != null && b.workNumber != null) {
      return a.workNumber - b.workNumber;
    }
    if (a.workNumber != null) return -1;
    if (b.workNumber != null) return 1;
    const authorCmp = authorLabelOf(a).localeCompare(authorLabelOf(b), "pt-BR");
    if (authorCmp !== 0) return authorCmp;
    return a.title.localeCompare(b.title, "pt-BR");
  });

  const plan: GapPlanItem[] = [];
  let nextNumber = 1;
  let previousKey: string | null = null;

  for (const book of ordered) {
    const key = authorKeyOf(book);
    if (previousKey && previousKey !== key) {
      nextNumber += gap;
    }
    plan.push({
      bookId: book.id,
      title: book.title,
      author: book.author,
      authorGroup: book.authorGroup,
      fromWorkNumber: book.workNumber,
      toWorkNumber: nextNumber,
    });
    previousKey = key;
    nextNumber += 1;
  }

  return plan;
}

export async function applyAuthorGapRenumbering(gap = DEFAULT_AUTHOR_NUMBERING_GAP) {
  const settings = await getAppSettings();
  if (!settings.shelfScaleRenumberingEnabled) {
    throw new Error(
      "Renumeração em escala está desativada. Ative o controle para aplicar o espaçamento entre autores.",
    );
  }

  const plan = await planAuthorGapRenumbering(gap);
  if (plan.length === 0) {
    return {
      updatedBooks: 0,
      gap,
      range: { from: 0, to: 0 },
    };
  }

  // workNumber, catalogNumber e copy.code são UNIQUE. Renumerar in-place
  // colide (ex.: obra 5 → 1 enquanto a obra 1 ainda existe). Por isso:
  // 1) zera números e codes temporários; 2) aplica os valores finais.
  await prisma.$transaction(
    async (tx) => {
      const books = await tx.book.findMany({
        where: { id: { in: plan.map((item) => item.bookId) } },
        include: {
          copies: { orderBy: [{ legacyNumber: "asc" }, { code: "asc" }] },
        },
      });
      const bookById = new Map(books.map((book) => [book.id, book]));

      for (const item of plan) {
        const book = bookById.get(item.bookId);
        if (!book) continue;

        for (const copy of book.copies) {
          await tx.copy.update({
            where: { id: copy.id },
            data: { code: `__renum_${copy.id}` },
          });
        }

        await tx.book.update({
          where: { id: book.id },
          data: {
            workNumber: null,
            catalogNumber: null,
          },
        });
      }

      for (const item of plan) {
        const book = bookById.get(item.bookId);
        if (!book) continue;

        const catalogNumber = String(item.toWorkNumber);
        await tx.book.update({
          where: { id: book.id },
          data: {
            workNumber: item.toWorkNumber,
            catalogNumber,
          },
        });

        if (book.copies.length === 1) {
          await tx.copy.update({
            where: { id: book.copies[0].id },
            data: { code: catalogNumber },
          });
        } else if (book.copies.length > 1) {
          for (let i = 0; i < book.copies.length; i++) {
            await tx.copy.update({
              where: { id: book.copies[i].id },
              data: { code: `${catalogNumber}.${i + 1}` },
            });
          }
        }
      }
    },
    {
      // ~900 obras + exemplares: precisa de mais que o timeout padrão (5s).
      timeout: 180_000,
      maxWait: 20_000,
    },
  );

  return {
    updatedBooks: plan.length,
    gap,
    range: {
      from: plan[0].toWorkNumber,
      to: plan[plan.length - 1].toWorkNumber,
    },
  };
}

export function organizationRowsToCsv(rows: OrganizationRow[]): string {
  const header = [
    "secao",
    "titulo_secao",
    "numero_obra",
    "numero_exemplar",
    "numero_legado",
    "ordem_estante",
    "grupo_autor_espiritual",
    "titulo",
    "autor_espiritual",
    "medium",
    "colecao",
    "edicao",
    "ano",
    "status_exemplar",
  ];

  const escape = (value: string | number | null | undefined) => {
    const raw = value == null ? "" : String(value);
    if (/[";\n]/.test(raw)) return `"${raw.replace(/"/g, '""')}"`;
    return raw;
  };

  const lines = [header.join(";")];
  for (const row of rows) {
    const exemplar =
      row.copyIndex != null && row.workNumber != null
        ? `${row.workNumber}.${row.copyIndex}`
        : row.copyCode || row.workNumber || "";
    lines.push(
      [
        row.sectionCode,
        row.sectionLabel,
        row.workNumber,
        exemplar,
        row.legacyNumber,
        row.shelfOrder,
        row.authorGroup,
        row.title,
        row.author,
        row.medium,
        row.collection,
        row.edition,
        row.year,
        row.copyStatus,
      ]
        .map(escape)
        .join(";"),
    );
  }
  return lines.join("\n");
}
