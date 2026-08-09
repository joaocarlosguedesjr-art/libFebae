"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import { CopyPlus, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CopyStatusBadge } from "@/components/status-badges";
import { CopyStatus, SpiritWorkType } from "@/generated/prisma";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { formatBookCredit, formatWorkType } from "@/lib/spiritist";
import { isAdmin, isStaff } from "@/lib/roles";
import { handleStaffMutationResponse } from "@/lib/staff-mutation";

type Copy = {
  id: string;
  code: string;
  legacyNumber: number | null;
  shelfOrder: number | null;
  status: CopyStatus;
};

type Book = {
  id: string;
  workNumber: number | null;
  catalogNumber: string | null;
  authorGroup: string | null;
  title: string;
  subtitle: string | null;
  author: string;
  medium: string | null;
  workType: SpiritWorkType | null;
  isbn: string | null;
  publisher: string | null;
  year: number | null;
  edition: string | null;
  collection: string | null;
  pages: number | null;
  language: string | null;
  synopsis: string | null;
  notes: string | null;
  copies: Copy[];
  categories: { id: string; name: string }[];
};

function InfoRow({ label, value }: { label: string; value?: string | number | null }) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <p>
      <span className="font-medium text-slate-700">{label}:</span> {value}
    </p>
  );
}

