"use client";

import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from "react";
import { restoreSession, getSelectedProfile, setSelectedProfile, setOnSessionExpired, logout as logoutApi, getToken } from "./api";
import type { AuthAccount } from "./types";

interface AuthContextType {
  account: AuthAccount | null;
  profile: { id: number; nombre: string; avatar?: string | null } | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (account: AuthAccount) => void;
  selectProfile: (profile: { id: number; nombre: string; avatar?: string | null }) => void;
  logout: () => void;
  refreshAccount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<AuthAccount | null>(null);
  const [profile, setProfile] = useState<{ id: number; nombre: string; avatar?: string | null } | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshAccount = useCallback(async () => {
    try {
      const currentAccount = await restoreSession();
      if (currentAccount) {
        setAccount(currentAccount);
        const storedProfile = getSelectedProfile();
        if (storedProfile) {
          setProfile(storedProfile);
        }
      } else {
        setAccount(null);
        setProfile(null);
      }
    } catch {
      setAccount(null);
      setProfile(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    // Restore the session from the HttpOnly refresh cookie (never localStorage).
    refreshAccount();
    // Clear local state when a silent refresh fails mid-request.
    setOnSessionExpired(() => {
      setAccount(null);
      setProfile(null);
    });
    return () => setOnSessionExpired(null);
  }, [refreshAccount]);

  const login = useCallback((newAccount: AuthAccount) => {
    setAccount(newAccount);
  }, []);

  const selectProfile = useCallback((newProfile: { id: number; nombre: string; avatar?: string | null }) => {
    setProfile(newProfile);
    setSelectedProfile(newProfile);
  }, []);

  const logout = useCallback(() => {
    void logoutApi().then(() => {
      setAccount(null);
      setProfile(null);
    });
  }, []);

  return (
    <AuthContext.Provider
      value={{
        account,
        profile,
        isAuthenticated: !!getToken() && !!account,
        isLoading,
        login,
        selectProfile,
        logout,
        refreshAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}