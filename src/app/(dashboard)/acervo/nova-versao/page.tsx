"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { toast } from "sonner";
import { BookForm } from "@/components/books/book-form";
import { BookPicker, type PickerBook } from "@/components/books/book-picker";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  buildNewVersionDefaults,
  type BookFormValues,
  type SourceBookForVersion,
} from "@/lib/book-form";
import { formatBookCredit } from "@/lib/spiritist";
import { cn } from "@/lib/utils";

const STEPS = [
  { id: 1, label: "Selecionar obra" },
  { id: 2, label: "Nova versão" },
] as const;

function NovaVersaoWizard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const fromId = searchParams.get("from")?.trim() ?? "";

  const [step, setStep] = useState(fromId ? 2 : 1);
  const [loadingSource, setLoadingSource] = useState(Boolean(fromId));
  const [sourceBook, setSourceBook] = useState<SourceBookForVersion | null>(null);
  const [initialValues, setInitialValues] = useState<BookFormValues | null>(null);

  useEffect(() => {
    if (!fromId) return;

    let cancelled = false;
    async function loadSource() {
      setLoadingSource(true);
      const res = await fetch(`/api/books/${fromId}`);
      if (!res.ok) {
        if (!cancelled) {
          toast.error("Não foi possível carregar a obra selecionada");
          setLoadingSource(false);
          setStep(1);
        }
        return;
      }

      const book = (await res.json()) as SourceBookForVersion;
      if (cancelled) return;
      setSourceBook(book);
      setInitialValues(buildNewVersionDefaults(book));
      setStep(2);
      setLoadingSource(false);
    }

    void loadSource();
    return () => {
      cancelled = true;
    };
  }, [fromId]);

  async function handleSelect(book: PickerBook) {
    setLoadingSource(true);
    const res = await fetch(`/api/books/${book.id}`);
    if (!res.ok) {
      setLoadingSource(false);
      toast.error("Não foi possível carregar os dados da obra");
      return;
    }

    const full = (await res.json()) as SourceBookForVersion;
    setSourceBook(full);
    setInitialValues(buildNewVersionDefaults(full));
    setStep(2);
    setLoadingSource(false);
  }

  const sourceLabel = sourceBook
    ? `${sourceBook.title} — ${formatBookCredit(sourceBook.author, sourceBook.medium)}`
    : undefined;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Nova versão</h1>
        <p className="mt-1 text-sm text-slate-500">
          Selecione uma obra já cadastrada e registre uma nova edição/publicação no acervo.
        </p>
      </div>

      <div className="flex gap-2">
        {STEPS.map((s) => {
          const active = step === s.id;
          const done = step > s.id;
          return (
            <div
              key={s.id}
              className={cn(
                "flex flex-1 items-center justify-center rounded-lg border px-3 py-2 text-sm font-medium",
                active && "border-brand-300 bg-brand-50 text-brand-900",
                done && !active && "border-brand-100 bg-brand-50/50 text-brand-700",
                !active && !done && "border-slate-200 text-slate-500",
              )}
            >
              {s.label}
            </div>
          );
        })}
      </div>

      {step === 1 && (
        <Card>
          <CardHeader>
            <CardTitle>Selecionar obra existente</CardTitle>
          </CardHeader>
          <CardContent>
            {loadingSource ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-28 w-full" />
                ))}
              </div>
            ) : (
              <BookPicker onSelect={handleSelect} />
            )}
          </CardContent>
        </Card>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setStep(1);
                setSourceBook(null);
                setInitialValues(null);
                if (fromId) {
                  router.replace("/acervo/nova-versao");
                }
              }}
            >
              <ChevronLeft className="h-4 w-4" />
              Trocar obra
            </Button>
          </div>

          {loadingSource || !initialValues || !sourceBook ? (
            <div className="space-y-3">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-64 w-full" />
            </div>
          ) : (
            <BookForm
              key={sourceBook.id}
              mode="new-version"
              initialValues={initialValues}
              sourceBookLabel={sourceLabel}
              onCancel={() => setStep(1)}
            />
          )}
        </div>
      )}
    </div>
  );
}

export default function NovaVersaoPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-3xl space-y-3">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-64 w-full" />
        </div>
      }
    >
      <NovaVersaoWizard />
    </Suspense>
  );
}
