export interface PlanOption {
  id: "basico" | "estandar" | "premium";
  name: string;
  limit: string;
  quality: string;
  description: string;
}

export const PLAN_OPTIONS: readonly PlanOption[] = [
  {
    id: "basico",
    name: "Basico",
    limit: "1 perfil",
    quality: "FHD",
    description: "Para mirar sin descargas.",
  },
  {
    id: "estandar",
    name: "Estandar",
    limit: "2 perfiles / 10 descargas",
    quality: "QHD",
    description: "Mas perfiles y mejor calidad.",
  },
  {
    id: "premium",
    name: "Premium",
    limit: "5 perfiles / 30 descargas",
    quality: "4K",
    description: "La experiencia completa.",
  },
] as const;

export interface NavItem {
  id: string;
  label: string;
  href: string;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { id: "inicio", label: "Inicio", href: "/inicio" },
  { id: "peliculas", label: "Peliculas", href: "/peliculas" },
  { id: "series", label: "Series", href: "/series" },
  { id: "mi-lista", label: "Mi lista", href: "/mi-lista" },
] as const;

export const PLAN_PROFILE_LIMITS: Record<string, number> = {
  basico: 1,
  estandar: 2,
  premium: 5,
};
