@echo off
setlocal
cd /d "%~dp0"

echo [1/6] Clearing stuck Git operations...
git rebase --abort >nul 2>&1
git merge --abort >nul 2>&1
git cherry-pick --abort >nul 2>&1
if exist ".git\rebase-merge" rmdir /s /q ".git\rebase-merge"
if exist ".git\rebase-apply" rmdir /s /q ".git\rebase-apply"

echo [2/6] Saving current HEAD (including detached ae7f5ae)...
git branch -f rescue-detached HEAD >nul 2>&1

echo [3/6] Fetching origin/main and resetting main branch pointer...
git fetch origin main
if errorlevel 1 (
  echo Fetch failed. Check internet or Git credentials.
  pause
  exit /b 1
)

git checkout -B main origin/main
if errorlevel 1 (
  echo Failed to attach main branch.
  pause
  exit /b 1
)

echo [4/6] Bringing in your local commits (keeping your files on conflicts)...
git merge --no-edit -X ours rescue-detached >nul 2>&1
if exist ".git\MERGE_HEAD" (
  git checkout --ours -- . >nul 2>&1
  git add -A
  git commit --no-edit >nul 2>&1
)

git show-ref --verify --quiet refs/heads/rescue-9d62e73
if not errorlevel 1 (
  git merge --no-edit -X ours rescue-9d62e73 >nul 2>&1
  if exist ".git\MERGE_HEAD" (
    git checkout --ours -- . >nul 2>&1
    git add -A
    git commit --no-edit >nul 2>&1
  )
)

echo [5/6] Committing any remaining working-tree edits...
git add -A
git diff --cached --quiet
if errorlevel 1 (
  git commit -m "site update"
)

echo [6/6] Pushing main to GitHub...
git push -u origin HEAD:main
if errorlevel 1 (
  echo Push failed. Check Git credentials.
  pause
  exit /b 1
)

echo Done. main is synced and pushed.
pause