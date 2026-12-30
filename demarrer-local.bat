@echo off
rem Lance FARM MANAGER sur ce PC : base de test separee, rien n'est envoye en ligne.
rem Site : http://localhost:4260   API : http://localhost:8060
setlocal
cd /d "%~dp0"
set USE_SQLITE=True
set DATABASE_URL=
set DJANGO_DEBUG=True
set PYTHONUTF8=1
set SQLITE_PATH=%~dp0backend\essai-local.sqlite3
set PUBLIC_API_URL=http://localhost:8060

if not exist ".venv\Scripts\python.exe" (
  echo Installation de l'API, une seule fois...
  py -3 -m venv .venv || python -m venv .venv || goto erreur
  ".venv\Scripts\python.exe" -m pip install -q -r backend\requirements\base.txt || goto erreur
)
if not exist "web\node_modules" (
  echo Installation du site, une seule fois...
  pushd web
  call npm ci --no-audit --no-fund || (popd & goto erreur)
  popd
)
pushd backend
if not exist "%SQLITE_PATH%" set PREMIERE_FOIS=1
"..\.venv\Scripts\python.exe" manage.py migrate --noinput -v 0 || (popd & goto erreur)
if defined PREMIERE_FOIS "..\.venv\Scripts\python.exe" manage.py seed_demo_platform || (popd & goto erreur)
start "FARM MANAGER - API" cmd /k "..\.venv\Scripts\python.exe" manage.py runserver 0.0.0.0:8060
popd
pushd web
start "FARM MANAGER - Site" cmd /k npx ng serve --port 4260 --proxy-config proxy.local.json --open
popd
echo Le site s'ouvre sur http://localhost:4260 dans une minute environ.
exit /b 0

:erreur
echo Le demarrage a echoue. Gardez cette fenetre ouverte et envoyez son contenu.
pause
exit /b 1
