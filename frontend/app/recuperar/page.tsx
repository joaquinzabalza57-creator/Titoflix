"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2, MailCheck } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { apiRequest } from "@/lib/api";

export default function RecuperarPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatus("loading");
    try {
      await apiRequest("/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email }),
      });
      setStatus("done");
    } catch (err) {
      setStatus("idle");
      setError(err instanceof Error ? err.message : "No se pudo enviar el email");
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
                <MailCheck size={28} className="text-primary" />
              </div>
              <div className="text-center">
                <h3 className="text-lg font-semibold text-foreground">Revisa tu email</h3>
                <p className="text-sm text-muted-foreground mt-1">
                  Si existe una cuenta con ese email, te enviamos un link para restablecer tu
                  contrasena.
                </p>
              </div>
              <button
                type="button"
                onClick={() => router.push("/login")}
                className="w-full py-3 bg-primary text-primary-foreground font-semibold rounded-lg hover:bg-primary/90 transition-colors"
              >
                Volver a iniciar sesion
              </button>
            </div>
          ) : (
            <>
              <div className="text-center">
                <h3 className="text-lg font-semibold text-foreground">Recuperar contrasena</h3>
                <p className="text-sm text-muted-foreground mt-1">
                  Ingresa tu email y te enviaremos un link para restablecer tu contrasena.
                </p>
              </div>

              {error && <p className="text-primary text-sm text-center">{error}</p>}

              <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                <div>
                  <label htmlFor="recover-email" className="block text-sm font-medium text-foreground mb-2">
                    Email
                  </label>
                  <input
                    id="recover-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-4 py-3 bg-secondary text-foreground rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-primary placeholder:text-muted-foreground"
                    placeholder="tu@email.com"
                    required
                    disabled={status === "loading"}
                  />
                </div>

                <button
                  type="submit"
                  disabled={status === "loading"}
                  className="w-full py-3 bg-primary text-primary-foreground font-semibold rounded-lg hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {status === "loading" ? (
                    <>
                      <Loader2 size={20} className="animate-spin" />
                      Enviando...
                    </>
                  ) : (
                    "Enviar link"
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