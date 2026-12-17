$ErrorActionPreference = 'Continue'

Write-Host "`nSERVICE              PORT    STATUS"
Write-Host "------------------------------------------------"

function Check-Service {
    param([string]$Name, [int]$Port, [string]$HealthUrl)
    
    $status = "DOWN"
    try {
        $resp = Invoke-RestMethod -Uri $HealthUrl -Method Get -TimeoutSec 2 -ErrorAction Stop
        if ($resp.status -eq "UP" -or $resp.status -eq "UP") {
            $status = "UP"
        } else {
            $status = "UNKNOWN"
        }
    } catch {
        $status = "DOWN"
    }

    $color = if ($status -eq "UP") { "Green" } elseif ($status -eq "DOWN") { "Red" } else { "Yellow" }
    $paddedName = $Name.PadRight(20)
    $paddedPort = $Port.ToString().PadRight(7)
    Write-Host "$paddedName $paddedPort " -NoNewline
    Write-Host $status -ForegroundColor $color
}

Check-Service -Name "Gateway" -Port 8080 -HealthUrl "http://localhost:8080/actuator/health"
Check-Service -Name "Auth" -Port 8081 -HealthUrl "http://localhost:8081/actuator/health"
Check-Service -Name "User" -Port 8082 -HealthUrl "http://localhost:8082/actuator/health"
Check-Service -Name "Candidate" -Port 8083 -HealthUrl "http://localhost:8083/actuator/health"
Check-Service -Name "Job" -Port 8084 -HealthUrl "http://localhost:8084/actuator/health"
Check-Service -Name "Application" -Port 8085 -HealthUrl "http://localhost:8085/actuator/health"
Check-Service -Name "Interview" -Port 8086 -HealthUrl "http://localhost:8086/actuator/health"
Check-Service -Name "Notification" -Port 8087 -HealthUrl "http://localhost:8087/health"
Check-Service -Name "Resume" -Port 8088 -HealthUrl "http://localhost:8088/health"
Check-Service -Name "AI" -Port 8089 -HealthUrl "http://localhost:8089/health"

Write-Host "------------------------------------------------"
Write-Host "Infrastructure Status (Docker):"

$redisStatus = docker inspect --format '{{.State.Health.Status}}' snaphire-redis 2>$null
$rabbitStatus = docker inspect --format '{{.State.Health.Status}}' snaphire-rabbitmq 2>$null

Write-Host "Redis                6379    $redisStatus"
Write-Host "RabbitMQ             5672    $rabbitStatus"
Write-Host ""
