#!/bin/bash
# Executado no servidor por /usr/local/bin/prontuario-deploy, com a imagem já baixada.
# Gera os segredos a partir do SSM Parameter Store e sobe os contêineres.
set -euo pipefail
IMAGE="$1"
source /etc/prontuario.conf # REGION, PARAM_PREFIX, SITE_DOMAIN
cd /opt/prontuario
umask 077
mkdir -p secrets

param() { # nome → valor (vazio se não existir)
  aws ssm get-parameter --region "$REGION" --name "$PARAM_PREFIX/$1" --with-decryption \
    --query Parameter.Value --output text 2>/dev/null || true
}

DB_PASSWORD="$(param db_password)"
[ -n "$DB_PASSWORD" ] || { echo "parâmetro db_password ausente" >&2; exit 1; }
printf '%s' "$DB_PASSWORD" > secrets/db_password
chown 70:70 secrets/db_password # usuário "postgres" da imagem alpine lê o segredo

if [ -n "${SITE_DOMAIN:-}" ]; then
  SITE_ADDRESS="$SITE_DOMAIN"
else
  # Endereço provisório até haver domínio: <ip>.sslip.io
  TOKEN=$(curl -sX PUT http://169.254.169.254/latest/api/token -H "X-aws-ec2-metadata-token-ttl-seconds: 60")
  IP=$(curl -s -H "X-aws-ec2-metadata-token: $TOKEN" http://169.254.169.254/latest/meta-data/public-ipv4)
  SITE_ADDRESS="${IP//./-}.sslip.io"
fi

{
  echo "DATABASE_URL=postgres://prontuario:${DB_PASSWORD}@db:5432/prontuario"
  # Todas as versões da chave mestra (MASTER_KEY_V1, V2… para rotação)
  aws ssm get-parameters-by-path --region "$REGION" --path "$PARAM_PREFIX" --with-decryption \
    --query 'Parameters[].[Name,Value]' --output text |
    awk -F'\t' '{ n=$1; sub(/.*\//, "", n); if (n ~ /^master_key_v[0-9]+$/) { print toupper(n) "=" $2 } }'
  echo "HMAC_KEY=$(param hmac_key)"
  echo "SIGNUP_INVITE_CODE=$(param signup_invite_code)"
  echo "TRANSCRIBE_PROVIDER=$(param transcribe_provider)"
  echo "TRANSCRIBE_REGION=$REGION"
  echo "AWS_REGION=$REGION"
  echo "TOTP_ISSUER=$(param totp_issuer)"
  MFA="$(param mfa_required)"
  echo "MFA_REQUIRED=${MFA:-true}"
  # Login com Google (opcional: só aparece se os dois parâmetros existirem)
  echo "GOOGLE_CLIENT_ID=$(param google_client_id)"
  echo "GOOGLE_CLIENT_SECRET=$(param google_client_secret)"
  echo "APP_URL=https://$SITE_ADDRESS"
} > secrets/app.env
grep -q '^MASTER_KEY_V' secrets/app.env || { echo "chave mestra ausente no SSM" >&2; exit 1; }

umask 022
printf 'IMAGE=%s\nSITE_ADDRESS=%s\n' "$IMAGE" "$SITE_ADDRESS" > .env

docker compose up -d --remove-orphans

echo "aguardando a aplicação ficar saudável…"
for _ in $(seq 1 40); do
  status=$(docker inspect -f '{{.State.Health.Status}}' "$(docker compose ps -q app)" 2>/dev/null || echo starting)
  if [ "$status" = "healthy" ]; then
    echo "ok: https://$SITE_ADDRESS"
    docker image prune -af --filter "until=168h" >/dev/null || true
    exit 0
  fi
  sleep 5
done
echo "a aplicação não ficou saudável a tempo" >&2
docker compose logs --tail 80 app >&2
exit 1
