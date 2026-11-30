#!/usr/bin/env bash
# ============================================================================
# AlfaVía - Instalador completo para servidor Linux
#
# Detecta la distribución y deja el servidor listo desde cero:
#   PHP 8.2+, Composer, Node.js 20, Python 3 (venv), PostgreSQL,
#   base de datos 'Alfavia_monitoreo' con usuario propio y clave aleatoria,
#   y luego ejecuta el instalar.sh del proyecto.
#
# Distribuciones soportadas:
#   Ubuntu 20.04+/Debian 11+ (apt)  |  RHEL/Rocky/Alma/CentOS Stream/Fedora (dnf)
#
# Uso (desde la carpeta del proyecto, donde está 'artisan'):
#   sudo bash instalar-servidor-linux.sh [--cargar-sql]
#
#   --cargar-sql   Carga los archivos database/sql/*.sql en la base de datos
#                  (úsalo solo la primera vez).
#
# No contiene claves. La clave de PostgreSQL se genera al instalar y se guarda
# solo en el .env del servidor. La clave de Gemini se pide al final.
# ============================================================================
set -euo pipefail

DB_NAME="Alfavia_monitoreo"   # PostgreSQL distingue mayúsculas: debe coincidir con DB_DATABASE del .env
DB_USER="alfavia"
CARGAR_SQL=0
for a in "$@"; do
  case "$a" in
    --cargar-sql) CARGAR_SQL=1 ;;
    -h|--help) sed -n '2,22p' "$0"; exit 0 ;;
    *) echo "Opción desconocida: $a"; exit 1 ;;
  esac
done

msg()  { printf '\n\033[1;36m=== %s ===\033[0m\n' "$*"; }
ok()   { printf '\033[1;32m✔ %s\033[0m\n' "$*"; }
die()  { printf '\033[1;31m✘ %s\033[0m\n' "$*" >&2; exit 1; }

# ---------------------------------------------------------------- 0. Chequeos
[ "$(id -u)" -eq 0 ] || die "Ejecuta con sudo:  sudo bash $0"
[ -f artisan ] || die "No encuentro 'artisan'. Ejecuta este script dentro de la carpeta del proyecto."
[ -f instalar.sh ] || die "No encuentro instalar.sh en esta carpeta."

# Usuario real que será dueño de los archivos (quien invocó sudo)
APP_USER="${SUDO_USER:-root}"
APP_DIR="$(pwd)"

[ -r /etc/os-release ] || die "No puedo detectar la distribución (falta /etc/os-release)."
# shellcheck disable=SC1091
. /etc/os-release
DISTRO_ID="${ID:-desconocida}"
DISTRO_LIKE="${ID_LIKE:-}"
DISTRO_VER="${VERSION_ID:-?}"
echo "Distribución detectada: ${PRETTY_NAME:-$DISTRO_ID $DISTRO_VER}"

FAMILIA=""
case "$DISTRO_ID $DISTRO_LIKE" in
  *ubuntu*|*debian*) FAMILIA="apt" ;;
  *rhel*|*fedora*|*centos*|*rocky*|*almalinux*) FAMILIA="dnf" ;;
  *) die "Distribución no soportada: $DISTRO_ID. Soporto Ubuntu/Debian y RHEL/Rocky/Alma/Fedora." ;;
esac

version_ge() { [ "$(printf '%s\n%s\n' "$2" "$1" | sort -V | head -n1)" = "$2" ]; }

# ------------------------------------------------------------ 1. Paquetes base
msg "1. Paquetes base del sistema ($FAMILIA)"
if [ "$FAMILIA" = "apt" ]; then
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -y
  apt-get install -y ca-certificates curl gnupg lsb-release unzip git openssl \
    software-properties-common apt-transport-https
else
  dnf install -y ca-certificates curl gnupg2 unzip git openssl dnf-plugins-core
fi
ok "Paquetes base listos"

