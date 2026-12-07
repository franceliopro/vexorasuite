@echo off
setlocal EnableExtensions
title Vexora Suite (Web)

set "APP_URL=https://app.vexorasuite.com.br"
set "PROFILE_DIR=%LOCALAPPDATA%\VexoraSuite\profile"

rem --- Detecta o navegador (Chrome ou Edge) ---
set "BROWSER="
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "BROWSER=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "BROWSER=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" set "BROWSER=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" set "BROWSER=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not defined BROWSER if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" set "BROWSER=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"

if not defined BROWSER (
  echo.
  echo Nao foi encontrado o Google Chrome nem o Microsoft Edge.
  echo Instale um deles e rode este atalho novamente.
  echo.
  pause
  exit /b 1
)

rem --- Abre a Vexora em uma janela propria, com perfil isolado ---
start "" "%BROWSER%" --user-data-dir="%PROFILE_DIR%" --app=%APP_URL% --no-first-run --no-default-browser-check
exit /b 0