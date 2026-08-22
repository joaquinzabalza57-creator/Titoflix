"use client";

import { useState, useEffect } from "react";
import { Film, Tv, Play, Upload, Trash2, RefreshCw } from "lucide-react";
import type { Contenido, Episodio, Genero, Temporada } from "@/lib/types";
import { apiRequest, getAssetUrl } from "@/lib/api";
import { AdminPanel, FilePicker, GenrePicker, FormMessage } from "@/components/Admin/shared";

interface AdminModificarTabProps {
  contenidos: Contenido[];
  generos: Genero[];
  cuentas: any[];
  temporadas: Temporada[];
  episodios: Episodio[];
  selectedContenidoId: string;
  selectedTemporadaId: string;
  episodeCreateContenidoId: string;
  episodeCreateTemporadaId: string;
  episodeCreateTemporadas: Temporada[];
  episodeBrowserContenidoId: string;
  episodeBrowserTemporadaId: string;
  episodeBrowserTemporadas: Temporada[];
  episodeBrowserEpisodios: Episodio[];
  updateContenidoId: string;
  selectedUpdateContenido: Contenido | null;
  contenidoFormMessage: { type: "ok" | "error"; text: string } | null;
  episodioFormMessage: { type: "ok" | "error"; text: string } | null;
  message: { type: "ok" | "error"; text: string } | null;
  loading: boolean;
  creatingContenido: boolean;
  creatingEpisodio: boolean;
  isRootAdmin: boolean;
  series: Contenido[];
  setContenidoFormMessage: (message: { type: "ok" | "error"; text: string } | null) => void;
  setEpisodioFormMessage: (message: { type: "ok" | "error"; text: string } | null) => void;
  setMessage: (message: { type: "ok" | "error"; text: string } | null) => void;
  setSelectedContenidoId: (id: string) => void;
  setSelectedTemporadaId: (id: string) => void;
  setEpisodeCreateContenidoId: (id: string) => void;
  setEpisodeCreateTemporadaId: (id: string) => void;
  setEpisodeCreateTemporadas: (temporadas: Temporada[]) => void;
  setEpisodeBrowserContenidoId: (id: string) => void;
  setEpisodeBrowserTemporadaId: (id: string) => void;
  setEpisodeBrowserTemporadas: (temporadas: Temporada[]) => void;
  setEpisodeBrowserEpisodios: (episodios: Episodio[]) => void;
  setUpdateContenidoId: (id: string) => void;
  setContenidoTipo: (tipo: "pelicula" | "serie") => void;
  setContenidoVideoName: (name: string) => void;
  setContenidoPortadaName: (name: string) => void;
  setUpdateContenidoVideoName: (name: string) => void;
  setUpdateContenidoPortadaName: (name: string) => void;
  setEpisodioVideoName: (name: string) => void;
  setUpdateEpisodioVideoName: (name: string) => void;
  updateContenidoVideoName: string;
  updateContenidoPortadaName: string;
  updateEpisodioVideoName: string;
  loadBaseData: () => void;
  handleLogout: () => void;
  handleGeneroSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  handleContenidoSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  handleTemporadaSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  handleEpisodioSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  handleContenidoUpdate: (event: React.FormEvent<HTMLFormElement>) => void;
  handleTemporadaUpdate: (event: React.FormEvent<HTMLFormElement>) => void;
  handleEpisodioUpdate: (event: React.FormEvent<HTMLFormElement>) => void;
  handleDelete: (label: string, path: string, afterDelete?: () => void) => void;
  handleAdminPermissionChange: (target: any, isAdmin: boolean) => void;
  handleAdminDeleteAccount: (target: any) => void;
  openPlayback: (contenido: Contenido, quality?: string) => void;
  openEpisodePlayback: (episodio: Episodio, quality?: string) => void;
  updateTestPlaybackQuality: (quality: string) => void;
  testPlayback: any;
  setTestPlayback: (playback: any) => void;
  loadReporte: () => void;
  loadMediaJobs: () => void;
  handleRetryJob: (jobId: string) => void;
  mediaJobs: any[];
  retryingJobId: string | null;
  reporte: any;
  reporteLoading: boolean;
  reporteAnio: number;
  reporteMes: number;
  setReporteAnio: (anio: number) => void;
  setReporteMes: (mes: number) => void;
  permissionSavingId: number | null;
  accountDeletingId: number | null;
  showOk: (text: string) => void;
}