# ------------------------------------------------------------------- 2. PHP 8.2+
msg "2. PHP 8.2 o superior"
PHP_EXT_APT="cli mbstring xml curl zip bcmath intl gd pgsql"
if [ "$FAMILIA" = "apt" ]; then
  CAND="$(apt-cache policy php-cli 2>/dev/null | awk '/Candidate:/{print $2}' | grep -oE '^[0-9]+\.[0-9]+' || true)"
  if [ -z "$CAND" ] || ! version_ge "$CAND" "8.2"; then
    echo "La versión de PHP de la distribución (${CAND:-ninguna}) es menor a 8.2. Agrego repositorio externo."
    if [ "$DISTRO_ID" = "ubuntu" ]; then
      add-apt-repository -y ppa:ondrej/php
    else
      curl -fsSL https://packages.sury.org/php/apt.gpg -o /usr/share/keyrings/sury-php.gpg
      echo "deb [signed-by=/usr/share/keyrings/sury-php.gpg] https://packages.sury.org/php/ $(lsb_release -sc) main" \
        > /etc/apt/sources.list.d/sury-php.list
    fi
    apt-get update -y
    PHPV="8.3"
    apt-cache show "php${PHPV}-cli" >/dev/null 2>&1 || PHPV="8.2"
    PKGS=""; for e in $PHP_EXT_APT; do PKGS="$PKGS php${PHPV}-$e"; done
    apt-get install -y $PKGS
    update-alternatives --set php "/usr/bin/php${PHPV}" 2>/dev/null || true
  else
    PKGS=""; for e in $PHP_EXT_APT; do PKGS="$PKGS php-$e"; done
    apt-get install -y $PKGS
  fi
else
  MAJOR="${VERSION_ID%%.*}"
  if [ "$DISTRO_ID" != "fedora" ]; then
    dnf install -y epel-release || true
    dnf install -y "https://rpms.remirepo.net/enterprise/remi-release-${MAJOR}.rpm" || true
    dnf module reset php -y || true
    dnf module enable "php:remi-8.3" -y || dnf module enable "php:remi-8.2" -y
  fi
  dnf install -y php-cli php-mbstring php-xml php-json php-pdo php-pgsql php-bcmath \
    php-intl php-gd php-zip php-common
fi
php -r 'exit(version_compare(PHP_VERSION,"8.2.0",">=")?0:1);' || die "PHP quedó por debajo de 8.2 ($(php -v | head -1))."
ok "$(php -v | head -1)"

# -------------------------------------------------------------------- 3. Composer
msg "3. Composer"
if ! command -v composer >/dev/null 2>&1; then
  EXPECTED="$(curl -fsSL https://composer.github.io/installer.sig)"
  php -r "copy('https://getcomposer.org/installer', '/tmp/composer-setup.php');"
  ACTUAL="$(php -r "echo hash_file('sha384', '/tmp/composer-setup.php');")"
  [ "$EXPECTED" = "$ACTUAL" ] || { rm -f /tmp/composer-setup.php; die "El instalador de Composer está corrupto."; }
  php /tmp/composer-setup.php --quiet --install-dir=/usr/local/bin --filename=composer
  rm -f /tmp/composer-setup.php
fi
ok "$(composer --version --no-ansi 2>/dev/null | head -1)"

# --------------------------------------------------------------------- 4. Node.js
msg "4. Node.js 20+"
NODE_OK=0
if command -v node >/dev/null 2>&1; then
  version_ge "$(node -v | tr -d v)" "20.0.0" && NODE_OK=1
fi
if [ "$NODE_OK" -eq 0 ]; then
  if [ "$FAMILIA" = "apt" ]; then
    curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
    apt-get install -y nodejs
  else
    curl -fsSL https://rpm.nodesource.com/setup_20.x | bash -
    dnf install -y nodejs
  fi
fi
ok "Node $(node -v) / npm $(npm -v)"

# ------------------------------------------------------------------ 5. Python 3
msg "5. Python 3 y venv"
if [ "$FAMILIA" = "apt" ]; then
  apt-get install -y python3 python3-venv python3-pip
else
  dnf install -y python3 python3-pip
fi
ok "$(python3 --version)"

# ---------------------------------------------------------------- 6. PostgreSQL
msg "6. PostgreSQL"
if [ "$FAMILIA" = "apt" ]; then
  apt-get install -y postgresql postgresql-contrib
  systemctl enable --now postgresql
else
  dnf install -y postgresql-server postgresql-contrib
  [ -f /var/lib/pgsql/data/PG_VERSION ] || postgresql-setup --initdb
  systemctl enable --now postgresql
  # Permitir login con clave desde 127.0.0.1 (por defecto RHEL usa ident)
  HBA="/var/lib/pgsql/data/pg_hba.conf"
  sed -i -E 's/^(host\s+all\s+all\s+127\.0\.0\.1\/32\s+)ident/\1scram-sha-256/' "$HBA"
  sed -i -E 's/^(host\s+all\s+all\s+::1\/128\s+)ident/\1scram-sha-256/' "$HBA"
  systemctl restart postgresql
fi

