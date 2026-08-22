"use client";

import { Upload } from "lucide-react";
import { MAX_UPLOAD_SIZE } from "@/lib/api";
import type { ReactNode } from "react";
import type { Genero, Contenido, Episodio, Temporada, AuthAccount } from "@/lib/types";

export interface AdminPanelProps {
  title: string;
  children: ReactNode;
}

export function AdminPanel({ title, children }: AdminPanelProps) {
  return (
    <section className="rounded-lg border border-border bg-card p-4">
      <h2 className="mb-4 text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export interface FormMessageProps {
  message: { type: "ok" | "error"; text: string } | null;
}

export function FormMessage({ message }: FormMessageProps) {
  if (!message) return null;

  return (
    <div
      className={`rounded-md border px-3 py-2 text-xs ${
        message.type === "ok"
          ? "border-green-700 bg-green-950/40 text-green-300"
          : "border-primary/60 bg-primary/10 text-primary"
      }`}
    >
      {message.text}
    </div>
  );
}

export interface DeleteItem {
  id: number;
  label: string;
}

export interface DeleteListProps {
  items: DeleteItem[];
  onDelete: (item: DeleteItem) => void;
}

export function DeleteList({ items, onDelete }: DeleteListProps) {
  if (items.length === 0) {
    return (
      <div className="rounded-md border border-border bg-secondary/40 px-4 py-6 text-center text-sm text-muted-foreground">
        No hay elementos para eliminar.
      </div>
    );
  }

  return (
    <div className="max-h-80 overflow-y-auto pr-2">
      <div className="grid gap-2">
        {items.map((item) => (
          <div
            key={item.id}
            className="flex items-center justify-between gap-3 rounded-md border border-border bg-secondary/50 px-3 py-2"
          >
            <span className="min-w-0 truncate text-sm text-foreground">
              {item.id} - {item.label}
            </span>
            <button
              type="button"
              onClick={() => onDelete(item)}
              className="shrink-0 rounded-md bg-primary px-3 py-2 text-xs font-bold text-primary-foreground transition-opacity hover:opacity-85"
            >
              Eliminar
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export interface GenrePickerProps {
  generos: Genero[];
  optional?: boolean;
  selectedGeneroIds?: number[];
}

export function GenrePicker({ generos, optional = false, selectedGeneroIds = [] }: GenrePickerProps) {
  if (generos.length === 0) {
    return (
      <div className="rounded-md border border-primary/50 bg-primary/10 px-3 py-2 text-xs text-primary">
        Primero crea al menos un genero en el panel de generos.
      </div>
    );
  }

  return (
    <div>
      <span className="mb-2 block text-xs font-medium text-muted-foreground">
        Generos {optional ? "(opcional)" : ""}
      </span>
      <div className="max-h-32 overflow-y-auto rounded-md border border-border bg-secondary/50 p-2">
        <div className="grid gap-2 sm:grid-cols-2">
          {generos.map((genero) => (
            <label key={genero.id} className="flex items-center gap-2 rounded bg-background/40 px-2 py-2 text-sm">
              <input
                type="checkbox"
                name="generos_ids"
                value={genero.id}
                defaultChecked={selectedGeneroIds.includes(genero.id)}
                className="h-4 w-4 accent-[var(--primary)]"
              />
              <span className="truncate">{genero.nombre}</span>
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}

export interface FilePickerProps {
  id: string;
  name: string;
  label: string;
  fileName: string;
  onChange: (fileName: string) => void;
  required?: boolean;
  accept?: string;
  hint?: string;
}

export function FilePicker({
  id,
  name,
  label,
  fileName,
  onChange,
  required = false,
  accept = "video/*",
  hint = "MP4, WebM u otro formato de video",
}: FilePickerProps) {
  return (
    <div>
      <span className="mb-2 block text-xs font-medium text-muted-foreground">{label}</span>
      <label
        htmlFor={id}
        className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-dashed border-border bg-secondary/70 px-4 py-3 transition-colors hover:border-primary/70 hover:bg-secondary"
      >
        <span className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-background text-primary">
            <Upload size={20} />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium text-foreground">
              {fileName || "No hay archivo seleccionado"}
            </span>
            <span className="block text-xs text-muted-foreground">{hint}</span>
          </span>
        </span>
        <span className="shrink-0 rounded-md bg-primary px-3 py-2 text-xs font-bold text-primary-foreground">
          Elegir
        </span>
      </label>
      <input
        id={id}
        name={name}
        type="file"
        accept={accept}
        aria-required={required}
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          const shouldEnforceSize = accept && accept.includes("image");
          if (file && shouldEnforceSize && file.size > MAX_UPLOAD_SIZE) {
            const allowedMB = Math.round((MAX_UPLOAD_SIZE / 1024 / 1024) * 10) / 10;
            alert(`El archivo es demasiado grande. Tamaño máximo: ${allowedMB}MB.`);
            event.currentTarget.value = "";
            onChange("");
            return;
          }
          onChange(file?.name || "");
        }}
      />
    </div>
  );
}

export function dedupeById(contents: Contenido[]): Contenido[] {
  return Array.from(new Map(contents.map((content) => [content.id, content])).values());
}

export function qualityRank(quality: string): number {
  return { FHD: 1, QHD: 2, "4K": 3 }[quality] || 0;
}