export function AdminModificarTab({
  contenidos,
  generos,
  cuentas,
  temporadas,
  episodios,
  selectedContenidoId,
  selectedTemporadaId,
  episodeCreateContenidoId,
  episodeCreateTemporadaId,
  episodeCreateTemporadas,
  episodeBrowserContenidoId,
  episodeBrowserTemporadaId,
  episodeBrowserTemporadas,
  episodeBrowserEpisodios,
  updateContenidoId,
  selectedUpdateContenido,
  contenidoFormMessage,
  episodioFormMessage,
  message,
  loading,
  creatingContenido,
  creatingEpisodio,
  isRootAdmin,
  series,
  setContenidoFormMessage,
  setEpisodioFormMessage,
  setMessage,
  setSelectedContenidoId,
  setSelectedTemporadaId,
  setEpisodeCreateContenidoId,
  setEpisodeCreateTemporadaId,
  setEpisodeCreateTemporadas,
  setEpisodeBrowserContenidoId,
  setEpisodeBrowserTemporadaId,
  setEpisodeBrowserTemporadas,
  setEpisodeBrowserEpisodios,
  setUpdateContenidoId,
  setContenidoTipo,
  setContenidoVideoName,
  setContenidoPortadaName,
  setUpdateContenidoVideoName,
  setUpdateContenidoPortadaName,
  setEpisodioVideoName,
  setUpdateEpisodioVideoName,
  updateContenidoVideoName,
  updateContenidoPortadaName,
  updateEpisodioVideoName,
  loadBaseData,
  handleLogout,
  handleGeneroSubmit,
  handleContenidoSubmit,
  handleTemporadaSubmit,
  handleEpisodioSubmit,
  handleContenidoUpdate,
  handleTemporadaUpdate,
  handleEpisodioUpdate,
  handleDelete,
  handleAdminPermissionChange,
  handleAdminDeleteAccount,
  openPlayback,
  openEpisodePlayback,
  updateTestPlaybackQuality,
  testPlayback,
  setTestPlayback,
  loadReporte,
  loadMediaJobs,
  handleRetryJob,
  mediaJobs,
  retryingJobId,
  reporte,
  reporteLoading,
  reporteAnio,
  reporteMes,
  setReporteAnio,
  setReporteMes,
  permissionSavingId,
  accountDeletingId,
  showOk,
}: AdminModificarTabProps) {
  return (
    <section className="grid gap-4 lg:grid-cols-2">
      <AdminPanel title="Modificar contenido">
        <select
          className="admin-input"
          value={updateContenidoId}
          onChange={(event) => setUpdateContenidoId(event.target.value)}
        >
          <option value="">Contenido</option>
          {contenidos.map((contenido) => (
            <option key={contenido.id} value={contenido.id}>
              {contenido.id} - {contenido.titulo}
            </option>
          ))}
        </select>
        {!selectedUpdateContenido ? (
          <p className="mt-3 rounded-md border border-border bg-secondary/40 px-4 py-4 text-sm text-muted-foreground">
            Elegí una película o serie para cargar sus datos actuales.
          </p>
        ) : (
          <form key={selectedUpdateContenido.id} onSubmit={handleContenidoUpdate} className="mt-3 grid gap-3">
            <div className="rounded-md border border-border bg-secondary/50 px-3 py-2 text-sm text-muted-foreground">
              Tipo:{" "}
              <span className="font-semibold text-foreground">
                {selectedUpdateContenido.tipo === "pelicula" ? "Película" : "Serie"}
              </span>
            </div>
            <input
              name="titulo"
              placeholder="Titulo"
              className="admin-input"
              defaultValue={selectedUpdateContenido.titulo}
              required
            />
            <div className="grid gap-3 md:grid-cols-2">
              <input
                name="anio"
                type="number"
                min="1900"
                placeholder="Anio"
                className="admin-input"
                defaultValue={selectedUpdateContenido.anio ?? ""}
                required
              />
              <select
                name="clasificacion_edad"
                className="admin-input"
                defaultValue={selectedUpdateContenido.clasificacion_edad || selectedUpdateContenido.clasificacion || "ATP"}
                required
              >
                <option value="ATP">ATP</option>
                <option value="+13">+13</option>
                <option value="+16">+16</option>
                <option value="+18">+18</option>
              </select>
            </div>
            {selectedUpdateContenido.tipo === "pelicula" && (
              <>
                <FilePicker
                  id={`update-contenido-video-${selectedUpdateContenido.id}`}
                  name="video"
                  label="Reemplazar video de la película"
                  fileName={updateContenidoVideoName}
                  onChange={setUpdateContenidoVideoName}
                />
                <p className="rounded-md border border-border bg-secondary/50 px-3 py-2 text-xs text-muted-foreground">
                  Si no elegis un archivo nuevo, se conserva el video actual. Si lo reemplazas, subi la calidad maxima disponible y se regeneran las variantes.
                </p>
              </>
            )}
            <FilePicker
              id={`update-contenido-portada-${selectedUpdateContenido.id}`}
              name="portada"
              label="Reemplazar portada"
              fileName={updateContenidoPortadaName}
              onChange={setUpdateContenidoPortadaName}
              accept="image/*"
              hint="Si no elegis una imagen nueva, se conserva la portada actual"
            />
            {getAssetUrl(selectedUpdateContenido.portada_url) && (
              <img
                src={getAssetUrl(selectedUpdateContenido.portada_url) || ""}
                alt=""
                className="h-32 w-24 rounded-md object-cover"
              />
            )}
            <textarea
              name="descripcion"
              placeholder="Descripcion"
              className="admin-input min-h-24"
              defaultValue={selectedUpdateContenido.descripcion || ""}
            />
            <GenrePicker
              generos={generos}
              selectedGeneroIds={selectedUpdateContenido.generos?.map((genero) => genero.id)}
            />
            {selectedUpdateContenido.tipo === "serie" && (
              <p className="rounded-md border border-border bg-secondary/50 px-3 py-2 text-xs text-muted-foreground">
                Las series no tienen duración ni video directo. El archivo de video se cambia desde sus episodios.
              </p>
            )}
            <button className="admin-button w-fit" type="submit">Guardar contenido</button>
          </form>
        )}
      </AdminPanel>

      <AdminPanel title="Modificar temporada">
        <form onSubmit={handleTemporadaUpdate} className="grid gap-3">
          <select
            className="admin-input"
            value={selectedContenidoId}
            onChange={(event) => {
              setSelectedContenidoId(event.target.value);
              setSelectedTemporadaId("");
            }}
          >
            <option value="">Elegir serie</option>
            {series.map((serie) => (
              <option key={serie.id} value={serie.id}>
                {serie.id} - {serie.titulo}
              </option>
            ))}
          </select>
          <select name="temporada_id" className="admin-input" required>
            <option value="">Temporada</option>
            {temporadas.map((temporada) => (
              <option key={temporada.id} value={temporada.id}>
                ID {temporada.id} - Temporada {temporada.numero}
              </option>
            ))}
          </select>
          <div className="grid gap-3 md:grid-cols-2">
            <input name="numero" type="number" min="1" placeholder="Numero" className="admin-input" required />
            <input name="anio" type="number" min="1900" placeholder="Anio" className="admin-input" required />
          </div>
          <button className="admin-button w-fit" type="submit">Guardar temporada</button>
        </form>
      </AdminPanel>

      <AdminPanel title="Modificar episodio">
        <form onSubmit={handleEpisodioUpdate} className="grid gap-3">
          <select
            className="admin-input"
            value={selectedContenidoId}
            onChange={(event) => {
              setSelectedContenidoId(event.target.value);
              setSelectedTemporadaId("");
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
            value={selectedTemporadaId}
            onChange={(event) => setSelectedTemporadaId(event.target.value)}
          >
            <option value="">Elegir temporada para cargar episodios</option>
            {temporadas.map((temporada) => (
              <option key={temporada.id} value={temporada.id}>
                Temporada {temporada.numero}
              </option>
            ))}
          </select>
          <select
            name="episodio_id"
            className="admin-input"
            required
          >
            <option value="">Episodio</option>
            {episodios.map((episodio) => (
              <option key={episodio.id} value={episodio.id}>
                ID {episodio.id} - E{episodio.numero} - {episodio.titulo}
              </option>
            ))}
          </select>
          <div className="grid gap-3 md:grid-cols-2">
            <input name="numero" type="number" min="1" placeholder="Numero" className="admin-input" required />
          </div>
          <input name="titulo" placeholder="Titulo" className="admin-input" required />
          <FilePicker
            id="update-episodio-video"
            name="video"
            label="Reemplazar video del episodio"
            fileName={updateEpisodioVideoName}
            onChange={setUpdateEpisodioVideoName}
          />
          <p className="rounded-md border border-border bg-secondary/50 px-3 py-2 text-xs text-muted-foreground">
            Si no elegis un archivo nuevo, se conserva el video actual. Si lo reemplazas, subi la calidad maxima disponible y se regeneran las variantes.
          </p>
          <button className="admin-button w-fit" type="submit">Guardar episodio</button>
        </form>
        <p className="mt-3 text-xs text-muted-foreground">
          Para cargar episodios en esta lista, elegi una serie y temporada en cualquier selector de la consola.
        </p>
      </AdminPanel>
    </section>
  );
}