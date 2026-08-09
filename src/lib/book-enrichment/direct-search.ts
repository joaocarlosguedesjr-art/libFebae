import { searchGoogleBooks, googleBooksBlockedHint } from "./google-books";
import { fetchPageHtml } from "./page-fetcher";
import { getSourceTier } from "./source-tier";
import {
  nameAppearsInText,
  normalizeText,
  titleSimilarityScore,
} from "./text-utils";
import type { BookEnrichmentInput, CseSearchResult } from "./types";
import { TITLE_SIMILARITY_THRESHOLD } from "./types";

const USER_AGENT = "BibliotecaFEABE-Enrichment/1.0 (+local-catalog)";

async function fetchJson<T>(url: string): Promise<T | null> {
  try {
    const response = await fetch(url, {
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/json",
      },
    });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

function absoluteUrl(href: string, base: string): string | null {
  try {
    return new URL(href, base).href;
  } catch {
    return null;
  }
}

function isLikelyProductUrl(url: string): boolean {
  const lower = url.toLowerCase();
  if (lower.includes("busca") || lower.includes("?s=")) return false;
  if (lower.includes("login") || lower.includes("cart") || lower.includes("checkout")) {
    return false;
  }
  return true;
}

function matchesBookIdentity(
  book: BookEnrichmentInput,
  title: string,
  haystack: string
): boolean {
  const titleScore = titleSimilarityScore(book.title, title);
  if (titleScore < TITLE_SIMILARITY_THRESHOLD * 100) return false;

  const spiritOk = nameAppearsInText(book.author, haystack);
  const groupOk = book.authorGroup
    ? nameAppearsInText(book.authorGroup, haystack)
    : false;
  const mediumOk = book.medium ? nameAppearsInText(book.medium, haystack) : false;

  // Aceita espírito, grupo OU médium (OL/Wiki frequentemente listam só o médium).
  if (!spiritOk && !groupOk && !mediumOk) return false;

  // Se só o médium bate e o título não é quase exato, exige token forte do médium.
  if (!spiritOk && !groupOk && mediumOk && book.medium && titleScore < 95) {
    const mediumTokens = normalizeText(book.medium)
      .split(" ")
      .filter((t) => t.length > 3);
    const hit = mediumTokens.some((token) =>
      normalizeText(haystack).includes(token)
    );
    if (!hit) return false;
  }

  return true;
}

const TITLE_STOPWORDS = new Set([
  "a",
  "o",
  "as",
  "os",
  "de",
  "da",
  "do",
  "das",
  "dos",
  "e",
  "em",
  "no",
  "na",
  "um",
  "uma",
]);

function titleSearchVariants(title: string): string[] {
  const variants = [title, normalizeText(title)];
  const words = title.trim().split(/\s+/);

  for (let i = 0; i < words.length; i++) {
    const word = words[i]!;
    const lower = normalizeText(word);
    if (TITLE_STOPWORDS.has(lower) || word.length < 4) continue;

    const next = [...words];
    if (!/[sS]$/.test(word)) {
      next[i] = `${word}s`;
      variants.push(next.join(" "));
    } else if (word.length > 4) {
      next[i] = word.slice(0, -1);
      variants.push(next.join(" "));
    }
  }

  return [...new Set(variants.filter((v) => v.trim()))];
}

/** Busca na Livraria Espírita (Magento catalogsearch) — sinopses e capas do acervo. */
export async function searchLivrariaEspirita(
  book: BookEnrichmentInput
): Promise<CseSearchResult[]> {
  // Magento costuma falhar com autor+título longos; busca pelo título primeiro.
  const queries = [
    ...titleSearchVariants(book.title),
    [book.title, book.author].filter(Boolean).join(" "),
    book.medium ? [book.title, book.medium].filter(Boolean).join(" ") : "",
  ].filter((q) => q.trim());

  const results: CseSearchResult[] = [];
  const seen = new Set<string>();

  for (const query of queries) {
    const searchUrl =
      "https://www.livrariaespirita.org.br/catalogsearch/result/?" +
      new URLSearchParams({ q: query }).toString();
    const fetched = await fetchPageHtml(searchUrl);
    if (!fetched.html) continue;

    // Atributos Magento podem vir quebrados em linhas: href="..."\ntitle="..."
    const pattern =
      /product-name["']?\s*>\s*<a\s+href=["']([^"']+)["'][\s\S]{0,200}?title=["']([^"']+)["']/gi;

    let match: RegExpExecArray | null;
    while ((match = pattern.exec(fetched.html)) !== null) {
      const href = absoluteUrl(match[1]!, searchUrl);
      const title = match[2]!.replace(/\s+/g, " ").trim();
      if (!href || !title || !isLikelyProductUrl(href)) continue;
      if (titleSimilarityScore(book.title, title) < TITLE_SIMILARITY_THRESHOLD * 100) {
        continue;
      }

      const key = href.replace(/\/$/, "").toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      results.push({
        title,
        link: href,
        snippet: title,
        displayLink: "livrariaespirita.org.br",
      });
      if (results.length >= 5) break;
    }

    if (results.length >= 3) break;
  }

  return results;
}

