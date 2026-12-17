# Usage:  .\run-dev.ps1               Redis + RabbitMQ, then every service
#         .\run-dev.ps1 -WithKafka    also start Kafka (only needed for live proctoring alerts)
param(
    [switch]$WithKafka
)

Write-Host ""
Write-Host "=========================================" -ForegroundColor Cyan
Write-Host "       SNAP_HIRE DEVELOPMENT START       " -ForegroundColor Cyan
Write-Host "=========================================" -ForegroundColor Cyan
Write-Host ""

$projectRoot = $PSScriptRoot
Set-Location $projectRoot

# --------------------------------------------------
# 1. Configure Docker PATH
# --------------------------------------------------
# Docker Desktop does not always put docker.exe on PATH. Look in its standard install locations
# (per-user and machine-wide) rather than one user's hardcoded profile folder.
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    $dockerCandidates = @(
        (Join-Path $env:LOCALAPPDATA "Programs\DockerDesktop\resources\bin"),
        (Join-Path $env:ProgramFiles "Docker\Docker\resources\bin")
    )
    $dockerPath = $dockerCandidates | Where-Object { Test-Path (Join-Path $_ "docker.exe") } | Select-Object -First 1

    if ($dockerPath) {
        $env:Path += ";$dockerPath"
    }
    else {
        Write-Host "ERROR: docker.exe is not on PATH and was not found in:" -ForegroundColor Red
        $dockerCandidates | ForEach-Object { Write-Host "  $_" -ForegroundColor Red }
        exit 1
    }
}

# --------------------------------------------------
# 2. Verify prerequisites
# --------------------------------------------------
Write-Host "[1/5] Checking prerequisites..." -ForegroundColor Cyan

$tools = @("java", "node", "npm", "docker", "mvn", "python")

foreach ($tool in $tools) {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        Write-Host "ERROR: $tool was not found in PATH." -ForegroundColor Red
        exit 1
    }
    Write-Host "  OK: $tool" -ForegroundColor Green
}

# --------------------------------------------------
# 3. Environment loading
# --------------------------------------------------
Write-Host ""
Write-Host "[2/5] Loading environment variables..." -ForegroundColor Cyan

$envFilePath = Join-Path $projectRoot ".env"

if (-not (Test-Path $envFilePath)) {
    Write-Host "ERROR: .env file not found." -ForegroundColor Red
    Write-Host "Please create $envFilePath from .env.example" -ForegroundColor Yellow
    exit 1
}