export default function LivroDetalhePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data: session } = useSession();
  const [book, setBook] = useState<Book | null>(null);
  const [loading, setLoading] = useState(true);
  const [newCode, setNewCode] = useState("");
  const [adding, setAdding] = useState(false);
  const [groupInput, setGroupInput] = useState("");
  const [savingGroup, setSavingGroup] = useState(false);
  const [workNumberInput, setWorkNumberInput] = useState("");
  const [savingNumber, setSavingNumber] = useState(false);
  const isStaffUser = isStaff(session?.user?.role);
  const isAdminUser = isAdmin(session?.user?.role);
  const availableCopies = book?.copies.filter((c) => c.status === "AVAILABLE").length ?? 0;

  async function loadBook() {
    const res = await fetch(`/api/books/${id}`);
    if (res.ok) {
      const data = (await res.json()) as Book;
      setBook(data);
      setGroupInput(data.authorGroup ?? "");
      setWorkNumberInput(data.workNumber != null ? String(data.workNumber) : "");
    }
    setLoading(false);
  }

  useEffect(() => {
    loadBook();
  }, [id]);

  async function addCopy() {
    if (!newCode.trim()) return;
    setAdding(true);
    const res = await fetch("/api/copies", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bookId: id, code: newCode.trim() }),
    });
    setAdding(false);
    const result = await handleStaffMutationResponse(res, "Exemplar adicionado!");
    if (!result.ok) return;
    if (!result.pending) {
      setNewCode("");
      loadBook();
    }
  }

  async function deleteBook() {
    if (!confirm("Excluir esta obra e todos os exemplares?")) return;
    const res = await fetch(`/api/books/${id}`, { method: "DELETE" });
    const result = await handleStaffMutationResponse(res, "Obra excluída");
    if (!result.ok) return;
    if (!result.pending) router.push("/acervo");
  }


  async function saveWorkNumber(nextNumber: number | null) {
    setSavingNumber(true);
    const res = await fetch(`/api/books/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workNumber: nextNumber }),
    });
    setSavingNumber(false);

    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as {
        error?: string;
        occupiedBy?: { id: string; title: string };
      };
      if (err.occupiedBy) {
        toast.error(err.error ?? "Número já ocupado", {
          action: {
            label: "Abrir obra",
            onClick: () => router.push(`/acervo/${err.occupiedBy!.id}`),
          },
        });
      } else {
        toast.error(err.error ?? "Não foi possível atualizar o número");
      }
      return;
    }

    const updated = (await res.json()) as Book;
    setBook(updated);
    setWorkNumberInput(updated.workNumber != null ? String(updated.workNumber) : "");
    toast.success(
      updated.workNumber != null
        ? `Número ${updated.workNumber} atribuído à obra`
        : "Número liberado. Agora ele pode ser atribuído a outra obra.",
    );
  }

  async function saveAuthorGroup(nextGroup: string | null) {
    setSavingGroup(true);
    const res = await fetch(`/api/books/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ authorGroup: nextGroup }),
    });
    setSavingGroup(false);

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      toast.error((err as { error?: string }).error ?? "Não foi possível atualizar o grupo");
      return;
    }

    const updated = (await res.json()) as Book;
    setBook(updated);
    setGroupInput(updated.authorGroup ?? "");
    toast.success(
      updated.authorGroup
        ? "Grupo de autor atualizado"
        : "Obra removida do grupo",
    );
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (!book) {
    return <p className="text-slate-500">Obra não encontrada.</p>;
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{book.title}</h1>
          {book.subtitle && <p className="text-slate-600">{book.subtitle}</p>}
          <p className="mt-1 text-slate-600">{formatBookCredit(book.author, book.medium)}</p>
          {book.workType && (
            <Badge variant="secondary" className="mt-2">
              {formatWorkType(book.workType)}
            </Badge>
          )}
        </div>
        {isStaffUser && (
          <div className="flex shrink-0 flex-col gap-2">
            {availableCopies > 0 && (
              <Link href={`/emprestimos/novo?bookId=${book.id}`}>
                <Button size="sm">
                  <Plus className="h-4 w-4" />
                  Emprestar
                </Button>
              </Link>
            )}
            <Link href={`/acervo/novo?from=${book.id}`}>
              <Button size="sm" variant="outline" className="w-full">
                <CopyPlus className="h-4 w-4" />
                Nova versão
              </Button>
            </Link>
            <Button variant="destructive" size="sm" onClick={deleteBook}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Ficha catalográfica</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {book.categories.length > 0 && (
            <div className="flex flex-wrap gap-2 pb-2">
              {book.categories.map((c) => (
                <Badge key={c.id} variant="secondary">
                  {c.name}
                </Badge>
              ))}
            </div>
          )}
          {!isAdminUser && (
            <InfoRow label="Nº da obra" value={book.workNumber ?? book.catalogNumber} />
          )}
          {!isAdminUser && (
            <InfoRow label="Grupo autor / espírito" value={book.authorGroup} />
          )}
          <InfoRow label="Coleção / Série" value={book.collection} />
          <InfoRow label="Editora" value={book.publisher} />
          <InfoRow label="Ano" value={book.year} />
          <InfoRow label="Edição" value={book.edition} />
          <InfoRow label="Páginas" value={book.pages} />
          <InfoRow label="Idioma" value={book.language} />
          <InfoRow label="ISBN" value={book.isbn} />
          {book.synopsis && (
            <div className="pt-2">
              <p className="font-medium text-slate-700">Sinopse</p>
              <p className="text-slate-600">{book.synopsis}</p>
            </div>
          )}
          {book.notes && isStaffUser && (
            <div className="pt-2">
              <p className="font-medium text-slate-700">Observações</p>
              <p className="text-slate-600">{book.notes}</p>
            </div>
          )}
        </CardContent>
      </Card>


      {isAdminUser && (
        <Card>
          <CardHeader>
            <CardTitle>Número da obra</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
              <strong>Importante:</strong> o sistema <strong>nunca sobrescreve</strong> um número
              já ocupado. Para passar um número de uma obra para outra: 1) libere o número na
              obra atual; 2) atribua o número livre na outra obra.
            </div>
            <p className="text-sm text-slate-600">
              Número atual:{" "}
              <strong className="font-mono">
                {book.workNumber != null ? book.workNumber : "sem número (livre)"}
              </strong>
            </p>
            <div className="space-y-2">
              <Label htmlFor="work-number-admin">Novo número</Label>
              <Input
                id="work-number-admin"
                type="number"
                min={1}
                inputMode="numeric"
                value={workNumberInput}
                disabled={savingNumber}
                onChange={(e) => setWorkNumberInput(e.target.value)}
                placeholder="Ex: 120"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                disabled={savingNumber || !workNumberInput.trim()}
                onClick={() => {
                  const n = parseInt(workNumberInput.trim(), 10);
                  if (!Number.isInteger(n) || n <= 0) {
                    toast.error("Informe um número inteiro positivo");
                    return;
                  }
                  if (book.workNumber === n) {
                    toast.message("A obra já possui este número");
                    return;
                  }
                  void saveWorkNumber(n);
                }}
              >
                {savingNumber ? "Salvando..." : "Atribuir número"}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={savingNumber || book.workNumber == null}
                onClick={() => {
                  if (
                    !confirm(
                      `Liberar o número ${book.workNumber} desta obra? Ele ficara disponível para outra obra.`,
                    )
                  ) {
                    return;
                  }
                  void saveWorkNumber(null);
                }}
              >
                Liberar número atual
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {isAdminUser && (
        <Card>
          <CardHeader>
            <CardTitle>Grupo autor / espírito</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-slate-600">
              O grupo define como a obra entra na numeração por autor na organização do
              acervo. Remover o grupo faz a obra ser tratada pelo autor individual.
            </p>
            {book.authorGroup ? (
              <p className="rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm text-brand-900">
                Grupo atual: <strong>{book.authorGroup}</strong>
              </p>
            ) : (
              <p className="text-sm text-slate-500">Esta obra não está em nenhum grupo.</p>
            )}
            <div className="space-y-2">
              <Label htmlFor="author-group">Novo grupo (opcional)</Label>
              <Input
                id="author-group"
                value={groupInput}
                disabled={savingGroup}
                onChange={(e) => setGroupInput(e.target.value)}
                placeholder="Ex: André Luiz · deixe vazio para remover"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                disabled={savingGroup}
                onClick={() => void saveAuthorGroup(groupInput.trim() || null)}
              >
                {savingGroup ? "Salvando..." : "Salvar grupo"}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={savingGroup || !book.authorGroup}
                onClick={() => {
                  if (
                    !confirm(
                      `Remover "${book.title}" do grupo "${book.authorGroup}"?`,
                    )
                  ) {
                    return;
                  }
                  void saveAuthorGroup(null);
                }}
              >
                Remover do grupo
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Exemplares ({book.copies.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {book.copies.length === 0 ? (
            <p className="text-sm text-slate-500">Nenhum exemplar cadastrado.</p>
          ) : (
            book.copies.map((copy) => (
              <div
                key={copy.id}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-4 py-3"
              >
                <div>
                  <span className="font-mono font-medium">{copy.code}</span>
                  {(copy.legacyNumber || copy.shelfOrder) && (
                    <p className="text-xs text-slate-500">
                      {copy.legacyNumber ? `Nº legado: ${copy.legacyNumber}` : null}
                      {copy.legacyNumber && copy.shelfOrder ? " · " : null}
                      {copy.shelfOrder ? `Ordem estante: ${copy.shelfOrder}` : null}
                    </p>
                  )}
                </div>
                <CopyStatusBadge status={copy.status} />
              </div>
            ))
          )}

          {isStaffUser && (
            <div className="flex gap-2 pt-2">
              <div className="flex-1 space-y-1">
                <Label htmlFor="code">Novo exemplar</Label>
                <Input
                  id="code"
                  placeholder="Ex: EX-001"
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                />
              </div>
              <Button className="mt-6" onClick={addCopy} disabled={adding}>
                <Plus className="h-4 w-4" />
                Adicionar
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