type OpenLibraryDoc = {
  key?: string;
  title?: string;
  author_name?: string[];
  cover_i?: number;
  isbn?: string[];
  publisher?: string[];
  first_sentence?: string[] | string;
};

type OpenLibrarySearch = {
  docs?: OpenLibraryDoc[];
};

type OpenLibraryWork = {
  description?: string | { value?: string };
  title?: string;
  covers?: number[];
};

function openLibraryDescription(work: OpenLibraryWork | null): string | null {
  if (!work?.description) return null;
  if (typeof work.description === "string") return work.description;
  return work.description.value ?? null;
}

function docToOpenLibraryResult(
  doc: OpenLibraryDoc,
  work: OpenLibraryWork | null
): CseSearchResult | null {
  if (!doc.key || !doc.title) return null;
  const description =
    openLibraryDescription(work) ??
    (Array.isArray(doc.first_sentence)
      ? doc.first_sentence.join(" ")
      : doc.first_sentence) ??
    "";

  const coverId = doc.cover_i ?? work?.covers?.[0];
  const coverHint = coverId
    ? ` Cover: https://covers.openlibrary.org/b/id/${coverId}-L.jpg`
    : "";

  return {
    title: doc.title,
    link: `https://openlibrary.org${doc.key}`,
    snippet: `${description}${coverHint}`.trim(),
    displayLink: "openlibrary.org",
  };
}

async function searchOpenLibraryByQuery(
  book: BookEnrichmentInput,
  query: string
): Promise<CseSearchResult[]> {
  if (!query.trim()) return [];
  const searchUrl =
    "https://openlibrary.org/search.json?" +
    new URLSearchParams({
      q: query,
      limit: "8",
      fields: "key,title,author_name,cover_i,isbn,publisher,first_sentence",
    }).toString();

  const data = await fetchJson<OpenLibrarySearch>(searchUrl);
  if (!data?.docs?.length) return [];

  const results: CseSearchResult[] = [];
  for (const doc of data.docs) {
    if (!doc.key || !doc.title) continue;
    const authors = (doc.author_name ?? []).join(" ");
    const haystack = `${doc.title} ${authors} ${(doc.publisher ?? []).join(" ")}`;
    if (!matchesBookIdentity(book, doc.title, haystack)) continue;

    const workUrl = `https://openlibrary.org${doc.key}`;
    const work = await fetchJson<OpenLibraryWork>(`${workUrl}.json`);
    const mapped = docToOpenLibraryResult(doc, work);
    if (mapped) results.push(mapped);
  }
  return results;
}

