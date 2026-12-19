@echo off
title AGOS — Urban Flood ^& Drainage Digital Twin
cd /d "%~dp0"

echo ==================================================
echo   AGOS — Urban Flood ^& Drainage Digital Twin
echo ==================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [ERROR] Node.js 24+ is required. Download from https://nodejs.org
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [1/3] Installing dependencies...
  call npm install
  if %errorlevel% neq 0 pause & exit /b 1
)

if not exist "dist\index.html" (
  echo [2/3] Building production frontend...
  call npm run build
  if %errorlevel% neq 0 pause & exit /b 1
)

echo [3/3] Starting AGOS server on http://localhost:3001 ...
start "" http://localhost:3001
node server/index.mjs
pause
