@echo off
title Opening Studio
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Get the LTS version from https://nodejs.org and run this again.
  pause
  exit /b 1
)
netstat -an | findstr /r /c:":517[345] .*LISTENING" >nul
if not errorlevel 1 (
  echo Opening Studio is already running in another window.
  echo Close that window first, then run this again.
  pause
  exit /b 1
)
echo Getting ready. The first time can take a few minutes.
call npx --yes pnpm@10 install
if errorlevel 1 (
  echo Setup did not finish. Check your internet connection and run this again.
  pause
  exit /b 1
)
echo.
echo Studio:  http://localhost:5173
echo Viewer:  http://localhost:5174
echo Store:   http://localhost:5175
echo.
echo Keep this window open while you use them. Close it to stop.
set OPEN_STUDIO=1
call npx --yes pnpm@10 start
pause
