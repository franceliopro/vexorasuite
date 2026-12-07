# Cria um atalho "Vexora Suite" na Area de Trabalho que abre
# a Vexora em uma janela propria (modo app), com perfil isolado,
# sem extensoes e sem os dados pessoais do navegador do cliente.
# Basta clicar com o botao direito neste arquivo > "Executar com o PowerShell".

$ErrorActionPreference = 'Stop'

$url     = 'https://app.vexorasuite.com.br'
$profile = Join-Path $env:LOCALAPPDATA 'VexoraSuite\profile'
$icon    = Join-Path $PSScriptRoot 'vexora.ico'

$candidates = @(
  (Join-Path $env:ProgramFiles   'Google\Chrome\Application\chrome.exe'),
  (Join-Path ${env:ProgramFiles(x86)} 'Google\Chrome\Application\chrome.exe'),
  (Join-Path $env:LOCALAPPDATA   'Google\Chrome\Application\chrome.exe'),
  (Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'),
  (Join-Path $env:ProgramFiles   'Microsoft\Edge\Application\msedge.exe')
)

$browser = $candidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $browser) {
  Write-Host 'Navegador nao encontrado. Instale o Google Chrome ou use o Microsoft Edge.' -ForegroundColor Red
  Read-Host 'Pressione Enter para sair'
  exit 1
}

$desktop = [Environment]::GetFolderPath('Desktop')
$lnkPath = Join-Path $desktop 'Vexora Suite.lnk'

$sh = New-Object -ComObject WScript.Shell
$lnk = $sh.CreateShortcut($lnkPath)
$lnk.TargetPath       = $browser
$lnk.Arguments        = "--user-data-dir=`"$profile`" --app=$url --no-first-run --no-default-browser-check"
$lnk.WorkingDirectory = Split-Path $browser
$lnk.Description      = 'Vexora Suite (Web)'
if (Test-Path $icon) { $lnk.IconLocation = "$icon,0" }
$lnk.Save()

Write-Host "Atalho criado em: $lnkPath" -ForegroundColor Green
Read-Host 'Pressione Enter para sair'