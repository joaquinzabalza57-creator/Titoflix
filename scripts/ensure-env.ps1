$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$envPath = Join-Path $repoRoot ".env"
$examplePath = Join-Path $repoRoot ".env.example"
$backendEnvPath = Join-Path $repoRoot "backend\.env"

function Get-EnvValue {
    param(
        [string] $Path,
        [string] $Key
    )

    if (-not (Test-Path $Path)) {
        return $null
    }

    $pattern = "^\s*$([regex]::Escape($Key))=(.*)$"
    foreach ($line in Get-Content -Path $Path) {
        if ($line -match $pattern) {
            return $Matches[1]
        }
    }

    return $null
}

function Set-EnvValue {
    param(
        [string] $Path,
        [string] $Key,
        [string] $Value
    )

    $lines = @()
    if (Test-Path $Path) {
        $lines = @(Get-Content -Path $Path)
    } else {
        $parent = Split-Path -Parent $Path
        if ($parent -and -not (Test-Path $parent)) {
            New-Item -ItemType Directory -Path $parent | Out-Null
        }
    }

    $pattern = "^\s*$([regex]::Escape($Key))="
    $line = "$Key=$Value"
    $found = $false

    $lines = @($lines | ForEach-Object {
        if ($_ -match $pattern) {
            $found = $true
            $line
        } else {
            $_
        }
    })

    if (-not $found) {
        if ($lines.Count -gt 0 -and $lines[-1] -ne "") {
            $lines += ""
        }
        $lines += $line
    }

    Set-Content -Path $Path -Value $lines -Encoding UTF8
}

function Test-MissingOrPlaceholder {
    param([string] $Value)

    if ([string]::IsNullOrWhiteSpace($Value)) {
        return $true
    }

    $normalized = $Value.Trim().ToLowerInvariant()
    return @(
        "change-me-in-production",
        "cambiame-en-produccion",
        "eyjhijoi..."
    ) -contains $normalized
}

function New-JwtSecret {
    $bytes = New-Object byte[] 64
    $rng = [System.Security.Cryptography.RNGCryptoServiceProvider]::new()
    $rng.GetBytes($bytes)
    return [Convert]::ToBase64String($bytes)
}

function New-Secret {
    $bytes = New-Object byte[] 24
    $rng = [System.Security.Cryptography.RNGCryptoServiceProvider]::new()
    $rng.GetBytes($bytes)
    return [Convert]::ToBase64String($bytes) -replace '\+','-' -replace '/','_' -replace '=',''
}

if (-not (Test-Path $envPath)) {
    if (-not (Test-Path $examplePath)) {
        Write-Error "No se encontro .env.example para crear .env."
        exit 1
    }

    Copy-Item $examplePath $envPath
    Write-Host "Se creo .env desde .env.example."
}

if (Test-Path $examplePath) {
    foreach ($line in Get-Content -Path $examplePath) {
        if ($line -notmatch "^\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)$") {
            continue
        }

        $key = $Matches[1]
        $value = $Matches[2]
        if ($null -eq (Get-EnvValue -Path $envPath -Key $key)) {
            Set-EnvValue -Path $envPath -Key $key -Value $value
            Write-Host "Se agrego $key a .env."
        }
    }
}

$jwtSecret = Get-EnvValue -Path $envPath -Key "JWT_SECRET"
if (Test-MissingOrPlaceholder $jwtSecret) {
    $jwtSecret = New-JwtSecret
    Set-EnvValue -Path $envPath -Key "JWT_SECRET" -Value $jwtSecret
    Write-Host "Se genero un JWT_SECRET nuevo para .env."
}

# Genera secretos de servicio si los placeholders siguen siendo
# CHANGE_ME_*. Antes esto quedaba en manos del operador y daba errores
# de password authentication failed for user "postgres" en el primer
# docker compose up. Cualquier reinicio de Postgres con un secret
# distinto requiere docker compose down -v (el data volume guarda el
# password original), asi que esta generacion se hace una sola vez.
$serviceSecrets = @{
    "POSTGRES_PASSWORD" = $true
    "MINIO_ROOT_PASSWORD" = $true
    "S3_SECRET_KEY" = $true
}
$minioUser = Get-EnvValue -Path $envPath -Key "MINIO_ROOT_USER"
if (Test-MissingOrPlaceholder $minioUser) {
    Set-EnvValue -Path $envPath -Key "MINIO_ROOT_USER" -Value "minio"
    $minioUser = "minio"
    Write-Host "Se seteo MINIO_ROOT_USER=minio."
}
$s3AccessKey = Get-EnvValue -Path $envPath -Key "S3_ACCESS_KEY"
if (Test-MissingOrPlaceholder $s3AccessKey) {
    Set-EnvValue -Path $envPath -Key "S3_ACCESS_KEY" -Value $minioUser
    $s3AccessKey = $minioUser
    Write-Host "Se seteo S3_ACCESS_KEY=MINIO_ROOT_USER."
}
foreach ($key in @("POSTGRES_PASSWORD", "MINIO_ROOT_PASSWORD", "S3_SECRET_KEY")) {
    $value = Get-EnvValue -Path $envPath -Key $key
    if (Test-MissingOrPlaceholder $value) {
        $secret = New-Secret
        Set-EnvValue -Path $envPath -Key $key -Value $secret
        Write-Host "Se genero un $key nuevo para .env."
    }
}

# Si POSTGRES_PASSWORD recien cambio, actualizar DATABASE_URL para que
# mantenga el mismo password.
$pg = Get-EnvValue -Path $envPath -Key "POSTGRES_PASSWORD"
$dbUrl = Get-EnvValue -Path $envPath -Key "DATABASE_URL"
if ($pg -and $dbUrl -and $dbUrl -match "^postgresql://postgres:([^@]*)@") {
    if ($Matches[1] -ne $pg) {
        $newDbUrl = $dbUrl -replace [regex]::Escape($Matches[1]), $pg
        Set-EnvValue -Path $envPath -Key "DATABASE_URL" -Value $newDbUrl
        Write-Host "Se actualizo DATABASE_URL con el nuevo POSTGRES_PASSWORD."
    }
}

$backendJwtSecret = Get-EnvValue -Path $backendEnvPath -Key "JWT_SECRET"
if ((Test-MissingOrPlaceholder $backendJwtSecret) -or $backendJwtSecret -ne $jwtSecret) {
    Set-EnvValue -Path $backendEnvPath -Key "JWT_SECRET" -Value $jwtSecret
    Write-Host "Se sincronizo JWT_SECRET en backend\.env."
}

$cloudflareToken = Get-EnvValue -Path $envPath -Key "CLOUDFLARE_TUNNEL_TOKEN"
if (Test-MissingOrPlaceholder $cloudflareToken) {
    Write-Host ""
    $newToken = Read-Host "Pega el CLOUDFLARE_TUNNEL_TOKEN o presiona Enter para configurarlo luego"
    if (-not [string]::IsNullOrWhiteSpace($newToken)) {
        Set-EnvValue -Path $envPath -Key "CLOUDFLARE_TUNNEL_TOKEN" -Value $newToken.Trim()
        Write-Host "Se guardo CLOUDFLARE_TUNNEL_TOKEN en .env."
    } else {
        Write-Host "CLOUDFLARE_TUNNEL_TOKEN quedo vacio. Podras completarlo antes de iniciar el tunel."
    }
}
