# Campus Maintenance - one-command local setup (Windows PowerShell)
# Usage (from the project folder):   powershell -ExecutionPolicy Bypass -File .\setup.ps1
# Safe to run again: every step skips work that is already done.

$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

function Step($msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }
function Ok($msg)   { Write-Host "    OK  $msg" -ForegroundColor Green }
function Fail($msg) { Write-Host "    !!  $msg" -ForegroundColor Red; exit 1 }

# 1. Prerequisites ----------------------------------------------------------
Step 'Checking prerequisites'
$missing = @()
if (-not (Get-Command node -ErrorAction SilentlyContinue))   { $missing += 'Node.js 20 LTS   ->  winget install OpenJS.NodeJS.LTS' }
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { $missing += 'Docker Desktop   ->  winget install Docker.DockerDesktop' }
if ($missing) {
  Write-Host '    Missing tools. Install them, CLOSE and REOPEN PowerShell, then run this script again:' -ForegroundColor Yellow
  $missing | ForEach-Object { Write-Host "      $_" }
  exit 1
}
$nodeVersion = (node -v).TrimStart('v')
if ([version]$nodeVersion -lt [version]'20.12.0') { Fail "Node $nodeVersion is too old. Install Node 20.12+ (winget upgrade OpenJS.NodeJS.LTS)." }
Ok "Node $nodeVersion"
try { docker info *> $null; Ok 'Docker is running' } catch { Fail 'Docker is installed but not running. Start Docker Desktop, wait until it says "Engine running", then run this script again.' }

# 2. Environment files ------------------------------------------------------
Step 'Creating environment files (only if missing)'
# The adapter with a default gateway is the real Wi-Fi/Ethernet (not the WSL/Hyper-V virtual switch).
$lanIp = (Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' } | Select-Object -First 1).IPv4Address.IPAddress
if (-not $lanIp) { $lanIp = 'localhost' }
Ok "Wi-Fi address: $lanIp"
if (-not (Test-Path 'apps/api/.env')) {
  $secret = [Convert]::ToBase64String((1..48 | ForEach-Object { Get-Random -Maximum 256 }))
  (Get-Content 'apps/api/.env.example') -replace '^JWT_ACCESS_SECRET=.*', "JWT_ACCESS_SECRET=$secret" `
    -replace '^S3_PUBLIC_ENDPOINT=.*', "S3_PUBLIC_ENDPOINT=http://${lanIp}:9000" | Set-Content 'apps/api/.env' -Encoding utf8
  Ok 'apps/api/.env (random JWT secret, file storage reachable from phones on your Wi-Fi)'
} else { Ok 'apps/api/.env already exists' }
if (-not (Test-Path 'apps/web/.env.local')) { Copy-Item 'apps/web/.env.example' 'apps/web/.env.local'; Ok 'apps/web/.env.local' } else { Ok 'apps/web/.env.local already exists' }
if (-not (Test-Path 'apps/mobile/.env')) {
  (Get-Content 'apps/mobile/.env.example') -replace '^EXPO_PUBLIC_API_URL=.*', "EXPO_PUBLIC_API_URL=http://${lanIp}:3000" | Set-Content 'apps/mobile/.env' -Encoding utf8
  Ok "apps/mobile/.env (API = http://${lanIp}:3000)"
} else { Ok 'apps/mobile/.env already exists' }

# 3. Infrastructure ---------------------------------------------------------
Step 'Starting PostgreSQL, Redis, S3 storage (SeaweedFS) and Mailpit (Docker)'
docker compose up -d postgres redis storage mailpit
if ($LASTEXITCODE -ne 0) { Fail 'docker compose failed (see messages above).' }
Ok 'Containers started'

# 4. Dependencies + shared packages -----------------------------------------
Step 'Installing npm packages (first time: several minutes)'
npm install
if ($LASTEXITCODE -ne 0) { Fail 'npm install failed (see messages above).' }
Step 'Building shared packages'
npx turbo run build --filter=@campus/types --filter=@campus/i18n --filter=@campus/api-client
if ($LASTEXITCODE -ne 0) { Fail 'Building shared packages failed.' }

# 5. Database ---------------------------------------------------------------
Step 'Creating database tables'
Push-Location apps/api
if (Test-Path 'prisma/migrations') { npx prisma migrate deploy } else { npx prisma migrate dev --name init }
if ($LASTEXITCODE -ne 0) { Pop-Location; Fail 'Database migration failed.' }
Step 'Loading demo data'
npx prisma db seed
$seedOk = $LASTEXITCODE -eq 0
Pop-Location
if (-not $seedOk) { Fail 'Seeding failed.' }

# 6. Done -------------------------------------------------------------------
Step 'Setup complete'
Write-Host @"

  Start API + web dashboard:   npm run dev
    Dashboard   http://localhost:3001      (supervisor@campus.local / Passw0rd!)
    API docs    http://localhost:3000/docs
    Emails      http://localhost:8025
    Files       http://localhost:8888      (storage browser)

  Mobile app (phone on the same Wi-Fi): see SETUP.md, part 4.
"@ -ForegroundColor Green
