/**
 * Testa extração Magento em páginas de produto da Livraria Espírita.
 * Uso: npx tsx scripts/validate-magento-extract.ts
 */
import { fetchPageHtml } from "../src/lib/book-enrichment/page-fetcher";
import { extractPageMetadata } from "../src/lib/book-enrichment/metadata-extractor";

const SAMPLE_URLS = [
  "https://www.livrariaespirita.org.br/calma",
  "https://www.livrariaespirita.org.br/entender-conversando",
  "https://www.livrariaespirita.org.br/inspiracao",
  "https://www.livrariaespirita.org.br/nosso-lar",
];

async function main() {
  for (const url of SAMPLE_URLS) {
    const fetched = await fetchPageHtml(url);
    if (!fetched.html) {
      console.log(url, "→ fetch fail", fetched.error);
      continue;
    }
    const meta = extractPageMetadata(url, fetched.html);
    console.log({
      url,
      synopsisLen: meta.synopsis?.length ?? 0,
      synopsis: meta.synopsis?.slice(0, 100) ?? null,
      cover: meta.coverImageUrl,
    });
  }
}

main().catch(console.error);
