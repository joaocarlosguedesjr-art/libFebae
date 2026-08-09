"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SPIRITIST_GENRES, SPIRIT_WORK_TYPES } from "@/lib/spiritist";
import { bookFormDataToPayload, type BookFormValues } from "@/lib/book-form";
import { handleStaffMutationResponse } from "@/lib/staff-mutation";

type NumberingSuggestion = {
  authorLabel: string;
  matchedBlock: boolean;
  firstWorkNumber: number | null;
  lastWorkNumber: number | null;
  reservedUntil: number | null;
  worksInBlock: number;
  availableNumbers: number[];
  suggestedWorkNumber: number;
};

type BookFormProps = {
  mode?: "create" | "new-version";
  initialValues?: BookFormValues;
  sourceBookLabel?: string;
  submitLabel?: string;
  onCancel?: () => void;
};

export function BookForm({
  mode = "create",
  initialValues,
  sourceBookLabel,
  submitLabel,
  onCancel,
}: BookFormProps) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [categoriesInput, setCategoriesInput] = useState(
    initialValues?.categories?.join(", ") ?? "",
  );
  const [author, setAuthor] = useState(initialValues?.author ?? "");
  const [authorGroup, setAuthorGroup] = useState(initialValues?.authorGroup ?? "");
  const [workNumber, setWorkNumber] = useState<number | "">("");
  const [numbering, setNumbering] = useState<NumberingSuggestion | null>(null);
  const [loadingNumbers, setLoadingNumbers] = useState(false);

  const isNewVersion = mode === "new-version";

  useEffect(() => {
    const trimmedAuthor = author.trim();
    let cancelled = false;

    const timeout = setTimeout(async () => {
      if (trimmedAuthor.length < 2) {
        if (!cancelled) {
          setNumbering(null);
          setWorkNumber("");
        }
        return;
      }

      setLoadingNumbers(true);
      const params = new URLSearchParams({ author: trimmedAuthor });
      if (authorGroup.trim()) params.set("authorGroup", authorGroup.trim());
      try {
        const res = await fetch(`/api/shelf-organization?${params}`);
        if (!res.ok) {
          if (!cancelled) {
            setNumbering(null);
            setWorkNumber("");
          }
          return;
        }
        const data = (await res.json()) as NumberingSuggestion;
        if (!cancelled) {
          setNumbering(data);
          setWorkNumber(data.suggestedWorkNumber);
        }
      } catch {
        if (!cancelled) {
          setNumbering(null);
          setWorkNumber("");
        }
      } finally {
        if (!cancelled) setLoadingNumbers(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [author, authorGroup]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (workNumber === "" || !Number.isFinite(Number(workNumber))) return;

    setSubmitting(true);

    const form = new FormData(e.currentTarget);
    const categories = categoriesInput
      .split(",")
      .map((c) => c.trim())
      .filter(Boolean);

    const body = bookFormDataToPayload(form, categories, {
      workNumber: Number(workNumber),
      authorGroup: authorGroup.trim() || null,
    });

    const res = await fetch("/api/books", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    setSubmitting(false);

    const result = await handleStaffMutationResponse<{ id: string }>(
      res,
      isNewVersion ? "Nova versão cadastrada!" : "Obra cadastrada!",
    );
    if (!result.ok) return;

    if (result.pending) {
      router.push("/acervo");
      return;
    }

    router.push(`/acervo/${result.data?.id}`);
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {isNewVersion && sourceBookLabel && (
        <div className="rounded-lg border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-900">
          Nova versão a partir de: <strong>{sourceBookLabel}</strong>. Revise sobretudo
          edição, ano, editora e ISBN — o ISBN não pode ser reaproveitado.
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Identificação</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="title">Título *</Label>
            <Input
              id="title"
              name="title"
              required
              defaultValue={initialValues?.title ?? ""}
              placeholder="Ex: O Livro dos Espíritos"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="subtitle">Subtítulo</Label>
            <Input
              id="subtitle"
              name="subtitle"
              defaultValue={initialValues?.subtitle ?? ""}
              placeholder="Ex: Princípios da Doutrina Espírita"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="author">Autor *</Label>
            <Input
              id="author"
              name="author"
              required
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              placeholder="Autor espiritual ou codificador (ex: Allan Kardec, André Luiz)"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="medium">Médium</Label>
            <Input
              id="medium"
              name="medium"
              defaultValue={initialValues?.medium ?? ""}
              placeholder="Ex: Francisco Cândido Xavier (quando psicografado)"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="authorGroup">Grupo autor / espírito</Label>
            <Input
              id="authorGroup"
              name="authorGroup"
              value={authorGroup}
              onChange={(e) => setAuthorGroup(e.target.value)}
              placeholder="Ex: André Luiz — define o bloco de numeração"
            />
            <p className="text-xs text-slate-500">
              Se preenchido, a consulta de números usa o grupo; senão, usa o autor.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="workType">Tipo de obra</Label>
            <Select
              id="workType"
              name="workType"
              defaultValue={initialValues?.workType ?? ""}
            >
              <option value="">Selecione (opcional)</option>
              {SPIRIT_WORK_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Número da obra no acervo</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {author.trim().length < 2 ? (
            <p className="text-sm text-slate-500">
              Informe o autor (e o grupo, se houver) para consultar o bloco correspondente
              e escolher o número.
            </p>
          ) : loadingNumbers ? (
            <p className="text-sm text-slate-500">Consultando numeração do bloco...</p>
          ) : numbering ? (
            <>
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
                {numbering.matchedBlock ? (
                  <>
                    Bloco: <strong>{numbering.authorLabel}</strong>
                    {` · `}
                    {numbering.worksInBlock} obras
                    {numbering.firstWorkNumber != null && numbering.lastWorkNumber != null && (
                      <>
                        {` · `}
                        faixa {numbering.firstWorkNumber}–{numbering.lastWorkNumber}
                      </>
                    )}
                    {numbering.reservedUntil != null && (
                      <>
                        {` · `}
                        reservado até {numbering.reservedUntil}
                      </>
                    )}
                  </>
                ) : (
                  <>
                    Sem bloco prévio para <strong>{numbering.authorLabel}</strong>. Sugestão:{` · `}
                    número <strong>{numbering.suggestedWorkNumber}</strong>.
                  </>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="workNumber">Número a usar *</Label>
                <Select
                  id="workNumber"
                  name="workNumber"
                  required
                  value={workNumber === "" ? "" : String(workNumber)}
                  onChange={(e) =>
                    setWorkNumber(e.target.value ? Number(e.target.value) : "")
                  }
                >
                  <option value="" disabled>
                    Selecione um número disponível
                  </option>
                  {numbering.availableNumbers.map((n) => (
                    <option key={n} value={n}>
                      {n}
                      {n === numbering.suggestedWorkNumber ? " (sugerido)" : ""}
                    </option>
                  ))}
                </Select>
                <p className="text-xs text-slate-500">
                  A obra entrará no bloco com o número escolhido.
                </p>
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-500">
              Não foi possível consultar a numeração. Tente novamente.
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Classificação</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="categories">Gênero espírita</Label>
            <Input
              id="categories"
              list="spiritist-genres"
              placeholder="Ex: Romance Espírita, Codificação Kardecista"
              value={categoriesInput}
              onChange={(e) => setCategoriesInput(e.target.value)}
            />
            <datalist id="spiritist-genres">
              {SPIRITIST_GENRES.map((g) => (
                <option key={g} value={g} />
              ))}
            </datalist>
            <p className="text-xs text-slate-500">Separe vários gêneros por vírgula.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="collection">Coleção / Série</Label>
            <Input
              id="collection"
              name="collection"
              defaultValue={initialValues?.collection ?? ""}
              placeholder="Ex: Série André Luiz, Biblioteca do Além"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Publicação</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="publisher">Editora</Label>
              <Input
                id="publisher"
                name="publisher"
                defaultValue={initialValues?.publisher ?? ""}
                placeholder="Ex: FEB, IDE"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="year">
                Ano de publicação{isNewVersion ? " *" : ""}
              </Label>
              <Input
                id="year"
                name="year"
                type="number"
                inputMode="numeric"
                defaultValue={initialValues?.year ?? ""}
                required={isNewVersion}
                placeholder={isNewVersion ? "Ano desta versão" : undefined}
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="edition">
                Edição{isNewVersion ? " *" : ""}
              </Label>
              <Input
                id="edition"
                name="edition"
                defaultValue={initialValues?.edition ?? ""}
                required={isNewVersion}
                placeholder={isNewVersion ? "Ex: 15ª ed." : "Ex: 12ª ed."}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pages">Páginas</Label>
              <Input
                id="pages"
                name="pages"
                type="number"
                inputMode="numeric"
                defaultValue={initialValues?.pages ?? ""}
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="isbn">ISBN</Label>
              <Input
                id="isbn"
                name="isbn"
                inputMode="numeric"
                defaultValue={initialValues?.isbn ?? ""}
                placeholder={
                  isNewVersion ? "ISBN desta versão (se houver)" : undefined
                }
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="language">Idioma</Label>
              <Input
                id="language"
                name="language"
                placeholder="Ex: Português"
                defaultValue={initialValues?.language ?? "Português"}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Conteúdo</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="coverImageUrl">URL da capa</Label>
            <Input
              id="coverImageUrl"
              name="coverImageUrl"
              type="url"
              inputMode="url"
              defaultValue={initialValues?.coverImageUrl ?? ""}
              placeholder="https://exemplo.com/capa.jpg"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="synopsis">Sinopse / Apresentação</Label>
            <Textarea
              id="synopsis"
              name="synopsis"
              rows={4}
              defaultValue={initialValues?.synopsis ?? ""}
              placeholder="Resumo da obra para consulta no acervo e no assistente"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="notes">Observações</Label>
            <Textarea
              id="notes"
              name="notes"
              rows={2}
              defaultValue={initialValues?.notes ?? ""}
              placeholder="Notas internas da biblioteca (doação, estado, etc.)"
            />
          </div>
        </CardContent>
      </Card>

      <div className="flex gap-3">
        <Button
          type="button"
          variant="outline"
          onClick={() => (onCancel ? onCancel() : router.back())}
        >
          Cancelar
        </Button>
        <Button
          type="submit"
          disabled={submitting || workNumber === "" || loadingNumbers}
        >
          {submitting
            ? "Salvando..."
            : submitLabel ?? (isNewVersion ? "Salvar nova versão" : "Salvar obra")}
        </Button>
      </div>
    </form>
  );
}
