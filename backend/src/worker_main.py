"""Entry point del worker Dramatiq.

Recupera jobs huerfanos (PROCESSING -> QUEUED + reencolar; UPLOADING ->
FAILED) y luego arranca el worker de Dramatiq sobre src.workers.

Esto evita que el reset se dispare al importar el modulo desde la API
(antes el reset vivia como efecto secundario de 'import src.workers' y
la API lo disparaba en cada primer upload).

Uso (desde docker-compose):
    python -m src.worker_main --processes 1 --threads 1
Los flags de dramatiq se pasan transparentemente.
"""
import logging
import sys

from dramatiq.__main__ import main as dramatiq_main
from dramatiq.cli import make_argument_parser

from src.workers import reset_stale_processing_jobs


logger = logging.getLogger("titoflix.worker")


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    try:
        n = reset_stale_processing_jobs()
        logger.info("reset_stale_processing_jobs: %d jobs recuperados", n)
    except Exception:
        # No es fatal: si MinIO/Postgres fallan, dramatiq sigue
        # arrancando y los jobs quedaran para la proxima corrida.
        logger.exception("reset_stale_processing_jobs fallo en startup del worker")
    # dramatiq.cli.main espera un argparse.Namespace (accede a args.path,
    # args.processes, etc). Pre-parseamos argv pasando 'src.workers' como
    # modulo y los flags que recibimos de docker-compose (--processes 1
    # --threads 1).
    args = make_argument_parser().parse_args(["src.workers", *sys.argv[1:]])
    return dramatiq_main(args)


if __name__ == "__main__":
    raise SystemExit(main())