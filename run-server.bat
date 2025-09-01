@echo off
setlocal enabledelayedexpansion

rem Change to this script's directory
cd /d "%~dp0"

rem Try to activate the 'server' conda environment
set "_CONDA_ACT=%USERPROFILE%\anaconda3\Scripts\activate.bat"
if exist "%_CONDA_ACT%" (
  call "%_CONDA_ACT%" server
) else (
  set "_CONDA_ACT=%USERPROFILE%\miniconda3\Scripts\activate.bat"
  if exist "%_CONDA_ACT%" (
    call "%_CONDA_ACT%" server
  ) else (
    where conda >nul 2>&1
    if errorlevel 1 (
      echo Could not find Conda. Ensure Anaconda/Miniconda is installed and conda is on PATH.
      pause
      exit /b 1
    )
    call conda.bat activate server
  )
)

rem Run the server
python run-apis.py

pause


