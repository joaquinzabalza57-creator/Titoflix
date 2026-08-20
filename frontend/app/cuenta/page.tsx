"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2, LogOut, MonitorSmartphone, ShieldX } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { apiRequest, setToken } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

interface SessionItem {
  id: string;
  device_name: string;
  created_at: string;
  last_used_at: string;
  expires_at: string;
  current: boolean;
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("es-AR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function CuentaPage() {
  const router = useRouter();
  const { account, isAuthenticated, isLoading, logout } = useAuth();
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  useEffect(() => {
    if (isLoading) return;
    if (!isAuthenticated) {
      router.replace("/login");
    }
  }, [isAuthenticated, isLoading, router]);

  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    (async () => {
      try {
        const data = await apiRequest<SessionItem[]>("/auth/sessions");
        if (!cancelled) setSessions(data);
      } catch {
        if (!cancelled) setSessions([]);
      } finally {
        if (!cancelled) setSessionsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  const revoke = async (id: string) => {
    setRevokingId(id);
    setMessage(null);
    try {
      await apiRequest(`/auth/sessions/${id}/revoke`, { method: "POST" });
      setSessions((current) => current.filter((session) => session.id !== id));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "No se pudo revocar la sesion");
    } finally {
      setRevokingId(null);
    }
  };

  const logoutAll = async () => {
    setMessage(null);
    try {
      await apiRequest("/auth/logout-all", { method: "POST" });
    } catch {
      // Best effort: the refresh cookie is deleted client-side below anyway.
    }
    setToken(null);
    logout();
    router.push("/login");
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="w-12 h-12 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="relative min-h-screen w-full py-10">
      <div
        className="absolute inset-0 bg-cover bg-center"
        style={{
          backgroundImage: `linear-gradient(to bottom, rgba(0,0,0,0.8), rgba(0,0,0,0.94)),
            url('https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=1920&q=80')`,
        }}
      />

      <div className="relative z-10 w-full max-w-2xl mx-4">
        <div className="flex items-center gap-3 mb-6">
          <button
            type="button"
            onClick={() => router.back()}
            className="flex items-center gap-2 rounded-lg border border-border bg-card/90 px-3 py-2 text-sm font-semibold text-muted-foreground backdrop-blur transition-colors hover:text-foreground"
          >
            <ArrowLeft size={16} />
            Volver
          </button>
          <h1 className="text-2xl font-bold text-foreground">Mi cuenta</h1>
        </div>

        <div className="bg-card/95 backdrop-blur-sm rounded-xl p-8 flex flex-col gap-8">
          <div>
            <h2 className="text-sm font-medium text-muted-foreground uppercase tracking-wide mb-3">
              Cuenta
            </h2>
            <div className="flex items-center gap-4">
              <div className="flex-1">
                <p className="text-lg font-semibold text-foreground">{account?.email}</p>
                <p className="text-sm text-muted-foreground capitalize">Plan {account?.plan}</p>
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-medium text-muted-foreground uppercase tracking-wide">
                Sesiones activas
              </h2>
              <button
                type="button"
                onClick={() => void logoutAll()}
                className="flex items-center gap-2 rounded-lg border border-border bg-secondary px-3 py-2 text-sm font-semibold text-secondary-foreground transition-colors hover:bg-secondary/80"
              >
                <LogOut size={16} />
                Cerrar todas
              </button>
            </div>

            {message && <p className="text-primary text-sm mb-3">{message}</p>}

            {sessionsLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="w-8 h-8 animate-spin text-primary" />
              </div>
            ) : sessions.length === 0 ? (
              <p className="text-sm text-muted-foreground py-6 text-center">
                No hay sesiones activas.
              </p>
            ) : (
              <ul className="flex flex-col gap-3">
                {sessions.map((session) => (
                  <li
                    key={session.id}
                    className="flex items-center gap-4 rounded-lg border border-border bg-secondary/60 p-4"
                  >
                    <div className="w-10 h-10 rounded-full bg-primary/15 flex items-center justify-center shrink-0">
                      <MonitorSmartphone size={20} className="text-primary" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-foreground truncate">
                          {session.device_name}
                        </p>
                        {session.current && (
                          <span className="rounded-full bg-primary/15 px-2 py-0.5 text-xs font-medium text-primary">
                            Este dispositivo
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">
                        Ultima actividad: {formatDate(session.last_used_at)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Creada: {formatDate(session.created_at)} · Vence: {formatDate(session.expires_at)}
                      </p>
                    </div>
                    {!session.current && (
                      <button
                        type="button"
                        onClick={() => void revoke(session.id)}
                        disabled={revokingId === session.id}
                        className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-semibold text-muted-foreground transition-colors hover:text-primary disabled:opacity-50"
                      >
                        {revokingId === session.id ? (
                          <Loader2 size={16} className="animate-spin" />
                        ) : (
                          <ShieldX size={16} />
                        )}
                        Revocar
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}