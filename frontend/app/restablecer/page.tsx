"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Check, Eye, EyeOff, Loader2 } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { apiRequest } from "@/lib/api";

function RestablecerContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tokenParam = searchParams.get("token") || "";

  const [token, setToken] = useState(tokenParam);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [message, setMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    if (!token) {
      setMessage("Falta el token. Usa el enlace del email o pega el token.");
      return;
    }
    if (password !== confirm) {
      setMessage("Las contrasenas no coinciden");
      return;
    }
    if (password.length < 8) {
      setMessage("La contrasena debe tener al menos 8 caracteres");
      return;
    }

    setStatus("loading");
    try {
      await apiRequest("/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ token, password }),
      });
      setStatus("done");
    } catch (err) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : "No se pudo restablecer la contrasena");
    }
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

          {status === "done" ? (
            <div className="flex flex-col items-center gap-4 py-4">
              <div className="w-14 h-14 rounded-full bg-primary/15 flex items-center justify-center">
                <Check size={28} className="text-primary" />
              </div>
              <div className="text-center">
                <h3 className="text-lg font-semibold text-foreground">Contrasena actualizada</h3>
                <p className="text-sm text-muted-foreground mt-1">
                  Ya podes iniciar sesion con tu nueva contrasena.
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
          ) : (
            <>
              <div className="text-center">
                <h3 className="text-lg font-semibold text-foreground">Nueva contrasena</h3>
                <p className="text-sm text-muted-foreground mt-1">
                  Elegi una contrasena nueva para tu cuenta.
                </p>
              </div>

              {message && <p className="text-primary text-sm text-center">{message}</p>}

              <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                <div>
                  <label htmlFor="reset-token" className="block text-sm font-medium text-foreground mb-2">
                    Token
                  </label>
                  <input
                    id="reset-token"
                    type="text"
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    className="w-full px-4 py-3 bg-secondary text-foreground rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-primary placeholder:text-muted-foreground"
                    placeholder="Pega el token del email"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="reset-password" className="block text-sm font-medium text-foreground mb-2">
                    Nueva contrasena
                  </label>
                  <div className="relative">
                    <input
                      id="reset-password"
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full px-4 py-3 bg-secondary text-foreground rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-primary placeholder:text-muted-foreground pr-12"
                      placeholder="Minimo 8 caracteres"
                      required
                      minLength={8}
                      disabled={status === "loading"}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      aria-label={showPassword ? "Ocultar contrasena" : "Mostrar contrasena"}
                    >
                      {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="reset-confirm" className="block text-sm font-medium text-foreground mb-2">
                    Confirmar contrasena
                  </label>
                  <div className="relative">
                    <input
                      id="reset-confirm"
                      type={showPassword ? "text" : "password"}
                      value={confirm}
                      onChange={(e) => setConfirm(e.target.value)}
                      className="w-full px-4 py-3 bg-secondary text-foreground rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-primary placeholder:text-muted-foreground pr-12"
                      placeholder="Repeti la contrasena"
                      required
                      disabled={status === "loading"}
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={status === "loading"}
                  className="w-full py-3 bg-primary text-primary-foreground font-semibold rounded-lg hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {status === "loading" ? (
                    <>
                      <Loader2 size={20} className="animate-spin" />
                      Guardando...
                    </>
                  ) : (
                    "Restablecer contrasena"
                  )}
                </button>
              </form>

              <button
                type="button"
                onClick={() => router.push("/login")}
                className="flex items-center justify-center gap-2 text-sm text-muted-foreground hover:text-foreground"
              >
                <ArrowLeft size={16} />
                Volver
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function RestablecerPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-background">
          <Loader2 className="w-12 h-12 animate-spin text-primary" />
        </div>
      }
    >
      <RestablecerContent />
    </Suspense>
  );
}