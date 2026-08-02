"use client";

import { useCallback, useEffect, useState } from "react";
import { SearchBar } from "@/components/search-bar";
import { BookCover } from "@/components/books/book-cover";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Pagination } from "@/components/ui/pagination";
import { BOOK_PAGE_CATALOG } from "@/lib/books";
import { fetchBooksPage } from "@/lib/client-books";
import { formatBookCredit } from "@/lib/spiritist";
import { cn } from "@/lib/utils";

export type PickerBook = {
  id: string;
  title: string;
  subtitle: string | null;
  author: string;
  medium: string | null;
  year: number | null;
  edition: string | null;
  collection: string | null;
  coverImageUrl: string | null;
  availableCopies?: number;
};

type BookPickerProps = {
  selectedId?: string;
  onSelect: (book: PickerBook) => void;
  emptyMessage?: string;
};

export function BookPicker({
  selectedId,
  onSelect,
  emptyMessage = "Nenhuma obra encontrada.",
}: BookPickerProps) {
  const [query, setQuery] = useState("");
  const [books, setBooks] = useState<PickerBook[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const pageSize = BOOK_PAGE_CATALOG;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const loadBooks = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    try {
      const result = await fetchBooksPage<PickerBook>(params, { page, pageSize });
      setBooks(result.items);
      setTotal(result.total);
    } catch {
      setBooks([]);
      setTotal(0);
    }
    setLoading(false);
  }, [query, page, pageSize]);

  useEffect(() => {
    const timeout = setTimeout(loadBooks, 300);
    return () => clearTimeout(timeout);
  }, [loadBooks]);

  return (
    <div className="space-y-4">
      <SearchBar
        placeholder="Buscar por nome da obra, autor/espírito ou médium..."
        onSearch={(value) => {
          setQuery(value);
          setPage(1);
        }}
      />

      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      ) : books.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">{emptyMessage}</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {books.map((book) => (
            <li key={book.id}>
              <button
                type="button"
                onClick={() => onSelect(book)}
                className={cn(
                  "flex w-full gap-3 rounded-lg border p-3 text-left transition",
                  "border-slate-200 hover:border-brand-300 hover:bg-brand-50/40",
                  selectedId === book.id && "border-brand-400 ring-1 ring-brand-300",
                )}
              >
                <BookCover
                  title={book.title}
                  coverImageUrl={book.coverImageUrl}
                  className="h-20 w-14 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 font-medium text-slate-900">{book.title}</p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    {formatBookCredit(book.author, book.medium)}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-500">
                    {book.edition && <span>Ed.: {book.edition}</span>}
                    {book.year && <span>Ano: {book.year}</span>}
                    {book.collection && <span>{book.collection}</span>}
                  </div>
                  {(book.edition || book.year) && (
                    <Badge variant="secondary" className="mt-2">
                      {[book.edition, book.year].filter(Boolean).join(" · ")}
                    </Badge>
                  )}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}

      <Pagination
        page={page}
        totalPages={totalPages}
        totalItems={total}
        pageSize={pageSize}
        onPageChange={setPage}
      />
    </div>
  );
}
