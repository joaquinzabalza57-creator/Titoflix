"use client";

import { useCallback, useEffect, useState } from "react";
import { apiRequest, desbloquearPerfil, getSelectedProfile, setSelectedProfile, type StoredProfile } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { AuthAccount, Profile } from "@/lib/types";
import { PLAN_PROFILE_LIMITS } from "./constants";

export type ProfileMenuState = {
  profiles: Profile[];
  selectedProfile: StoredProfile | null;
  currentProfile: Profile | null | undefined;
  canCreateProfile: boolean;
  isLoading: boolean;
  error: string | null;
};

export type ProfileMenuActions = {
  reload: () => Promise<void>;
  selectProfile: (profile: Profile) => void;
  handleProfileClick: (profile: Profile) => Profile | null;
  handlePinSubmit: (pin: string) => Promise<{ success: boolean; error?: string; blockedUntil?: string }>;
  setSelectedFromList: (profile: StoredProfile) => void;
};

export function useProfileMenu(account: AuthAccount, onProfileChanged: () => void) {
  const { selectProfile: selectProfileContext } = useAuth();

  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [selectedProfileState, setSelectedProfileState] = useState<StoredProfile | null>(getSelectedProfile());
  const [pinProfile, setPinProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const currentProfile = profiles.find((profile) => profile.id === selectedProfileState?.id) || selectedProfileState;
  const canCreateProfile = profiles.length < (PLAN_PROFILE_LIMITS[account.plan || "basico"] ?? 1);

  const reload = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await apiRequest<Profile[]>(`/cuentas/${account.id}/perfiles`);
      setProfiles(data);
      const stored = getSelectedProfile();
      const freshSelected = data.find((profile) => profile.id === stored?.id);
      if (freshSelected) {
        setSelectedFromListLocally(freshSelected);
      }
    } catch {
      setProfiles([]);
    } finally {
      setIsLoading(false);
    }
  }, [account.id]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const setSelectedFromListLocally = (profile: Profile) => {
    const stored: StoredProfile = { id: profile.id, nombre: profile.nombre, avatar: profile.avatar };
    setSelectedProfile(stored);
    setSelectedProfileState(stored);
    selectProfileContext(stored);
  };

  const setSelectedFromList = useCallback((profile: StoredProfile) => {
    setSelectedProfileState(profile);
  }, []);

  const selectProfileByObject = useCallback((profile: Profile) => {
    setSelectedFromListLocally(profile);
  }, []);

  const handleProfileClick = useCallback(
    (profile: Profile): Profile | null => {
      setError(null);
      if (profile.id === selectedProfileState?.id) return null;
      if (profile.has_pin) {
        setPinProfile(profile);
        return profile;
      }
      setSelectedFromListLocally(profile);
      return null;
    },
    [selectedProfileState]
  );

  const handlePinSubmit = useCallback(
    async (pin: string): Promise<{ success: boolean; error?: string; blockedUntil?: string }> => {
      if (!pinProfile) {
        return { success: false, error: "No hay perfil seleccionado" };
      }
      try {
        await desbloquearPerfil(pinProfile.id, pin);
        setSelectedFromListLocally(pinProfile);
        setPinProfile(null);
        onProfileChanged();
        return { success: true };
      } catch (err) {
        const blockedUntil =
          err instanceof Error && "blockedUntil" in err
            ? (err as { blockedUntil?: string }).blockedUntil
            : undefined;
        return {
          success: false,
          error: err instanceof Error ? err.message : "PIN invalido",
          blockedUntil,
        };
      }
    },
    [pinProfile, onProfileChanged]
  );

  const clearPinProfile = useCallback(() => setPinProfile(null), []);

  return {
    state: {
      profiles,
      selectedProfile: selectedProfileState,
      currentProfile,
      canCreateProfile,
      isLoading,
      error,
      pinProfile,
    } as ProfileMenuState & { pinProfile: Profile | null },
    actions: {
      reload,
      selectProfile: selectProfileByObject,
      handleProfileClick,
      handlePinSubmit,
      setSelectedFromList,
      clearPinProfile,
    } satisfies ProfileMenuActions & { clearPinProfile: () => void },
    meta: {
      setError,
    },
  };
}
