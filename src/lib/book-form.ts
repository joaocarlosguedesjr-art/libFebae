import type { SpiritWorkType } from "@/generated/prisma";

export type BookFormValues = {
  title: string;
  subtitle?: string;
  author: string;
  medium?: string;
  authorGroup?: string;
  workType?: SpiritWorkType | "";
  workNumber?: number | string;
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
  authorGroup?: string | null;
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

/** Monta valores iniciais de nova versão a partir de obra existente. */
export function buildNewVersionDefaults(source: SourceBookForVersion): BookFormValues {
  return {
    title: source.title,
    subtitle: source.subtitle ?? undefined,
    author: source.author,
    medium: source.medium ?? undefined,
    authorGroup: source.authorGroup ?? undefined,
    workType: source.workType ?? "",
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
  extras?: { workNumber?: number | null; authorGroup?: string | null },
): Record<string, unknown> {
  return {
    title: form.get("title") as string,
    subtitle: emptyToUndefined(form.get("subtitle")),
    author: form.get("author") as string,
    medium: emptyToUndefined(form.get("medium")),
    authorGroup:
      extras?.authorGroup !== undefined
        ? extras.authorGroup || undefined
        : emptyToUndefined(form.get("authorGroup")),
    workType: emptyToUndefined(form.get("workType")),
    workNumber:
      extras?.workNumber != null && Number.isFinite(extras.workNumber)
        ? extras.workNumber
        : emptyToUndefined(form.get("workNumber")),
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
