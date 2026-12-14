@echo off
cd /d "%~dp0"
title Create Desktop Shortcut — Shade ^& Turf ERP

powershell -NoProfile -Command "$ws = New-Object -ComObject WScript.Shell; $desktop = [Environment]::GetFolderPath('Desktop'); $lnkPath = Join-Path $desktop 'Shade & Turf ERP.lnk'; $s = $ws.CreateShortcut($lnkPath); $s.TargetPath = '%~dp0Start-Shade-Turf-ERP.bat'; $s.WorkingDirectory = '%~dp0'; $s.Description = 'Launch Shade & Turf ERP (Local Offline PC Mode)'; $s.Save(); Write-Host ('[OK] Desktop shortcut created: ' + $lnkPath)"
echo.
echo Ab aap seedha Desktop ke "Shade & Turf ERP" icon se software chala sakte hain!
pause
