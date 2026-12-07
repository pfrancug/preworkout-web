<#
.SYNOPSIS
  PreWorkout: one-shot local setup (PL / EN). Safe to run many times.

.DESCRIPTION
  1. npm install
  2. User env OLLAMA_CONTEXT_LENGTH (default 8192), OLLAMA_FLASH_ATTENTION=1, OLLAMA_KV_CACHE_TYPE (default q8_0); restarts the Ollama app only when the value changed (or with -RestartOllama)
  3. Checks the local model (-Model, default qwen3.5:9b); pulls it only with -PullMissing
  4. .env: creates it from .env.example if missing, sets OLLAMA_MODEL, drops the old OLLAMA_FALLBACK_MODEL (values of other keys are never printed)
  5. -RemoveXaiKey: empties XAI_API_KEY after backing up .env (the value is never printed)
  6. Backs up data/preworkout.sqlite under a new name (never overwrites)
  7. -Warmup: loads the main model into memory (off by default, uses the GPU)
  8. Starts `npm run dev:all` in a new window (skip with -NoStart); -Open opens http://localhost:5173/system

.EXAMPLE
  npm run setup:local
  npm run setup:local -- -PullMissing -Open
  npm run setup:local -- -RemoveXaiKey -Warmup -Open
  pwsh -ExecutionPolicy Bypass -File scripts/setup-local.ps1 -NoStart
#>
[CmdletBinding()]
param(
  [string]$Model = 'qwen3.5:9b',
  [int]$ContextLength = 8192,
  [ValidateSet('f16', 'q8_0', 'q4_0')][string]$KvCacheType = 'q8_0',
  [switch]$PullMissing,
  [switch]$RemoveXaiKey,
  [switch]$RestartOllama,
  [switch]$Warmup,
  [switch]$SkipInstall,
  [switch]$SkipBackup,
  [switch]$NoStart,
  [switch]$Open
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root
$OllamaUrl = 'http://127.0.0.1:11434'
$Stamp = Get-Date -Format 'yyyy-MM-dd-HHmmss'
$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$script:Step = 0
$script:Todo = New-Object System.Collections.Generic.List[string]

function Step([string]$pl, [string]$en) {
  $script:Step++
  Write-Host ''
  Write-Host ("[{0}/8] {1} / {2}" -f $script:Step, $pl, $en) -ForegroundColor Cyan
}
function Ok([string]$pl, [string]$en) { Write-Host "  OK   $pl / $en" -ForegroundColor Green }
function Info([string]$pl, [string]$en) { Write-Host "  ..   $pl / $en" }
function Warn([string]$pl, [string]$en) { Write-Host "  !!   $pl / $en" -ForegroundColor Yellow }
function Later([string]$pl, [string]$en) { Warn $pl $en; $script:Todo.Add("$pl / $en") }

function Test-Ollama {
  try { Invoke-RestMethod "$OllamaUrl/api/version" -TimeoutSec 3 | Out-Null; return $true } catch { return $false }
}
function Get-OllamaModels {
  try { return @((Invoke-RestMethod "$OllamaUrl/api/tags" -TimeoutSec 5).models | ForEach-Object { $_.name }) } catch { return @() }
}
function Get-Tagged([string]$name) { if ($name -match ':') { $name } else { "${name}:latest" } }
function Test-Port([int]$port) {
  try { $c = New-Object System.Net.Sockets.TcpClient; $c.Connect('127.0.0.1', $port); $c.Close(); return $true } catch { return $false }
}

# --- .env helpers (values are never printed) --------------------------------
function Read-EnvLines { if (Test-Path .env) { return [System.IO.File]::ReadAllLines((Join-Path $Root '.env')) } else { return @() } }
function Write-EnvLines([string[]]$lines) { [System.IO.File]::WriteAllLines((Join-Path $Root '.env'), $lines, $Utf8NoBom) }
function Get-EnvValue([string[]]$lines, [string]$key) {
  foreach ($l in $lines) { if ($l -match "^\s*$([regex]::Escape($key))\s*=(.*)$") { return $Matches[1].Trim() } }
  return $null
}
function Set-EnvValue([string[]]$lines, [string]$key, [string]$value) {
  $found = $false
  $out = foreach ($l in $lines) {
    if ($l -match "^\s*#?\s*$([regex]::Escape($key))\s*=") {
      if (-not $found) { $found = $true; "$key=$value" }
    } else { $l }
  }
  if (-not $found) { $out = @($out) + "$key=$value" }
  return , @($out)
}
$script:EnvBackedUp = $false
function Backup-Env {
  if ($script:EnvBackedUp -or -not (Test-Path .env)) { return }
  $dst = ".env.backup-$Stamp"
  Copy-Item .env $dst
  $script:EnvBackedUp = $true
  Ok "kopia .env: $dst" ".env backup: $dst"
}

Write-Host 'PreWorkout - konfiguracja lokalna / local setup' -ForegroundColor White
Write-Host "  $Root"

# 1. npm install -------------------------------------------------------------
Step 'Zaleznosci npm' 'npm dependencies'
if ($SkipInstall) {
  Info 'pominiete (-SkipInstall)' 'skipped (-SkipInstall)'
} else {
  npm install --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { throw 'npm install failed' }
  Ok 'npm install gotowe' 'npm install done'
}

# 2. Ollama env (context, flash attention, KV cache) + restart -----------------
# Flash attention + q8_0 KV cache keep qwen3.5:9b at 100% GPU with 8192 context on an 8 GB card
# (11.11.2026: f16 KV = 12%/88% CPU/GPU, q8_0 = 100% GPU, 5.6 GB).
Step "Ustawienia Ollamy (OLLAMA_CONTEXT_LENGTH=$ContextLength, KV $KvCacheType)" "Ollama settings (OLLAMA_CONTEXT_LENGTH=$ContextLength, KV $KvCacheType)"
$ollamaEnv = [ordered]@{
  OLLAMA_CONTEXT_LENGTH  = "$ContextLength"
  OLLAMA_FLASH_ATTENTION = '1'
  OLLAMA_KV_CACHE_TYPE   = $KvCacheType
}
$changed = $false
foreach ($name in $ollamaEnv.Keys) {
  $want = $ollamaEnv[$name]
  $current = [Environment]::GetEnvironmentVariable($name, 'User')
  if ($current -ne $want) {
    [Environment]::SetEnvironmentVariable($name, $want, 'User')
    $changed = $true
    Ok "$name=$want (bylo: $(if ($current) { $current } else { 'brak' }))" "$name=$want (was: $(if ($current) { $current } else { 'none' }))"
  } else {
    Ok "$name=$want juz ustawione" "$name=$want already set"
  }
  Set-Item -Path "Env:$name" -Value $want
}
if ($changed -or $RestartOllama) {
  $procs = @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -in @('ollama app', 'ollama') })
  if ($procs.Count -gt 0) {
    Info 'restart Ollamy (zatrzymanie)' 'restarting Ollama (stopping)'
    $procs | Stop-Process -Force
    Start-Sleep -Seconds 2
  }
  $app = Join-Path $env:LOCALAPPDATA 'Programs\Ollama\ollama app.exe'
  if (Test-Path $app) {
    Start-Process -FilePath $app
  } elseif (Get-Command ollama -ErrorAction SilentlyContinue) {
    Start-Process -FilePath 'ollama' -ArgumentList 'serve' -WindowStyle Hidden
  } else {
    Later 'Ollama nie jest zainstalowana: https://ollama.com' 'Ollama is not installed: https://ollama.com'
  }
  for ($i = 0; $i -lt 30 -and -not (Test-Ollama); $i++) { Start-Sleep -Seconds 1 }
  if (Test-Ollama) { Ok 'Ollama dziala z nowymi ustawieniami' 'Ollama running with the new settings' }
} else {
  Info 'bez restartu Ollamy (nic sie nie zmienilo; wymus: -RestartOllama)' 'no Ollama restart (nothing changed; force: -RestartOllama)'
}

