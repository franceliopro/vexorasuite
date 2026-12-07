# Cria atalhos na Area de Trabalho que abrem cada app da Vexora em uma
# JANELA PROPRIA (modo app), com perfil de navegador ISOLADO (sem extensoes,
# sem historico e sem os logins pessoais do cliente). Todos compartilham o
# mesmo perfil, entao o login e unico (cookie SSO do dominio .vexorasuite.com.br).
#
# Clique com o botao direito neste arquivo > "Executar com o PowerShell".

$ErrorActionPreference = 'Stop'

$profile = Join-Path $env:LOCALAPPDATA 'VexoraSuite\profile'
$icon    = Join-Path $PSScriptRoot 'vexora.ico'

# App -> URL (cada um vira um atalho com sua propria janela)
$apps = [ordered]@{
  'Vexora Suite'        = 'https://app.vexorasuite.com.br'
  'Vexora Studio'       = 'https://studio.vexorasuite.com.br'
  'Vexora Trafego Pago' = 'https://traffic.vexorasuite.com.br'
}

$candidates = @(
  (Join-Path $env:ProgramFiles        'Google\Chrome\Application\chrome.exe'),
  (Join-Path ${env:ProgramFiles(x86)} 'Google\Chrome\Application\chrome.exe'),
  (Join-Path $env:LOCALAPPDATA        'Google\Chrome\Application\chrome.exe'),
  (Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'),
  (Join-Path $env:ProgramFiles        'Microsoft\Edge\Application\msedge.exe')
)

$browser = $candidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $browser) {
  Write-Host 'Navegador nao encontrado. Instale o Google Chrome ou use o Microsoft Edge.' -ForegroundColor Red
  Read-Host 'Pressione Enter para sair'
  exit 1
}

$desktop = [Environment]::GetFolderPath('Desktop')
$sh = New-Object -ComObject WScript.Shell

foreach ($app in $apps.Keys) {
  $url     = $apps[$app]
  $lnkPath = Join-Path $desktop "$app.lnk"
  $lnk = $sh.CreateShortcut($lnkPath)
  $lnk.TargetPath       = $browser
  $lnk.Arguments        = "--user-data-dir=`"$profile`" --app=$url --no-first-run --no-default-browser-check"
  $lnk.WorkingDirectory = Split-Path $browser
  $lnk.Description      = "$app (Web)"
  if (Test-Path $icon) { $lnk.IconLocation = "$icon,0" }
  $lnk.Save()
  Write-Host "Atalho criado: $lnkPath" -ForegroundColor Green
}

Write-Host ''
Write-Host 'Pronto! Use os atalhos na Area de Trabalho para abrir cada app em sua propria janela.' -ForegroundColor Cyan
Read-Host 'Pressione Enter para sair'