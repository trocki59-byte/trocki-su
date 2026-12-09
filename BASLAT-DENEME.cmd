@echo off
cd /d "%~dp0"
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Node.js 24 veya ustu gerekli.
  pause
  exit /b 1
)
node -e "if (+process.versions.node.split('.')[0] < 24) process.exit(1)"
if errorlevel 1 (
  echo Node.js 24 veya ustu gerekli.
  pause
  exit /b 1
)
node --disable-warning=ExperimentalWarning scripts\start-two-local.mjs
pause
