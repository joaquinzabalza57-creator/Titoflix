"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { ContentCard, ContentCardSkeleton } from "@/components/ContentCard";
import { apiRequest } from "@/lib/api";
import type { Contenido, PaginatedResponse } from "@/lib/types";

const PAGE_SIZE = 24;

export default function PeliculasPage() {
  const [peliculas, setPeliculas] = useState<Contenido[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const fetchPage = useCallback(async (targetPage: number, append: boolean) => {
    if (targetPage === 1) setLoading(true);
    else setLoadingMore(true);
    try {
      const response = await apiRequest<PaginatedResponse<Contenido>>(
        `/contenidos?tipo=pelicula&page=${targetPage}&page_size=${PAGE_SIZE}`
      );
      setTotalPages(response.total_pages);
      setPeliculas((current) => {
        if (!append) return response.items;
        const seen = new Set(current.map((c) => c.id));
        return [...current, ...response.items.filter((c) => !seen.has(c.id))];
      });
    } catch (error) {
      console.error("Error fetching peliculas:", error);
      if (!append) setPeliculas([]);
    } finally {
      if (targetPage === 1) setLoading(false);
      else setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    fetchPage(1, false);
  }, [fetchPage]);

  const handleLoadMore = () => {
    const nextPage = page + 1;
    setPage(nextPage);
    fetchPage(nextPage, true);
  };

  return (
    <div className="pt-24 pb-12 px-4 md:px-8 lg:px-16">
      <h1 className="text-3xl font-bold text-foreground mb-6">Peliculas</h1>

      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
          {Array.from({ length: PAGE_SIZE }).map((_, i) => (
            <ContentCardSkeleton key={i} />
          ))}
        </div>
      ) : peliculas.length === 0 ? (
        <p className="text-sm text-muted-foreground py-12 text-center">
          No hay peliculas disponibles en este momento. Intentar mas tarde.
        </p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground mb-4">
            {peliculas.length} titulo{peliculas.length !== 1 ? "s" : ""}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
            {peliculas.map((contenido) => (
              <Link key={contenido.id} href={`/contenido/${contenido.id}`} className="block">
                <ContentCard content={contenido} />
              </Link>
            ))}
          </div>
          {page < totalPages && (
            <div className="mt-8 flex justify-center">
              <button
                type="button"
                onClick={handleLoadMore}
                disabled={loadingMore}
                className="rounded-md bg-secondary px-6 py-2 text-sm font-semibold text-secondary-foreground transition-colors hover:bg-secondary/80 disabled:opacity-50"
              >
                {loadingMore ? "Cargando..." : "Cargar mas"}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}