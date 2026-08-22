"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import type { Contenido, Genero, Temporada, Episodio } from "@/lib/types";
import { FilePicker, GenrePicker, FormMessage } from "@/components/AdminDashboard";

interface AdminCrearTabProps {
  generos: Genero[];
  contenidoTipo: "pelicula" | "serie";
  setContenidoTipo: (tipo: "pelicula" | "serie") => void;
  contenidoVideoName: string;
  contenidoPortadaName: string;
  setContenidoVideoName: (name: string) => void;
  setContenidoPortadaName: (name: string) => void;
  episodioVideoName: string;
  setEpisodioVideoName: (name: string) => void;
  creatingContenido: boolean;
  creatingEpisodio: boolean;
  contenidoFormMessage: { type: "ok" | "error"; text: string } | null;
  episodioFormMessage: { type: "ok" | "error"; text: string } | null;
  series: Contenido[];
  selectedEpisodeCreateContenido: Contenido | null;
  episodeCreateContenidoId: string;
  episodeCreateTemporadaId: string;
  episodeCreateTemporadas: Temporada[];
  setEpisodeCreateContenidoId: (id: string) => void;
  setEpisodeCreateTemporadaId: (id: string) => void;
  setEpisodeCreateTemporadas: (temporadas: Temporada[]) => void;
  onGeneroSubmit: (event: React.FormEvent<HTMLFormElement>) => Promise<void>;
  onContenidoSubmit: (event: React.FormEvent<HTMLFormElement>) => Promise<void>;
  onTemporadaSubmit: (event: React.FormEvent<HTMLFormElement>) => Promise<void>;
  onEpisodioSubmit: (event: React.FormEvent<HTMLFormElement>) => Promise<void>;
  setContenidoFormMessage: (message: { type: "ok" | "error"; text: string } | null) => void;
  setEpisodioFormMessage: (message: { type: "ok" | "error"; text: string } | null) => void;
}

