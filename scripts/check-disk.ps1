# check-disk.ps1 — alerta de uso de disco en volumenes Docker de Titoflix.
#
# Devuelve exit code no-cero si algun volumen excede $ThresholdPercent.
# Pensado para correr desde Task Scheduler / cron externo al contenedor.
# Uso:
#   powershell -NoProfile -File scripts/check-disk.ps1 -ThresholdPercent 85
#
# Por convencion de los scripts del repo, no se envia notificacion: el
# caller decide que hacer con el exit code (mail, slack, etc).

param(
    [int]$ThresholdPercent = 85,
    [string]$MediaDataPath = "$PSScriptRoot\..\data\minio",
    [string]$PostgresDataPath = "$PSScriptRoot\..\data\postgres"
)

function Get-VolumePercent([string]$Path) {
    if (-not (Test-Path $Path)) {
        Write-Warning "Ruta inexistente: $Path"
        return $null
    }
    $drive = (Get-Item $Path).PSDrive.Name
    $info = Get-PSDrive -Name $drive -ErrorAction SilentlyContinue
    if (-not $info) { return $null }
    $used = ($info.Used / 1GB)
    $free = ($info.Free / 1GB)
    $total = $used + $free
    if ($total -le 0) { return $null }
    return [math]::Round(($used / $total) * 100, 1)
}

$breached = $false

foreach ($path in @($MediaDataPath, $PostgresDataPath)) {
    $pct = Get-VolumePercent -Path $path
    if ($null -eq $pct) { continue }
    $status = if ($pct -ge $ThresholdPercent) { "BREACH" } else { "ok" }
    Write-Host ("{0,-40} {1,5}%  {2}" -f $path, $pct, $status)
    if ($status -eq "BREACH") { $breached = $true }
}

if ($breached) {
    Write-Error "Uno o mas volumenes exceden $ThresholdPercent% de uso."
    exit 1
}
exit 0