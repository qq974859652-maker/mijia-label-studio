@echo off
setlocal
set "PSModulePath=%SystemRoot%\System32\WindowsPowerShell\v1.0\Modules"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0start.ps1" %*
set "MIJIA_EXIT=%errorlevel%"
if not "%MIJIA_EXIT%"=="0" pause
exit /b %MIJIA_EXIT%
