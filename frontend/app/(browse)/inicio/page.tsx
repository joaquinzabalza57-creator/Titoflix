"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { Hero } from "@/components/Hero";
import { HeroSkeleton } from "@/components/HeroSkeleton";
import { ContentRow } from "@/components/ContentRow";
import { ContinuarViendoRow } from "@/components/ContinuarViendoRow";
import { ContentCard, ContentCardSkeleton } from "@/components/ContentCard";
import { apiRequest, getSelectedProfile, getRecomendaciones, getTopContenidos } from "@/lib/api";
import type { Contenido, ContinuarViendoItem, PaginatedResponse } from "@/lib/types";

const PAGE_SIZE = 24;

const mockContenidos: Contenido[] = [
  {
    id: 1,
    titulo: "Pelicula de Ejemplo",
    descripcion: "Una emocionante pelicula llena de aventuras y momentos inolvidables.",
    tipo: "pelicula",
    anio: 2024,
    clasificacion: "PG-13",
    generos: [{ id: 1, nombre: "Accion" }, { id: 2, nombre: "Aventura" }],
  },
  {
    id: 2,
    titulo: "Serie Dramatica",
    descripcion: "Una serie que te mantendra al borde de tu asiento con cada episodio.",
    tipo: "serie",
    anio: 2023,
    clasificacion: "TV-MA",
    generos: [{ id: 3, nombre: "Drama" }, { id: 4, nombre: "Suspenso" }],
  },
];

export default function InicioPage() {
  const [catalogo, setCatalogo] = useState<Contenido[]>([]);
  const [catalogoPage, setCatalogoPage] = useState(1);
  const [catalogoTotalPages, setCatalogoTotalPages] = useState(1);
  const [loadingMoreCatalogo, setLoadingMoreCatalogo] = useState(false);
  const [topContent, setTopContent] = useState<Contenido[]>([]);
  const [recomendaciones, setRecomendaciones] = useState<Contenido[]>([]);
  const [miLista, setMiLista] = useState<Contenido[]>([]);
  const [continuarViendo, setContinuarViendo] = useState<ContinuarViendoItem[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchFirstPage = useCallback(async () => {
    setLoading(true);
    try {
      const contenidosResp = await apiRequest<PaginatedResponse<Contenido>>(
        `/contenidos?page=1&page_size=${PAGE_SIZE}`
      ).catch(() => null);
      const items = contenidosResp?.items ?? [];
      setCatalogo(items.length > 0 ? items : mockContenidos);
      setCatalogoPage(1);
      setCatalogoTotalPages(contenidosResp?.total_pages ?? 1);

      const top = await getTopContenidos().catch(() => []);
      setTopContent(top);

      const profile = getSelectedProfile();
      if (profile && profile.id > 0) {
        const recs = await getRecomendaciones(profile.id).catch(() => []);
        setRecomendaciones(recs);

        const lista = await apiRequest<Contenido[]>(`/perfiles/${profile.id}/mi-lista`).catch(() => []);
        setMiLista(lista);

        const continuar = await apiRequest<ContinuarViendoItem[]>(
          `/perfiles/${profile.id}/continuar`
        ).catch(() => []);
        setContinuarViendo(continuar);
      }
    } catch (error) {
      console.error("Error fetching content:", error);
      setCatalogo(mockContenidos);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchFirstPage();
  }, [fetchFirstPage]);

  const handleLoadMoreCatalogo = async () => {
    const nextPage = catalogoPage + 1;
    setLoadingMoreCatalogo(true);
    try {
      const response = await apiRequest<PaginatedResponse<Contenido>>(
        `/contenidos?page=${nextPage}&page_size=${PAGE_SIZE}`
      );
      setCatalogoTotalPages(response.total_pages);
      setCatalogoPage(nextPage);
      setCatalogo((current) => {
        const seen = new Set(current.map((c) => c.id));
        return [...current, ...response.items.filter((c) => !seen.has(c.id))];
      });
    } catch (error) {
      console.error("Error cargando mas contenido:", error);
    } finally {
      setLoadingMoreCatalogo(false);
    }
  };

  return (
    <>
      {loading ? <HeroSkeleton /> : <Hero />}

      <div className="-mt-20 relative z-10">
        {continuarViendo.length > 0 && (
          <ContinuarViendoRow items={continuarViendo} />
        )}

        {topContent.length > 0 && (
          <ContentRow
            title="Top 10 en TITOFLIX"
            contents={topContent.slice(0, 10)}
            loading={loading}
            linkPrefix="/contenido"
            emptyMessage="No hay contenido destacado disponible."
          />
        )}

        {recomendaciones.length > 0 && (
          <ContentRow
            title="Recomendado para ti"
            contents={recomendaciones}
            loading={loading}
            linkPrefix="/contenido"
            emptyMessage="No hay recomendaciones disponibles."
          />
        )}

        {loading ? (
          <section className="py-6 px-4 md:px-8 lg:px-16">
            <h2 className="text-xl md:text-2xl font-semibold text-foreground mb-4">
              Contenido principal
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
              {Array.from({ length: PAGE_SIZE }).map((_, i) => (
                <ContentCardSkeleton key={i} />
              ))}
            </div>
          </section>
        ) : catalogo.length === 0 ? (
          <p className="text-sm text-muted-foreground py-12 px-4 md:px-8 lg:px-16 text-center">
            No hay peliculas o series disponibles en este momento. Intentar mas tarde.
          </p>
        ) : (
          <section className="py-6 px-4 md:px-8 lg:px-16">
            <div className="flex items-baseline justify-between mb-4">
              <h2 className="text-xl md:text-2xl font-semibold text-foreground">
                Contenido principal
              </h2>
              <p className="text-xs text-muted-foreground">
                {catalogo.length} titulo{catalogo.length !== 1 ? "s" : ""}
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
              {catalogo.map((contenido) => (
                <Link key={contenido.id} href={`/contenido/${contenido.id}`} className="block">
                  <ContentCard content={contenido} />
                </Link>
              ))}
            </div>
            {catalogoPage < catalogoTotalPages && (
              <div className="mt-6 flex justify-center">
                <button
                  type="button"
                  onClick={handleLoadMoreCatalogo}
                  disabled={loadingMoreCatalogo}
                  className="rounded-md bg-secondary px-6 py-2 text-sm font-semibold text-secondary-foreground transition-colors hover:bg-secondary/80 disabled:opacity-50"
                >
                  {loadingMoreCatalogo ? "Cargando..." : "Cargar mas"}
                </button>
              </div>
            )}
          </section>
        )}

        {miLista.length > 0 && (
          <ContentRow
            title="Mi lista"
            contents={miLista}
            loading={false}
            linkPrefix="/contenido"
          />
        )}
      </div>
    </>
  );
}