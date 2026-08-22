
# Main backup script for Titoflix
# This script orchestrates PostgreSQL and MinIO backups

param(
    [Parameter(Mandatory=$true)]
    [string]$BackupRoot,
    
    [int]$RetentionDays = 7
)

# Set up backup directory with timestamp
$Timestamp = Get-Date -Format 'yyyyMMdd_HHmmss'
$BackupDir = Join-Path $BackupRoot "backup_$Timestamp"

Write-Host '=== Titoflix Backup Started ==='
Write-Host "Timestamp: $Timestamp"
Write-Host "Backup directory: $BackupDir"
Write-Host ''

# Run PostgreSQL backup
Write-Host '--- PostgreSQL Backup ---'
& "$PSScriptRoot\backup-postgres.ps1" -BackupDir $BackupDir
if ($LASTEXITCODE -ne 0) {
    Write-Error 'PostgreSQL backup failed!'
    exit 1
}
Write-Host ''

# Run MinIO backup (skip if MinIO is not reachable or mc not installed)
Write-Host '--- MinIO Backup ---'
try {
    & "$PSScriptRoot\backup-minio.ps1" -BackupDir $BackupDir
    if ($LASTEXITCODE -ne 0) {
        Write-Warning 'MinIO backup had issues but continuing...'
    }
} catch {
    Write-Warning "MinIO backup skipped: $_"
}
Write-Host ''

# Clean up old backups
Write-Host '--- Cleaning up old backups ---'
$CutoffDate = (Get-Date).AddDays(-$RetentionDays)
$OldBackups = Get-ChildItem $BackupRoot -Directory -Filter 'backup_*' | Where-Object {
    $_.CreationTime -lt $CutoffDate
}
foreach ($old in $OldBackups) {
    Remove-Item $old.FullName -Recurse -Force
    Write-Host "Removed old backup: $($old.Name)"
}
if ($OldBackups.Count -eq 0) {
    Write-Host 'No old backups to clean'
}

Write-Host ''
Write-Host '=== Backup completed successfully! ==='
