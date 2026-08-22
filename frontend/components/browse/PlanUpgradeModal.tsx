"use client";

import { useState } from "react";
import { Crown, Loader2 } from "lucide-react";
import { apiRequest } from "@/lib/api";
import type { AuthAccount } from "@/lib/types";
import { Modal } from "./Modal";
import { PLAN_OPTIONS } from "./constants";

export interface PlanUpgradeModalProps {
  account: AuthAccount;
  onClose: () => void;
  onUpgraded: () => void;
}

export function PlanUpgradeModal({ account, onClose, onUpgraded }: PlanUpgradeModalProps) {
  const [selectedPlan, setSelectedPlan] = useState(account.plan);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const savePlan = async () => {
    setError(null);
    setSaving(true);
    try {
      await apiRequest(`/cuentas/${account.id}`, {
        method: "PUT",
        body: JSON.stringify({ plan: selectedPlan }),
      });
      onUpgraded();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo mejorar el plan");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="Mejorar plan" onClose={onClose}>
      <div className="grid gap-3">
        {PLAN_OPTIONS.map((plan) => {
          const selected = selectedPlan === plan.id;
          const current = account.plan === plan.id;
          return (
            <button
              key={plan.id}
              type="button"
              onClick={() => setSelectedPlan(plan.id)}
              className={`rounded-lg border p-4 text-left transition-colors ${
                selected
                  ? "border-primary bg-primary/10"
                  : "border-border bg-secondary/40 hover:bg-secondary"
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-foreground">{plan.name}</h3>
                  <p className="mt-1 text-xs text-muted-foreground">{plan.description}</p>
                </div>
                {current && (
                  <span className="rounded bg-secondary px-2 py-1 text-xs font-semibold text-muted-foreground">
                    Actual
                  </span>
                )}
              </div>
              <div className="mt-3 flex flex-wrap gap-2 text-xs text-muted-foreground">
                <span className="rounded bg-background px-2 py-1">{plan.limit}</span>
                <span className="rounded bg-background px-2 py-1">Calidad {plan.quality}</span>
              </div>
            </button>
          );
        })}

        {error && <p className="text-sm text-primary">{error}</p>}

        <button
          type="button"
          onClick={savePlan}
          disabled={saving || selectedPlan === account.plan}
          className="admin-button justify-center disabled:opacity-50"
        >
          {saving ? <Loader2 size={18} className="animate-spin" /> : <Crown size={18} />}
          {selectedPlan === account.plan ? "Plan actual" : "Confirmar cambio"}
        </button>
      </div>
    </Modal>
  );
}