async function searchOpenLibraryByIsbn(
  book: BookEnrichmentInput
): Promise<CseSearchResult[]> {
  const isbn = book.isbn?.replace(/[^0-9Xx]/g, "");
  if (!isbn || isbn.length < 10) return [];

  const searchUrl =
    "https://openlibrary.org/search.json?" +
    new URLSearchParams({
      isbn,
      limit: "5",
      fields: "key,title,author_name,cover_i,isbn,publisher,first_sentence",
    }).toString();

  const data = await fetchJson<OpenLibrarySearch>(searchUrl);
  if (!data?.docs?.length) return [];

  const results: CseSearchResult[] = [];
  for (const doc of data.docs) {
    if (!doc.key || !doc.title) continue;
    // ISBN é identificador forte: só exige título similar (edições podem variar).
    if (titleSimilarityScore(book.title, doc.title) < 70) continue;

    const workUrl = `https://openlibrary.org${doc.key}`;
    const work = await fetchJson<OpenLibraryWork>(`${workUrl}.json`);
    const mapped = docToOpenLibraryResult(doc, work);
    if (!mapped) continue;

    // Preferir capa por ISBN quando disponível.
    if (!mapped.snippet.includes("Cover:") && isbn) {
      mapped.snippet = `${mapped.snippet} Cover: https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg`.trim();
    }
    results.push(mapped);
  }
  return results;
}

/** Open Library — capas estáveis e descrição quando disponível. */
export async function searchOpenLibrary(
  book: BookEnrichmentInput
): Promise<CseSearchResult[]> {
  const seen = new Set<string>();
  const results: CseSearchResult[] = [];

  const pushAll = (items: CseSearchResult[]) => {
    for (const item of items) {
      const key = item.link.replace(/\/$/, "").toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      results.push(item);
    }
  };

  pushAll(await searchOpenLibraryByIsbn(book));
  if (results.length >= 3) return results;

  const queries = [
    normalizeText([book.title, book.author, book.medium ?? ""].filter(Boolean).join(" ")),
    normalizeText([book.title, book.medium ?? ""].filter(Boolean).join(" ")),
    normalizeText([book.title, book.author].filter(Boolean).join(" ")),
    // Busca estruturada: reduz falsos positivos em títulos genéricos
    `title:"${book.title}" author:(${[book.author, book.medium].filter(Boolean).join(" OR ")})`,
    `title:"${book.title}"`,
  ];

  for (const query of queries) {
    pushAll(await searchOpenLibraryByQuery(book, query));
    if (results.length >= 5) break;
  }

  return results;
}

type WikiOpenSearch = [string, string[], string[], string[]];

type WikiSummary = {
  title?: string;
  extract?: string;
  description?: string;
  content_urls?: { desktop?: { page?: string } };
  thumbnail?: { source?: string };
  originalimage?: { source?: string };
  type?: string;
};

/** Wikipedia PT — sinopses curtas e capas para obras conhecidas. */
export async function searchWikipediaPt(
  book: BookEnrichmentInput
): Promise<CseSearchResult[]> {
  const searchTerms = [
    book.title,
    book.medium ? `${book.title} ${book.medium}` : "",
    book.medium ? `${book.title} ${book.author}` : "",
  ].filter((t) => t.trim());

  const results: CseSearchResult[] = [];
  const seen = new Set<string>();

  for (const search of searchTerms) {
    const openUrl =
      "https://pt.wikipedia.org/w/api.php?" +
      new URLSearchParams({
        action: "opensearch",
        search,
        limit: "5",
        namespace: "0",
        format: "json",
      }).toString();

    const open = await fetchJson<WikiOpenSearch>(openUrl);
    if (!open || !Array.isArray(open) || open.length < 4) continue;

    const titles = open[1] ?? [];
    const urls = open[3] ?? [];

    for (let i = 0; i < titles.length; i++) {
      const title = titles[i]!;
      const pageUrl = urls[i];
      if (!pageUrl) continue;
      if (titleSimilarityScore(book.title, title) < TITLE_SIMILARITY_THRESHOLD * 100) {
        continue;
      }

      const summaryUrl = `https://pt.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
        title.replace(/ /g, "_")
      )}`;
      const summary = await fetchJson<WikiSummary>(summaryUrl);
      if (!summary || summary.type === "disambiguation") continue;

      const extract = summary.extract ?? summary.description ?? "";
      const haystack = `${summary.title ?? title} ${extract}`;
      if (!matchesBookIdentity(book, summary.title ?? title, haystack)) {
        // Páginas de livro conhecidas: aceita se menciona livro/obra/psicografia + título forte
        const bookHint = /\blivro\b|\bobra\b|\bpsicograf/i.test(extract);
        if (!bookHint) continue;
        const mediumOk = book.medium ? nameAppearsInText(book.medium, haystack) : false;
        const authorOk = nameAppearsInText(book.author, haystack);
        if (!mediumOk && !authorOk && !nameAppearsInText("xavier", haystack)) continue;
      }

      const key = pageUrl.replace(/\/$/, "").toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);

      const image = summary.originalimage?.source ?? summary.thumbnail?.source ?? "";
      results.push({
        title: summary.title ?? title,
        link: summary.content_urls?.desktop?.page ?? pageUrl,
        snippet: `${extract}${image ? ` Cover: ${image}` : ""}`.trim(),
        displayLink: "pt.wikipedia.org",
      });

      if (results.length >= 3) break;
    }
    if (results.length >= 3) break;
  }

  return results;
}

