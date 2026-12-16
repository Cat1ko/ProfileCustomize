@echo off
cd /d "%~dp0"
if not exist ".git" goto fail
git add index.tsx README.md install.bat update.bat release.bat
git diff --cached --quiet || git commit -m "update" || goto fail
git pull --no-rebase --no-edit || goto fail
git push origin HEAD:main || goto fail
powershell -NoProfile -Command "Compress-Archive -Path install.bat -DestinationPath ProfileCustomize.zip -Force" || goto fail
echo Done! Upload ProfileCustomize.zip to GitHub Releases.
pause
exit /b
:fail
echo Release failed. Take a screenshot of this window.
pause
