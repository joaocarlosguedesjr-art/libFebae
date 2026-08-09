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

type CadastroMode = "nova-obra" | "novo-exemplar";

function ModeSelector({
  mode,
  onChange,
}: {
  mode: CadastroMode;
  onChange: (mode: CadastroMode) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-1">
      {(
        [
          { id: "nova-obra" as const, label: "NOVA OBRA" },
          { id: "novo-exemplar" as const, label: "NOVO EXEMPLAR" },
        ] as const
      ).map((option) => {
        const active = mode === option.id;
        return (
          <button
            key={option.id}
            type="button"
            onClick={() => onChange(option.id)}
            className={cn(
              "rounded-lg px-3 py-2.5 text-sm font-semibold tracking-wide transition",
              active
                ? "bg-white text-brand-900 shadow-sm ring-1 ring-brand-200"
                : "text-slate-600 hover:text-slate-900",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function NovoLivroContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const fromId = searchParams.get("from")?.trim() ?? "";
  const modeParam = searchParams.get("mode")?.trim() ?? "";

  const [mode, setMode] = useState<CadastroMode>(
    fromId || modeParam === "exemplar" ? "novo-exemplar" : "nova-obra",
  );
  const [loadingSource, setLoadingSource] = useState(Boolean(fromId));
  const [sourceBook, setSourceBook] = useState<SourceBookForVersion | null>(null);
  const [initialValues, setInitialValues] = useState<BookFormValues | null>(null);

  useEffect(() => {
    if (!fromId) return;

    let cancelled = false;
    async function loadSource() {
      setMode("novo-exemplar");
      setLoadingSource(true);
      const res = await fetch(`/api/books/${fromId}`);
      if (!res.ok) {
        if (!cancelled) {
          toast.error("Não foi possível carregar a obra selecionada");
          setLoadingSource(false);
          setSourceBook(null);
          setInitialValues(null);
        }
        return;
      }

      const book = (await res.json()) as SourceBookForVersion;
      if (cancelled) return;
      setSourceBook(book);
      setInitialValues(buildNewVersionDefaults(book));
      setLoadingSource(false);
    }

    void loadSource();
    return () => {
      cancelled = true;
    };
  }, [fromId]);

  function switchMode(next: CadastroMode) {
    setMode(next);
    if (next === "nova-obra") {
      setSourceBook(null);
      setInitialValues(null);
      setLoadingSource(false);
      if (fromId || modeParam) {
        router.replace("/acervo/novo");
      }
    }
  }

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
    setLoadingSource(false);
  }

  function clearSource() {
    setSourceBook(null);
    setInitialValues(null);
    if (fromId) {
      router.replace("/acervo/novo?mode=exemplar");
    }
  }

  const sourceLabel = sourceBook
    ? `${sourceBook.title} — ${formatBookCredit(sourceBook.author, sourceBook.medium)}`
    : undefined;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Cadastrar no acervo</h1>
        <p className="mt-1 text-sm text-slate-500">
          {mode === "nova-obra"
            ? "Cadastre uma obra inédita. Apenas título e autor são obrigatórios."
            : "Selecione uma obra já cadastrada e registre uma nova edição/versão (nova ficha). O ISBN da obra original não é reaproveitado."}
        </p>
      </div>

      <ModeSelector mode={mode} onChange={switchMode} />

      {mode === "nova-obra" ? (
        <BookForm mode="create" />
      ) : loadingSource ? (
        <div className="space-y-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      ) : sourceBook && initialValues ? (
        <div className="space-y-4">
          <Button type="button" variant="ghost" size="sm" onClick={clearSource}>
            <ChevronLeft className="h-4 w-4" />
            Trocar obra
          </Button>
          <BookForm
            key={sourceBook.id}
            mode="new-version"
            initialValues={initialValues}
            sourceBookLabel={sourceLabel}
            submitLabel="Salvar nova versão"
            onCancel={clearSource}
          />
        </div>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Selecionar obra existente</CardTitle>
          </CardHeader>
          <CardContent>
            <BookPicker onSelect={handleSelect} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export default function NovoLivroPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-3xl space-y-4">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      }
    >
      <NovoLivroContent />
    </Suspense>
  );
}
