"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { UserPlus, X } from "lucide-react";
import { apiPost } from "@/lib/api-client";
import { formatCpfInput, isValidCpf, stripCpf } from "@/lib/cpf";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export type QuickReaderCreated = {
  id: string;
  name: string;
  email: string;
  cpf: string | null;
  role: string;
};

type QuickReaderFormProps = {
  onCreated: (reader: QuickReaderCreated) => void;
  onCancel: () => void;
};

export function QuickReaderForm({ onCreated, onCancel }: QuickReaderFormProps) {
  const [submitting, setSubmitting] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [cpf, setCpf] = useState("");
  const [cpfError, setCpfError] = useState<string | null>(null);
  const [dataSubjectInformed, setDataSubjectInformed] = useState(false);
  const [consentConfirmed, setConsentConfirmed] = useState(false);

  function handleCpfChange(value: string) {
    setCpf(formatCpfInput(value));
    if (cpfError) setCpfError(null);
  }

  function validateCpfField(): boolean {
    const digits = stripCpf(cpf);
    if (!digits) {
      setCpfError(null);
      return true;
    }
    if (digits.length < 11) {
      setCpfError("CPF deve ter 11 dígitos");
      return false;
    }
    if (!isValidCpf(digits)) {
      setCpfError("CPF inválido");
      return false;
    }
    setCpfError(null);
    return true;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!dataSubjectInformed || !consentConfirmed) {
      toast.error("Confirme as declarações de consentimento LGPD.");
      return;
    }

    if (!validateCpfField()) return;

    setSubmitting(true);
    const { data, error } = await apiPost<QuickReaderCreated & { message?: string }>(
      "/api/users/quick-reader",
      {
        name: name.trim(),
        email: email.trim(),
        cpf: stripCpf(cpf) || "",
        dataSubjectInformed: true,
        consentConfirmed: true,
      },
    );
    setSubmitting(false);

    if (error || !data) {
      toast.error(error ?? "Não foi possível cadastrar o leitor");
      return;
    }

    toast.success(data.message ?? "Leitor cadastrado. E-mail enviado para definir a senha.");
    onCreated({
      id: data.id,
      name: data.name,
      email: data.email,
      cpf: data.cpf,
      role: data.role,
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-4 rounded-lg border border-brand-200 bg-brand-50/40 p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 font-semibold text-slate-900">
            <UserPlus className="h-4 w-4 text-brand-700" />
            Cadastrar leitor no balcão
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            Cadastro imediato, sem verificação prévia. Ao final, enviamos um e-mail para o
            leitor definir a senha de acesso.
          </p>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel} aria-label="Fechar">
          <X className="h-4 w-4" />
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="quick-reader-name">Nome completo *</Label>
          <Input
            id="quick-reader-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            autoComplete="name"
            placeholder="Nome do leitor"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="quick-reader-email">E-mail *</Label>
          <Input
            id="quick-reader-email"
            type="email"
            inputMode="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
            placeholder="leitor@email.com"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="quick-reader-cpf">CPF (opcional)</Label>
          <Input
            id="quick-reader-cpf"
            value={cpf}
            onChange={(e) => handleCpfChange(e.target.value)}
            onBlur={validateCpfField}
            inputMode="numeric"
            placeholder="000.000.000-00"
          />
          {cpfError && <p className="text-sm text-red-600">{cpfError}</p>}
        </div>
      </div>

      <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-3">
        <Checkbox
          id="quick-reader-informed"
          checked={dataSubjectInformed}
          onChange={(e) => setDataSubjectInformed(e.target.checked)}
          label="O titular foi informado sobre o tratamento dos dados pessoais."
        />
        <Checkbox
          id="quick-reader-consent"
          checked={consentConfirmed}
          onChange={(e) => setConsentConfirmed(e.target.checked)}
          label={
            <>
              Consentimento registrado conforme a{" "}
              <Link href="/privacidade" className="underline hover:text-brand-800" target="_blank">
                Política de Privacidade
              </Link>
              .
            </>
          }
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={submitting}>
          {submitting ? "Cadastrando..." : "Cadastrar e continuar"}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel} disabled={submitting}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
