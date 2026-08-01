@echo off
setlocal
call "%ProgramFiles(x86)%\Microsoft Visual Studio\2022\BuildTools\Common7\Tools\VsDevCmd.bat" -arch=amd64
if errorlevel 1 (
  echo [HeatIris] VsDevCmd.bat failed — install VS 2022 Build Tools + C++ workload
  exit /b 1
)
set "PATH=%USERPROFILE%\.cargo\bin;%PATH%"
cd /d "%~dp0.."
pnpm run tauri:build
exit /b %ERRORLEVEL%
