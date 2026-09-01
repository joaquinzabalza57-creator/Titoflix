// Types for the TITOFLIX streaming app

export interface User {
  id: number;
  username: string;
  email: string;
  role?: "user" | "admin";
}

export interface AuthAccount {
  id: number;
  email: string;
  plan: "basico" | "estandar" | "premium";
  role: "user" | "admin";
  email_verified?: boolean;
}

export interface Profile {
  id: number;
  nombre: string;
  avatar?: string;
  cuenta_id: number;
  es_infantil?: boolean;
  has_pin?: boolean;
}

export interface Genero {
  id: number;
  nombre: string;
}

export interface VideoVariant {
  id: number;
  quality: "FHD" | "QHD" | "4K";
  video_storage_key: string;
  video_mime?: string;
  video_size?: number;
}

export interface ProcessingWarning {
  message: string;
  source_quality: string;
}

export interface Contenido {
  id: number;
  titulo: string;
  descripcion?: string;
  tipo: "pelicula" | "serie";
  anio?: number;
  duracion_min?: number;
  clasificacion?: string;
  clasificacion_edad?: string;
  portada_url?: string;
  processing_warning?: ProcessingWarning;
  generos?: Genero[];
  promedio_calificacion?: number;
  promedio_calificaciones?: number;
  storage_folder_id?: string;
  video_storage_key?: string;
  video_mime?: string;
  video_size?: number;
  video_variants?: VideoVariant[];
  processing_job_id?: string | null;
}

export interface Temporada {
  id: number;
  numero: number;
  nombre?: string;
  contenido_id: number;
  anio?: number;
}

export interface Episodio {
  id: number;
  numero: number;
  titulo: string;
  descripcion?: string;
  temporada_id: number;
  duracion?: number;
  duracion_min?: number;
  storage_folder_id?: string;
  video_storage_key?: string;
  video_mime?: string;
  video_size?: number;
  video_variants?: VideoVariant[];
  thumbnail_url?: string;
  processing_warning?: ProcessingWarning;
  processing_job_id?: string | null;
}

export interface PlaybackResponse {
  stream_url: string;
  hls_url?: string;
}

export interface Descarga {
  id: number;
  perfil_id: number;
  episodio_id?: number | null;
  contenido_id?: number | null;
  fecha_descarga?: string | null;
  vence_en: string;
  eliminada: boolean;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  id?: number;
  role?: "user" | "admin";
  email?: string;
  plan?: "basico" | "estandar" | "premium";
  user?: User;
}

export interface MiListaItem {
  id: number;
  perfil_id: number;
  contenido_id: number;
  contenido?: Contenido;
}

export interface Vista {
  id: number;
  perfil_id: number;
  contenido_id?: number | null;
  episodio_id?: number | null;
  segundos_vistos: number;
  terminado: boolean;
  actualizado_en?: string;
}

export interface ContinuarViendoItem {
  contenido: Contenido;
  episodio?: Episodio | null;
  temporada?: Temporada | null;
  segundos_vistos: number;
  duracion_total: number;
  terminado: boolean;
  actualizado_en?: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}
