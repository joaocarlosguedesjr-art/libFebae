"use client";

import Link from "next/link";
import { BookForm } from "@/components/books/book-form";

export default function NovoLivroPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-2xl font-bold text-slate-900">Nova obra</h1>
      <p className="text-sm text-slate-500">
        Apenas título e autor são obrigatórios. Os demais campos seguem o padrão de fichas de
        bibliotecas espíritas. Para cadastrar outra edição de uma obra já existente, use{" "}
        <Link href="/acervo/nova-versao" className="font-medium text-brand-700 hover:underline">
          Nova versão
        </Link>
        .
      </p>

      <BookForm mode="create" />
    </div>
  );
}
