"use client";

import { Film, Loader2, Play, RefreshCw, Tv } from "lucide-react";
import { apiRequest, getAssetUrl, getBackendUrl } from "@/lib/api";
import type { Contenido, Episodio, Temporada, VideoVariant } from "@/lib/types";
import { AdminPanel } from "./shared";

export interface PlaybackResource {
  type: "contenido" | "episodio";
  id: number;
  title: string;
  qualities: string[];
}

export interface TestPlayback extends PlaybackResource {
  url: string;
  selectedQuality: string;
}

export interface AdminCatalogBrowserProps {
  contenidos: Contenido[];
  series: Contenido[];
  episodios: Episodio[];
  selectedEpisodeBrowserContenido: Contenido | null | undefined;
  episodeBrowserContenidoId: string;
  episodeBrowserTemporadaId: string;
  episodeBrowserTemporadas: Temporada[];
  episodeBrowserEpisodios: Episodio[];
  loading: boolean;
  testPlayback: TestPlayback | null;
  onRefresh: () => void;
  onOpenPlayback: (contenido: Contenido, quality?: string) => void;
  onOpenEpisodePlayback: (episodio: Episodio, quality?: string) => void;
  onUpdateTestPlaybackQuality: (quality: string) => void;
  onSetTestPlayback: (tp: TestPlayback | null) => void;
  onSetEpisodeBrowserContenidoId: (id: string) => void;
  onSetEpisodeBrowserTemporadaId: (id: string) => void;
}

