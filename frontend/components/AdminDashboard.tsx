"use client";

import { useEffect, useMemo, useState } from "react";
import { BarChart3, Film, Loader2, LogOut, Play, Plus, RefreshCw, ShieldCheck, Trash2, Tv, Upload } from "lucide-react";
import { BrandLogo } from "./BrandLogo";
import { apiRequest, getAssetUrl, getBackendUrl, logout, MAX_UPLOAD_SIZE, getReporteVisualizacion, getMediaJob, listMediaJobs, retryMediaJob, type ReporteVisualizacion, type MediaJob } from "@/lib/api";
import type { AuthAccount, Contenido, Episodio, Genero, PlaybackResponse, Temporada, VideoVariant } from "@/lib/types";
import { AdminCrearTab } from "@/components/AdminCrearTab";
import { AdminModificarTab } from "@/components/AdminModificarTab";
import { AdminEliminarTab } from "@/components/AdminEliminarTab";
import { AdminReportesTab } from "@/components/AdminReportesTab";
import { AdminPermisosTab } from "@/components/AdminPermisosTab";
import { AdminCatalogBrowser } from "@/components/Admin/AdminCatalogBrowser";
import { AdminPanel, dedupeById, qualityRank } from "@/components/Admin/shared";

interface AdminDashboardProps {
  account: AuthAccount;
  onLogout: () => void;
}

type Message = { type: "ok" | "error"; text: string } | null;
type AdminTab = "crear" | "modificar" | "eliminar" | "reportes" | "permisos";
type PlaybackResource = {
  type: "contenido" | "episodio";
  id: number;
  title: string;
  qualities: string[];
};
type TestPlayback = PlaybackResource & {
  url: string;
  selectedQuality: string;
};

const ROOT_ADMIN_ID = 1;

