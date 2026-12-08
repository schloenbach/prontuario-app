#!/bin/bash
# Restaura um backup: ./restore.sh postgres/prontuario-AAAA-MM-DDTHHMMSSZ.dump
# ATENÇÃO: substitui o banco atual. Faz um backup antes de restaurar.
set -euo pipefail
source /etc/prontuario.conf
cd /opt/prontuario
key="${1:?informe a chave do backup (aws s3 ls s3://$BACKUP_BUCKET/postgres/)}"
read -rp "Isso substitui o banco atual por $key. Digite RESTAURAR para continuar: " ok
[ "$ok" = "RESTAURAR" ] || exit 1
/opt/prontuario/backup.sh
docker compose stop app
aws s3 cp "s3://$BACKUP_BUCKET/$key" - --region "$REGION" |
  docker compose exec -T db pg_restore -U prontuario -d prontuario --clean --if-exists --no-owner
docker compose start app
echo "restaurado: $key"
