#!/usr/bin/env bash
# Gets a Let's Encrypt certificate for the MX host and gives the TempMail service
# a readable copy. Certbot repeats the copy on every renewal; the app reloads it.
# Usage: sudo bash deploy/setup-smtp-tls.sh
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="$APP_DIR/.env"
APP_GROUP="$(stat -c %G "$ENV_FILE")"
MX_HOST="$(sed -n 's/^MX_HOST=//p' "$ENV_FILE" | tr -d "\"'\r" | head -1)"
TLS_DIR=/etc/tempmail-tls
HOOK=/etc/letsencrypt/renewal-hooks/deploy/tempmail-smtp.sh

# Both values end up in a script that root runs, so accept only plain names
[[ "$MX_HOST" =~ ^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$ ]] ||
  { echo "MX_HOST in $ENV_FILE is missing or not a valid hostname" >&2; exit 1; }
[[ "$APP_GROUP" =~ ^[a-z_][a-z0-9_-]*$ ]] ||
  { echo "Unexpected group name on $ENV_FILE" >&2; exit 1; }

certbot certonly --nginx --non-interactive --keep-until-expiring \
  --cert-name "$MX_HOST" -d "$MX_HOST"

cat > "$HOOK" <<HOOK
#!/bin/sh
set -e
SRC="/etc/letsencrypt/live/$MX_HOST"
[ "\${RENEWED_LINEAGE:-\$SRC}" = "\$SRC" ] || exit 0
install -d -m 750 -o root -g $APP_GROUP $TLS_DIR
# Key first: the app reloads when the certificate file changes
install -m 640 -o root -g $APP_GROUP "\$SRC/privkey.pem" $TLS_DIR/privkey.pem
install -m 640 -o root -g $APP_GROUP "\$SRC/fullchain.pem" $TLS_DIR/fullchain.pem
HOOK
chmod 755 "$HOOK"
"$HOOK"

if ! grep -q '^SMTP_TLS_CERT=' "$ENV_FILE"; then
  printf '\nSMTP_TLS_CERT=%s/fullchain.pem\nSMTP_TLS_KEY=%s/privkey.pem\n' \
    "$TLS_DIR" "$TLS_DIR" >> "$ENV_FILE"
fi

systemctl restart tempmail
echo "OK: SMTP certificate for $MX_HOST is installed"
