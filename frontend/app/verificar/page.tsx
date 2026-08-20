"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, Loader2, Mail, RotateCw } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { apiRequest } from "@/lib/api";

function VerificarContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tokenParam = searchParams.get("token") || "";
  const emailParam = searchParams.get("email") || "";
  const started = useRef(false);

  const [token, setToken] = useState(tokenParam);
  const [email, setEmail] = useState(emailParam);
  const [status, setStatus] = useState<"idle" | "verifying" | "done" | "error">(tokenParam ? "verifying" : "idle");
  const [message, setMessage] = useState<string | null>(null);
  const [resent, setResent] = useState(false);

  const verify = useCallback(async (value: string) => {
    try {
      await apiRequest("/auth/verify-email", {
        method: "POST",
        body: JSON.stringify({ token: value }),
      });
      setStatus("done");
    } catch (err) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : "El token no es valido o expiro");
    }
  }, []);

  // Auto-verify when arriving with ?token= from the email link (guard avoids
  // double-firing the one-time token under React StrictMode).
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (tokenParam) {
      const id = window.setTimeout(() => void verify(tokenParam), 0);
      return () => window.clearTimeout(id);
    }
  }, [tokenParam, verify]);

  const resend = async () => {
    setResent(false);
    setMessage(null);
    if (!email) {
      setMessage("Ingresa tu email para reenviar el link");
      return;
    }
    try {
      await apiRequest("/auth/resend-verification", {
        method: "POST",
        body: JSON.stringify({ email }),
      });
      setResent(true);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "No se pudo reenviar el email");
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    if (!token) {
      setMessage("Ingresa el token que recibiste por email");
      return;
    }
    setStatus("verifying");
    void verify(token);
  };

  return (
    <div className="relative min-h-screen w-full flex items-center justify-center py-10">
      <div
        className="absolute inset-0 bg-cover bg-center"
        style={{
          backgroundImage: `linear-gradient(to bottom, rgba(0,0,0,0.75), rgba(0,0,0,0.92)),
            url('https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=1920&q=80')`,
        }}
      />

      <div className="relative z-10 w-full max-w-md mx-4">
        <div className="bg-card/95 backdrop-blur-sm rounded-xl p-8 flex flex-col gap-6">
          <div className="flex justify-center">
            <BrandLogo size="lg" />
          </div>

          {status === "done" && (
            <div className="flex flex-col items-center gap-4 py-4">
              <div className="w-14 h-14 rounded-full bg-primary/15 flex items-center justify-center">
                <Check size={28} className="text-primary" />
              </div>
              <div className="text-center">
                <h3 className="text-lg font-semibold text-foreground">Email verificado</h3>
                <p className="text-sm text-muted-foreground mt-1">
                  Tu cuenta ya esta verificada. Ya podes iniciar sesion.
                </p>
              </div>
              <button
                type="button"
                onClick={() => router.push("/login")}
                className="w-full py-3 bg-primary text-primary-foreground font-semibold rounded-lg hover:bg-primary/90 transition-colors"
              >
                Ir a iniciar sesion
              </button>
            </div>
          )}

          {status === "verifying" && (
            <div className="flex flex-col items-center gap-4 py-8">
              <Loader2 className="w-10 h-10 animate-spin text-primary" />
              <p className="text-sm text-muted-foreground">Verificando tu cuenta...</p>
            </div>
          )}

          {(status === "idle" || status === "error") && (
            <>
              <div className="flex flex-col items-center gap-3 text-center">
                <div className="w-14 h-14 rounded-full bg-primary/15 flex items-center justify-center">
                  <Mail size={28} className="text-primary" />
                </div>
                <h3 className="text-lg font-semibold text-foreground">Verifica tu email</h3>
                <p className="text-sm text-muted-foreground">
                  Ingresa el token que te enviamos por email, o pega el enlace completo de
                  verificacion.
                </p>
              </div>

              {message && <p className="text-primary text-sm text-center">{message}</p>}

              <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                <div>
                  <label htmlFor="verify-token" className="block text-sm font-medium text-foreground mb-2">
                    Token
                  </label>
                  <input
                    id="verify-token"
                    type="text"
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    className="w-full px-4 py-3 bg-secondary text-foreground rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-primary placeholder:text-muted-foreground"
                    placeholder="Pega el token"
                    required
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-3 bg-primary text-primary-foreground font-semibold rounded-lg hover:bg-primary/90 transition-colors flex items-center justify-center gap-2"
                >
                  Verificar
                </button>
              </form>

              <div className="border-t border-border pt-4 flex flex-col gap-3">
                <label htmlFor="verify-email" className="block text-sm font-medium text-foreground">
                  No recibiste el email?
                </label>
                <div className="flex flex-col gap-2">
                  <input
                    id="verify-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-4 py-3 bg-secondary text-foreground rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-primary placeholder:text-muted-foreground"
                    placeholder="tu@email.com"
                  />
                  <button
                    type="button"
                    onClick={() => void resend()}
                    className="w-full py-3 bg-secondary text-secondary-foreground font-semibold rounded-lg hover:bg-secondary/80 transition-colors flex items-center justify-center gap-2"
                  >
                    <RotateCw size={16} />
                    Reenviar email
                  </button>
                  {resent && (
                    <p className="text-sm text-muted-foreground text-center">
                      Email reenviado. Revisa tu bandeja de entrada.
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => router.push("/login")}
                className="text-sm text-muted-foreground hover:text-foreground underline"
              >
                Volver a iniciar sesion
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function VerificarPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-background">
          <Loader2 className="w-12 h-12 animate-spin text-primary" />
        </div>
      }
    >
      <VerificarContent />
    </Suspense>
  );
}