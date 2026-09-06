"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

type OrganizationRow = {
  bookId: string;
  copyId: string;
  workNumber: number | null;
  copyCode: string;
  copyIndex: number | null;
  legacyNumber: number | null;
  shelfOrder: number | null;
  authorGroup: string | null;
  sectionCode: string;
  sectionLabel: string;
  title: string;
  author: string;
  medium: string | null;
};

type SectionBlock = {
  code: string;
  label: string;
  works: number;
  copies: number;
  firstWorkNumber: number | null;
  lastWorkNumber: number | null;
  authorLabels: string[];
};

type OrganizationResponse = {
  rows: OrganizationRow[];
  totalRows: number;
  totalWorks: number;
  sections: SectionBlock[];
};

function exemplarLabel(row: OrganizationRow): string {
  if (row.copyIndex != null && row.workNumber != null) {
    return `${row.workNumber}.${row.copyIndex}`;
  }
  return row.copyCode || (row.workNumber != null ? String(row.workNumber) : "—");
}

export default function ImpressaoOrganizacaoPage() {
  const [data, setData] = useState<OrganizationResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/shelf-organization");
    if (!res.ok) {
      setLoading(false);
      toast.error("Não foi possível carregar a organização do acervo");
      return;
    }
    const json = (await res.json()) as OrganizationResponse;
    setData(json);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const grouped = useMemo(() => {
    if (!data) return [];
    const map = new Map<string, OrganizationRow[]>();
    for (const row of data.rows) {
      const list = map.get(row.sectionCode) ?? [];
      list.push(row);
      map.set(row.sectionCode, list);
    }
    return (data.sections ?? []).map((section) => ({
      ...section,
      rows: map.get(section.code) ?? [],
    }));
  }, [data]);

  const printedAt = useMemo(
    () =>
      new Date().toLocaleString("pt-BR", {
        dateStyle: "short",
        timeStyle: "short",
      }),
    [],
  );

  return (
    <div className="space-y-6 print:space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <Link
            href="/acervo/organizacao"
            className="mb-2 inline-flex items-center gap-1 text-sm text-brand-800 hover:underline"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar à organização
          </Link>
          <h1 className="text-xl font-semibold text-slate-900">
            Impressão — números e seções de prateleira
          </h1>
          <p className="text-sm text-slate-600">
            Títulos de seção para etiquetar as prateleiras e tabela de numeração por seção.
          </p>
        </div>
        <Button
          type="button"
          onClick={() => window.print()}
          disabled={loading || !data}
        >
          <Printer className="h-4 w-4" />
          Imprimir
        </Button>
      </div>

      {loading || !data ? (
        <div className="space-y-2 print:hidden">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : (
        <>
          <header className="border-b border-slate-300 pb-3">
            <p className="text-xs uppercase tracking-wide text-slate-500">
              Biblioteca FEABE · Organização do acervo
            </p>
            <h2 className="text-2xl font-semibold text-slate-900">
              Números de prateleira por seção
            </h2>
            <p className="text-sm text-slate-600">
              {data.totalWorks} obras · {data.totalRows} exemplares · impresso em {printedAt}
            </p>
          </header>

          <section className="break-inside-avoid">
            <h3 className="mb-3 text-base font-semibold text-slate-900">
              Títulos de seção para as prateleiras
            </h3>
            <div className="grid gap-3 sm:grid-cols-2 print:grid-cols-2">
              {grouped.map((section) => (
                <article
                  key={`label-${section.code}`}
                  className="border-2 border-slate-800 bg-white px-4 py-3"
                >
                  <p className="font-mono text-sm font-bold tracking-wide text-slate-900">
                    {section.code}
                  </p>
                  <p className="text-lg font-semibold leading-tight text-slate-900">
                    {section.label}
                  </p>
                  <p className="mt-2 font-mono text-sm text-slate-700">
                    Obras{" "}
                    {section.firstWorkNumber != null && section.lastWorkNumber != null
                      ? `${section.firstWorkNumber}–${section.lastWorkNumber}`
                      : "—"}
                    {" · "}
                    {section.works} obras · {section.copies} exemplares
                  </p>
                </article>
              ))}
            </div>
          </section>

          {grouped.map((section, index) => (
            <section
              key={section.code}
              className={index === 0 ? undefined : "break-before-page print:pt-2"}
            >
              <div className="mb-3 border-b-2 border-slate-900 pb-2">
                <p className="font-mono text-sm font-bold text-slate-900">
                  Seção {section.code}
                </p>
                <h3 className="text-xl font-semibold text-slate-900">{section.label}</h3>
                <p className="text-sm text-slate-600">
                  Faixa{" "}
                  {section.firstWorkNumber != null && section.lastWorkNumber != null
                    ? `${section.firstWorkNumber}–${section.lastWorkNumber}`
                    : "—"}
                  {" · "}
                  {section.works} obras · {section.copies} exemplares
                </p>
              </div>

              <table className="w-full border-collapse text-left text-[11px] leading-snug">
                <thead>
                  <tr className="border-b border-slate-400 text-slate-700">
                    <th className="py-1.5 pr-2 font-semibold">Nº obra</th>
                    <th className="py-1.5 pr-2 font-semibold">Nº exemplar</th>
                    <th className="py-1.5 pr-2 font-semibold">Ordem</th>
                    <th className="py-1.5 pr-2 font-semibold">Título</th>
                    <th className="py-1.5 pr-2 font-semibold">Autor / grupo</th>
                    <th className="py-1.5 font-semibold">Médium</th>
                  </tr>
                </thead>
                <tbody>
                  {section.rows.map((row) => (
                    <tr
                      key={`${row.bookId}-${row.copyId || "book"}`}
                      className="border-b border-slate-200"
                    >
                      <td className="py-1 pr-2 font-mono">{row.workNumber ?? "—"}</td>
                      <td className="py-1 pr-2 font-mono">{exemplarLabel(row)}</td>
                      <td className="py-1 pr-2 font-mono">{row.shelfOrder ?? "—"}</td>
                      <td className="py-1 pr-2">{row.title}</td>
                      <td className="py-1 pr-2">
                        {row.authorGroup?.trim() || row.author}
                      </td>
                      <td className="py-1">{row.medium ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))}
        </>
      )}

      <style
        dangerouslySetInnerHTML={{
          __html: `
        @media print {
          @page { size: A4; margin: 12mm; }
          body { background: white !important; color: black !important; }
          .break-before-page { break-before: page; page-break-before: always; }
          .break-inside-avoid { break-inside: avoid; page-break-inside: avoid; }
        }
      `,
        }}
      />
    </div>
  );
}