export function AdminCatalogBrowser({
  contenidos,
  series,
  episodios,
  selectedEpisodeBrowserContenido,
  episodeBrowserContenidoId,
  episodeBrowserTemporadaId,
  episodeBrowserTemporadas,
  episodeBrowserEpisodios,
  loading,
  testPlayback,
  onRefresh,
  onOpenPlayback,
  onOpenEpisodePlayback,
  onUpdateTestPlaybackQuality,
  onSetTestPlayback,
  onSetEpisodeBrowserContenidoId,
  onSetEpisodeBrowserTemporadaId,
}: AdminCatalogBrowserProps) {
  const playbackPath = (resource: PlaybackResource, quality: string) => {
    const basePath =
      resource.type === "contenido"
        ? `/contenidos/${resource.id}/playback`
        : `/episodios/${resource.id}/playback`;
    return quality ? `${basePath}?quality=${encodeURIComponent(quality)}` : basePath;
  };

  const qualityOptions = (variants: VideoVariant[] | undefined) =>
    [...(variants || [])]
      .sort((a, b) => qualityRank(b.quality) - qualityRank(a.quality))
      .map((variant) => variant.quality);

  const openPlayback = async (contenido: Contenido, quality?: string) => {
    const qualities = qualityOptions(contenido.video_variants);
    const selectedQuality = quality || qualities[0] || "";
    const resource: PlaybackResource = {
      type: "contenido",
      id: contenido.id,
      title: contenido.titulo,
      qualities,
    };

    try {
      const data = await apiRequest<{ stream_url: string }>(playbackPath(resource, selectedQuality));
      onSetTestPlayback({
        ...resource,
        url: getBackendUrl(data.stream_url),
        selectedQuality,
      });
    } catch (error) {
      console.error("No se pudo probar el video", error);
    }
  };

  const openEpisodePlayback = async (episodio: Episodio, quality?: string) => {
    const qualities = qualityOptions(episodio.video_variants);
    const selectedQuality = quality || qualities[0] || "";
    const resource: PlaybackResource = {
      type: "episodio",
      id: episodio.id,
      title: episodio.titulo,
      qualities,
    };

    try {
      const data = await apiRequest<{ stream_url: string }>(playbackPath(resource, selectedQuality));
      onSetTestPlayback({
        ...resource,
        url: getBackendUrl(data.stream_url),
        selectedQuality,
      });
    } catch (error) {
      console.error("No se pudo probar el episodio", error);
    }
  };

  const updateTestPlaybackQuality = async (quality: string) => {
    if (!testPlayback) return;
    try {
      const data = await apiRequest<{ stream_url: string }>(playbackPath(testPlayback, quality));
      onSetTestPlayback({
        ...testPlayback,
        selectedQuality: quality,
        url: getBackendUrl(data.stream_url),
      });
    } catch (error) {
      console.error("No se pudo cambiar la calidad", error);
    }
  };

  return (
    <>
      <AdminPanel title={`Contenido cargado (${contenidos.length})`}>
        <div className="max-h-[34rem] overflow-y-auto pr-2">
          {contenidos.length === 0 ? (
            <div className="rounded-lg border border-border bg-secondary/40 px-4 py-8 text-center text-sm text-muted-foreground">
              Todavia no hay contenidos cargados.
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {contenidos.map((contenido) => (
                <div key={contenido.id} className="rounded-lg border border-border bg-secondary/50 p-4">
                  {getAssetUrl(contenido.portada_url) && (
                    <img
                      src={getAssetUrl(contenido.portada_url) || ""}
                      alt=""
                      className="mb-3 aspect-[2/3] w-20 rounded-md object-cover"
                    />
                  )}
                  <div className="mb-3 flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-semibold">{contenido.titulo}</h3>
                      <p className="text-xs text-muted-foreground">
                        ID {contenido.id} - {contenido.tipo} - {contenido.anio} - {contenido.clasificacion_edad}
                      </p>
                    </div>
                    {contenido.tipo === "pelicula" ? <Film size={20} /> : <Tv size={20} />}
                  </div>
                  {contenido.descripcion && (
                    <p className="mb-3 line-clamp-2 text-sm text-muted-foreground">{contenido.descripcion}</p>
                  )}
                  {contenido.tipo === "pelicula" && (
                    <button onClick={() => openPlayback(contenido)} className="admin-button">
                      <Play size={18} />
                      Test playback
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </AdminPanel>

      <AdminPanel title="Temporadas y episodios">
        <div className="grid gap-3 md:grid-cols-2">
          <select
            className="admin-input"
            value={episodeBrowserContenidoId}
            onChange={(event) => {
              onSetEpisodeBrowserContenidoId(event.target.value);
              onSetEpisodeBrowserTemporadaId("");
            }}
          >
            <option value="">Elegir serie</option>
            {series.map((serie) => (
              <option key={serie.id} value={serie.id}>
                {serie.id} - {serie.titulo}
              </option>
            ))}
          </select>
          <select
            className="admin-input"
            value={episodeBrowserTemporadaId}
            onChange={(event) => onSetEpisodeBrowserTemporadaId(event.target.value)}
            disabled={!episodeBrowserContenidoId}
          >
            <option value="">Elegir temporada</option>
            {episodeBrowserTemporadas.map((temporada) => (
              <option key={temporada.id} value={temporada.id}>
                {selectedEpisodeBrowserContenido?.titulo} - Temporada {temporada.numero}
              </option>
            ))}
          </select>
        </div>

        {!episodeBrowserContenidoId && (
          <p className="mt-3 text-sm text-muted-foreground">
            Elegi una serie para ver sus temporadas y probar episodios.
          </p>
        )}

        {episodeBrowserContenidoId && episodeBrowserTemporadas.length === 0 && (
          <p className="mt-3 rounded-md border border-border bg-secondary/40 px-4 py-4 text-sm text-muted-foreground">
            Esta serie todavia no tiene temporadas.
          </p>
        )}

        {episodeBrowserTemporadaId && episodeBrowserEpisodios.length === 0 && (
          <p className="mt-3 rounded-md border border-border bg-secondary/40 px-4 py-4 text-sm text-muted-foreground">
            Esta temporada todavia no tiene episodios.
          </p>
        )}

        {episodeBrowserEpisodios.length > 0 && (
          <div className="mt-4 grid gap-2">
            {episodeBrowserEpisodios.map((episodio) => (
              <div
                key={episodio.id}
                className="flex flex-col gap-3 rounded-md border border-border bg-secondary/50 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                {getAssetUrl(episodio.thumbnail_url) && (
                  <img
                    src={getAssetUrl(episodio.thumbnail_url) || ""}
                    alt=""
                    className="h-16 w-28 shrink-0 rounded-md object-cover"
                  />
                )}
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">
                    E{episodio.numero} - {episodio.titulo}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    ID {episodio.id} - {episodio.duracion_min} min
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openEpisodePlayback(episodio)}
                  className="admin-button shrink-0"
                >
                  <Play size={18} />
                  Test playback
                </button>
              </div>
            ))}
          </div>
        )}
      </AdminPanel>

      {testPlayback && (
        <AdminPanel title={`Test playback - ${testPlayback.title}`}>
          {testPlayback.qualities.length > 0 && (
            <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <label htmlFor="test-playback-quality" className="text-sm font-medium text-muted-foreground">
                Calidad
              </label>
              <select
                id="test-playback-quality"
                className="admin-input sm:max-w-48"
                value={testPlayback.selectedQuality}
                onChange={(event) => updateTestPlaybackQuality(event.target.value)}
              >
                {testPlayback.qualities.map((quality) => (
                  <option key={quality} value={quality}>
                    {quality}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="overflow-hidden rounded-lg border border-border bg-black">
            <video
              key={testPlayback.url}
              src={testPlayback.url}
              controls
              autoPlay
              className="aspect-video w-full bg-black"
            />
          </div>
          <button
            type="button"
            onClick={() => onSetTestPlayback(null)}
            className="mt-3 rounded-md bg-secondary px-4 py-2 text-sm font-semibold text-secondary-foreground transition-colors hover:bg-secondary/80"
          >
            Cerrar reproductor
          </button>
        </AdminPanel>
      )}
    </>
  );
}

function qualityRank(quality: string): number {
  return { FHD: 1, QHD: 2, "4K": 3 }[quality] || 0;
}