# 3. Models -------------------------------------------------------------------
Step 'Modele lokalne' 'Local models'
if (-not (Test-Ollama)) {
  Later 'Ollama nie odpowiada: uruchom aplikacje Ollama i powtorz' 'Ollama is not responding: start the Ollama app and run again'
} else {
  $installed = Get-OllamaModels | ForEach-Object { Get-Tagged $_ }
  foreach ($m in @($Model)) {
    if ($installed -contains (Get-Tagged $m)) {
      Ok "$m jest pobrany" "$m is pulled"
    } elseif ($PullMissing) {
      Info "pobieranie $m" "pulling $m"
      ollama pull $m
      if ($LASTEXITCODE -eq 0) { Ok "$m pobrany" "$m pulled" } else { Later "nie udalo sie pobrac $m" "failed to pull $m" }
    } else {
      Later "brak $m - uruchom: ollama pull $m (albo -PullMissing)" "$m missing - run: ollama pull $m (or -PullMissing)"
    }
  }
}

# 4. .env models ---------------------------------------------------------------
Step '.env: modele' '.env: models'
if (-not (Test-Path .env)) {
  Copy-Item .env.example .env
  Ok 'utworzono .env z .env.example' 'created .env from .env.example'
}
$lines = Read-EnvLines
$updates = [ordered]@{ OLLAMA_MODEL = $Model }
foreach ($key in $updates.Keys) {
  if ((Get-EnvValue $lines $key) -eq $updates[$key]) {
    Ok "$key bez zmian" "$key unchanged"
  } else {
    Backup-Env
    $lines = Set-EnvValue $lines $key $updates[$key]
    Ok "$key ustawiony na $($updates[$key])" "$key set to $($updates[$key])"
  }
}
# Only one local model (11.11.2026): the fallback model is gone
$stale = @($lines | Where-Object { $_ -match '^\s*#?\s*OLLAMA_FALLBACK_MODEL\s*=' })
if ($stale.Count -gt 0) {
  Backup-Env
  $lines = @($lines | Where-Object { $_ -notmatch '^\s*#?\s*OLLAMA_FALLBACK_MODEL\s*=' })
  Ok 'usunieto OLLAMA_FALLBACK_MODEL (nieuzywany)' 'removed OLLAMA_FALLBACK_MODEL (no longer used)'
}
Write-EnvLines $lines

