# One-line installer for Earful on Windows.
#   irm https://raw.githubusercontent.com/zzzxyb/earful/main/scripts/install.ps1 | iex
# Uses the zzzxyb/earful repository; override with $env:EARFUL_REPO if you publish a fork.
$ErrorActionPreference = "Stop"

$Repo = $env:EARFUL_REPO
if (-not $Repo) { $Repo = "zzzxyb/earful" }
$Version = $env:EARFUL_VERSION
if (-not $Version) { $Version = "latest" }

if ($Version -eq "latest") {
  $Url = "https://github.com/$Repo/releases/latest/download/earful-windows-x64.exe"
} else {
  $Url = "https://github.com/$Repo/releases/download/$Version/earful-windows-x64.exe"
}

$InstallDir = Join-Path $env:LOCALAPPDATA "Programs\earful"
New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
$Target = Join-Path $InstallDir "earful.exe"

Write-Host "Downloading $Url"
try {
  Invoke-WebRequest -Uri $Url -OutFile $Target -UseBasicParsing
} catch {
  Write-Error "Download failed. If this repository has no Releases yet, build from source with: bun install; bun run build"
  exit 1
}

$UserPath = [Environment]::GetEnvironmentVariable("Path", "User")
if (-not ($UserPath -split ';' | Where-Object { $_ -eq $InstallDir })) {
  [Environment]::SetEnvironmentVariable("Path", "$UserPath;$InstallDir", "User")
  Write-Host "Added $InstallDir to your user PATH (open a new terminal to use 'earful')."
}

Write-Host "Installed to $Target"
if (-not $env:EARFUL_NO_SETUP) {
  Write-Host "Opening the Earful setup page in your browser..."
  try { & $Target setup } catch { Write-Host "Run 'earful setup' to open the setup page." }
} else {
  Write-Host "Next step: run 'earful setup' to open the setup page."
}
