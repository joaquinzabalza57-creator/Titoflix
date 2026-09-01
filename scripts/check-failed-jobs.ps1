# check-failed-jobs.ps1 — alerta si hay media_jobs en estado FAILED recientes.
#
# Devuelve exit code no-cero si en los ultimos $WindowMinutes minutos se
# encontro algun job en estado FAILED. Pensado para Task Scheduler / cron.
# Uso:
#   powershell -NoProfile -File scripts/check-failed-jobs.ps1

param(
    [int]$WindowMinutes = 5
)

$ErrorActionPreference = "Stop"
try {
    $sql = @"
SELECT id, media_type, target_id, error, created_at
FROM media_jobs
WHERE status = 'FAILED'
  AND created_at > NOW() - INTERVAL '$WindowMinutes minutes'
ORDER BY created_at DESC;
"@
    docker compose exec -T postgres psql -U postgres -d titoflix -c "$sql" 2>&1 | Tee-Object -Variable output
}
catch {
    Write-Error "No se pudo ejecutar la consulta: $_"
    exit 2
}

# psql devuelve exit 0 cuando la query no falla, independiente de
# cuantos rows haya. Matchear rows en el output para distinguir.
$rows = ($output | Select-String -Pattern '^[ \|]+[0-9a-f-]{36} \|').Count
if ($rows -gt 0) {
    Write-Error "Se detectaron $rows jobs FAILED en los ultimos $WindowMinutes minutos."
    exit 1
}
Write-Host "Sin jobs FAILED recientes."
exit 0