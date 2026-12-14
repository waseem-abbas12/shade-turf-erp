@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"
title Shade ^& Turf ERP — Local PC Server

echo ============================================================
echo   Shade ^& Turf ERP — Field CRM ^& Auto-Backup System (PC)
echo ============================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js is not installed on this PC.
  echo Please install Node.js 22.5+ or 26.x LTS from: https://nodejs.org
  echo Node.js install karne ke baad is file ko dubara double-click karein.
  echo.
  pause
  exit /b 1
)

for /f "tokens=1 delims=." %%v in ('node -p "process.versions.node"') do set NODE_MAJOR=%%v
if %NODE_MAJOR% LSS 22 (
  echo [ERROR] Node.js version 22.5+ required ^(found v%NODE_MAJOR%^).
  echo Please update Node.js from https://nodejs.org
  echo.
  pause
  exit /b 1
)

if not exist "node_modules\express" (
  echo [Setup] First-time setup: installing dependencies...
  call npm.cmd install --omit=dev
  if errorlevel 1 (
    echo [ERROR] npm install failed. Check your internet connection.
    pause
    exit /b 1
  )
)

rem Check if already running on port 3000
node -e "fetch('http://127.0.0.1:3000/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))" >nul 2>nul
if %errorlevel%==0 (
  echo [OK] Shade ^& Turf ERP is already running at http://localhost:3000
  echo Browser khul raha hai...
  start "" "http://localhost:3000"
  timeout /t 2 >nul
  exit /b 0
)

echo [Starting] Local SQLite DB + Auto-Backup Engine...
echo [URL] http://localhost:3000
echo [DB]  %~dp0database\app.db
echo [BAK] %~dp0backups\
echo.
echo Jab kaam mukammal ho jaye to is window ko band kar dein (ya Stop-Shade-Turf-ERP.bat chalayein).
echo.

rem Wait for health check in background then open browser automatically
start /b "" node -e "const cp=require('child_process');(async()=>{for(let i=0;i<30;i++){try{const r=await fetch('http://127.0.0.1:3000/api/health');if(r.ok){cp.exec('cmd /c start \"\" \"http://localhost:3000\"');break;}}catch(_){}await new Promise(r=>setTimeout(r,300));}})();"

node backend/server.js
if errorlevel 1 (
  echo.
  echo [ERROR] Server stopped unexpectedly.
  pause
)
