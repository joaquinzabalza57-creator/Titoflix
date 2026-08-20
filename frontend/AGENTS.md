<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# AGENTS.md — Titoflix Frontend

Complementa el `AGENTS.md` raíz. Aplica a todo lo que esté dentro de `frontend/`.

## Arquitectura

- Next.js 16.2 **App Router**, React 19, TypeScript (`strict`), Tailwind v4, lucide-react (iconos), hls.js. Alias `@/*` → raíz de `frontend/` (`tsconfig.json`).
- Páginas en `app/`: `/login`, `/admin`, `/reproducir`, `/perfiles`, `/perfiles/crear`, `(browse)/inicio`, `buscar`, `mi-lista`, `peliculas`, `series`, `contenido/[id]`.
- Guards de autenticación en `app/(browse)/layout.tsx` (redirige a `/login`, `/admin` o `/perfiles` según sesión).
- `app/layout.tsx` monta `AuthProvider` (`lib/auth-context.tsx`); usar el hook `useAuth` para sesión/cuenta/perfil.
- `next.config.ts` reescribe `/api/v1/*` → `INTERNAL_BACKEND_URL` (default `http://backend:8000`). Imágenes remotas solo `images.unsplash.com` y `localhost`.

## Reglas de fetching y estado

- **TODO** fetch pasa por `lib/api.ts` (`apiRequest`, `getApiUrl`, `getBackendUrl`...). No hacer `fetch` directo en componentes ni páginas.
- El token vive en `localStorage` (`titoflix_token`) por ahora; el backend ya emite refresh en cookie y hay un flujo V2 en transición — **no cambiarlo sin confirmación** (🟡).
- Estado global solo React Context (`lib/auth-context.tsx`). No hay react-query ni librería de estado.
- Tipos compartidos en `lib/types.ts`.

## UI y componentes

- Componentes interactivos con `"use client"`. Estilos con clases Tailwind; seguir los patrones de componentes existentes (colores, spacing, skeletons).
- `components/AdminDashboard.tsx` (~1660 líneas) y `BrowseHeader.tsx` (~730) son monolíticos y difíciles de tocar: cambios allí deben ser quirúrgicos y no romper los tabs/flujos existentes.
- Hay componentes legacy **sin uso** (`Header`, `LoginScreen`, `ProfileSelector`, `ContentDetail`, `VideoPlayer`) que ninguna página importa: no construir sobre ellos y no borrarlos sin confirmación (🟡).
- Texto visible en español, consistente con el resto de la app.

## Reproductor y streaming

- Página de reproducción: `app/reproducir/page.tsx`. Usa hls.js solo si la URL del stream contiene `.m3u8`; si no, cae a `<video>` nativo con `src` directo.
- Reporte de progreso: `POST /perfiles/{id}/vistas` cada ~5 s de reproducción y al 90% marca `terminado=true`; también reporta en pause/unload. No romper este flujo al tocar el player.
- La calidad se elige antes de reproducir (select en `contenido/[id]/page.tsx`, filtrado por plan) y viaja como query param a `/playback`; no hay selector de calidad dentro del player.
- URLs de stream: usar `getBackendUrl`; los `stream_url` de `/playback` ya traen token temporal.

## Comandos

- Dev: `npm run dev` (necesita backend y `.env`; si no, usar Docker).
- Lint: `npm run lint` (eslint, `eslint.config.mjs`).
- Typecheck: `npx tsc --noEmit`.
- Build: `npm run build`.
- **No hay tests** configurados (sin jest/vitest/playwright en `package.json`). No inventar comandos de test; verificar con lint + typecheck + build + revisión manual.