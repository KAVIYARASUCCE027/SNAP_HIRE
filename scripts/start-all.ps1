$ErrorActionPreference = 'Stop'
$projectRoot = $PSScriptRoot | Split-Path -Parent
Set-Location $projectRoot

Write-Host "=========================================" -ForegroundColor Cyan
Write-Host " SNAP_HIRE RELIABLE STARTUP SCRIPT" -ForegroundColor Cyan
Write-Host "=========================================" -ForegroundColor Cyan

$pidsDir = Join-Path $projectRoot ".pids"
$logsDir = Join-Path $projectRoot "logs"

if (-not (Test-Path $pidsDir)) { New-Item -ItemType Directory -Path $pidsDir | Out-Null }
if (-not (Test-Path $logsDir)) { New-Item -ItemType Directory -Path $logsDir | Out-Null }

# 1. Start Infrastructure
Write-Host "`n[1/4] Starting Infrastructure..." -ForegroundColor Cyan
try {
    docker info 2>&1 | Out-Null
} catch {
    Write-Host "ERROR: Docker is not running or not found." -ForegroundColor Red
    exit 1
}

docker compose -f docker-compose.dev.yml up -d
if ($LASTEXITCODE -ne 0) {
    Write-Host "ERROR: Failed to start docker-compose infrastructure." -ForegroundColor Red
    exit 1
}

Write-Host "Waiting for Redis & RabbitMQ to become healthy..." -ForegroundColor Yellow
$allHealthy = $false
$maxAttempts = 30
$attempt = 0

while (-not $allHealthy -and $attempt -lt $maxAttempts) {
    Start-Sleep -Seconds 2
    $attempt++
    $redisStatus = docker inspect --format '{{.State.Health.Status}}' snaphire-redis 2>$null
    $rabbitStatus = docker inspect --format '{{.State.Health.Status}}' snaphire-rabbitmq 2>$null
    if ($redisStatus -eq "healthy" -and $rabbitStatus -eq "healthy") {
        $allHealthy = $true
    } else { Write-Host -NoNewline "." }
}
Write-Host ""
if (-not $allHealthy) {
    Write-Host "WARNING: Infrastructure health check timeout. Check docker container logs." -ForegroundColor Yellow
} else { Write-Host "Infrastructure is READY." -ForegroundColor Green }

# Load .env file
$envFile = Join-Path $projectRoot ".env"
if (Test-Path $envFile) {
    Write-Host "Loading .env variables..." -ForegroundColor Cyan
    foreach ($line in Get-Content $envFile) {
        if (![string]::IsNullOrWhiteSpace($line) -and !$line.TrimStart().StartsWith("#")) {
            $split = $line.Split('=', 2)
            if ($split.Length -eq 2) {
                [Environment]::SetEnvironmentVariable($split[0].Trim(), $split[1].Trim(" `"'"), "Process")
            }
        }
    }
}

# Function to start a service
function Start-Microservice {
    param(
        [string]$Name,
        [string]$Path,
        [string]$StartCommand,
        [string]$HealthUrl,
        [int]$Port
    )
    
    $fullPath = Join-Path $projectRoot $Path
    if (-not (Test-Path $fullPath)) {
        Write-Host "  Skipping $($Name): Directory not found." -ForegroundColor DarkGray
        return
    }

    $logFile = Join-Path $logsDir "$Name.log"
    $errFile = Join-Path $logsDir "$Name.err.log"
    $pidFile = Join-Path $pidsDir "$Name.pid"

    # Stop if already running
    if (Test-Path $pidFile) {
        $oldPid = Get-Content $pidFile
        if (Get-Process -Id $oldPid -ErrorAction SilentlyContinue) {
            Write-Host "  $Name is already running (PID: $oldPid)." -ForegroundColor Cyan
            return
        }
    }

    Write-Host "  Starting $Name on Port $Port..." -ForegroundColor Yellow
    
    # Run the process
    $process = Start-Process -FilePath "powershell.exe" -ArgumentList "-NoProfile", "-NonInteractive", "-Command", "Set-Location '$fullPath'; $StartCommand" -RedirectStandardOutput $logFile -RedirectStandardError $errFile -PassThru -WindowStyle Hidden
    
    $process.Id | Out-File -FilePath $pidFile -Encoding ASCII

    # Wait for Health Endpoint
    $maxWait = 60
    $waitCount = 0
    $isHealthy = $false
    while (-not $isHealthy -and $waitCount -lt $maxWait) {
        Start-Sleep -Seconds 2
        $waitCount += 2
        try {
            $resp = Invoke-RestMethod -Uri $HealthUrl -Method Get -ErrorAction Stop
            if ($resp.status -eq "UP" -or $resp.status -eq "UP") {
                $isHealthy = $true
            }
        } catch {}
    }

    if ($isHealthy) {
        Write-Host "    -> $Name is READY (PID: $($process.Id))" -ForegroundColor Green
    } else {
        Write-Host "    -> ERROR: $Name failed to report health in time." -ForegroundColor Red
        Write-Host "       Check logs at $logFile" -ForegroundColor Red
    }
}

Write-Host "`n[2/4] Starting Core Services..." -ForegroundColor Cyan
Start-Microservice -Name "auth-service" -Path "Services-folder\auth-service" -StartCommand "mvn spring-boot:run" -HealthUrl "http://localhost:8081/actuator/health" -Port 8081
Start-Microservice -Name "user-service" -Path "Services-folder\user-service" -StartCommand "mvn spring-boot:run" -HealthUrl "http://localhost:8082/actuator/health" -Port 8082
Start-Microservice -Name "candidate-service" -Path "Services-folder\candidate-service" -StartCommand "mvn spring-boot:run" -HealthUrl "http://localhost:8083/actuator/health" -Port 8083
Start-Microservice -Name "job-service" -Path "Services-folder\job-service" -StartCommand "mvn spring-boot:run" -HealthUrl "http://localhost:8084/actuator/health" -Port 8084

Write-Host "`n[3/4] Starting Dependent Services..." -ForegroundColor Cyan
Start-Microservice -Name "application-service" -Path "Services-folder\application-service" -StartCommand "mvn spring-boot:run" -HealthUrl "http://localhost:8085/actuator/health" -Port 8085
Start-Microservice -Name "interview-service" -Path "Services-folder\interview-service" -StartCommand "mvn spring-boot:run" -HealthUrl "http://localhost:8086/actuator/health" -Port 8086
Start-Microservice -Name "notification-service" -Path "Services-folder\notification-service" -StartCommand "npm run build; npm start" -HealthUrl "http://localhost:8087/health" -Port 8087
Start-Microservice -Name "resume-service" -Path "Services-folder\resume-service" -StartCommand "npm run build; npm start" -HealthUrl "http://localhost:8088/health" -Port 8088
Start-Microservice -Name "ai-service" -Path "Services-folder\ai-service" -StartCommand "npm run build; npm start" -HealthUrl "http://localhost:8089/health" -Port 8089

Write-Host "`n[4/4] Starting Gateway..." -ForegroundColor Cyan
Start-Microservice -Name "gateway-service" -Path "Services-folder\gateway-service" -StartCommand "mvn spring-boot:run" -HealthUrl "http://localhost:8080/actuator/health" -Port 8080

Write-Host "`n=========================================" -ForegroundColor Cyan
Write-Host " Startup Process Completed. Run .\scripts\status-all.ps1 to verify." -ForegroundColor Cyan
Write-Host "=========================================" -ForegroundColor Cyan
