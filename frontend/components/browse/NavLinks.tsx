"use client";

import Link from "next/link";
import { NAV_ITEMS } from "./constants";

export interface NavLinksProps {
  activeSection: string;
  onNavigate?: () => void;
  variant?: "desktop" | "mobile";
}

export function NavLinks({ activeSection, onNavigate, variant = "desktop" }: NavLinksProps) {
  const baseClasses =
    variant === "desktop"
      ? "text-sm font-medium transition-colors hover:text-foreground"
      : "text-left px-4 py-2 rounded-lg transition-colors";
  const activeClasses =
    variant === "desktop" ? "text-foreground" : "bg-secondary text-foreground";
  const inactiveClasses =
    variant === "desktop"
      ? "text-muted-foreground"
      : "text-muted-foreground hover:text-foreground hover:bg-secondary/50";

  return (
    <>
      {NAV_ITEMS.map((item) => (
        <Link
          key={item.id}
          href={item.href}
          onClick={onNavigate}
          className={`${baseClasses} ${activeSection === item.id ? activeClasses : inactiveClasses}`}
        >
          {item.label}
        </Link>
      ))}
    </>
  );
}
