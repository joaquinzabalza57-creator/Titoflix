
# MinIO backup script for Titoflix
# This script mirrors the MinIO bucket to a backup location using mc (MinIO Client)

param(
    [Parameter(Mandatory=$true)]
    [string]$BackupDir,
    
    [string]$SourceBucket = 'titoflix-media',
    
    [string]$BackupBucket = 'titoflix-media-backup',
    
    [string]$MinioEndpoint = 'http://minio:9000',
    
    [string]$MinioAccessKey = '',
    
    [string]$MinioSecretKey = ''
)

# Create backup directory if it doesn't exist
if (-not (Test-Path $BackupDir)) {
    New-Item -ItemType Directory -Path $BackupDir -Force | Out-Null
}

# Generate log filename with timestamp
$Timestamp = Get-Date -Format 'yyyyMMdd_HHmmss'
$LogFilename = "minio_backup_${Timestamp}.log"
$LogPath = Join-Path $BackupDir $LogFilename

Write-Host 'Starting MinIO backup...'
Write-Host "Source bucket: $SourceBucket"
Write-Host "Backup bucket: $BackupBucket"
Write-Host "Log file: $LogPath"

# Check if mc is available
try {
    mc --version | Out-Null
} catch {
    Write-Error 'MinIO Client (mc) is not installed or not in PATH. Download from https://min.io/docs/minio/linux/reference/minio-mc.html'
    exit 1
}

# Set up MinIO client alias
$AliasName = 'titoflix-backup'
try {
    mc alias list | Select-String $AliasName | Out-Null
    Write-Host "Alias '$AliasName' already configured"
} catch {
    if (-not $MinioAccessKey -or -not $MinioSecretKey) {
        Write-Error 'MinioAccessKey and MinioSecretKey are required when alias is not configured'
        exit 1
    }
    mc alias set $AliasName $MinioEndpoint $MinioAccessKey $MinioSecretKey
    Write-Host "Configured alias '$AliasName' -> $MinioEndpoint"
}

# Create backup bucket if it doesn't exist
try {
    mc ls "$AliasName/$BackupBucket" | Out-Null
    Write-Host 'Backup bucket already exists'
} catch {
    mc mb "$AliasName/$BackupBucket"
    Write-Host "Created backup bucket: $BackupBucket"
}

# Mirror the source bucket to the backup bucket
Write-Host 'Mirroring source bucket...'
mc mirror "$AliasName/$SourceBucket" "$AliasName/$BackupBucket" --overwrite > $LogPath 2>&1

# Check if backup was successful
if ($LASTEXITCODE -eq 0) {
    Write-Host 'Backup completed successfully!'
    Write-Host "Log file: $LogPath"
} else {
    Write-Error "Backup failed! Check log: $LogPath"
    exit 1
}
