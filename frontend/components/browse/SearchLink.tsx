"use client";

import Link from "next/link";
import { Search } from "lucide-react";

export interface SearchLinkProps {
  activeSection: string;
  onNavigate?: () => void;
  variant?: "desktop" | "mobile";
}

export function SearchLink({ activeSection, onNavigate, variant = "desktop" }: SearchLinkProps) {
  const isActive = activeSection === "buscar";

  if (variant === "mobile") {
    return (
      <Link
        href="/buscar"
        onClick={onNavigate}
        className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-colors ${
          isActive
            ? "bg-secondary text-foreground"
            : "text-muted-foreground hover:text-foreground hover:bg-secondary/50"
        }`}
      >
        <Search size={16} />
        Buscar
      </Link>
    );
  }

  return (
    <Link
      href="/buscar"
      className={`flex items-center gap-1 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-secondary ${
        isActive ? "text-foreground" : "text-muted-foreground hover:text-foreground"
      }`}
      aria-label="Buscar"
    >
      <Search size={18} />
    </Link>
  );
}
