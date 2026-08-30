"use client";

import { useState } from "react";
import { Loader2, ShieldCheck, Trash2 } from "lucide-react";
import type { AuthAccount } from "@/lib/types";

interface AdminPermisosTabProps {
  cuentas: AuthAccount[];
  isRootAdmin: boolean;
  handleAdminPermissionChange: (target: AuthAccount, isAdmin: boolean) => void;
  handleAdminDeleteAccount: (target: AuthAccount) => void;
  permissionSavingId: number | null;
  accountDeletingId: number | null;
}

export function AdminPermisosTab({
  cuentas,
  isRootAdmin,
  handleAdminPermissionChange,
  handleAdminDeleteAccount,
  permissionSavingId,
  accountDeletingId,
}: AdminPermisosTabProps) {
  const ROOT_ADMIN_ID = 1;

  return (
    <section className="grid gap-4">
      <div className="rounded-lg border border-border bg-card p-4">
        <h2 className="mb-4 text-lg font-semibold">Permisos de administrador</h2>
        <div className="grid gap-3">
          {cuentas.map((cuenta) => {
            const isPrincipal = cuenta.id === ROOT_ADMIN_ID;
            const saving = permissionSavingId === cuenta.id;
            const deleting = accountDeletingId === cuenta.id;

            return (
              <div
                key={cuenta.id}
                className="flex flex-col gap-3 rounded-lg border border-border bg-secondary/45 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-sm font-semibold text-foreground">{cuenta.email}</p>
                    {cuenta.role === "admin" && (
                      <span className="inline-flex items-center gap-1 rounded bg-primary/15 px-2 py-0.5 text-xs font-semibold text-primary">
                        <ShieldCheck size={12} />
                        Admin
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    ID {cuenta.id} - Plan {cuenta.plan}
                    {isPrincipal ? " - Admin principal" : ""}
                  </p>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 text-sm font-medium text-foreground">
                    {saving ? <Loader2 size={16} className="animate-spin text-muted-foreground" /> : null}
                    <input
                      type="checkbox"
                      checked={cuenta.role === "admin"}
                      disabled={saving || deleting || isPrincipal}
                      onChange={(event) => handleAdminPermissionChange(cuenta, event.target.checked)}
                      className="h-5 w-5 accent-[var(--primary)] disabled:opacity-50"
                    />
                    Puede administrar
                  </label>
                  <button
                    type="button"
                    onClick={() => handleAdminDeleteAccount(cuenta)}
                    disabled={saving || deleting || isPrincipal}
                    className="inline-flex items-center gap-2 rounded-md border border-primary/60 bg-primary/10 px-3 py-2 text-xs font-semibold text-primary transition-colors hover:bg-primary/15 disabled:opacity-50"
                  >
                    {deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                    Eliminar cuenta
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}