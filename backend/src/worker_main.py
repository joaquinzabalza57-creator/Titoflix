"""Entry point del worker Dramatiq.

Recupera jobs huerfanos (PROCESSING -> QUEUED + reencolar; UPLOADING ->
FAILED) y luego arranca el worker de Dramatiq sobre src.workers.

Esto evita que el reset se dispare al importar el modulo desde la API
(antes el reset vivia como efecto secundario de 'import src.workers' y
la API lo disparaba en cada primer upload).

Ademas escribe periodicamente un heartbeat en Redis bajo
`worker:heartbeat` (TTL 30s) para que el healthcheck de Docker pueda
detectar cuando el proceso esta vivo pero wedged en un FFmpeg.

Uso (desde docker-compose):
    python -m src.worker_main --processes 1 --threads 1
Los flags de dramatiq se pasan transparentemente.
"""
import logging
import sys
import threading
import time

import redis as redis_sync
from dramatiq.__main__ import main as dramatiq_main
from dramatiq.cli import make_argument_parser

from src.config import settings
from src.workers import reset_stale_processing_jobs


logger = logging.getLogger("titoflix.worker")


def _heartbeat_loop(stop: threading.Event) -> None:
    """Escribe worker:heartbeat en Redis cada 10s, TTL 30s.

    Si el proceso esta vivo y Redis responde, el docker healthcheck (que
    consulta esa TTL) reporta healthy. Si el proceso cuelga en un FFmpeg
    largo sin progreso, el heartbeat vence y el contenedor queda
    unhealthy.
    """
    try:
        client = redis_sync.from_url(settings.REDIS_URL, decode_responses=True)
    except Exception:
        logger.exception("heartbeat: no se pudo conectar a Redis; el healthcheck no detectara cuelgues")
        return

    while not stop.is_set():
        try:
            client.set("worker:heartbeat", str(time.time()), ex=30)
        except Exception:
            logger.exception("heartbeat: no se pudo escribir worker:heartbeat")
        stop.wait(10)

def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    try:
        n = reset_stale_processing_jobs()
        logger.info("reset_stale_processing_jobs: %d jobs recuperados", n)
    except Exception:
        # No es fatal: si MinIO/Postgres fallan, dramatiq sigue
        # arrancando y los jobs quedaran para la proxima corrida.
        logger.exception("reset_stale_processing_jobs fallo en startup del worker")

    stop = threading.Event()
    hb_thread = threading.Thread(target=_heartbeat_loop, args=(stop,), daemon=True, name="worker-heartbeat")
    hb_thread.start()

    # dramatiq.cli.main espera un argparse.Namespace (accede a args.path,
    # args.processes, etc). Pre-parseamos argv pasando 'src.workers' como
    # modulo y los flags que recibimos de docker-compose (--processes 1
    # --threads 1).
    args = make_argument_parser().parse_args(["src.workers", *sys.argv[1:]])
    return dramatiq_main(args)


if __name__ == "__main__":
    raise SystemExit(main())