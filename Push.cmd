@echo off
setlocal
powershell.exe -NoProfile -File "%~dp0scripts\project\Push.ps1"
set "djinnsExitCode=%errorlevel%"
pause
exit /b %djinnsExitCode%
