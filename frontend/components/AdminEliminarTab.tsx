"use client";

import React, { useState } from "react";
import { Trash2 } from "lucide-react";
import type { Contenido, Episodio, Genero, Temporada } from "@/lib/types";
import { AdminPanel, DeleteList, type DeleteItem } from "@/components/Admin/shared";

interface AdminEliminarTabProps {
  generos: Genero[];
  contenidos: Contenido[];
  temporadas: Temporada[];
  episodios: Episodio[];
  handleDelete: (label: string, path: string, afterDelete?: () => void) => Promise<void>;
  setTemporadas: React.Dispatch<React.SetStateAction<Temporada[]>>;
  setEpisodios: React.Dispatch<React.SetStateAction<Episodio[]>>;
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
          onDelete={(item: DeleteItem) => handleDelete(`genero ${item.label}`, `/generos/${item.id}`)}
        />
      </AdminPanel>

      <AdminPanel title="Eliminar contenidos">
        <DeleteList
          items={contenidos.map((contenido) => ({ id: contenido.id, label: `${contenido.titulo} (${contenido.tipo})` }))}
          onDelete={(item: DeleteItem) => handleDelete(`contenido ${item.label}`, `/contenidos/${item.id}`)}
        />
      </AdminPanel>

      <AdminPanel title="Eliminar temporadas">
        <DeleteList
          items={temporadas.map((temporada) => ({ id: temporada.id, label: `Temporada ${temporada.numero}` }))}
          onDelete={(item: DeleteItem) =>
            handleDelete(`temporada ${item.label}`, `/temporadas/${item.id}`, () =>
              setTemporadas((current) => current.filter((t: Temporada) => t.id !== item.id))
            )
          }
        />
      </AdminPanel>

      <AdminPanel title="Eliminar episodios">
        <DeleteList
          items={episodios.map((episodio) => ({ id: episodio.id, label: `E${episodio.numero} - ${episodio.titulo}` }))}
          onDelete={(item: DeleteItem) =>
            handleDelete(`episodio ${item.label}`, `/episodios/${item.id}`, () =>
              setEpisodios((current) => current.filter((e: Episodio) => e.id !== item.id))
            )
          }
        />
      </AdminPanel>
    </section>
  );
}