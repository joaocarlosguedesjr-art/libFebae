import { redirect } from "next/navigation";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function NovaVersaoRedirectPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const params = await searchParams;
  const fromRaw = params.from;
  const from = Array.isArray(fromRaw) ? fromRaw[0] : fromRaw;

  if (from?.trim()) {
    redirect(`/acervo/novo?from=${encodeURIComponent(from.trim())}`);
  }

  redirect("/acervo/novo?mode=exemplar");
}
