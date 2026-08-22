"use client";

import { Check, Crown, LogOut, Lock, MonitorSmartphone, Plus, Settings } from "lucide-react";
import { ProfileAvatar } from "@/components/ProfileAvatar";
import type { AuthAccount, Profile } from "@/lib/types";

export interface ProfileMenuProps {
  account: AuthAccount;
  profiles: Profile[];
  selectedProfileId?: number;
  canCreateProfile: boolean;
  message: string | null;
  onProfileClick: (profile: Profile) => void;
  onCreate: () => void;
  onSettings: () => void;
  onSessions: () => void;
  onUpgrade: () => void;
  onLogout: () => void;
}

export function ProfileMenu({
  account,
  profiles,
  selectedProfileId,
  canCreateProfile,
  message,
  onProfileClick,
  onCreate,
  onSettings,
  onSessions,
  onUpgrade,
  onLogout,
}: ProfileMenuProps) {
  return (
    <div className="absolute right-0 mt-2 w-80 rounded-lg border border-border bg-card p-3 shadow-2xl">
      <div className="mb-2 px-2 text-xs text-muted-foreground">{account.email}</div>
      <div className="grid gap-1">
        {profiles.map((profile) => (
          <button
            key={profile.id}
            type="button"
            onClick={() => onProfileClick(profile)}
            className="flex items-center gap-3 rounded-md px-2 py-2 text-left transition-colors hover:bg-secondary"
          >
            <ProfileAvatar profile={profile} size="sm" />
            <span className="min-w-0 flex-1 truncate text-sm text-foreground">{profile.nombre}</span>
            {profile.has_pin && <Lock size={14} className="text-muted-foreground" />}
            {profile.id === selectedProfileId && <Check size={16} className="text-primary" />}
          </button>
        ))}
      </div>
      {message && <p className="mt-2 rounded-md bg-primary/10 px-2 py-2 text-xs text-primary">{message}</p>}
      <div className="mt-3 grid gap-1 border-t border-border pt-3">
        <button
          type="button"
          onClick={onCreate}
          className={`flex items-center gap-2 rounded-md px-2 py-2 text-sm transition-colors ${
            canCreateProfile ? "text-foreground hover:bg-secondary" : "text-muted-foreground"
          }`}
        >
          <Plus size={16} />
          Crear perfil nuevo
        </button>
        <button
          type="button"
          onClick={onSettings}
          className="flex items-center gap-2 rounded-md px-2 py-2 text-sm text-foreground transition-colors hover:bg-secondary"
        >
          <Settings size={16} />
          Ajustes de cuenta
        </button>
        <button
          type="button"
          onClick={onSessions}
          className="flex items-center gap-2 rounded-md px-2 py-2 text-sm text-foreground transition-colors hover:bg-secondary"
        >
          <MonitorSmartphone size={16} />
          Sesiones activas
        </button>
        <button
          type="button"
          onClick={onUpgrade}
          className="flex items-center gap-2 rounded-md px-2 py-2 text-sm text-foreground transition-colors hover:bg-secondary"
        >
          <Crown size={16} />
          Mejorar plan
        </button>
        <button
          type="button"
          onClick={onLogout}
          className="flex items-center gap-2 rounded-md px-2 py-2 text-sm text-foreground transition-colors hover:bg-secondary"
        >
          <LogOut size={16} />
          Cerrar sesion
        </button>
      </div>
    </div>
  );
}

export function goToSessions(router: { push: (path: string) => void }) {
  router.push("/cuenta");
}
