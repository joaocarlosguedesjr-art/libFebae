import { Prisma } from "@/generated/prisma";

/**
 * Campos considerados na busca do catálogo público: nome da obra (título e
 * subtítulo), autor/espírito e médium. No acervo espírita `author` guarda o
 * espírito (ou o autor encarnado) e `medium` quem psicografou a obra.
 * Sinopse, notas, editora, ISBN e código de exemplar ficam de fora para a
 * busca não trazer resultados fora do assunto.
 */
export const CATALOG_SEARCH_COLUMNS = ["title", "subtitle", "author", "medium"] as const;

const MAX_TOKENS = 6;

const ACCENTED_CHARS = "áàâãäåéèêëíìîïóòôõöúùûüçñýÿ";
const PLAIN_CHARS = "aaaaaaeeeeiiiiooooouuuucnyy";

/** Apelidos comuns que não aparecem literalmente no acervo */
const TOKEN_ALIASES: Record<string, string[]> = {
  chico: ["francisco"],
};

export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function catalogSearchTokens(query: string): string[] {
  return normalizeSearchText(query).split(/\s+/).filter(Boolean).slice(0, MAX_TOKENS);
}

/** Coluna sem acento e em minúsculas, para comparar com os termos já normalizados */
export function normalizedColumnSql(column: string): Prisma.Sql {
  return Prisma.sql`translate(lower(coalesce("${Prisma.raw(column)}", '')), ${ACCENTED_CHARS}, ${PLAIN_CHARS})`;
}

function likePattern(token: string): string {
  return `%${token.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

function tokenCondition(token: string): Prisma.Sql {
  const variants = [token, ...(TOKEN_ALIASES[token] ?? [])];
  const comparisons = variants.flatMap((variant) => {
    const pattern = likePattern(variant);
    return CATALOG_SEARCH_COLUMNS.map(
      (column) => Prisma.sql`${normalizedColumnSql(column)} LIKE ${pattern}`,
    );
  });

  return Prisma.sql`(${Prisma.join(comparisons, " OR ")})`;
}

/**
 * Monta o filtro da busca pública. Cada termo precisa aparecer em algum dos
 * campos permitidos, então "chico xavier" e "emmanuel caminho" funcionam.
 * Retorna `null` quando não há termo de busca.
 */
export function buildCatalogSearchFilter(query: string): Prisma.Sql | null {
  const tokens = catalogSearchTokens(query);
  if (tokens.length === 0) return null;

  return Prisma.sql`(${Prisma.join(tokens.map(tokenCondition), " AND ")})`;
}
