"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import type { Contenido, Episodio, Genero } from "@/lib/types";
import { AdminPanel } from "@/components/AdminDashboard";
import { DeleteList } from "@/components/AdminDashboard";

interface AdminEliminarTabProps {
  generos: Genero[];
  contenidos: Contenido[];
  temporadas: any[];
  episodios: Episodio[];
  handleDelete: (label: string, path: string, afterDelete?: () => void) => Promise<void>;
  setTemporadas: (temporadas: any[]) => void;
  setEpisodios: (episodios: Episodio[]) => void;
}

export function AdminEliminarTab({
  generos,
  contenidos,
  temporadas,
  episodios,
  handleDelete,
  setTemporadas,
  setEpisodios
}: AdminEliminarTabProps) {
  return (
    <section className="grid gap-4 lg:grid-cols-2">
      <AdminPanel title="Eliminar generos">
        <DeleteList
          items={generos.map((genero) => ({ id: genero.id, label: genero.nombre }))}
          onDelete={(item) => handleDelete(`genero ${item.label}`, `/generos/${item.id}`)}
        />
      </AdminPanel>

      <AdminPanel title="Eliminar contenidos">
        <DeleteList
          items={contenidos.map((contenido) => ({ id: contenido.id, label: `${contenido.titulo} (${contenido.tipo})` }))}
          onDelete={(item) => handleDelete(`contenido ${item.label}`, `/contenidos/${item.id}`)}
        />
      </AdminPanel>

      <AdminPanel title="Eliminar temporadas">
        <DeleteList
          items={temporadas.map((temporada) => ({ id: temporada.id, label: `Temporada ${temporada.numero}` }))}
          onDelete={(item) =>
            handleDelete(`temporada ${item.label}`, `/temporadas/${item.id}`, () => {
              setTemporadas((current) => current.filter((temporada) => temporada.id !== item.id));
            })
          }
        />
      </AdminPanel>

      <AdminPanel title="Eliminar episodios">
        <DeleteList
          items={episodios.map((episodio) => ({ id: episodio.id, label: `E${episodio.numero} - ${episodio.titulo}` }))}
          onDelete={(item) =>
            handleDelete(`episodio ${item.label}`, `/episodios/${item.id}`, () => {
              setEpisodios((current) => current.filter((episodio) => episodio.id !== item.id));
            })
          }
        />
      </AdminPanel>
    </section>
  );
}