"use client";

import { useState } from "react";
import { Check, Loader2, Trash2, Upload } from "lucide-react";
import { apiRequest, getAssetUrl, setSelectedProfile, MAX_UPLOAD_SIZE } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { AuthAccount, Profile } from "@/lib/types";
import { Modal } from "./Modal";

export interface AccountSettingsModalProps {
  account: AuthAccount;
  profile: Profile | null;
  onClose: () => void;
  onDeleted: () => void;
  onSaved: () => void;
}

export function cropImageToSquareDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("No se pudo leer la imagen"));
    reader.onload = () => {
      const source = typeof reader.result === "string" ? reader.result : "";
      const image = new Image();
      image.onerror = () => reject(new Error("No se pudo cargar la imagen"));
      image.onload = () => {
        const size = Math.min(image.naturalWidth, image.naturalHeight);
        const sourceX = Math.max(0, (image.naturalWidth - size) / 2);
        const sourceY = Math.max(0, (image.naturalHeight - size) / 2);
        const canvas = document.createElement("canvas");
        canvas.width = 512;
        canvas.height = 512;
        const context = canvas.getContext("2d");
        if (!context) {
          reject(new Error("No se pudo preparar la imagen"));
          return;
        }
        context.drawImage(image, sourceX, sourceY, size, size, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.9));
      };
      image.src = source;
    };
    reader.readAsDataURL(file);
  });
}

export function AccountSettingsModal({
  account,
  profile,
  onClose,
  onDeleted,
  onSaved,
}: AccountSettingsModalProps) {
  const { selectProfile } = useAuth();
  const [email, setEmail] = useState(account.email);
  const [password, setPassword] = useState("");
  const [name, setName] = useState(profile?.nombre || "");
  const [pin, setPin] = useState("");
  const [avatar, setAvatar] = useState<string | null>(profile?.avatar || null);
  const [esInfantil, setEsInfantil] = useState(profile?.es_infantil || false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const handleAvatarChange = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_UPLOAD_SIZE) {
      const allowedMB = Math.round((MAX_UPLOAD_SIZE / 1024 / 1024) * 10) / 10;
      setError(`El archivo es demasiado grande. Tamano maximo: ${allowedMB}MB.`);
      return;
    }
    setError(null);
    try {
      setAvatar(await cropImageToSquareDataUrl(file));
    } catch {
      setError("No se pudo procesar la imagen del avatar");
    }
  };

  const deleteAccount = async () => {
    const confirmed = window.confirm(
      "Eliminar tu cuenta? Se borraran tus perfiles y esta accion no se puede deshacer."
    );
    if (!confirmed) return;

    setError(null);
    setDeleting(true);
    try {
      await apiRequest(`/cuentas/${account.id}`, { method: "DELETE" });
      onDeleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo eliminar la cuenta");
    } finally {
      setDeleting(false);
    }
  };

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (pin && !/^\d{4}$/.test(pin)) {
      setError("El PIN debe tener 4 digitos");
      return;
    }
    setSaving(true);
    try {
      await apiRequest(`/cuentas/${account.id}`, {
        method: "PUT",
        body: JSON.stringify({
          email,
          password: password || undefined,
        }),
      });
      if (profile) {
        const updated = await apiRequest<Profile>(`/cuentas/perfiles/${profile.id}`, {
          method: "PUT",
          body: JSON.stringify({
            nombre: name,
            pin: pin || undefined,
            avatar,
            es_infantil: esInfantil,
          }),
        });
        const updatedProfile = { id: updated.id, nombre: updated.nombre, avatar: updated.avatar };
        setSelectedProfile(updatedProfile);
        selectProfile(updatedProfile);
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudieron guardar los ajustes");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="Ajustes de cuenta" onClose={onClose}>
      <form onSubmit={save} className="grid gap-4">
        <label className="grid gap-2 text-sm text-foreground">
          Email
          <input className="admin-input" value={email} onChange={(event) => setEmail(event.target.value)} />
        </label>
        <label className="grid gap-2 text-sm text-foreground">
          Nueva contrasena
          <input
            className="admin-input"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            type="password"
            placeholder="Dejar vacia para conservar"
          />
        </label>
        {profile && (
          <>
            <div className="border-t border-border pt-4" />
            <label className="grid gap-2 text-sm text-foreground">
              Nombre del perfil
              <input className="admin-input" value={name} onChange={(event) => setName(event.target.value)} />
            </label>
            <label className="grid gap-2 text-sm text-foreground">
              Nuevo PIN del perfil
              <input
                className="admin-input"
                value={pin}
                onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 4))}
                placeholder="Dejar vacio para conservar"
                inputMode="numeric"
              />
            </label>
            <div className="flex items-center gap-3">
              <input
                id="settings-es-infantil"
                type="checkbox"
                checked={esInfantil}
                onChange={(event) => setEsInfantil(event.target.checked)}
                className="h-5 w-5 rounded border-border bg-secondary text-primary focus:ring-primary"
              />
              <label htmlFor="settings-es-infantil" className="text-sm text-foreground">
                Es un perfil infantil (solo contenido ATP)
              </label>
            </div>
            <div className="grid gap-2">
              <span className="text-sm text-foreground">Avatar del perfil</span>
              <input
                id="settings-avatar-input"
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(event) => handleAvatarChange(event.target.files?.[0])}
              />
              <label
                htmlFor="settings-avatar-input"
                className="flex cursor-pointer items-center justify-center gap-2 rounded-md border border-border bg-secondary px-4 py-2 text-sm font-semibold text-secondary-foreground transition-colors hover:bg-secondary/80"
              >
                <Upload size={16} />
                Subir foto
              </label>
            </div>
            <div className="flex items-center gap-3 rounded-lg border border-border bg-secondary/35 p-3">
              <div className="h-24 w-24 overflow-hidden rounded-lg border border-border bg-secondary">
                {avatar ? (
                  <img src={getAssetUrl(avatar) || ""} alt="" className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-xs text-muted-foreground">
                    Avatar
                  </div>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                La imagen se encuadra automaticamente en formato cuadrado.
              </p>
            </div>
          </>
        )}
        {error && <p className="text-sm text-primary">{error}</p>}
        <button className="admin-button justify-center" disabled={saving}>
          {saving ? <Loader2 size={18} className="animate-spin" /> : <Check size={18} />}
          Guardar
        </button>
        <div className="border-t border-border pt-4">
          <button
            type="button"
            onClick={deleteAccount}
            disabled={saving || deleting}
            className="flex w-full items-center justify-center gap-2 rounded-md border border-primary/60 bg-primary/10 px-4 py-2 text-sm font-semibold text-primary transition-colors hover:bg-primary/15 disabled:opacity-50"
          >
            {deleting ? <Loader2 size={18} className="animate-spin" /> : <Trash2 size={18} />}
            Eliminar cuenta
          </button>
        </div>
      </form>
    </Modal>
  );
}
