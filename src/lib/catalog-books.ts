import { Prisma } from "@/generated/prisma";
import { buildCatalogSearchFilter, normalizedColumnSql } from "@/lib/catalog-search";
import { prisma } from "@/lib/prisma";

const catalogBookInclude = {
  copies: true,
  categories: true,
  _count: { select: { copies: true } },
} as const;

type CatalogBookRow = Prisma.BookGetPayload<{ include: typeof catalogBookInclude }>;

/**
 * Lista o catálogo público priorizando obras com capa e sinopse.
 * A busca considera apenas nome, autor/espírito e médium (ver catalog-search).
 * Filtro e ordenação rodam no Postgres para não carregar o acervo em memória.
 */
export async function listPublicCatalogBooks(
  query: string,
  skip: number,
  limit: number,
): Promise<{ books: CatalogBookRow[]; total: number }> {
  const filter = buildCatalogSearchFilter(query);
  const whereSql = filter ? Prisma.sql`WHERE ${filter}` : Prisma.empty;

  const total = await countBooks(whereSql);
  if (total === 0) {
    return { books: [], total: 0 };
  }

  const pageIds = await listIdsOrdered(whereSql, skip, limit);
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

async function countBooks(whereSql: Prisma.Sql): Promise<number> {
  const rows = await prisma.$queryRaw<{ total: bigint }[]>`
    SELECT COUNT(*)::bigint AS total
    FROM "Book"
    ${whereSql}
  `;
  return Number(rows[0]?.total ?? 0);
}

async function listIdsOrdered(
  whereSql: Prisma.Sql,
  skip: number,
  limit: number,
): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id
    FROM "Book"
    ${whereSql}
    ORDER BY
      CASE
        WHEN COALESCE(TRIM("coverImageUrl"), '') <> ''
         AND COALESCE(TRIM(synopsis), '') <> '' THEN 0
        WHEN COALESCE(TRIM("coverImageUrl"), '') <> ''
          OR COALESCE(TRIM(synopsis), '') <> '' THEN 1
        ELSE 2
      END ASC,
      ${normalizedColumnSql("title")} ASC
    LIMIT ${limit}
    OFFSET ${skip}
  `;
  return rows.map((row) => row.id);
}
