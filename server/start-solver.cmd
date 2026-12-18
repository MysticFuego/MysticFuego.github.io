@echo off
rem Runs the Island grid solver on this PC, no Docker needed.
rem Double-click it and leave the window open: the MSM tracker's Island grid page
rem (on GitHub Pages or opened from a file) finds it at http://localhost:8080.
rem
rem Needs Python 3 and git. The MSM OIG solver comes from GitHub and is kept up to
rem date in %LOCALAPPDATA%\MSM-OIG; set OIG_PATH to use another copy instead.
setlocal
title MSM island grid solver
cd /d "%~dp0"

set "PY=python"
where python >nul 2>nul || set "PY=py -3"
%PY% --version >nul 2>nul || (
  echo Python 3 isn't installed. Get it from https://www.python.org/downloads/ and try again.
  goto :failed
)

if not defined GRID_PORT set "GRID_PORT=8080"
curl -sf -m 2 -o nul "http://127.0.0.1:%GRID_PORT%/api/grid/info" && (
  echo The solver is already running at http://localhost:%GRID_PORT%.
  pause
  exit /b 0
)

if defined OIG_PATH goto :have_oig
set "OIG_PATH=%LOCALAPPDATA%\MSM-OIG"
if exist "%OIG_PATH%\msm\solver.py" (
  echo Updating the MSM OIG solver...
  git -C "%OIG_PATH%" pull --ff-only --quiet || echo Couldn't update it; using the copy from last time.
) else (
  echo Getting the MSM OIG solver from GitHub...
  git clone --depth 1 --quiet https://github.com/MysticFuego/MSM-OIG.git "%OIG_PATH%" || goto :failed
)
:have_oig

%PY% -c "import ortools, numpy, psutil" >nul 2>nul || (
  echo Installing the solver's Python packages...
  %PY% -m pip install -r requirements.txt || goto :failed
)

set "GRID_HOST=127.0.0.1"
if not defined GRID_ORIGINS set "GRID_ORIGINS=https://mysticfuego.github.io,null"
echo.
echo The Island grid page can use the solver at http://localhost:%GRID_PORT% now.
echo Leave this window open while you solve; close it to stop the solver.
echo.
%PY% grid_server.py
echo.
echo The solver stopped.
pause
exit /b 0

:failed
echo.
echo The solver didn't start (see above).
pause
exit /b 1
