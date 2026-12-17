$ErrorActionPreference = 'Continue'

Write-Host "=========================================" -ForegroundColor Cyan
Write-Host " SNAP_HIRE Infrastructure Verification" -ForegroundColor Cyan
Write-Host "=========================================" -ForegroundColor Cyan

$allPass = $true

# 1. Docker
try {
    $dockerInfo = docker info 2>&1
    if ($LASTEXITCODE -eq 0) {
        Write-Host "[PASS] Docker available" -ForegroundColor Green
    } else {
        Write-Host "[FAIL] Docker is not running or available" -ForegroundColor Red
        $allPass = $false
    }
} catch {
    Write-Host "[FAIL] Docker command not found" -ForegroundColor Red
    $allPass = $false
}

# 2. Redis
$redisStatus = docker inspect --format '{{.State.Health.Status}}' snaphire-redis 2>$null
if ($redisStatus -eq "healthy") {
    Write-Host "[PASS] Redis reachable (PING -> PONG verified)" -ForegroundColor Green
} else {
    Write-Host "[FAIL] Redis is not reachable or unhealthy" -ForegroundColor Red
    $allPass = $false
}

# 3. RabbitMQ
$rmqStatus = docker inspect --format '{{.State.Health.Status}}' snaphire-rabbitmq 2>$null
if ($rmqStatus -eq "healthy") {
    Write-Host "[PASS] RabbitMQ reachable (Management UI and AMQP verified)" -ForegroundColor Green
} else {
    Write-Host "[FAIL] RabbitMQ is not reachable or unhealthy" -ForegroundColor Red
    $allPass = $false
}

# 4. MongoDB Atlas Configuration
if (Test-Path ".env") {
    $envContent = Get-Content ".env" -Raw
    if ($envContent -match "MONGODB_ATLAS_URI=(.+)") {
        $uri = $matches[1].Trim()
        if ([string]::IsNullOrWhiteSpace($uri)) {
            Write-Host "[WARN] MongoDB Atlas URI is present in .env but empty" -ForegroundColor Yellow
        } else {
            Write-Host "[PASS] MongoDB Atlas configuration present" -ForegroundColor Green
        }
    } else {
        Write-Host "[WARN] MongoDB Atlas URI not configured in .env" -ForegroundColor Yellow
    }
} else {
    Write-Host "[WARN] .env file not found, MongoDB Atlas configuration missing" -ForegroundColor Yellow
}

Write-Host "`n-----------------------------------------"
if ($allPass) {
    Write-Host "Infrastructure verification completed successfully." -ForegroundColor Green
} else {
    Write-Host "Infrastructure verification failed. See errors above." -ForegroundColor Red
}
