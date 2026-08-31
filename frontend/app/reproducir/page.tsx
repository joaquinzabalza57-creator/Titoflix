"use client";

import { Suspense, useEffect, useRef, useCallback, useState } from "react";
import Hls from "hls.js";
import { useSearchParams, useRouter } from "next/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { reportarVista, beaconVista, getPlayback } from "@/lib/api";

// Report progress every N seconds of playback time
const REPORT_INTERVAL_SECONDS = 5;
// Threshold to mark as terminado (90%)
const TERMINADO_THRESHOLD = 0.9;

function ReproducirContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isAuthenticated, isLoading, profile, account } = useAuth();

  const streamUrl = searchParams.get("url");
  const title = searchParams.get("title") || "Reproduciendo";
  const contenidoId = searchParams.get("contenido_id");
  const episodioId = searchParams.get("episodio_id");
  const startAt = Number(searchParams.get("t") || 0);

const videoRef = useRef<HTMLVideoElement>(null);
  const lastReportedRef = useRef<number>(-REPORT_INTERVAL_SECONDS);
  const reportedTerminadoRef = useRef(false);
  const hlsRef = useRef<Hls | null>(null);

  const [levels, setLevels] = useState<Array<{ index: number; height: number }>>([]);
  const [currentQuality, setCurrentQuality] = useState("Auto");
  const [showQualityMenu, setShowQualityMenu] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  // Re-pide /playback al backend cuando el token HLS (TTL 12 h) o las
  // URLs firmadas de los segmentos (TTL 10 min) expiran. hls.js
  // re-fetch el master playlist cada targetDuration segundos (6 s), asi
  // que en sesiones largas las URLs se renuevan solas. Solo si falla
  // un segmento recurrimos al backend. Preserva currentTime y paused.
  const refreshPlaybackUrl = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    const restoreAt = video.currentTime;
    const wasPaused = video.paused;
    const resourceId = contenidoId
      ? Number(contenidoId)
      : episodioId
        ? Number(episodioId)
        : null;
    const resourceType: "contenido" | "episodio" | null = contenidoId
      ? "contenido"
      : episodioId
        ? "episodio"
        : null;
    if (!resourceId || !resourceType) return;
    let seekApplied = false;
    try {
      const fresh = await getPlayback(resourceType, resourceId, profile!.id);
      if (!hlsRef.current || !fresh.hls_url) return;
      hlsRef.current.destroy();
      const newHls = new Hls({ enableWorker: true });
      hlsRef.current = newHls;
      wireHls(newHls);
      newHls.attachMedia(video);
      newHls.loadSource(fresh.hls_url);
      // Solo el primer FRAG_LOADED: restablece currentTime y reanuda.
      // Despues dejamos que el usuario controle la barra.
      newHls.on(Hls.Events.FRAG_LOADED, () => {
        if (seekApplied) return;
        seekApplied = true;
        video.currentTime = restoreAt;
        if (!wasPaused) video.play().catch(() => {});
      });
    } catch {
      setPlaybackError("No se pudo refrescar la sesion de reproduccion. Reintentando...");
      // El siguiente retry de hls.js re-intentara; si falla, el
      // usuario puede tocar 'Reintentar' manualmente.
    }
  }, [contenidoId, episodioId, profile]);

  // Suscribe los listeners estandar de hls.js a una instancia. Llamado
  // para el primer hls y para cada uno que se cree en refreshPlaybackUrl.
  const wireHls = useCallback((h: Hls) => {
    h.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
      const list = data.levels
        .map((level, index) => ({ index, height: level.height || 0 }))
        .filter((item) => item.height > 0)
        .sort((a, b) => b.height - a.height);
      setLevels(list);
    });
    h.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
      const level = data.level;
      if (level === -1) {
        setCurrentQuality("Auto");
      } else {
        const height = h.levels[level]?.height;
        setCurrentQuality(height ? `${height}p` : `Nivel ${level}`);
      }
    });
    h.on(Hls.Events.ERROR, (_event, data) => {
      if (!data.fatal) return;
      if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
        setPlaybackError("Reconectando...");
        void refreshPlaybackUrl();
      } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
        setPlaybackError("Error de reproduccion. Recuperando...");
        h.recoverMediaError();
      } else {
        setPlaybackError("No se pudo cargar el video.");
      }
    });
  }, [refreshPlaybackUrl]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !streamUrl || !streamUrl.includes(".m3u8")) return;
    if (video.canPlayType("application/vnd.apple.mpegurl")) {
      // HLS nativo (Safari/iOS): sin selector de calidad via hls.js.
      video.src = streamUrl;
      return;
    }
    if (!Hls.isSupported()) return;

    const hls = new Hls({ enableWorker: true });
    hlsRef.current = hls;
    wireHls(hls);

    hls.loadSource(streamUrl);
    hls.attachMedia(video);

    return () => {
      hlsRef.current = null;
      hls.destroy();
    };
  }, [streamUrl, wireHls]);

  useEffect(() => {
    if (isLoading) return;

    if (!isAuthenticated) {
      router.replace("/login");
      return;
    }

    if (account?.role === "admin") {
      router.replace("/admin");
      return;
    }

    if (!profile) {
      router.replace("/perfiles");
      return;
    }
  }, [isAuthenticated, isLoading, account, profile, router]);

  // HU6: report progress via POST /perfiles/{id}/vistas
  const reportProgress = useCallback(
    async (segundos: number, terminado: boolean, keepalive = false) => {
      if (!profile?.id) return;
      if (!contenidoId && !episodioId) return;

      try {
        const payload: {
          contenido_id?: number;
          episodio_id?: number;
          segundos_vistos: number;
          terminado?: boolean;
        } = {
          segundos_vistos: Math.floor(segundos),
          terminado,
        };
        if (episodioId) {
          payload.episodio_id = Number(episodioId);
        } else if (contenidoId) {
          payload.contenido_id = Number(contenidoId);
        }
        await reportarVista(profile.id, payload, keepalive);
      } catch {
        // Silently ignore progress report errors — they shouldn't interrupt playback
      }
    },
    [profile, contenidoId, episodioId]
  );

  const handleTimeUpdate = useCallback(() => {
    const video = videoRef.current;
    if (!video || !video.duration || isNaN(video.duration)) return;

    const current = video.currentTime;
    const duration = video.duration;
    const progress = current / duration;

    // Mark terminado once at 90%+
    if (progress >= TERMINADO_THRESHOLD && !reportedTerminadoRef.current) {
      reportedTerminadoRef.current = true;
      reportProgress(current, true);
      lastReportedRef.current = current;
      return;
    }

    // Report every REPORT_INTERVAL_SECONDS
    if (current - lastReportedRef.current >= REPORT_INTERVAL_SECONDS) {
      lastReportedRef.current = current;
      reportProgress(current, false);
    }
  }, [reportProgress]);

  const handleLoadedMetadata = useCallback(() => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(startAt) || startAt < 0) return;
    if (!video.duration || startAt < video.duration) {
      video.currentTime = startAt;
      lastReportedRef.current = startAt;
    }
  }, [startAt]);

  // Report final position on pause / before unload
  const handlePause = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    reportProgress(video.currentTime, false);
    lastReportedRef.current = video.currentTime;
  }, [reportProgress]);

  useEffect(() => {
    const handleUnload = () => {
      const video = videoRef.current;
      if (!video) return;
      // sendBeacon survives unload reliably (the only API the browser
      // commits to delivering when the tab is closing). Falls back to
      // fetch+keepalive if sendBeacon isn't available (older Safari).
      const payload = {
        contenido_id: contenidoId ? Number(contenidoId) : undefined,
        episodio_id: episodioId ? Number(episodioId) : undefined,
        segundos_vistos: Math.floor(video.currentTime),
        terminado: false,
      } as Parameters<typeof beaconVista>[1];
      if (!beaconVista(profile!.id, payload)) {
        reportProgress(video.currentTime, false, true);
      }
    };
    // pagehide is the modern, bfcache-aware event. beforeunload stays
    // for browsers that don't fire pagehide on tab close.
    window.addEventListener("pagehide", handleUnload);
    window.addEventListener("beforeunload", handleUnload);
    return () => {
      window.removeEventListener("pagehide", handleUnload);
      window.removeEventListener("beforeunload", handleUnload);
    };
  }, [reportProgress, profile, contenidoId, episodioId]);

  const handleRetry = useCallback(() => {
    setPlaybackError(null);
    const hls = hlsRef.current;
    if (hls) {
      hls.startLoad();
    } else {
      const video = videoRef.current;
      if (video && streamUrl) {
        video.load();
      }
    }
  }, [streamUrl]);

  const handleQualityChange = useCallback((index: number) => {
    const hls = hlsRef.current;
    if (!hls) return;
    hls.currentLevel = index;
    setShowQualityMenu(false);
  }, []);

  const handleBack = () => {
    // Report current position before navigating away
    const video = videoRef.current;
    if (video) reportProgress(video.currentTime, false);
    router.back();
  };

  if (isLoading) {
    return (
      <div className="fixed inset-0 z-50 bg-black flex items-center justify-center">
        <Loader2 className="w-12 h-12 animate-spin text-primary" />
      </div>
    );
  }

  if (!streamUrl) {
    return (
      <div className="fixed inset-0 z-50 bg-black flex flex-col items-center justify-center gap-4">
        <p className="text-white">No se especifico un video para reproducir.</p>
        <button onClick={handleBack} className="text-primary hover:underline">
          Volver
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-black flex flex-col">
      {/* Header overlay */}
      <div className="absolute top-0 left-0 right-0 z-10 p-4 bg-gradient-to-b from-black to-transparent">
        <div className="flex items-center gap-4">
          <button
            onClick={handleBack}
            className="flex items-center gap-2 text-white hover:text-primary transition-colors"
          >
            <ArrowLeft size={24} />
            <span className="font-medium">Volver</span>
          </button>
          <span className="text-white font-medium truncate">{title}</span>
          <div className="flex-1" />
          {levels.length > 0 && (
            <div className="relative">
              <button
                onClick={() => setShowQualityMenu((value) => !value)}
                className="flex items-center gap-1 text-xs font-medium px-2 py-1 rounded bg-black/40 text-white hover:bg-black/60 transition-colors"
              >
                {currentQuality}
              </button>
              {showQualityMenu && (
                <div className="absolute right-0 mt-2 bg-neutral-900 border border-neutral-700 rounded shadow-lg overflow-hidden z-20">
                  <button
                    onClick={() => handleQualityChange(-1)}
                    className="block w-full text-left px-4 py-2 text-sm text-white hover:bg-neutral-800"
                  >
                    Auto
                  </button>
                  {levels.map((item) => (
                    <button
                      key={item.index}
                      onClick={() => handleQualityChange(item.index)}
                      className="block w-full text-left px-4 py-2 text-sm text-white hover:bg-neutral-800"
                    >
                      {item.height}p
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {playbackError && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/70">
          <div className="text-center p-6 bg-neutral-900 rounded-lg border border-neutral-700 max-w-sm">
            <p className="text-white mb-4">{playbackError}</p>
            <button
              onClick={handleRetry}
              className="bg-primary text-black font-medium px-4 py-2 rounded hover:opacity-90"
            >
              Reintentar
            </button>
          </div>
        </div>
      )}

      {/* Video element */}
      <video
        ref={videoRef}
        className="w-full h-full object-contain"
        src={streamUrl.includes(".m3u8") ? undefined : streamUrl}
        controls
        autoPlay
        playsInline
        onTimeUpdate={handleTimeUpdate}
        onPause={handlePause}
        onLoadedMetadata={handleLoadedMetadata}
      >
        Tu navegador no soporta la reproduccion de video.
      </video>
    </div>
  );
}

export default function ReproducirPage() {
  return (
    <Suspense
      fallback={
        <div className="fixed inset-0 z-50 bg-black flex items-center justify-center">
          <Loader2 className="w-12 h-12 animate-spin text-primary" />
        </div>
      }
    >
      <ReproducirContent />
    </Suspense>
  );
}
