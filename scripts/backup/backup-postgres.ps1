
# PostgreSQL backup script for Titoflix
# This script creates a backup of the PostgreSQL database

param(
    [Parameter(Mandatory=$true)]
    [string]$BackupDir,
    
    [string]$ContainerName = 'titoflix-postgres-1',
    
    [string]$DatabaseName = 'titoflix',
    
    [string]$DbUser = 'postgres',
    
    [string]$DumpFlags = '--no-owner --no-acl'
)

# Create backup directory if it doesn't exist
if (-not (Test-Path $BackupDir)) {
    New-Item -ItemType Directory -Path $BackupDir -Force | Out-Null
}

# Generate backup filename with timestamp
$Timestamp = Get-Date -Format 'yyyyMMdd_HHmmss'
$Filename = "${Timestamp}_${DatabaseName}_backup.sql"
$FilePath = Join-Path $BackupDir $Filename

Write-Host 'Starting PostgreSQL backup...'
Write-Host "Container: $ContainerName"
Write-Host "Database: $DatabaseName"
Write-Host "Backup file: $FilePath"

# Execute pg_dump inside the container
docker exec $ContainerName pg_dump -U $DbUser -d $DatabaseName $DumpFlags > $FilePath

# Check if backup was successful
if ($LASTEXITCODE -ne 0) {
    Write-Error "pg_dump failed with exit code $LASTEXITCODE"
    if (Test-Path $FilePath) { Remove-Item $FilePath -Force }
    exit 1
}

if (Test-Path $FilePath) {
    $FileSize = Get-Item $FilePath | Select-Object -ExpandProperty Length
    $SizeKB = [math]::Round($FileSize / 1KB, 2)
    Write-Host 'Backup completed successfully!'
    Write-Host "File size: $SizeKB KB"
} else {
    Write-Error 'Backup file was not created!'
    exit 1
}
