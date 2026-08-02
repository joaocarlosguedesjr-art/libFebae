import type { SpiritWorkType } from "@/generated/prisma";

export type BookFormValues = {
  title: string;
  subtitle?: string;
  author: string;
  medium?: string;
  workType?: SpiritWorkType | "";
  isbn?: string;
  publisher?: string;
  year?: number | string;
  edition?: string;
  collection?: string;
  pages?: number | string;
  language?: string;
  synopsis?: string;
  notes?: string;
  coverImageUrl?: string;
  categories?: string[];
};

export type SourceBookForVersion = {
  id: string;
  title: string;
  subtitle?: string | null;
  author: string;
  medium?: string | null;
  workType?: SpiritWorkType | null;
  publisher?: string | null;
  year?: number | null;
  edition?: string | null;
  collection?: string | null;
  pages?: number | null;
  language?: string | null;
  synopsis?: string | null;
  notes?: string | null;
  coverImageUrl?: string | null;
  categories?: { name: string }[];
};

/**
 * Monta os valores iniciais de uma nova versão a partir de uma obra existente.
 * Limpa campos únicos (ISBN) e destaca edição/ano para revisão.
 */
export function buildNewVersionDefaults(source: SourceBookForVersion): BookFormValues {
  return {
    title: source.title,
    subtitle: source.subtitle ?? undefined,
    author: source.author,
    medium: source.medium ?? undefined,
    workType: source.workType ?? "",
    // ISBN é único no banco — nunca reutilizar na nova versão
    isbn: undefined,
    publisher: source.publisher ?? undefined,
    year: undefined,
    edition: undefined,
    collection: source.collection ?? undefined,
    pages: source.pages ?? undefined,
    language: source.language ?? "Português",
    synopsis: source.synopsis ?? undefined,
    notes: undefined,
    coverImageUrl: source.coverImageUrl ?? undefined,
    categories: source.categories?.map((c) => c.name) ?? [],
  };
}

export function emptyToUndefined(value: FormDataEntryValue | null) {
  const str = String(value ?? "").trim();
  return str === "" ? undefined : str;
}

export function bookFormDataToPayload(
  form: FormData,
  categories: string[],
): Record<string, unknown> {
  return {
    title: form.get("title") as string,
    subtitle: emptyToUndefined(form.get("subtitle")),
    author: form.get("author") as string,
    medium: emptyToUndefined(form.get("medium")),
    workType: emptyToUndefined(form.get("workType")),
    isbn: emptyToUndefined(form.get("isbn")),
    publisher: emptyToUndefined(form.get("publisher")),
    year: emptyToUndefined(form.get("year")),
    edition: emptyToUndefined(form.get("edition")),
    collection: emptyToUndefined(form.get("collection")),
    pages: emptyToUndefined(form.get("pages")),
    language: emptyToUndefined(form.get("language")),
    synopsis: emptyToUndefined(form.get("synopsis")),
    notes: emptyToUndefined(form.get("notes")),
    coverImageUrl: emptyToUndefined(form.get("coverImageUrl")),
    categories,
  };
}