# 5. XAI_API_KEY -----------------------------------------------------------------
Step 'Klucz xAI' 'xAI key'
$xai = Get-EnvValue $lines 'XAI_API_KEY'
if ($RemoveXaiKey) {
  if ($xai) {
    Backup-Env
    $lines = Set-EnvValue $lines 'XAI_API_KEY' ''
    Write-EnvLines $lines
    Ok 'XAI_API_KEY wyczyszczony (stara wartosc tylko w kopii .env)' 'XAI_API_KEY cleared (the old value is only in the .env backup)'
  } else {
    Ok 'XAI_API_KEY juz pusty' 'XAI_API_KEY already empty'
  }
} elseif ($xai) {
  Info 'XAI_API_KEY ustawiony (wartosc niewyswietlana); nieaktualny usun: -RemoveXaiKey' 'XAI_API_KEY is set (value not shown); remove a stale one with -RemoveXaiKey'
} else {
  Ok 'XAI_API_KEY pusty: domyslnie model lokalny' 'XAI_API_KEY empty: local model by default'
}

# 6. DB backup -----------------------------------------------------------------------
Step 'Kopia bazy danych' 'Database backup'
$db = Join-Path $Root 'data\preworkout.sqlite'
if ($SkipBackup) {
  Info 'pominiete (-SkipBackup)' 'skipped (-SkipBackup)'
} elseif (-not (Test-Path $db)) {
  Info 'brak pliku lokalnego (runtime uzywa Turso)' 'no leftover local file (runtime uses Turso)'
} else {
  $dst = Join-Path $Root "data\preworkout.backup-$Stamp.sqlite"
  if (Test-Path $dst) { throw "Backup already exists: $dst" }
  # Leftover local file only (runtime uses Turso). Copy the file plus WAL/SHM if present.
  Copy-Item $db $dst
  if (Test-Path "$db-wal") { Copy-Item "$db-wal" "$dst-wal" }
  if (Test-Path "$db-shm") { Copy-Item "$db-shm" "$dst-shm" }
  Ok "kopia: data\$(Split-Path -Leaf $dst)" "backup: data\$(Split-Path -Leaf $dst)"
}

# 7. Warmup (optional) ---------------------------------------------------------------
Step 'Ladowanie modelu (opcjonalne)' 'Model warmup (optional)'
if (-not $Warmup) {
  Info 'pominiete (wlacz: -Warmup); model zaladuje sie przy pierwszym pytaniu' 'skipped (enable: -Warmup); the model loads on the first request'
} elseif (-not (Test-Ollama)) {
  Later 'Ollama nie odpowiada, pomijam ladowanie' 'Ollama is not responding, skipping warmup'
} else {
  Info "ladowanie $Model do pamieci (do 3 min)" "loading $Model into memory (up to 3 min)"
  try {
    $body = @{ model = $Model; prompt = ''; keep_alive = '10m' } | ConvertTo-Json
    Invoke-RestMethod -Method Post "$OllamaUrl/api/generate" -Body $body -ContentType 'application/json' -TimeoutSec 180 | Out-Null
    Ok "$Model w pamieci" "$Model in memory"
  } catch {
    Later "ladowanie nie powiodlo sie: $($_.Exception.Message)" "warmup failed: $($_.Exception.Message)"
  }
}

# 8. Start -------------------------------------------------------------------------
# Starting dev:all boots the API server, whose openDatabase() applies pending
# migrations and then the db/seeds exercise-library seeds only when no library
# seed rows are present yet (fresh database). Existing databases skip seeding.
Step 'Start aplikacji' 'Starting the app'
if ($NoStart) {
  Info 'pominiete (-NoStart); uruchom: npm run dev:all' 'skipped (-NoStart); run: npm run dev:all'
} elseif ((Test-Port 3001) -or (Test-Port 5173)) {
  Info 'juz dziala (porty 3001 / 5173 zajete) - zrestartuj recznie, zeby wczytac .env' 'already running (ports 3001 / 5173 busy) - restart it yourself to reload .env'
} else {
  $shell = if (Get-Command pwsh -ErrorAction SilentlyContinue) { 'pwsh' } else { 'powershell' }
  Start-Process -FilePath $shell -WorkingDirectory $Root -ArgumentList @('-NoExit', '-Command', 'npm run dev:all')
  Ok 'npm run dev:all uruchomione w nowym oknie' 'npm run dev:all started in a new window'
}
if ($Open) {
  for ($i = 0; $i -lt 60 -and -not (Test-Port 5173); $i++) { Start-Sleep -Seconds 1 }
  Start-Process 'http://localhost:5173/system'
  Ok 'otwarto /system' 'opened /system'
}

Write-Host ''
if ($script:Todo.Count -gt 0) {
  Write-Host 'Do zrobienia / Still to do:' -ForegroundColor Yellow
  $script:Todo | ForEach-Object { Write-Host "  - $_" }
} else {
  Write-Host 'Gotowe / Done.' -ForegroundColor Green
}
