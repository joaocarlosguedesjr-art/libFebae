"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Download, Printer, RefreshCw, Table2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/responsive/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useSession } from "next-auth/react";
import { isAdmin } from "@/lib/roles";

type OrganizationRow = {
  bookId: string;
  copyId: string;
  workNumber: number | null;
  catalogNumber: string | null;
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
  collection: string | null;
  edition: string | null;
  year: number | null;
  copyStatus: string;
};

type AuthorBlockSummary = {
  authorLabel: string;
  authorGroup: string | null;
  works: number;
  firstWorkNumber: number | null;
  lastWorkNumber: number | null;
  reservedUntil: number | null;
  freeSlots: number;
};

type SectionBlockSummary = {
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
  settings: {
    shelfScaleRenumberingEnabled: boolean;
    authorNumberingGap: number;
  };
  sections: SectionBlockSummary[];
  authorBlocks: AuthorBlockSummary[];
};

export default function OrganizacaoAcervoPage() {
  const { data: session } = useSession();
  const admin = isAdmin(session?.user?.role);

  const [data, setData] = useState<OrganizationResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [applying, setApplying] = useState(false);
  const [query, setQuery] = useState("");
  const [scaleEnabled, setScaleEnabled] = useState(false);
  const [gap, setGap] = useState(10);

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
    setScaleEnabled(json.settings.shelfScaleRenumberingEnabled);
    setGap(json.settings.authorNumberingGap);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredRows = (() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    if (!q) return data.rows;
    return data.rows.filter((row) => {
      const haystack = [
        row.workNumber,
        row.copyCode,
        row.title,
        row.author,
        row.medium,
        row.authorGroup,
        row.sectionCode,
        row.sectionLabel,
        row.legacyNumber,
        row.shelfOrder,
      ]
        .filter((v) => v != null)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  })();

  async function saveSettings() {
    if (!admin) return;
    setSaving(true);
    const res = await fetch("/api/shelf-organization", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        shelfScaleRenumberingEnabled: scaleEnabled,
        authorNumberingGap: gap,
      }),
    });
    setSaving(false);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      toast.error((err as { error?: string }).error ?? "Erro ao salvar configurações");
      return;
    }
    toast.success("Configurações de numeração salvas");
    void load();
  }

  async function applyGapSpacing() {
    if (!admin) return;
    if (!scaleEnabled) {
      toast.error("Ative a renumeração em escala para aplicar o espaçamento entre autores");
      return;
    }
    if (
      !confirm(
        `Isso vai renumerar as obras deixando ${gap} números livres entre autores. Continuar?`,
      )
    ) {
      return;
    }

    setApplying(true);
    const res = await fetch("/api/shelf-organization", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "apply", gap }),
    });
    setApplying(false);

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      toast.error((err as { error?: string }).error ?? "Falha ao aplicar espaçamento");
      return;
    }

    const result = await res.json();
    toast.success(
      `Espaçamento aplicado: ${result.updatedBooks} obras (faixa ${result.range.from}–${result.range.to})`,
    );
    void load();
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Organização do acervo"
        description={
          data
            ? `${data.totalWorks} obras · ${data.totalRows} linhas (modelo template-organizacao-acervo)`
            : "Tabela de numeração de prateleira / obras"
        }
        action={
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
              <RefreshCw className="h-4 w-4" />
              Atualizar
            </Button>
            <Link href="/acervo/organizacao/impressao">
              <Button type="button" variant="outline" size="sm" className="w-full sm:w-auto">
                <Printer className="h-4 w-4" />
                Imprimir seções
              </Button>
            </Link>
            <Button
              type="button"
              size="sm"
              className="w-full sm:w-auto"
              onClick={() => {
                window.location.assign("/api/shelf-organization?format=csv");
              }}
            >
              <Download className="h-4 w-4" />
              Exportar CSV
            </Button>
          </div>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Table2 className="h-4 w-4 text-brand-700" />
            Controles de numeração
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-slate-600">
            Com a renumeração em escala <strong>desligada</strong>, novos cadastros usam as
            lacunas reservadas entre autores (padrão: {gap} unidades) sem deslocar a numeração
            existente. Ligue a escala apenas para reorganizar em lote.
          </p>

          <div className="grid gap-4 md:grid-cols-2">
            <Checkbox
              id="scale-renumber"
              checked={scaleEnabled}
              disabled={!admin || saving}
              onChange={(e) => setScaleEnabled(e.target.checked)}
              label="Permitir modificar a numeração em escala (renumerar obras seguintes)"
            />
            <div className="space-y-2">
              <Label htmlFor="author-gap">Unidades reservadas entre autores</Label>
              <Input
                id="author-gap"
                type="number"
                min={0}
                max={100}
                value={gap}
                disabled={!admin || saving}
                onChange={(e) => setGap(Number(e.target.value) || 0)}
              />
            </div>
          </div>

          {admin ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={() => void saveSettings()} disabled={saving}>
                {saving ? "Salvando..." : "Salvar controles"}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={applying || !scaleEnabled}
                onClick={() => void applyGapSpacing()}
              >
                {applying
                  ? "Aplicando (pode levar alguns minutos)..."
                  : `Aplicar espaçamento de ${gap} entre autores`}
              </Button>
              <Link href="/acervo/novo">
                <Button type="button" variant="ghost">
                  Cadastrar nova obra
                </Button>
              </Link>
            </div>
          ) : (
            <p className="text-sm text-slate-500">
              Somente administradores alteram os controles. Bibliotecários consultam a tabela.
            </p>
          )}
        </CardContent>
      </Card>

      {loading || !data ? (
        <div className="space-y-2">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : (
        <>
          <Card>
            <CardHeader className="gap-3 sm:flex-row sm:items-center sm:justify-between">
              <CardTitle className="text-base">
                Seções de prateleira ({data.sections?.length ?? 0})
              </CardTitle>
              <Link href="/acervo/organizacao/impressao">
                <Button type="button" variant="outline" size="sm">
                  <Printer className="h-4 w-4" />
                  Imprimir títulos e números
                </Button>
              </Link>
            </CardHeader>
            <CardContent>
              <div className="overflow-auto rounded-lg border border-slate-200">
                <table className="min-w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-2 font-medium">Código</th>
                      <th className="px-3 py-2 font-medium">Título da seção</th>
                      <th className="px-3 py-2 font-medium">Faixa de obras</th>
                      <th className="px-3 py-2 font-medium">Obras</th>
                      <th className="px-3 py-2 font-medium">Exemplares</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data.sections ?? []).map((section) => (
                      <tr key={section.code} className="border-t border-slate-100">
                        <td className="px-3 py-2 font-mono font-semibold">{section.code}</td>
                        <td className="px-3 py-2 font-medium text-slate-900">{section.label}</td>
                        <td className="px-3 py-2 font-mono">
                          {section.firstWorkNumber ?? "—"}–{section.lastWorkNumber ?? "—"}
                        </td>
                        <td className="px-3 py-2">{section.works}</td>
                        <td className="px-3 py-2">{section.copies}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Reservas por autor ({data.authorBlocks.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="max-h-48 overflow-auto rounded-lg border border-slate-200">
                <table className="min-w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-2 font-medium">Autor / grupo</th>
                      <th className="px-3 py-2 font-medium">Obras</th>
                      <th className="px-3 py-2 font-medium">Faixa</th>
                      <th className="px-3 py-2 font-medium">Reservado até</th>
                      <th className="px-3 py-2 font-medium">Lacunas livres</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.authorBlocks.map((block) => (
                      <tr key={block.authorLabel} className="border-t border-slate-100">
                        <td className="px-3 py-2">{block.authorLabel}</td>
                        <td className="px-3 py-2">{block.works}</td>
                        <td className="px-3 py-2 font-mono">
                          {block.firstWorkNumber ?? "—"}–{block.lastWorkNumber ?? "—"}
                        </td>
                        <td className="px-3 py-2 font-mono">{block.reservedUntil ?? "—"}</td>
                        <td className="px-3 py-2">{block.freeSlots}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="gap-3 sm:flex-row sm:items-center sm:justify-between">
              <CardTitle className="text-base">Tabela de organização</CardTitle>
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filtrar por seção, nº, título, autor..."
                className="max-w-sm"
              />
            </CardHeader>
            <CardContent>
              <div className="overflow-auto rounded-lg border border-slate-200">
                <table className="min-w-[1080px] w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-2 font-medium">Seção</th>
                      <th className="px-3 py-2 font-medium">Nº obra</th>
                      <th className="px-3 py-2 font-medium">Nº exemplar</th>
                      <th className="px-3 py-2 font-medium">Nº legado</th>
                      <th className="px-3 py-2 font-medium">Ordem estante</th>
                      <th className="px-3 py-2 font-medium">Grupo autor</th>
                      <th className="px-3 py-2 font-medium">Título</th>
                      <th className="px-3 py-2 font-medium">Autor</th>
                      <th className="px-3 py-2 font-medium">Médium</th>
                      <th className="px-3 py-2 font-medium">Edição</th>
                      <th className="px-3 py-2 font-medium">Ano</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRows.map((row) => (
                      <tr
                        key={`${row.bookId}-${row.copyId || "book"}`}
                        className="border-t border-slate-100 hover:bg-brand-50/40"
                      >
                        <td className="px-3 py-2">
                          <span className="font-mono font-semibold">{row.sectionCode}</span>
                          <span className="ml-1 text-slate-500">{row.sectionLabel}</span>
                        </td>
                        <td className="px-3 py-2 font-mono">
                          <Link
                            href={`/acervo/${row.bookId}`}
                            className="text-brand-800 hover:underline"
                          >
                            {row.workNumber ?? "—"}
                          </Link>
                        </td>
                        <td className="px-3 py-2 font-mono">{row.copyCode || "—"}</td>
                        <td className="px-3 py-2 font-mono">{row.legacyNumber ?? "—"}</td>
                        <td className="px-3 py-2 font-mono">{row.shelfOrder ?? "—"}</td>
                        <td className="px-3 py-2">{row.authorGroup ?? "—"}</td>
                        <td className="px-3 py-2 font-medium text-slate-900">{row.title}</td>
                        <td className="px-3 py-2">{row.author}</td>
                        <td className="px-3 py-2">{row.medium ?? "—"}</td>
                        <td className="px-3 py-2">{row.edition ?? "—"}</td>
                        <td className="px-3 py-2">{row.year ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-xs text-slate-500">
                Exibindo {filteredRows.length} de {data.totalRows} linhas.
              </p>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
