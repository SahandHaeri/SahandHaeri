@echo off
cd /d "%~dp0"

git status --porcelain > "%TEMP%\git_changes.txt"
for %%A in ("%TEMP%\git_changes.txt") do if %%~zA equ 0 (
  echo No changes to commit.
  del "%TEMP%\git_changes.txt" >nul 2>&1
  pause
  exit /b 0
)
del "%TEMP%\git_changes.txt" >nul 2>&1

git add -A
git commit -m "site update"
if errorlevel 1 (
  echo Commit failed.
  pause
  exit /b 1
)

git push origin main
if errorlevel 1 (
  echo Push failed. Check Git credentials or branch name.
  pause
  exit /b 1
)

echo Pushed to main.
pause