export function AdminCrearTab({
  generos,
  contenidoTipo,
  setContenidoTipo,
  contenidoVideoName,
  contenidoPortadaName,
  setContenidoVideoName,
  setContenidoPortadaName,
  episodioVideoName,
  setEpisodioVideoName,
  creatingContenido,
  creatingEpisodio,
  contenidoFormMessage,
  episodioFormMessage,
  series,
  selectedEpisodeCreateContenido,
  episodeCreateContenidoId,
  episodeCreateTemporadaId,
  episodeCreateTemporadas,
  setEpisodeCreateContenidoId,
  setEpisodeCreateTemporadaId,
  setEpisodeCreateTemporadas,
  onGeneroSubmit,
  onContenidoSubmit,
  onTemporadaSubmit,
  onEpisodioSubmit,
  setContenidoFormMessage,
  setEpisodioFormMessage,
}: AdminCrearTabProps) {
  return (
    <section className="grid gap-4 lg:grid-cols-2">
      <div className="rounded-lg border border-border bg-card p-4">
        <h2 className="mb-4 text-lg font-semibold">Generos</h2>
        <form onSubmit={onGeneroSubmit} className="flex gap-2">
          <input name="nombre" placeholder="Nombre del genero" className="admin-input" required />
          <button className="admin-button" type="submit">
            <Plus size={18} />
            Crear
          </button>
        </form>
        <div className="mt-3 flex flex-wrap gap-2">
          {generos.map((genero) => (
            <span key={genero.id} className="rounded-full bg-secondary px-3 py-1 text-xs text-muted-foreground">
              {genero.id} - {genero.nombre}
            </span>
          ))}
        </div>
      </div>

      <div className="rounded-lg border border-border bg-card p-4">
        <h2 className="mb-4 text-lg font-semibold">Crear contenido</h2>
        <form onSubmit={onContenidoSubmit} noValidate className="grid gap-3">
          <input name="titulo" placeholder="Titulo" className="admin-input" />
          <select
            name="tipo"
            className="admin-input"
            value={contenidoTipo}
            onChange={(event) => setContenidoTipo(event.target.value as "pelicula" | "serie")}
          >
            <option value="pelicula">Pelicula</option>
            <option value="serie">Serie</option>
          </select>
          <div className="grid gap-3 md:grid-cols-2">
            <input name="anio" type="number" min="1900" placeholder="Anio" className="admin-input" />
            <select name="clasificacion_edad" className="admin-input">
              <option value="ATP">ATP</option>
              <option value="+13">+13</option>
              <option value="+16">+16</option>
              <option value="+18">+18</option>
            </select>
          </div>
          <FilePicker
            id="contenido-portada"
            name="portada"
            label="Portada"
            fileName={contenidoPortadaName}
            onChange={setContenidoPortadaName}
            accept="image/*"
            hint="JPG, PNG, WebP u otro formato de imagen"
          />
          {contenidoTipo === "pelicula" && (
            <>
              <FilePicker
                id="contenido-video"
                name="video"
                label="Video de la pelicula"
                fileName={contenidoVideoName}
                onChange={setContenidoVideoName}
                required
              />
              <p className="rounded-md border border-border bg-secondary/50 px-3 py-2 text-xs text-muted-foreground">
                Subi el video en la calidad maxima disponible. Titoflix detecta la resolucion y genera automaticamente las versiones necesarias.
              </p>
            </>
          )}
          <textarea name="descripcion" placeholder="Descripcion" className="admin-input min-h-24" />
          <GenrePicker generos={generos} />
          {contenidoTipo === "serie" && (
            <p className="rounded-md border border-border bg-secondary/50 px-3 py-2 text-xs text-muted-foreground">
              Las series no llevan video directo. Crea temporadas y luego carga videos en sus episodios.
            </p>
          )}
          <FormMessage message={contenidoFormMessage} />
          <button className="admin-button w-fit" type="submit" disabled={creatingContenido}>
            {creatingContenido ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" /> : <Plus size={18} />}
            {creatingContenido ? "Subiendo..." : "Crear contenido"}
          </button>
        </form>
      </div>

      <div className="rounded-lg border border-border bg-card p-4">
        <h2 className="mb-4 text-lg font-semibold">Crear temporada</h2>
        <form onSubmit={onTemporadaSubmit} className="grid gap-3">
          <select name="contenido_id" className="admin-input" required>
            <option value="">Serie</option>
            {series.map((serie) => (
              <option key={serie.id} value={serie.id}>
                {serie.id} - {serie.titulo}
              </option>
            ))}
          </select>
          <div className="grid gap-3 md:grid-cols-2">
            <input name="numero" type="number" min="1" placeholder="Numero" className="admin-input" required />
            <input name="anio" type="number" min="1900" placeholder="Anio" className="admin-input" required />
          </div>
          <button className="admin-button w-fit" type="submit">
            <Plus size={18} />
            Crear temporada
          </button>
        </form>
      </div>

      <div className="rounded-lg border border-border bg-card p-4">
        <h2 className="mb-4 text-lg font-semibold">Crear episodio</h2>
        <form onSubmit={onEpisodioSubmit} noValidate className="grid gap-3">
          <select
            className="admin-input"
            value={episodeCreateContenidoId}
            onChange={(event) => {
              setEpisodeCreateContenidoId(event.target.value);
              setEpisodeCreateTemporadaId("");
              setEpisodioFormMessage(null);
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
            name="temporada_id"
            className="admin-input"
            value={episodeCreateTemporadaId}
            onChange={(event) => {
              setEpisodeCreateTemporadaId(event.target.value);
              setEpisodioFormMessage(null);
            }}
            disabled={!episodeCreateContenidoId}
          >
            <option value="">Temporada</option>
            {episodeCreateTemporadas.map((temporada) => (
              <option key={temporada.id} value={temporada.id}>
                {selectedEpisodeCreateContenido?.titulo} - Temporada {temporada.numero}
              </option>
            ))}
          </select>
          {episodeCreateContenidoId && episodeCreateTemporadas.length === 0 && (
            <p className="rounded-md border border-border bg-secondary/50 px-3 py-2 text-xs text-muted-foreground">
              Esta serie todavia no tiene temporadas. Crea una temporada primero.
            </p>
          )}
          <div className="grid gap-3 md:grid-cols-2">
            <input name="numero" type="number" min="1" placeholder="Numero" className="admin-input" />
          </div>
          <input name="titulo" placeholder="Titulo del episodio" className="admin-input" />
          <FilePicker
            id="episodio-video"
            name="video"
            label="Video del episodio"
            fileName={episodioVideoName}
            onChange={setEpisodioVideoName}
            required
          />
          <p className="rounded-md border border-border bg-secondary/50 px-3 py-2 text-xs text-muted-foreground">
            Subi el video en la calidad maxima disponible. Titoflix detecta la resolucion y genera automaticamente las versiones necesarias.
          </p>
          <FormMessage message={episodioFormMessage} />
          <button className="admin-button w-fit" type="submit" disabled={creatingEpisodio}>
            {creatingEpisodio ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" /> : <Plus size={18} />}
            {creatingEpisodio ? "Subiendo..." : "Crear episodio"}
          </button>
        </form>
      </div>
    </section>
  );
}