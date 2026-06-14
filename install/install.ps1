# ContextViz installer for Windows.
#
#   irm https://raw.githubusercontent.com/last-brain-cell/ContextViz/main/install/install.ps1 | iex
#
# Downloads the prebuilt, dependency-free binary from the latest GitHub release,
# verifies its checksum, installs it to %LOCALAPPDATA%\Programs\ContextViz, and
# adds that directory to the user PATH.
$ErrorActionPreference = "Stop"

$repo = if ($env:CONTEXTVIZ_REPO) { $env:CONTEXTVIZ_REPO } else { "last-brain-cell/ContextViz" }
$installDir = if ($env:CONTEXTVIZ_INSTALL_DIR) { $env:CONTEXTVIZ_INSTALL_DIR } else { "$env:LOCALAPPDATA\Programs\ContextViz" }

$arch = $env:PROCESSOR_ARCHITECTURE
switch ($arch) {
  "AMD64" { $triple = "x86_64-pc-windows-msvc" }
  "ARM64" { $triple = "aarch64-pc-windows-msvc" }
  default { throw "Unsupported architecture: $arch" }
}

$asset = "contextviz-$triple.zip"
$base  = "https://github.com/$repo/releases/latest/download"
$tmp   = Join-Path $env:TEMP ("contextviz-" + [System.Guid]::NewGuid().ToString())
New-Item -ItemType Directory -Force -Path $tmp | Out-Null

try {
  Write-Host "Downloading $asset..." -ForegroundColor Cyan
  Invoke-WebRequest -Uri "$base/$asset" -OutFile "$tmp\$asset"
  Invoke-WebRequest -Uri "$base/$asset.sha256" -OutFile "$tmp\$asset.sha256"

  Write-Host "Verifying checksum..." -ForegroundColor Cyan
  $expected = (Get-Content "$tmp\$asset.sha256").Split(" ")[0].Trim()
  $actual = (Get-FileHash "$tmp\$asset" -Algorithm SHA256).Hash.ToLower()
  if ($expected -ne $actual) { throw "Checksum mismatch (expected $expected, got $actual)" }

  Write-Host "Installing to $installDir..." -ForegroundColor Cyan
  New-Item -ItemType Directory -Force -Path $installDir | Out-Null
  Expand-Archive -Path "$tmp\$asset" -DestinationPath $tmp -Force
  Move-Item -Force "$tmp\contextviz-backend.exe" "$installDir\contextviz.exe"

  $userPath = [Environment]::GetEnvironmentVariable("Path", "User")
  if ($userPath -notlike "*$installDir*") {
    [Environment]::SetEnvironmentVariable("Path", "$userPath;$installDir", "User")
    Write-Host "Added $installDir to your PATH (restart your terminal)." -ForegroundColor Yellow
  }

  Write-Host "Installed ContextViz. Run it with:" -ForegroundColor Green
  Write-Host "  contextviz"
}
finally {
  Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
}