foreach ($line in Get-Content $envFilePath) {
    if (![string]::IsNullOrWhiteSpace($line) -and !$line.TrimStart().StartsWith("#")) {
        $split = $line.Split('=', 2)
        if ($split.Length -eq 2) {
            $key = $split[0].Trim()
            # Trim whitespace and quotes
            $value = $split[1].Trim(" `"'")
            [Environment]::SetEnvironmentVariable($key, $value, "Process")
        }
    }
}

# Verify required variables
$requiredVars = @(
    "MONGODB_ATLAS_URI",
    "RABBITMQ_HOST",
    "RABBITMQ_PORT",
    "RABBITMQ_USERNAME",
    "RABBITMQ_PASSWORD",
    "REDIS_HOST",
    "REDIS_PORT",
    "JWT_SECRET"
)

$missingVars = $false
foreach ($var in $requiredVars) {
    if ([string]::IsNullOrWhiteSpace((Get-Item -Path "Env:$var" -ErrorAction SilentlyContinue).Value)) {
        Write-Host "ERROR: Required variable missing in .env -> $var" -ForegroundColor Red
        $missingVars = $true
    } else {
        Write-Host "  ${var}: loaded" -ForegroundColor Green
    }
}

if ($missingVars) {
    Write-Host "Stopping startup because required environment variables are missing." -ForegroundColor Red
    exit 1
}

# --------------------------------------------------
# 4. Check Docker infrastructure
# --------------------------------------------------
Write-Host ""
Write-Host "[3/5] Starting Redis and RabbitMQ..." -ForegroundColor Cyan

# Name the services: a bare `up -d` also started Kafka, kafka-ui and a MongoDB container that
# nothing uses (MongoDB is Atlas), costing over a gigabyte of RAM next to the JVMs below.
$infraServices = @("redis", "rabbitmq")
if ($WithKafka) {
    $infraServices += "kafka"
    Write-Host "  Including Kafka (-WithKafka)" -ForegroundColor Yellow
}

docker compose -f docker-compose.dev.yml up -d @infraServices

if ($LASTEXITCODE -ne 0) {
    Write-Host "ERROR: Docker Compose failed." -ForegroundColor Red
    exit 1
}

Write-Host "Waiting for infrastructure..." -ForegroundColor Yellow
Start-Sleep -Seconds 5

# Check Redis
$redisRunning = docker ps --filter "name=snaphire-redis" --filter "status=running" --format "{{.Names}}"

if ($redisRunning -eq "snaphire-redis") {
    Write-Host "  Redis: RUNNING" -ForegroundColor Green
}
else {
    Write-Host "  Redis: NOT RUNNING" -ForegroundColor Red
}

# Check RabbitMQ
$rabbitRunning = docker ps --filter "name=snaphire-rabbitmq" --filter "status=running" --format "{{.Names}}"

if ($rabbitRunning -eq "snaphire-rabbitmq") {
    Write-Host "  RabbitMQ: RUNNING" -ForegroundColor Green
}
else {
    Write-Host "  RabbitMQ: NOT RUNNING" -ForegroundColor Red
}

# --------------------------------------------------
# 5. Node.js dependencies pre-installation
# --------------------------------------------------
Write-Host ""
Write-Host "[4/5] Installing Node.js dependencies (pre-install)..." -ForegroundColor Cyan

# `npm start` runs the compiled dist/ output (built just before it), like the Docker images do.
# It used to go through the ts-node ESM loader, which fails on Node 24 and was the reason
# ai-service had been left out of this list.
$nodeServices = @(
    "notification-service",
    "email-worker",
    "ai-service"
)

foreach ($service in $nodeServices) {
    $servicePath = Join-Path $projectRoot "Services-folder\$service"

    if (-not (Test-Path $servicePath)) {
        continue
    }

    $packageFile = Join-Path $servicePath "package.json"

    if (-not (Test-Path $packageFile)) {
        continue
    }

    Write-Host "  Installing/checking dependencies for $service..." -ForegroundColor Yellow

    Push-Location $servicePath
    npm install
    if ($LASTEXITCODE -ne 0) {
        Write-Host "  ERROR: npm install failed for $service." -ForegroundColor Red
        Pop-Location
        continue
    }
    Pop-Location
}

# --------------------------------------------------
# 6. Spring Boot services
# --------------------------------------------------
Write-Host ""
Write-Host "[4.5/5] Starting Spring Boot services..." -ForegroundColor Cyan

# Ten JVMs on one machine: uncapped, each may claim a quarter of RAM for its heap, which has
# crashed services here with "Native memory allocation (malloc) failed". 512 MB is at least what
# the Docker deployment gives each one. Override with SNAPHIRE_DEV_JVM_ARGS if one needs more.
$devJvmArgs = if ($env:SNAPHIRE_DEV_JVM_ARGS) { $env:SNAPHIRE_DEV_JVM_ARGS } else { "-Xmx512m -XX:+UseSerialGC" }

$springServices = @(
    "auth-service",
    "user-service",
    "candidate-service",
    "recruiter-service",
    "job-service",
    "application-service",
    "resume-service",
    "interview-service",
    "assessment-service",
    "gateway-service"
)

foreach ($service in $springServices) {
    $servicePath = Join-Path $projectRoot "Services-folder\$service"

    if (-not (Test-Path $servicePath)) {
        Write-Host "  WARNING: $service directory not found." -ForegroundColor Yellow
        continue
    }

    $pomFile = Join-Path $servicePath "pom.xml"

    if (-not (Test-Path $pomFile)) {
        Write-Host "  WARNING: $service/pom.xml not found." -ForegroundColor Yellow
        continue
    }

    Write-Host "  Starting ${service}..." -ForegroundColor Green

    # PowerShell process inherits environment variables of the parent automatically
    Start-Process powershell.exe `
        -ArgumentList @(
            "-NoExit",
            "-Command",
            "Set-Location '$servicePath'; Write-Host '=== $service ===' -ForegroundColor Cyan; mvn spring-boot:run '-Dspring-boot.run.jvmArguments=$devJvmArgs'"
        ) `
        -WindowStyle Normal

    Start-Sleep -Seconds 3
}

# --------------------------------------------------
# 7. Node.js async services
# --------------------------------------------------
Write-Host ""
Write-Host "[5/5] Starting Node.js async services..." -ForegroundColor Cyan

foreach ($service in $nodeServices) {
    $servicePath = Join-Path $projectRoot "Services-folder\$service"

    if (-not (Test-Path $servicePath)) {
        Write-Host "  WARNING: $service directory not found." -ForegroundColor Yellow
        continue
    }

    $packageFile = Join-Path $servicePath "package.json"

    if (-not (Test-Path $packageFile)) {
        Write-Host "  WARNING: $service/package.json not found." -ForegroundColor Yellow
        continue
    }

    Write-Host "  Starting ${service}..." -ForegroundColor Green

    # PowerShell process inherits environment variables of the parent automatically
    Start-Process powershell.exe `
        -ArgumentList @(
            "-NoExit",
            "-Command",
            "Set-Location '$servicePath'; Write-Host '=== $service ===' -ForegroundColor Cyan; npm run build; if (`$LASTEXITCODE -eq 0) { npm start } else { Write-Host 'Build failed.' -ForegroundColor Red }"
        ) `
        -WindowStyle Normal

    Start-Sleep -Seconds 2
}

# --------------------------------------------------
# 8. Python service (ats-service — resume structuring + ATS scoring)
# --------------------------------------------------
Write-Host ""
Write-Host "Starting ats-service (Python)..." -ForegroundColor Cyan

$atsServicePath = Join-Path $projectRoot "Services-folder\ats-service"

if (-not (Test-Path $atsServicePath)) {
    Write-Host "  WARNING: ats-service directory not found." -ForegroundColor Yellow
}
else {
    $venvPath = Join-Path $atsServicePath ".venv"
    $venvPython = Join-Path $venvPath "Scripts\python.exe"

    if (-not (Test-Path $venvPython)) {
        Write-Host "  Creating virtual environment for ats-service..." -ForegroundColor Yellow
        Push-Location $atsServicePath
        python -m venv .venv
        & $venvPython -m pip install --quiet --disable-pip-version-check -r requirements.txt
        Pop-Location
    }

    Write-Host "  Starting ats-service..." -ForegroundColor Green

    Start-Process powershell.exe `
        -ArgumentList @(
            "-NoExit",
            "-Command",
            "Set-Location '$atsServicePath'; Write-Host '=== ats-service ===' -ForegroundColor Cyan; .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8092"
        ) `
        -WindowStyle Normal

    Start-Sleep -Seconds 2
}

# --------------------------------------------------
# 9. Python service (proctoring-service — AI exam proctoring: YOLOv8 + MediaPipe + face_recognition)
# --------------------------------------------------
Write-Host ""
Write-Host "Starting proctoring-service (Python)..." -ForegroundColor Cyan

$proctoringServicePath = Join-Path $projectRoot "Services-folder\proctoring-service"

if (-not (Test-Path $proctoringServicePath)) {
    Write-Host "  WARNING: proctoring-service directory not found." -ForegroundColor Yellow
}
else {
    $proctoringVenvPython = Join-Path $proctoringServicePath ".venv\Scripts\python.exe"

    if (-not (Test-Path $proctoringVenvPython)) {
        Write-Host "  Creating virtual environment for proctoring-service (first run downloads ~1 GB of ML packages)..." -ForegroundColor Yellow
        Push-Location $proctoringServicePath
        python -m venv .venv
        & $proctoringVenvPython -m pip install --quiet --disable-pip-version-check -r requirements.txt
        # face_recognition declares a dependency on dlib, which needs a C++ toolchain to build on
        # Windows; requirements.txt installs the prebuilt dlib-bin wheel instead, so skip its deps.
        & $proctoringVenvPython -m pip install --quiet --disable-pip-version-check face_recognition==1.3.0 --no-deps
        Pop-Location
    }

    Write-Host "  Starting proctoring-service..." -ForegroundColor Green

    Start-Process powershell.exe `
        -ArgumentList @(
            "-NoExit",
            "-Command",
            "Set-Location '$proctoringServicePath'; Write-Host '=== proctoring-service ===' -ForegroundColor Cyan; .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8094"
        ) `
        -WindowStyle Normal

    Start-Sleep -Seconds 2
}

# --------------------------------------------------
# Finished
# --------------------------------------------------
Write-Host ""
Write-Host "=========================================" -ForegroundColor Green
Write-Host "       SNAP_HIRE STARTUP COMPLETE        " -ForegroundColor Green
Write-Host "=========================================" -ForegroundColor Green
Write-Host ""

Write-Host "Infrastructure:" -ForegroundColor Cyan
Write-Host "  Redis:              localhost:6379"
Write-Host "  RabbitMQ:           localhost:5672"
Write-Host "  RabbitMQ Management: http://localhost:15672"
if ($WithKafka) {
    Write-Host "  Kafka:              localhost:9092"
}

Write-Host ""
Write-Host "Services:" -ForegroundColor Cyan
Write-Host "  Gateway:            http://localhost:8080"
Write-Host "  Auth:               http://localhost:9081"
Write-Host "  Assessment:         http://localhost:8093"
Write-Host "  Proctoring (AI):    http://localhost:8094/health"

Write-Host ""
Write-Host "Each service is running in its own PowerShell window."
Write-Host ""