DB_PASS="$(openssl rand -hex 16)"
# El SQL entra por stdin para no tener problemas de comillas (el nombre de la BD lleva mayúscula)
run_pg() { su - postgres -c "psql -v ON_ERROR_STOP=1 -tA" <<< "$1"; }

if [ "$(run_pg "SELECT 1 FROM pg_roles WHERE rolname='${DB_USER}'")" = "1" ]; then
  run_pg "ALTER ROLE ${DB_USER} WITH LOGIN PASSWORD '${DB_PASS}'" >/dev/null
else
  run_pg "CREATE ROLE ${DB_USER} WITH LOGIN PASSWORD '${DB_PASS}'" >/dev/null
fi
if [ "$(run_pg "SELECT 1 FROM pg_database WHERE datname='${DB_NAME}'")" != "1" ]; then
  run_pg "CREATE DATABASE \"${DB_NAME}\" OWNER ${DB_USER} ENCODING 'UTF8'" >/dev/null
fi
ok "Base '${DB_NAME}' con usuario '${DB_USER}'"

# ------------------------------------------------- 7. Instalador del proyecto
msg "7. Instalando la aplicación (instalar.sh del proyecto)"
chown -R "$APP_USER":"$APP_USER" "$APP_DIR" 2>/dev/null || true
# Evita que composer se queje cuando corre como root
export COMPOSER_ALLOW_SUPERUSER=1
sudo -u "$APP_USER" env COMPOSER_ALLOW_SUPERUSER=1 bash ./instalar.sh

# ------------------------------------------------- 8. Ajustes finales del .env
msg "8. Configurando .env del servidor"
set_env() {  # set_env CLAVE VALOR
  local k="$1" v="$2"
  if grep -qE "^#?\s*${k}=" .env; then
    sed -i -E "s|^#?\s*${k}=.*|${k}=${v}|" .env
  else
    printf '\n%s=%s\n' "$k" "$v" >> .env
  fi
}
set_env DB_USERNAME "$DB_USER"
set_env DB_PASSWORD "$DB_PASS"
set_env DB_DATABASE "$DB_NAME"
set_env APP_ENV     "production"
set_env APP_DEBUG   "false"
set_env GEMINI_MODEL "gemini-3.8-flash"
# El instalar.sh deja un token de prueba: se reemplaza por uno aleatorio
if grep -q 'token-de-prueba-local' .env; then
  set_env ML_TOKEN "$(openssl rand -hex 24)"
fi

if [ -z "$(grep -E '^GEMINI_API_KEY=' .env | cut -d= -f2-)" ]; then
  if [ -t 0 ]; then
    read -r -s -p "Pega tu GEMINI_API_KEY (Enter para omitir): " GK; echo
    [ -n "${GK:-}" ] && set_env GEMINI_API_KEY "$GK"
  fi
fi
chmod 640 .env
chown "$APP_USER":"$APP_USER" .env
ok ".env actualizado (la clave de PostgreSQL solo está en este archivo)"

# ----------------------------------------------------------- 9. Migraciones / SQL
msg "9. Base de datos"
if [ "$CARGAR_SQL" -eq 1 ]; then
  if ls database/sql/*.sql >/dev/null 2>&1; then
    for f in $(ls database/sql/*.sql | sort); do
      echo "Cargando $f"
      PGPASSWORD="$DB_PASS" psql -h 127.0.0.1 -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -q -f "$f"
    done
    ok "SQL cargado"
  else
    echo "No hay archivos en database/sql/. Me salto este paso."
  fi
else
  echo "No se cargó SQL (usa --cargar-sql la primera vez para cargar database/sql/*.sql)."
fi

sudo -u "$APP_USER" php artisan config:clear
sudo -u "$APP_USER" php artisan config:cache || true
sudo -u "$APP_USER" php artisan route:cache  || true

# ------------------------------------------------------------------- 10. Resumen
msg "Listo"
cat <<EOF
Instalación terminada en: $APP_DIR

Probar la aplicación:
  cd $APP_DIR && php artisan serve --host=0.0.0.0 --port=8000

Pendiente (según tu caso):
  - Para producción, poner Nginx/Apache + PHP-FPM delante de la carpeta public/.
  - Si no pusiste la clave de Gemini: edita GEMINI_API_KEY en $APP_DIR/.env
    y ejecuta:  php artisan config:clear
  - El servicio de IA (ml/) queda con su entorno Python instalado; recuerda
    iniciarlo en el puerto 5001 (ML_URL en .env).
  - Abre el puerto del sistema en el firewall si lo necesitas.
EOF