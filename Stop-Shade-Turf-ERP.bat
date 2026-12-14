@echo off
cd /d "%~dp0"
title Stop Shade ^& Turf ERP

echo Stopping local Shade ^& Turf ERP server (if running)...
powershell -NoProfile -Command "$procs = Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -match 'backend[/\\]server\.js' }; if ($procs) { $procs | ForEach-Object { Stop-Process -Id $_.ProcessId -Force; Write-Host ('Stopped PID ' + $_.ProcessId) }; Write-Host '[OK] Server stopped cleanly.' } else { Write-Host '[INFO] No running Shade & Turf ERP server found.' }"
echo.
pause
