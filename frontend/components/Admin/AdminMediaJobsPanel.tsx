"use client";

import { Loader2, RefreshCw } from "lucide-react";

import type { MediaJob } from "@/lib/api";

interface AdminMediaJobsPanelProps {
  jobs: MediaJob[];
  retryingJobId: string | null;
  onRefresh: () => void;
  onRetry: (jobId: string) => void;
}

const STATUS_CLASSES: Record<string, string> = {
  READY: "bg-green-950/60 text-green-300",
  FAILED: "bg-primary/10 text-primary",
  PROCESSING: "bg-blue-950/60 text-blue-300",
};

export function AdminMediaJobsPanel({
  jobs,
  retryingJobId,
  onRefresh,
  onRetry,
}: AdminMediaJobsPanelProps) {
  return (
    <section className="mt-4 rounded-lg border border-border bg-card p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-foreground">Procesamiento de media</h2>
        <button type="button" onClick={onRefresh} className="admin-button w-fit px-3 py-1.5 text-xs">
          <RefreshCw size={14} />
          Refrescar
        </button>
      </div>
      {jobs.length === 0 ? (
        <p className="text-sm text-muted-foreground">No hay trabajos de transcodificacion.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border text-xs uppercase text-muted-foreground">
                <th className="px-2 py-1">Tipo</th>
                <th className="px-2 py-1">Recurso</th>
                <th className="px-2 py-1">Estado</th>
                <th className="px-2 py-1">Progreso</th>
                <th className="px-2 py-1">Intentos</th>
                <th className="px-2 py-1">Error</th>
                <th className="px-2 py-1">Accion</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => (
                <tr key={job.id} className="border-b border-border/50">
                  <td className="px-2 py-1 capitalize">{job.media_type}</td>
                  <td className="px-2 py-1">{job.target_id}</td>
                  <td className="px-2 py-1">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${
                        STATUS_CLASSES[job.status] ?? "bg-secondary text-muted-foreground"
                      }`}
                    >
                      {job.status}
                    </span>
                  </td>
                  <td className="px-2 py-1">{job.progress}%</td>
                  <td className="px-2 py-1">{job.attempts}</td>
                  <td className="max-w-xs truncate px-2 py-1 text-xs text-muted-foreground" title={job.error || undefined}>
                    {job.error || "-"}
                  </td>
                  <td className="px-2 py-1">
                    {job.status === "FAILED" && (
                      <button
                        type="button"
                        onClick={() => onRetry(job.id)}
                        disabled={retryingJobId === job.id}
                        className="admin-button w-fit px-3 py-1 text-xs"
                      >
                        {retryingJobId === job.id ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                        Reintentar
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}