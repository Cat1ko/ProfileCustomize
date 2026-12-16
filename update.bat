@echo off
cd /d "%~dp0"
git pull || goto fail
cd ..\..\..
if exist ".git" git pull || goto fail
call pnpm install || goto fail
call pnpm build || goto fail
echo Updated! Restart Discord.
pause
exit /b
:fail
echo Update failed. Send a screenshot of this window to the author.
pause