function extractHtmlSearchLinks(
  html: string,
  baseUrl: string,
  book: BookEnrichmentInput,
  displayLink: string
): CseSearchResult[] {
  const results: CseSearchResult[] = [];
  const seen = new Set<string>();
  const patterns = [
    /<a[^>]+href=["']([^"']+)["'][^>]*title=["']([^"']+)["']/gi,
    /<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi,
  ];

  for (const pattern of patterns) {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(html)) !== null) {
      const href = absoluteUrl(match[1]!, baseUrl);
      const title = (match[2] ?? "")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      if (!href || !title || title.length < 3) continue;
      if (!isLikelyProductUrl(href)) continue;
      if (/politica|privacy|login|cart|feed|rss|wp-content|categoria|category/i.test(href)) {
        continue;
      }
      if (titleSimilarityScore(book.title, title) < TITLE_SIMILARITY_THRESHOLD * 100) {
        continue;
      }
      const key = href.replace(/\/$/, "").toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      results.push({ title, link: href, snippet: title, displayLink });
      if (results.length >= 5) return results;
    }
  }
  return results;
}

/**
 * Fontes editoriais FEB / IDE (substituto do CSE site:).
 * Sites oficiais mudam com frequência — tenta vários endpoints e ignora falhas.
 */
export async function searchFebIdeSites(
  book: BookEnrichmentInput
): Promise<CseSearchResult[]> {
  const q = encodeURIComponent(book.title);

  const endpoints = [
    `https://www.febrasil.org.br/?s=${q}`,
    `https://www.febnet.org.br/?s=${q}`,
  ];

  const all: CseSearchResult[] = [];
  const seen = new Set<string>();

  for (const searchUrl of endpoints) {
    const fetched = await fetchPageHtml(searchUrl);
    if (!fetched.html) continue;
    let displayLink = "febrasil.org.br";
    try {
      displayLink = new URL(searchUrl).hostname.replace(/^www\./, "");
    } catch {
      // keep default
    }
    const found = extractHtmlSearchLinks(fetched.html, searchUrl, book, displayLink);
    for (const item of found) {
      const key = item.link.replace(/\/$/, "").toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      all.push(item);
    }
    if (all.length >= 5) break;
  }

  return all;
}

type ArchiveDoc = {
  identifier?: string;
  title?: string;
  creator?: string | string[];
  description?: string | string[];
  isbn?: string | string[];
};

type ArchiveSearch = {
  response?: { docs?: ArchiveDoc[] };
};

