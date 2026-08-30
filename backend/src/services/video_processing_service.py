from dataclasses import dataclass
from pathlib import Path
import json
import random
import shutil
import subprocess
import tempfile

from fastapi import UploadFile

from src.config.env import settings
from src.services.storage_service import StorageFileUploadResult, StorageService
from src.utils import ConflictError


QUALITY_HEIGHTS = {
    "FHD": 1080,
    "QHD": 1440,
    "4K": 2160,
}
QUALITY_PRIORITY = {
    "FHD": 1,
    "QHD": 2,
    "4K": 3,
}
# Ladder HLS adaptativo: 360/720/1080 hasta la resolucion del origen.
HLS_LADDER = (1080, 720, 360)
HLS_SEGMENT_SECONDS = 6


@dataclass
class ProcessedVideoVariants:
    max_quality: str
    max_variant: StorageFileUploadResult
    variants: dict[str, StorageFileUploadResult]
    duration_min: float
    source_quality: str
    warning_message: str | None = None
    thumbnail: bytes | None = None
    thumbnail_mime: str = "image/jpeg"
    hls_storage_key: str | None = None
    hls_poster_key: str | None = None


class VideoProcessingService:
    def __init__(self, storage: StorageService | None = None):
        self.storage = storage or StorageService()

    def process_and_upload_variants(
        self,
        video_file: UploadFile,
        parent_folder_id: str,
    ) -> ProcessedVideoVariants:
        self._validate_tools()

        with tempfile.TemporaryDirectory(prefix="titoflix-video-") as temp_dir:
            temp_path = Path(temp_dir)
            source_path = temp_path / "source"
            video_file.file.seek(0)
            with source_path.open("wb") as destination:
                shutil.copyfileobj(video_file.file, destination)

            return self.process_source_file(
                source_path=source_path,
                parent_folder_id=parent_folder_id,
            )

    def process_source_file(
        self,
        source_path: Path,
        parent_folder_id: str,
    ) -> ProcessedVideoVariants:
        """Procesa un archivo ya guardado en disco y sube las variantes a MinIO.

        Es la pieza que ejecuta el worker asincrono; no toca el request HTTP.
        """
        self._validate_tools()

        metadata = self._probe_video_metadata(source_path)
        source_height = metadata["height"]
        duration_min = round(metadata["duration_seconds"] / 60, 2)
        source_quality = self._quality_for_height(source_height)
        enabled_qualities = self._enabled_qualities()
        lowest_quality = min(enabled_qualities, key=lambda quality: QUALITY_HEIGHTS[quality])
        allowed_qualities = [
            quality
            for quality in enabled_qualities
            if quality == lowest_quality or QUALITY_HEIGHTS[quality] <= source_height
        ]
        variants: dict[str, StorageFileUploadResult] = {}

        for quality in allowed_qualities:
            target_height = QUALITY_HEIGHTS[quality]
            output_path = source_path.parent / f"{quality}.mp4"
            self._transcode(source_path, output_path, target_height)

            variants[quality] = self.storage.upload_video_variant(
                file_path=output_path,
                parent_folder_id=parent_folder_id,
                quality=quality,
                mime_type="video/mp4",
            )

        max_quality = max(variants, key=lambda quality: QUALITY_PRIORITY[quality])
        thumbnail = self._extract_thumbnail(
            source_path=source_path,
            output_path=source_path.parent / "thumbnail.jpg",
            duration_seconds=metadata["duration_seconds"],
        )
        hls_storage_key, hls_poster_key = self._build_hls_package(
            source_path=source_path,
            parent_folder_id=parent_folder_id,
            source_height=source_height,
            duration_seconds=metadata["duration_seconds"],
        )
        warning_message = None
        if source_quality != "4K":
            warning_message = (
                f"El video que se subio era de calidad {source_quality}, "
                "por lo que no se pudieron crear las calidades superiores."
            )
        elif "4K" not in allowed_qualities:
            warning_message = (
                "El video es 4K pero la generacion 4K esta desactivada "
                "(MEDIA_ENABLE_4K=false)."
            )
        return ProcessedVideoVariants(
            max_quality=max_quality,
            max_variant=variants[max_quality],
            variants=variants,
            duration_min=max(duration_min, 0.01),
            source_quality=source_quality,
            warning_message=warning_message,
            thumbnail=thumbnail,
            hls_storage_key=hls_storage_key,
            hls_poster_key=hls_poster_key,
        )

    def _build_hls_package(
        self,
        source_path: Path,
        parent_folder_id: str,
        source_height: int,
        duration_seconds: float,
    ) -> tuple[str | None, str | None]:
        """Genera el paquete HLS VOD (master + rendiciones 360/720/1080 + poster) y lo sube a MinIO."""
        heights = [height for height in HLS_LADDER if height <= source_height]
        if not heights:
            heights = [HLS_LADDER[-1]]

        hls_dir = source_path.parent / "hls"
        hls_dir.mkdir(parents=True, exist_ok=True)

        renditions = []
        for height in heights:
            rendition_dir = hls_dir / f"{height}p"
            rendition_dir.mkdir(exist_ok=True)
            self._transcode_hls_rendition(source_path, rendition_dir, height)
            renditions.append(self._probe_rendition(rendition_dir, height))

        master_path = hls_dir / "master.m3u8"
        master_path.write_text(
            self._build_master_playlist(renditions),
            encoding="utf-8",
        )
        poster_path = self._extract_poster(
            source_path=source_path,
            output_path=hls_dir / "poster.webp",
            duration_seconds=duration_seconds,
        )

        hls_prefix = f"{parent_folder_id.strip('/')}/hls".strip("/")
        master_key = f"{hls_prefix}/master.m3u8"
        for file_path in sorted(hls_dir.rglob("*")):
            if not file_path.is_file():
                continue
            rel_path = file_path.relative_to(hls_dir).as_posix()
            mime_type = self._hls_mime_type(rel_path)
            self.storage.upload_file_path(
                file_path=file_path,
                object_key=f"{hls_prefix}/{rel_path}",
                mime_type=mime_type,
            )

        poster_key = f"{hls_prefix}/poster.webp" if poster_path else None
        return master_key, poster_key

    def _transcode_hls_rendition(
        self,
        source_path: Path,
        output_dir: Path,
        target_height: int,
    ) -> None:
        command = [
            "ffmpeg",
            "-y",
            "-i",
            str(source_path),
            "-vf",
            f"scale=-2:min(ih\\,{target_height})",
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "23",
            "-profile:v",
            "high",
            "-level",
            "4.0",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            "-ar",
            "48000",
            "-ac",
            "2",
            "-hls_time",
            str(HLS_SEGMENT_SECONDS),
            "-hls_playlist_type",
            "vod",
            "-hls_segment_type",
            "fmp4",
            "-hls_flags",
            "independent_segments",
            "-hls_segment_filename",
            str(output_dir / "seg_%05d.m4s"),
            str(output_dir / "index.m3u8"),
        ]
        result = subprocess.run(command, capture_output=True, text=True, check=False)
        if result.returncode != 0:
            raise ConflictError("No se pudo generar la rendicion HLS con FFmpeg")

    def _probe_rendition(self, rendition_dir: Path, height: int) -> dict:
        playlist_path = rendition_dir / "index.m3u8"
        command = [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=width,height,avg_frame_rate,codec_name,profile:format=bit_rate",
            "-of",
            "json",
            str(playlist_path),
        ]
        result = subprocess.run(command, capture_output=True, text=True, check=False)
        width = height * 16 // 9
        bit_rate = 0
        frame_rate = 25.0
        if result.returncode == 0:
            data = json.loads(result.stdout or "{}")
            stream = (data.get("streams") or [{}])[0]
            width = int(stream.get("width") or width)
            bit_rate = int((data.get("format") or {}).get("bit_rate") or 0)
            avg_rate = stream.get("avg_frame_rate")
            try:
                num, den = avg_rate.split("/")
                frame_rate = round(int(num) / int(den), 3) if int(den) else 25.0
            except (ValueError, ZeroDivisionError, AttributeError):
                frame_rate = 25.0

        audio_bits = 131072
        bandwidth = (bit_rate + audio_bits) if bit_rate > 0 else self._estimate_bandwidth(height)
        return {
            "height": height,
            "width": width,
            "bandwidth": bandwidth,
            "frame_rate": frame_rate,
        }

    def _estimate_bandwidth(self, height: int) -> int:
        table = {1080: 5_000_000, 720: 2_800_000, 360: 800_000}
        return table.get(height, 800_000)

    def _build_master_playlist(self, renditions: list[dict]) -> str:
        lines = ["#EXTM3U", "#EXT-X-VERSION:7", "#EXT-X-INDEPENDENT-SEGMENTS"]
        for rendition in sorted(renditions, key=lambda item: -item["height"]):
            lines.append(
                "#EXT-X-STREAM-INF:BANDWIDTH={bandwidth},RESOLUTION={width}x{height},"
                'CODECS="avc1.64001f,mp4a.40.2",FRAME-RATE={frame_rate}'.format(
                    bandwidth=rendition["bandwidth"],
                    width=rendition["width"],
                    height=rendition["height"],
                    frame_rate=rendition["frame_rate"],
                )
            )
            lines.append(f"{rendition['height']}p/index.m3u8")
        lines.append("#EXT-X-ENDLIST")
        return "\n".join(lines) + "\n"

    def _extract_poster(self, source_path: Path, output_path: Path, duration_seconds: float) -> Path | None:
        seek_second = max(1, int(random.uniform(duration_seconds * 0.1, duration_seconds * 0.75)))
        command = [
            "ffmpeg",
            "-y",
            "-ss",
            str(seek_second),
            "-i",
            str(source_path),
            "-frames:v",
            "1",
            "-vf",
            "scale=-2:720",
            "-c:v",
            "libwebp",
            "-lossless",
            "0",
            "-q:v",
            "75",
            str(output_path),
        ]
        result = subprocess.run(command, capture_output=True, text=True, check=False)
        if result.returncode != 0 or not output_path.exists():
            return None
        return output_path

    def _hls_mime_type(self, rel_path: str) -> str:
        if rel_path.endswith(".m3u8"):
            return "application/vnd.apple.mpegurl"
        if rel_path.endswith(".webp"):
            return "image/webp"
        return "video/mp4"

    def _enabled_qualities(self) -> list[str]:
        enabled_qualities = ["FHD", "QHD"]
        if settings.MEDIA_ENABLE_4K:
            enabled_qualities.append("4K")
        return enabled_qualities

    def _validate_tools(self) -> None:
        if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
            raise ConflictError("FFmpeg no esta disponible en el backend")

    def _probe_video_metadata(self, source_path: Path) -> dict[str, float | int]:
        command = [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=height:format=duration",
            "-of",
            "json",
            str(source_path),
        ]
        result = subprocess.run(command, capture_output=True, text=True, check=False)
        if result.returncode != 0:
            raise ConflictError("No se pudo leer la resolucion del video")

        data = json.loads(result.stdout or "{}")
        streams = data.get("streams") or []
        height = streams[0].get("height") if streams else None
        if not isinstance(height, int) or height < 1:
            raise ConflictError("El video no tiene una pista de imagen valida")

        try:
            duration_seconds = float((data.get("format") or {}).get("duration") or 0)
        except (TypeError, ValueError):
            duration_seconds = 0
        if duration_seconds <= 0:
            raise ConflictError("No se pudo leer la duracion del video")

        return {
            "height": height,
            "duration_seconds": duration_seconds,
        }

    def _quality_for_height(self, height: int) -> str:
        if height >= QUALITY_HEIGHTS["4K"]:
            return "4K"
        if height >= QUALITY_HEIGHTS["QHD"]:
            return "QHD"
        return "FHD"

    def _transcode(self, source_path: Path, output_path: Path, target_height: int) -> None:
        command = [
            "ffmpeg",
            "-y",
            "-i",
            str(source_path),
            "-vf",
            f"scale=-2:min(ih\\,{target_height})",
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "23",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            "-movflags",
            "+faststart",
            str(output_path),
        ]
        result = subprocess.run(command, capture_output=True, text=True, check=False)
        if result.returncode != 0:
            raise ConflictError("No se pudo convertir el video con FFmpeg")

    def _extract_thumbnail(self, source_path: Path, output_path: Path, duration_seconds: float) -> bytes:
        # La miniatura es opcional en el sentido de que un video valido
        # puede fallar el seek si es muy corto o si el keyframe esta
        # lejos del punto pedido. Probamos varios puntos hasta que uno
        # funcione; si ninguno da, devolvemos bytes vacios en lugar de
        # tirar el job entero.
        if duration_seconds and duration_seconds > 0.5:
            max_seek = max(0.5, duration_seconds * 0.75)
            min_seek = min(0.5, duration_seconds * 0.1)
            seek_points = [random.uniform(min_seek, max_seek) for _ in range(3)]
        else:
            seek_points = [0.0]

        last_error: subprocess.CompletedProcess | None = None
        for seek in seek_points:
            command = [
                "ffmpeg",
                "-y",
                "-ss",
                f"{seek:.2f}",
                "-i",
                str(source_path),
                "-frames:v",
                "1",
                "-q:v",
                "3",
                str(output_path),
            ]
            result = subprocess.run(command, capture_output=True, text=True, check=False)
            last_error = result
            if result.returncode == 0 and output_path.exists() and output_path.stat().st_size > 0:
                return output_path.read_bytes()

        # Si llegamos aca, no pudimos generar la miniatura. Para un video
        # corto (< 1s) o un container raro eso es tolerable: el resto del
        # procesamiento (variantes, HLS) ya quedo. Devolvemos None y
        # dejamos que el caller siga.
        if last_error is not None:
            print(f"warning: thumbnail extraction failed for {source_path}: {last_error.stderr[-200:] if last_error.stderr else 'no stderr'}")
        return None
