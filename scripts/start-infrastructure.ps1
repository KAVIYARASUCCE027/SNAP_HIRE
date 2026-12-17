$ErrorActionPreference = 'Stop'

Write-Host "=========================================" -ForegroundColor Cyan
Write-Host " SNAP_HIRE Development Infrastructure" -ForegroundColor Cyan
Write-Host "=========================================" -ForegroundColor Cyan

# 1. Verify Docker is running
try {
    $dockerInfo = docker info 2>&1
    if ($LASTEXITCODE -ne 0) {
        Write-Host "ERROR: Docker daemon is not running. Please start Docker Desktop." -ForegroundColor Red
        exit 1
    }
} catch {
    Write-Host "ERROR: Docker is not installed or not in PATH." -ForegroundColor Red
    exit 1
}

# 2. Start Infrastructure
Write-Host "`nStarting local containers (Redis, RabbitMQ)..." -ForegroundColor Yellow
docker compose -f docker-compose.dev.yml up -d

# 3. Wait for health checks
Write-Host "`nWaiting for services to become healthy..." -ForegroundColor Yellow
$maxAttempts = 30
$attempt = 0
$allHealthy = $false

while (-not $allHealthy -and $attempt -lt $maxAttempts) {
    Start-Sleep -Seconds 2
    $attempt++
    
    $redisStatus = docker inspect --format '{{.State.Health.Status}}' snaphire-redis 2>$null
    $rabbitStatus = docker inspect --format '{{.State.Health.Status}}' snaphire-rabbitmq 2>$null
    
    if ($redisStatus -eq "healthy" -and $rabbitStatus -eq "healthy") {
        $allHealthy = $true
    } else {
        Write-Host -NoNewline "."
    }
}
Write-Host ""

if (-not $allHealthy) {
    Write-Host "`nWARNING: Some services did not become healthy within the timeout." -ForegroundColor Red
} else {
    Write-Host "`nAll local services are healthy!" -ForegroundColor Green
}

# 4. Report status
Write-Host "`n-----------------------------------------"
Write-Host "Redis:"
Write-Host "  localhost:6379"
$rStatus = docker inspect --format '{{.State.Health.Status}}' snaphire-redis 2>$null
if ($rStatus -eq "healthy") { Write-Host "  Status: READY" -ForegroundColor Green } else { Write-Host "  Status: $rStatus" -ForegroundColor Yellow }

Write-Host "`nRabbitMQ:"
Write-Host "  localhost:5672"
$rmqStatus = docker inspect --format '{{.State.Health.Status}}' snaphire-rabbitmq 2>$null
if ($rmqStatus -eq "healthy") { Write-Host "  Status: READY" -ForegroundColor Green } else { Write-Host "  Status: $rmqStatus" -ForegroundColor Yellow }

Write-Host "`nRabbitMQ Management:"
Write-Host "  http://localhost:15672"
if ($rmqStatus -eq "healthy") { Write-Host "  Status: READY" -ForegroundColor Green } else { Write-Host "  Status: $rmqStatus" -ForegroundColor Yellow }

Write-Host "-----------------------------------------"
Write-Host "Run .\scripts\verify-infrastructure.ps1 to verify configuration." -ForegroundColor Cyan
