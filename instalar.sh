#!/usr/bin/env bash
# Instala AlfaVía en Linux usando el código actual del proyecto.
set -euo pipefail

command -v php >/dev/null      || { echo "Falta PHP 8.2+"; exit 1; }
command -v composer >/dev/null || { echo "Falta Composer"; exit 1; }
command -v npm >/dev/null      || { echo "Falta Node.js 20+ (npm)"; exit 1; }
command -v python3 >/dev/null  || { echo "Falta Python 3"; exit 1; }

echo "=== 1. Dependencias PHP (Laravel) ==="
composer install --no-dev --optimize-autoloader

echo "=== 2. Compilando Frontend (React) ==="
npm install
npm run build

echo "=== 3. Entorno de IA (Python) ==="
python3 -m venv ml/venv
ml/venv/bin/pip install --upgrade pip
ml/venv/bin/pip install -r ml/requirements.txt

echo "=== 4. Configurando .env ==="
[ -f .env ] || cp .env.example .env
python3 - <<'PY'
import re
p = '.env'; t = open(p).read()
cambios = {
  'APP_TIMEZONE': 'America/Lima', 'APP_LOCALE': 'es',
  'DB_CONNECTION': 'pgsql', 'DB_HOST': '127.0.0.1', 'DB_PORT': '5432',
  'DB_DATABASE': 'alfavia_monitoreo', 'DB_USERNAME': 'postgres', 'DB_PASSWORD': 'postgres',
  'SESSION_DRIVER': 'file', 'SESSION_LIFETIME': '720', 'SESSION_SAME_SITE': 'strict',
  'CACHE_STORE': 'file', 'QUEUE_CONNECTION': 'sync',
  'ML_URL': 'http://127.0.0.1:5001', 'ML_TOKEN': 'token-de-prueba-local-0123456789abcdef',
  'GEMINI_API_KEY': '', 'GEMINI_MODEL': 'gemini-2.5-flash',
}
for k, v in cambios.items():
    if re.search(rf'^#?\s*{k}=.*$', t, re.M): t = re.sub(rf'^#?\s*{k}=.*$', f'{k}={v}', t, flags=re.M)
    else: t += f'\n{k}={v}'
open(p, 'w').write(t + '\n')
PY

php artisan key:generate --force
chmod -R 775 storage bootstrap/cache
php artisan config:clear

echo
echo "Listo. Edita .env (DB_PASSWORD, GEMINI_API_KEY), crea la BD 'alfavia_monitoreo' y carga tus SQL en database/sql/."