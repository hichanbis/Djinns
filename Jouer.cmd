@echo off
setlocal
powershell.exe -NoProfile -File "%~dp0scripts\project\Dev.ps1" -Open
set "djinnsExitCode=%errorlevel%"
if not "%djinnsExitCode%"=="0" pause
exit /b %djinnsExitCode%
