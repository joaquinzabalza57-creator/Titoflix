"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut, Menu, X } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { PinModal } from "@/components/PinModal";
import { ProfileAvatar } from "@/components/ProfileAvatar";
import { ProfileCreateScreen } from "@/components/ProfileCreateScreen";
import { logout } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { AuthAccount, Profile } from "@/lib/types";
import { AccountSettingsModal } from "@/components/browse/AccountSettingsModal";
import { NavLinks } from "@/components/browse/NavLinks";
import { PlanUpgradeModal } from "@/components/browse/PlanUpgradeModal";
import { ProfileMenu, goToSessions } from "@/components/browse/ProfileMenu";
import { SearchLink } from "@/components/browse/SearchLink";
import { useProfileMenu } from "@/components/browse/useProfileMenu";

interface BrowseHeaderProps {
  activeSection: string;
  account: AuthAccount;
  onLogout: () => void;
  onProfileChanged: () => void;
}

export function BrowseHeader({ activeSection, account, onLogout, onProfileChanged }: BrowseHeaderProps) {
  const router = useRouter();
  const { refreshAccount, logout: logoutContext } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const {
    state: { profiles, selectedProfile, currentProfile, canCreateProfile, pinProfile },
    actions: { reload, handleProfileClick, handlePinSubmit, clearPinProfile },
  } = useProfileMenu(account, onProfileChanged);

  const closeMobileMenu = () => setMobileMenuOpen(false);
  const closeProfileMenu = () => setProfileMenuOpen(false);

  const handleLogout = () => {
    void logout();
    onLogout();
  };

  return (
    <header className="fixed top-0 left-0 right-0 z-50 bg-gradient-to-b from-background to-transparent">
      <div className="px-4 md:px-8 py-4">
        <div className="flex items-center justify-between">
          <Link href="/inicio" className="shrink-0">
            <BrandLogo size="md" />
          </Link>

          <nav className="hidden md:flex items-center gap-6 ml-10">
            <NavLinks activeSection={activeSection} variant="desktop" />
          </nav>

          <div className="hidden md:flex items-center gap-4">
            <SearchLink activeSection={activeSection} variant="desktop" />
            <div className="relative">
              <button
                type="button"
                onClick={() => setProfileMenuOpen((open) => !open)}
                className="flex items-center gap-2 rounded-md px-2 py-1 text-foreground transition-colors hover:bg-secondary"
              >
                <ProfileAvatar profile={currentProfile} size="sm" />
                <span className="text-sm">{currentProfile?.nombre || "Perfil"}</span>
              </button>
              {profileMenuOpen && (
                <ProfileMenu
                  account={account}
                  profiles={profiles}
                  selectedProfileId={selectedProfile?.id}
                  canCreateProfile={canCreateProfile}
                  message={message}
                  onProfileClick={(profile: Profile) => {
                    handleProfileClick(profile);
                    if (profile.id !== selectedProfile?.id && !profile.has_pin) {
                      closeProfileMenu();
                      onProfileChanged();
                    }
                  }}
                  onCreate={() => {
                    setMessage(null);
                    if (!canCreateProfile) {
                      setMessage("Si quieres crear un nuevo perfil, mejora tu plan");
                      return;
                    }
                    setCreateOpen(true);
                    closeProfileMenu();
                  }}
                  onSettings={() => {
                    setSettingsOpen(true);
                    closeProfileMenu();
                  }}
                  onSessions={() => {
                    closeProfileMenu();
                    goToSessions(router);
                  }}
                  onUpgrade={() => {
                    setUpgradeOpen(true);
                    closeProfileMenu();
                  }}
                  onLogout={handleLogout}
                />
              )}
            </div>
          </div>

          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="md:hidden text-foreground p-2"
            aria-label={mobileMenuOpen ? "Cerrar menu" : "Abrir menu"}
          >
            {mobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
          </button>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden mt-4 pb-4 border-t border-border">
            <nav className="flex flex-col gap-2 mt-4">
              <NavLinks activeSection={activeSection} onNavigate={closeMobileMenu} variant="mobile" />
              <SearchLink activeSection={activeSection} onNavigate={closeMobileMenu} variant="mobile" />
            </nav>
            <div className="mt-4 flex flex-col gap-2 border-t border-border pt-4">
              <button
                onClick={() => setProfileMenuOpen(true)}
                className="flex items-center gap-2 px-4 py-2 text-foreground"
              >
                <ProfileAvatar profile={currentProfile} size="sm" />
                <span className="text-sm">{currentProfile?.nombre || "Perfil"}</span>
              </button>
              <button
                onClick={handleLogout}
                className="flex items-center gap-2 px-4 py-2 text-foreground hover:text-primary transition-colors w-full"
              >
                <LogOut size={18} />
                Salir
              </button>
            </div>
          </div>
        )}
      </div>

      {pinProfile && (
        <PinModal
          profileName={pinProfile.nombre}
          onSubmit={async (pin) => {
            const result = await handlePinSubmit(pin);
            if (result.success) {
              closeProfileMenu();
              onProfileChanged();
            }
            return result;
          }}
          onCancel={clearPinProfile}
        />
      )}

      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setCreateOpen(false)}>
          <div
            className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-foreground">Crear perfil</h2>
              <button type="button" onClick={() => setCreateOpen(false)} className="text-muted-foreground hover:text-foreground">
                <X size={20} />
              </button>
            </div>
            <ProfileCreateScreen
              accountId={account.id}
              compact
              onCancel={() => setCreateOpen(false)}
              onProfileCreated={(profile) => {
                setCreateOpen(false);
                void reload().finally(onProfileChanged);
              }}
            />
          </div>
        </div>
      )}

      {settingsOpen && (
        <AccountSettingsModal
          account={account}
          profile={profiles.find((profile) => profile.id === selectedProfile?.id) || null}
          onClose={() => setSettingsOpen(false)}
          onDeleted={() => {
            logoutContext();
            onLogout();
          }}
          onSaved={() => {
            void reload().finally(onProfileChanged);
          }}
        />
      )}

      {upgradeOpen && (
        <PlanUpgradeModal
          account={account}
          onClose={() => setUpgradeOpen(false)}
          onUpgraded={async () => {
            setUpgradeOpen(false);
            await refreshAccount();
            onProfileChanged();
          }}
        />
      )}
    </header>
  );
}