/** Internet Archive — capas e descrições via API JSON pública. */
export async function searchInternetArchive(
  book: BookEnrichmentInput
): Promise<CseSearchResult[]> {
  const creators = [book.author, book.medium].filter(Boolean) as string[];
  const creatorClause =
    creators.length > 0
      ? ` AND (${creators.map((c) => `creator:(${c})`).join(" OR ")})`
      : "";
  const query = `title:("${book.title}")${creatorClause}`;

  // advancedsearch precisa de fl[] repetido
  const searchUrl =
    "https://archive.org/advancedsearch.php?" +
    [
      `q=${encodeURIComponent(query)}`,
      "fl[]=identifier",
      "fl[]=title",
      "fl[]=creator",
      "fl[]=description",
      "fl[]=isbn",
      "rows=6",
      "page=1",
      "output=json",
    ].join("&");

  const data = await fetchJson<ArchiveSearch>(searchUrl);
  const docs = data?.response?.docs ?? [];
  const results: CseSearchResult[] = [];

  for (const doc of docs) {
    if (!doc.identifier || !doc.title) continue;
    if (titleSimilarityScore(book.title, doc.title) < 70) continue;

    const creator = Array.isArray(doc.creator)
      ? doc.creator.join(" ")
      : doc.creator ?? "";
    const description = Array.isArray(doc.description)
      ? doc.description.join(" ")
      : doc.description ?? "";
    const haystack = `${doc.title} ${creator} ${description}`;
    if (!matchesBookIdentity(book, doc.title, haystack) && titleSimilarityScore(book.title, doc.title) < 95) {
      continue;
    }

    const pageUrl = `https://archive.org/details/${doc.identifier}`;
    const cover = `https://archive.org/services/img/${doc.identifier}`;
    results.push({
      title: doc.title,
      link: pageUrl,
      snippet: `${description} Cover: ${cover}`.trim(),
      displayLink: "archive.org",
    });
  }

  return results;
}

export type DirectSearchProvider = {
  id: string;
  search: (book: BookEnrichmentInput) => Promise<CseSearchResult[]>;
};

let googleBooksDisabled = false;
let febIdeDisabled = false;
let febIdeEmptyStreak = 0;

export const DIRECT_SEARCH_PROVIDERS: DirectSearchProvider[] = [
  { id: "livrariaespirita", search: searchLivrariaEspirita },
  {
    id: "google-books",
    search: async (book) => {
      if (googleBooksDisabled) return [];
      try {
        return await searchGoogleBooks(book);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const hint = googleBooksBlockedHint(message);
        if (hint || /blocked|accessNotConfigured|PERMISSION_DENIED/i.test(message)) {
          googleBooksDisabled = true;
          return [];
        }
        throw error;
      }
    },
  },
  { id: "openlibrary", search: searchOpenLibrary },
  // FEB/IDE: se vários livros seguidos não acharem nada, desliga no processo.
  {
    id: "feb-ide",
    search: async (book) => {
      if (febIdeDisabled) return [];
      const found = await searchFebIdeSites(book);
      if (found.length === 0) {
        febIdeEmptyStreak += 1;
        if (febIdeEmptyStreak >= 5) febIdeDisabled = true;
      } else {
        febIdeEmptyStreak = 0;
      }
      return found;
    },
  },
  { id: "internet-archive", search: searchInternetArchive },
  { id: "wikipedia-pt", search: searchWikipediaPt },
];

/** Permite reativar após liberar a API no Console. */
export function resetGoogleBooksProvider(): void {
  googleBooksDisabled = false;
  febIdeDisabled = false;
  febIdeEmptyStreak = 0;
}

export async function searchDirectSources(
  book: BookEnrichmentInput,
  options?: {
    onProvider?: (providerId: string) => void;
    canRunProvider?: () => boolean;
  }
): Promise<{ results: CseSearchResult[]; providersUsed: string[] }> {
  const all: CseSearchResult[] = [];
  const providersUsed: string[] = [];
  const seen = new Set<string>();

  for (const provider of DIRECT_SEARCH_PROVIDERS) {
    if (provider.id === "google-books" && googleBooksDisabled) continue;
    if (provider.id === "feb-ide" && febIdeDisabled) continue;
    if (options?.canRunProvider && !options.canRunProvider()) break;
    options?.onProvider?.(provider.id);
    providersUsed.push(provider.id);

    try {
      const found = await provider.search(book);
      for (const item of found) {
        const key = item.link.replace(/\/$/, "").toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        all.push(item);
      }
    } catch {
      // provedor individual não deve derrubar a obra
    }
  }

  all.sort((a, b) => getSourceTier(a.link) - getSourceTier(b.link));
  return { results: all, providersUsed };
}

/** Extrai URL de capa embutida em snippets sintéticos ("Cover: https://..."). */
export function extractEmbeddedCoverUrl(snippet: string): string | null {
  const match = /Cover:\s*(https?:\/\/\S+)/i.exec(snippet);
  return match?.[1]?.replace(/[),.;]+$/, "") ?? null;
}
