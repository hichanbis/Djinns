@echo off
setlocal
powershell.exe -NoProfile -File "%~dp0scripts\project\Build.ps1" -Preview -Open
set "djinnsExitCode=%errorlevel%"
if not "%djinnsExitCode%"=="0" pause
exit /b %djinnsExitCode%