export function AdminDashboard({ account, onLogout }: AdminDashboardProps) {
  const [contenidos, setContenidos] = useState<Contenido[]>([]);
  const [generos, setGeneros] = useState<Genero[]>([]);
  const [cuentas, setCuentas] = useState<AuthAccount[]>([]);
  const [temporadas, setTemporadas] = useState<Temporada[]>([]);
  const [episodios, setEpisodios] = useState<Episodio[]>([]);
  const [selectedContenidoId, setSelectedContenidoId] = useState("");
  const [selectedTemporadaId, setSelectedTemporadaId] = useState("");
  const [episodeCreateContenidoId, setEpisodeCreateContenidoId] = useState("");
  const [episodeCreateTemporadaId, setEpisodeCreateTemporadaId] = useState("");
  const [episodeCreateTemporadas, setEpisodeCreateTemporadas] = useState<Temporada[]>([]);
  const [episodeBrowserContenidoId, setEpisodeBrowserContenidoId] = useState("");
  const [episodeBrowserTemporadaId, setEpisodeBrowserTemporadaId] = useState("");
  const [episodeBrowserTemporadas, setEpisodeBrowserTemporadas] = useState<Temporada[]>([]);
  const [episodeBrowserEpisodios, setEpisodeBrowserEpisodios] = useState<Episodio[]>([]);
  const [updateContenidoId, setUpdateContenidoId] = useState("");
  const [contenidoTipo, setContenidoTipo] = useState<"pelicula" | "serie">("pelicula");
  const [contenidoVideoName, setContenidoVideoName] = useState("");
  const [contenidoPortadaName, setContenidoPortadaName] = useState("");
  const [updateContenidoVideoName, setUpdateContenidoVideoName] = useState("");
  const [updateContenidoPortadaName, setUpdateContenidoPortadaName] = useState("");
  const [episodioVideoName, setEpisodioVideoName] = useState("");
  const [updateEpisodioVideoName, setUpdateEpisodioVideoName] = useState("");
  const [testPlayback, setTestPlayback] = useState<TestPlayback | null>(null);
  const [activeTab, setActiveTab] = useState<AdminTab>("crear");
  const [loading, setLoading] = useState(false);
  const [creatingContenido, setCreatingContenido] = useState(false);
  const [creatingEpisodio, setCreatingEpisodio] = useState(false);
  const [contenidoFormMessage, setContenidoFormMessage] = useState<Message>(null);
  const [episodioFormMessage, setEpisodioFormMessage] = useState<Message>(null);
  const [message, setMessage] = useState<Message>(null);
  const [mediaJobs, setMediaJobs] = useState<MediaJob[]>([]);
  const [retryingJobId, setRetryingJobId] = useState<string | null>(null);

  // HU14: Reporte de visualizacion state
  const [reporteAnio, setReporteAnio] = useState(new Date().getFullYear());
  const [reporteMes, setReporteMes] = useState(new Date().getMonth() + 1);
  const [reporte, setReporte] = useState<ReporteVisualizacion | null>(null);
  const [reporteLoading, setReporteLoading] = useState(false);
  const [permissionSavingId, setPermissionSavingId] = useState<number | null>(null);
  const [accountDeletingId, setAccountDeletingId] = useState<number | null>(null);
  const isRootAdmin = account.id === ROOT_ADMIN_ID;

  const selectedContenido = useMemo(
    () => contenidos.find((contenido) => contenido.id === Number(selectedContenidoId)),
    [contenidos, selectedContenidoId]
  );
  const selectedEpisodeCreateContenido = useMemo(
    () => contenidos.find((contenido) => contenido.id === Number(episodeCreateContenidoId)),
    [contenidos, episodeCreateContenidoId]
  );
  const selectedEpisodeBrowserContenido = useMemo(
    () => contenidos.find((contenido) => contenido.id === Number(episodeBrowserContenidoId)),
    [contenidos, episodeBrowserContenidoId]
  );
  const selectedUpdateContenido = useMemo(
    () => contenidos.find((contenido) => contenido.id === Number(updateContenidoId)),
    [contenidos, updateContenidoId]
  );

  const series = contenidos.filter((contenido) => contenido.tipo === "serie");

  const loadBaseData = async () => {
    setLoading(true);
    try {
      const [contentData, generoData] = await Promise.all([
        apiRequest<Contenido[]>("/contenidos").catch((error) => {
          setMessage({
            type: "error",
            text: error instanceof Error ? error.message : "No se pudieron cargar los contenidos",
          });
          return [];
        }),
        apiRequest<Genero[]>("/generos"),
      ]);
      setContenidos(dedupeById(contentData));
      setGeneros(generoData);
      if (isRootAdmin) {
        const accountData = await apiRequest<AuthAccount[]>("/cuentas");
        setCuentas(accountData);
      } else {
        setCuentas([]);
      }
    } catch (error) {
      setMessage({
        type: "error",
        text: error instanceof Error ? error.message : "No se pudo cargar la consola admin",
      });
    } finally {
      setLoading(false);
    }
    loadMediaJobs();
  };

  useEffect(() => {
    loadBaseData();
  }, [isRootAdmin]);

  useEffect(() => {
    if (activeTab === "permisos" && !isRootAdmin) {
      setActiveTab("crear");
    }
  }, [activeTab, isRootAdmin]);

  useEffect(() => {
    setUpdateContenidoVideoName("");
    setUpdateContenidoPortadaName("");
  }, [updateContenidoId]);

  useEffect(() => {
    if (!selectedContenidoId) {
      setTemporadas([]);
      return;
    }

    apiRequest<Temporada[]>(`/contenidos/${selectedContenidoId}/temporadas`)
      .then(setTemporadas)
      .catch(() => setTemporadas([]));
  }, [selectedContenidoId]);

  useEffect(() => {
    if (!selectedTemporadaId) {
      setEpisodios([]);
      return;
    }

    apiRequest<Episodio[]>(`/temporadas/${selectedTemporadaId}/episodios`)
      .then(setEpisodios)
      .catch(() => setEpisodios([]));
  }, [selectedTemporadaId]);

  useEffect(() => {
    if (!episodeCreateContenidoId) {
      setEpisodeCreateTemporadas([]);
      setEpisodeCreateTemporadaId("");
      return;
    }

    apiRequest<Temporada[]>(`/contenidos/${episodeCreateContenidoId}/temporadas`)
      .then((data) => {
        setEpisodeCreateTemporadas(data);
        setEpisodeCreateTemporadaId((current) =>
          current && data.some((temporada) => temporada.id === Number(current)) ? current : ""
        );
      })
      .catch(() => {
        setEpisodeCreateTemporadas([]);
        setEpisodeCreateTemporadaId("");
      });
  }, [episodeCreateContenidoId]);

  useEffect(() => {
    if (!episodeBrowserContenidoId) {
      setEpisodeBrowserTemporadas([]);
      setEpisodeBrowserTemporadaId("");
      setEpisodeBrowserEpisodios([]);
      return;
    }

    apiRequest<Temporada[]>(`/contenidos/${episodeBrowserContenidoId}/temporadas`)
      .then((data) => {
        setEpisodeBrowserTemporadas(data);
        setEpisodeBrowserTemporadaId((current) =>
          current && data.some((temporada) => temporada.id === Number(current)) ? current : ""
        );
      })
      .catch(() => {
        setEpisodeBrowserTemporadas([]);
        setEpisodeBrowserTemporadaId("");
        setEpisodeBrowserEpisodios([]);
      });
  }, [episodeBrowserContenidoId]);

  useEffect(() => {
    if (!episodeBrowserTemporadaId) {
      setEpisodeBrowserEpisodios([]);
      return;
    }

    apiRequest<Episodio[]>(`/temporadas/${episodeBrowserTemporadaId}/episodios`)
      .then(setEpisodeBrowserEpisodios)
      .catch(() => setEpisodeBrowserEpisodios([]));
  }, [episodeBrowserTemporadaId]);

  const handleLogout = () => {
    logout();
    onLogout();
  };

  const showOk = (text: string) => setMessage({ type: "ok", text });

  async function loadMediaJobs() {
    try {
      const data = await listMediaJobs(20);
      setMediaJobs(data);
    } catch {
      setMediaJobs([]);
    }
  }

  // Pollea el estado de un job de transcodificacion hasta READY o FAILED.
  const pollMediaJob = (
    jobId: string,
    onReady: () => void,
    onFailed: (error: string) => void
  ) => {
    const maxPolls = 120;
    let polls = 0;

    const poll = async () => {
      try {
        const job = await getMediaJob(jobId);
        if (job.status === "READY") {
          onReady();
          return;
        }
        if (job.status === "FAILED") {
          onFailed(job.error || "El procesamiento del video fallo");
          return;
        }
      } catch {
        // Red inestable: se sigue intentando hasta el limite de polls.
      }
      polls += 1;
      if (polls >= maxPolls) {
        onFailed("El procesamiento esta tardando demasiado. Revisa el panel de procesamiento.");
        return;
      }
      setTimeout(poll, 5000);
    };

    poll();
  };

  const handleRetryJob = async (jobId: string) => {
    setRetryingJobId(jobId);
    try {
      await retryMediaJob(jobId);
      showOk("Job reintentado. Se reencolo el procesamiento.");
      loadMediaJobs();
      pollMediaJob(
        jobId,
        () => {
          showOk("Video procesado correctamente.");
          loadBaseData();
          loadMediaJobs();
        },
        (error) => setMessage({ type: "error", text: error })
      );
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "No se pudo reintentar el job" });
    } finally {
      setRetryingJobId(null);
    }
  };

  // HU14: Load visualization report
  const loadReporte = async () => {
    setReporteLoading(true);
    try {
      const data = await getReporteVisualizacion(reporteAnio, reporteMes);
      setReporte(data);
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "No se pudo cargar el reporte" });
      setReporte(null);
    } finally {
      setReporteLoading(false);
    }
  };

  const handleGeneroSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const nombre = String(form.get("nombre") || "").trim();
    if (!nombre) return;

    try {
      await apiRequest(`/generos?nombre=${encodeURIComponent(nombre)}`, { method: "POST" });
      formElement.reset();
      showOk("Genero creado");
      loadBaseData();
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "No se pudo crear el genero" });
    }
  };

  const handleContenidoSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setContenidoFormMessage(null);
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const tipo = String(form.get("tipo") || "");
    const titulo = String(form.get("titulo") || "").trim();
    const anio = String(form.get("anio") || "").trim();
    const generosIds = form.getAll("generos_ids").map(String).filter(Boolean);

    if (!titulo) {
      setContenidoFormMessage({ type: "error", text: "Ingresa el titulo del contenido." });
      return;
    }
    if (!anio || Number(anio) < 1900) {
      setContenidoFormMessage({ type: "error", text: "Ingresa un anio valido." });
      return;
    }
    if (generosIds.length === 0) {
      setContenidoFormMessage({ type: "error", text: "Crea y selecciona al menos un genero antes de cargar contenido." });
      return;
    }
    if (!String(form.get("descripcion") || "").trim()) {
      form.delete("descripcion");
    }
    if (form.get("tipo") !== "pelicula") {
      form.delete("video");
    }

    const video = form.get("video");
    if (video instanceof File && video.size === 0) {
      form.delete("video");
    }
    const portada = form.get("portada");
    if (portada instanceof File && portada.size === 0) {
      form.delete("portada");
    }
    if (form.get("tipo") === "pelicula" && !(video instanceof File && video.size > 0)) {
      setContenidoFormMessage({ type: "error", text: "Selecciona un archivo de video para crear la pelicula." });
      return;
    }

    setCreatingContenido(true);
    setContenidoFormMessage({ type: "ok", text: "Subiendo contenido. Esto puede tardar si el video es pesado." });
    try {
      const created = await apiRequest<Contenido>("/contenidos", { method: "POST", body: form });
      formElement.reset();
      setContenidoTipo("pelicula");
      setContenidoVideoName("");
      setContenidoPortadaName("");
      loadBaseData();
      if (created.processing_job_id) {
        setContenidoFormMessage({ type: "ok", text: "Contenido creado. El video se esta procesando en segundo plano." });
        showOk("Contenido creado. El video se esta procesando en segundo plano.");
        loadMediaJobs();
        pollMediaJob(
          created.processing_job_id,
          () => {
            setContenidoFormMessage({ type: "ok", text: "Video procesado correctamente." });
            showOk("Video procesado correctamente.");
            loadBaseData();
            loadMediaJobs();
          },
          (error) => {
            setContenidoFormMessage({ type: "error", text: error });
          }
        );
      } else {
        setContenidoFormMessage(null);
        showOk("Contenido creado");
      }
    } catch (error) {
      setContenidoFormMessage({ type: "error", text: error instanceof Error ? error.message : "No se pudo crear el contenido" });
    } finally {
      setCreatingContenido(false);
    }
  };

  const handleTemporadaSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      await apiRequest("/temporadas", {
        method: "POST",
        body: JSON.stringify({
          contenido_id: Number(form.get("contenido_id")),
          numero: Number(form.get("numero")),
          anio: Number(form.get("anio")),
        }),
      });
      formElement.reset();
      showOk("Temporada creada");
      if (selectedContenidoId) {
        const data = await apiRequest<Temporada[]>(`/contenidos/${selectedContenidoId}/temporadas`);
        setTemporadas(data);
      }
      const contenidoId = String(form.get("contenido_id"));
      if (contenidoId === episodeCreateContenidoId) {
        const data = await apiRequest<Temporada[]>(`/contenidos/${contenidoId}/temporadas`);
        setEpisodeCreateTemporadas(data);
      }
      if (contenidoId === episodeBrowserContenidoId) {
        const data = await apiRequest<Temporada[]>(`/contenidos/${contenidoId}/temporadas`);
        setEpisodeBrowserTemporadas(data);
      }
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "No se pudo crear la temporada" });
    }
  };

  const handleEpisodioSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setEpisodioFormMessage(null);
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const temporadaId = String(form.get("temporada_id") || "").trim();
    const numero = String(form.get("numero") || "").trim();
    const titulo = String(form.get("titulo") || "").trim();
    const video = form.get("video");

    if (!temporadaId) {
      setEpisodioFormMessage({ type: "error", text: "Elegi una serie y una temporada antes de crear el episodio." });
      return;
    }
    if (!numero || Number(numero) < 1) {
      setEpisodioFormMessage({ type: "error", text: "Ingresa un numero de episodio valido." });
      return;
    }
    if (!titulo) {
      setEpisodioFormMessage({ type: "error", text: "Ingresa el titulo del episodio." });
      return;
    }
    if (!(video instanceof File && video.size > 0)) {
      setEpisodioFormMessage({ type: "error", text: "Selecciona un archivo de video para crear el episodio." });
      return;
    }

    setCreatingEpisodio(true);
    setEpisodioFormMessage({ type: "ok", text: "Subiendo episodio. Esto puede tardar si el video es pesado." });
    try {
      const created = await apiRequest<Episodio>("/episodios", { method: "POST", body: form });
      formElement.reset();
      setEpisodioVideoName("");
      if (created.processing_job_id) {
        setEpisodioFormMessage({ type: "ok", text: "Episodio creado. El video se esta procesando en segundo plano." });
        showOk("Episodio creado. El video se esta procesando en segundo plano.");
        loadMediaJobs();
        pollMediaJob(
          created.processing_job_id,
          () => {
            setEpisodioFormMessage({ type: "ok", text: "Video procesado correctamente." });
            showOk("Video procesado correctamente.");
            if (temporadaId === selectedTemporadaId) {
              apiRequest<Episodio[]>(`/temporadas/${temporadaId}/episodios`).then(setEpisodios).catch(() => setEpisodios([]));
            }
            loadMediaJobs();
          },
          (error) => {
            setEpisodioFormMessage({ type: "error", text: error });
          }
        );
      } else {
        setEpisodioFormMessage(null);
        showOk("Episodio creado");
      }
      if (temporadaId === selectedTemporadaId) {
        const data = await apiRequest<Episodio[]>(`/temporadas/${temporadaId}/episodios`);
        setEpisodios(data);
      }
      if (temporadaId === episodeBrowserTemporadaId) {
        const data = await apiRequest<Episodio[]>(`/temporadas/${temporadaId}/episodios`);
        setEpisodeBrowserEpisodios(data);
      }
    } catch (error) {
      setEpisodioFormMessage({ type: "error", text: error instanceof Error ? error.message : "No se pudo crear el episodio" });
    } finally {
      setCreatingEpisodio(false);
    }
  };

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
      const data = await apiRequest<PlaybackResponse>(playbackPath(resource, selectedQuality));
      setTestPlayback({
        ...resource,
        url: getBackendUrl(data.stream_url),
        selectedQuality,
      });
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "No se pudo probar el video" });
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
      const data = await apiRequest<PlaybackResponse>(playbackPath(resource, selectedQuality));
      setTestPlayback({
        ...resource,
        url: getBackendUrl(data.stream_url),
        selectedQuality,
      });
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "No se pudo probar el episodio" });
    }
  };

  const updateTestPlaybackQuality = async (quality: string) => {
    if (!testPlayback) return;

    try {
      const data = await apiRequest<PlaybackResponse>(playbackPath(testPlayback, quality));
      setTestPlayback({
        ...testPlayback,
        selectedQuality: quality,
        url: getBackendUrl(data.stream_url),
      });
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "No se pudo cambiar la calidad" });
    }
  };

  const handleContenidoUpdate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedUpdateContenido) {
      setMessage({ type: "error", text: "Elegí un contenido para modificar." });
      return;
    }

    const form = new FormData(event.currentTarget);
    const tipo = selectedUpdateContenido.tipo;
    const generosIds = form.getAll("generos_ids").map((value) => Number(value)).filter(Boolean);
    const video = form.get("video");

    if (generosIds.length === 0) {
      setMessage({ type: "error", text: "Cada contenido debe tener al menos un género." });
      return;
    }
    if (!String(form.get("descripcion") || "").trim()) {
      form.delete("descripcion");
    }
    if (tipo !== "pelicula") {
      form.delete("video");
    }
    if (video instanceof File && video.size === 0) {
      form.delete("video");
    }
    const portada = form.get("portada");
    if (portada instanceof File && portada.size === 0) {
      form.delete("portada");
    }

    try {
      const updated = await apiRequest<Contenido>(`/contenidos/${selectedUpdateContenido.id}`, {
        method: "PUT",
        body: form,
      });
      setUpdateContenidoVideoName("");
      setUpdateContenidoPortadaName("");
      loadBaseData();
      if (updated.processing_job_id) {
        showOk("Contenido actualizado. El nuevo video se esta procesando en segundo plano.");
        loadMediaJobs();
        pollMediaJob(
          updated.processing_job_id,
          () => {
            showOk("Video procesado correctamente.");
            loadBaseData();
            loadMediaJobs();
          },
          (error) => setMessage({ type: "error", text: error })
        );
      } else {
        showOk("Contenido actualizado");
      }
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "No se pudo modificar el contenido" });
    }
  };

  const handleTemporadaUpdate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await apiRequest(`/temporadas/${Number(form.get("temporada_id"))}`, {
        method: "PUT",
        body: JSON.stringify({
          numero: Number(form.get("numero")),
          anio: Number(form.get("anio")),
        }),
      });
      showOk("Temporada actualizada");
      if (selectedContenidoId) {
        const data = await apiRequest<Temporada[]>(`/contenidos/${selectedContenidoId}/temporadas`);
        setTemporadas(data);
      }
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "No se pudo modificar la temporada" });
    }
  };

  const handleEpisodioUpdate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const video = form.get("video");
      if (video instanceof File && video.size === 0) {
        form.delete("video");
      }
      const updated = await apiRequest<Episodio>(`/episodios/${Number(form.get("episodio_id"))}`, {
        method: "PUT",
        body: form,
      });
      setUpdateEpisodioVideoName("");
      if (updated.processing_job_id) {
        showOk("Episodio actualizado. El nuevo video se esta procesando en segundo plano.");
        loadMediaJobs();
        pollMediaJob(
          updated.processing_job_id,
          () => {
            showOk("Video procesado correctamente.");
            if (selectedTemporadaId) {
              apiRequest<Episodio[]>(`/temporadas/${selectedTemporadaId}/episodios`).then(setEpisodios).catch(() => setEpisodios([]));
            }
            loadMediaJobs();
          },
          (error) => setMessage({ type: "error", text: error })
        );
      } else {
        showOk("Episodio actualizado");
      }
      if (selectedTemporadaId) {
        const data = await apiRequest<Episodio[]>(`/temporadas/${selectedTemporadaId}/episodios`);
        setEpisodios(data);
      }
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "No se pudo modificar el episodio" });
    }
  };

  const handleDelete = async (label: string, path: string, afterDelete?: () => void) => {
    if (!window.confirm(`Eliminar ${label}? Esta accion no se puede deshacer.`)) {
      return;
    }

    try {
      await apiRequest(path, { method: "DELETE" });
      showOk(`${label} eliminado`);
      afterDelete?.();
      loadBaseData();
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : `No se pudo eliminar ${label}` });
    }
  };

  const handleAdminPermissionChange = async (target: AuthAccount, isAdmin: boolean) => {
    if (target.id === ROOT_ADMIN_ID && !isAdmin) {
      setMessage({ type: "error", text: "No se puede quitar permisos al admin principal" });
      return;
    }

    setPermissionSavingId(target.id);
    try {
      const updated = await apiRequest<AuthAccount>(`/cuentas/${target.id}/admin`, {
        method: "PUT",
        body: JSON.stringify({ role: isAdmin ? "admin" : "user" }),
      });
      setCuentas((current) => current.map((cuenta) => (cuenta.id === updated.id ? updated : cuenta)));
      showOk(isAdmin ? `${target.email} ahora es admin` : `${target.email} ya no es admin`);
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "No se pudo cambiar el permiso" });
    } finally {
      setPermissionSavingId(null);
    }
  };

  const handleAdminDeleteAccount = async (target: AuthAccount) => {
    if (target.id === ROOT_ADMIN_ID) {
      setMessage({ type: "error", text: "No se puede eliminar el admin principal" });
      return;
    }

    const confirmed = window.confirm(`Eliminar la cuenta ${target.email}? Se borraran sus perfiles y esta accion no se puede deshacer.`);
    if (!confirmed) return;

    setAccountDeletingId(target.id);
    try {
      await apiRequest(`/cuentas/${target.id}`, { method: "DELETE" });
      setCuentas((current) => current.filter((cuenta) => cuenta.id !== target.id));
      showOk(`Cuenta ${target.email} eliminada`);
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "No se pudo eliminar la cuenta" });
    } finally {
      setAccountDeletingId(null);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur">
        <div className="flex items-center justify-between px-4 py-4 md:px-8">
          <div className="flex items-center gap-4">
            <BrandLogo size="md" />
            <span className="rounded bg-primary/15 px-2 py-1 text-xs font-semibold text-primary">
              Admin
            </span>
          </div>
          <button
            onClick={handleLogout}
            className="flex items-center gap-2 rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <LogOut size={18} />
            Salir
          </button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 md:px-8">
        <section className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div>
            <h1 className="text-3xl font-bold">Consola de catalogo</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Agrega y prueba contenidos, temporadas, episodios y sus atributos.
            </p>
          </div>
          <button
            onClick={loadBaseData}
            disabled={loading}
            className="flex w-fit items-center gap-2 rounded-md bg-secondary px-4 py-2 text-sm font-semibold text-secondary-foreground transition-colors hover:bg-secondary/80 disabled:opacity-50"
          >
            {loading ? <Loader2 size={18} className="animate-spin" /> : <RefreshCw size={18} />}
            Refrescar
          </button>
        </section>

        {message && (
          <div
            className={`rounded-md border px-4 py-3 text-sm ${
              message.type === "ok"
                ? "border-green-700 bg-green-950/40 text-green-300"
                : "border-primary/60 bg-primary/10 text-primary"
            }`}
          >
            {message.text}
          </div>
        )}

        <div className="flex flex-wrap gap-2 rounded-lg border border-border bg-card p-2">
          {[
            ["crear", "Crear"],
            ["modificar", "Modificar"],
            ["eliminar", "Eliminar"],
            ["reportes", "Reportes"],
            ...(isRootAdmin ? ([["permisos", "Permisos"]] as const) : []),
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id as AdminTab)}
              className={`rounded-md px-4 py-2 text-sm font-semibold transition-colors ${
                activeTab === id
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-secondary hover:text-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {activeTab === "crear" && (
          <AdminCrearTab
            generos={generos}
            contenidoTipo={contenidoTipo}
            setContenidoTipo={setContenidoTipo}
            contenidoVideoName={contenidoVideoName}
            contenidoPortadaName={contenidoPortadaName}
            setContenidoVideoName={setContenidoVideoName}
            setContenidoPortadaName={setContenidoPortadaName}
            episodioVideoName={episodioVideoName}
            setEpisodioVideoName={setEpisodioVideoName}
            creatingContenido={creatingContenido}
            creatingEpisodio={creatingEpisodio}
            contenidoFormMessage={contenidoFormMessage}
            episodioFormMessage={episodioFormMessage}
            series={series}
            selectedEpisodeCreateContenido={selectedEpisodeCreateContenido ?? null}
            episodeCreateContenidoId={episodeCreateContenidoId}
            episodeCreateTemporadaId={episodeCreateTemporadaId}
            episodeCreateTemporadas={episodeCreateTemporadas}
            setEpisodeCreateContenidoId={setEpisodeCreateContenidoId}
            setEpisodeCreateTemporadaId={setEpisodeCreateTemporadaId}
            setEpisodeCreateTemporadas={setEpisodeCreateTemporadas}
            onGeneroSubmit={handleGeneroSubmit}
            onContenidoSubmit={handleContenidoSubmit}
            onTemporadaSubmit={handleTemporadaSubmit}
            onEpisodioSubmit={handleEpisodioSubmit}
            setContenidoFormMessage={setContenidoFormMessage}
            setEpisodioFormMessage={setEpisodioFormMessage}
          />
        )}

        <section className="mt-4 rounded-lg border border-border bg-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground">Procesamiento de media</h2>
            <button type="button" onClick={loadMediaJobs} className="admin-button w-fit px-3 py-1.5 text-xs">
              <RefreshCw size={14} />
              Refrescar
            </button>
          </div>
          {mediaJobs.length === 0 ? (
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
                  {mediaJobs.map((job) => (
                    <tr key={job.id} className="border-b border-border/50">
                      <td className="px-2 py-1 capitalize">{job.media_type}</td>
                      <td className="px-2 py-1">{job.target_id}</td>
                      <td className="px-2 py-1">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${
                            job.status === "READY"
                              ? "bg-green-950/60 text-green-300"
                              : job.status === "FAILED"
                                ? "bg-primary/10 text-primary"
                                : job.status === "PROCESSING"
                                  ? "bg-blue-950/60 text-blue-300"
                                  : "bg-secondary text-muted-foreground"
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
                            onClick={() => handleRetryJob(job.id)}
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

        {activeTab === "modificar" && (
          <AdminModificarTab
            contenidos={contenidos}
            generos={generos}
            cuentas={cuentas}
            temporadas={temporadas}
            episodios={episodios}
            selectedContenidoId={selectedContenidoId}
            selectedTemporadaId={selectedTemporadaId}
            episodeCreateContenidoId={episodeCreateContenidoId}
            episodeCreateTemporadaId={episodeCreateTemporadaId}
            episodeCreateTemporadas={episodeCreateTemporadas}
            episodeBrowserContenidoId={episodeBrowserContenidoId}
            episodeBrowserTemporadaId={episodeBrowserTemporadaId}
            episodeBrowserTemporadas={episodeBrowserTemporadas}
            episodeBrowserEpisodios={episodeBrowserEpisodios}
            updateContenidoId={updateContenidoId}
            selectedUpdateContenido={selectedUpdateContenido ?? null}
            contenidoFormMessage={contenidoFormMessage}
            episodioFormMessage={episodioFormMessage}
            message={message}
            loading={loading}
            creatingContenido={creatingContenido}
            creatingEpisodio={creatingEpisodio}
            isRootAdmin={isRootAdmin}
            series={series}
            setContenidoFormMessage={setContenidoFormMessage}
            setEpisodioFormMessage={setEpisodioFormMessage}
            setMessage={setMessage}
            setSelectedContenidoId={setSelectedContenidoId}
            setSelectedTemporadaId={setSelectedTemporadaId}
            setEpisodeCreateContenidoId={setEpisodeCreateContenidoId}
            setEpisodeCreateTemporadaId={setEpisodeCreateTemporadaId}
            setEpisodeCreateTemporadas={setEpisodeCreateTemporadas}
            setEpisodeBrowserContenidoId={setEpisodeBrowserContenidoId}
            setEpisodeBrowserTemporadaId={setEpisodeBrowserTemporadaId}
            setEpisodeBrowserTemporadas={setEpisodeBrowserTemporadas}
            setEpisodeBrowserEpisodios={setEpisodeBrowserEpisodios}
            setUpdateContenidoId={setUpdateContenidoId}
            setContenidoTipo={setContenidoTipo}
            setContenidoVideoName={setContenidoVideoName}
            setContenidoPortadaName={setContenidoPortadaName}
            setUpdateContenidoVideoName={setUpdateContenidoVideoName}
            setUpdateContenidoPortadaName={setUpdateContenidoPortadaName}
            setEpisodioVideoName={setEpisodioVideoName}
            setUpdateEpisodioVideoName={setUpdateEpisodioVideoName}
            updateContenidoVideoName={updateContenidoVideoName}
            updateContenidoPortadaName={updateContenidoPortadaName}
            updateEpisodioVideoName={updateEpisodioVideoName}
            loadBaseData={loadBaseData}
            handleLogout={handleLogout}
            handleGeneroSubmit={handleGeneroSubmit}
            handleContenidoSubmit={handleContenidoSubmit}
            handleTemporadaSubmit={handleTemporadaSubmit}
            handleEpisodioSubmit={handleEpisodioSubmit}
            handleContenidoUpdate={handleContenidoUpdate}
            handleTemporadaUpdate={handleTemporadaUpdate}
            handleEpisodioUpdate={handleEpisodioUpdate}
            handleDelete={handleDelete}
            handleAdminPermissionChange={handleAdminPermissionChange}
            handleAdminDeleteAccount={handleAdminDeleteAccount}
            openPlayback={openPlayback}
            openEpisodePlayback={openEpisodePlayback}
            updateTestPlaybackQuality={updateTestPlaybackQuality}
            testPlayback={testPlayback}
            setTestPlayback={setTestPlayback}
            loadReporte={loadReporte}
            loadMediaJobs={loadMediaJobs}
            handleRetryJob={handleRetryJob}
            mediaJobs={mediaJobs}
            retryingJobId={retryingJobId}
            reporte={reporte}
            reporteLoading={reporteLoading}
            reporteAnio={reporteAnio}
            reporteMes={reporteMes}
            setReporteAnio={setReporteAnio}
            setReporteMes={setReporteMes}
            permissionSavingId={permissionSavingId}
            accountDeletingId={accountDeletingId}
            showOk={showOk}
          />
        )}

        {activeTab === "eliminar" && (
          <AdminEliminarTab
            generos={generos}
            contenidos={contenidos}
            temporadas={temporadas}
            episodios={episodios}
            handleDelete={handleDelete}
            setTemporadas={setTemporadas}
            setEpisodios={setEpisodios}
          />
        )}

        {/* HU14: Tab de Reportes de Visualizacion */}
        {activeTab === "reportes" && (
          <AdminReportesTab
            reporte={reporte}
            reporteLoading={reporteLoading}
            reporteAnio={reporteAnio}
            reporteMes={reporteMes}
            setReporteAnio={setReporteAnio}
            setReporteMes={setReporteMes}
            loadReporte={loadReporte}
          />
        )}

        {activeTab === "permisos" && isRootAdmin && (
          <AdminPermisosTab
            cuentas={cuentas}
            isRootAdmin={isRootAdmin}
            handleAdminPermissionChange={handleAdminPermissionChange}
            handleAdminDeleteAccount={handleAdminDeleteAccount}
            permissionSavingId={permissionSavingId}
            accountDeletingId={accountDeletingId}
          />
        )}

        <AdminCatalogBrowser
          contenidos={contenidos}
          series={series}
          episodios={episodios}
          selectedEpisodeBrowserContenido={selectedEpisodeBrowserContenido}
          episodeBrowserTemporadas={episodeBrowserTemporadas}
          episodeBrowserEpisodios={episodeBrowserEpisodios}
          episodeBrowserContenidoId={episodeBrowserContenidoId}
          episodeBrowserTemporadaId={episodeBrowserTemporadaId}
          testPlayback={testPlayback}
          loading={loading}
          onRefresh={loadBaseData}
          onOpenPlayback={openPlayback}
          onOpenEpisodePlayback={openEpisodePlayback}
          onUpdateTestPlaybackQuality={updateTestPlaybackQuality}
          onSetTestPlayback={setTestPlayback}
          onSetEpisodeBrowserContenidoId={setEpisodeBrowserContenidoId}
          onSetEpisodeBrowserTemporadaId={setEpisodeBrowserTemporadaId}
        />

        {episodios.length > 0 && (
          <AdminPanel title="Episodios de la temporada seleccionada">
            <div className="grid gap-2">
              {episodios.map((episodio) => (
                <div key={episodio.id} className="rounded-md bg-secondary px-3 py-2 text-sm text-muted-foreground">
                  ID {episodio.id} - E{episodio.numero} - {episodio.titulo} - {episodio.duracion_min} min
                </div>
              ))}
            </div>
          </AdminPanel>
        )}
      </main>
    </div>
  );
}
