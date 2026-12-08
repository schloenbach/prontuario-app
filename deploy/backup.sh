#!/bin/bash
# Backup diário do Postgres para o S3 (criptografado no servidor, retenção pela política do bucket).
# Observação: o conteúdo do prontuário já está criptografado pela aplicação dentro do dump.
set -euo pipefail
source /etc/prontuario.conf # REGION, BACKUP_BUCKET
cd /opt/prontuario
ts=$(date -u +%Y-%m-%dT%H%M%SZ)
key="postgres/prontuario-$ts.dump"
docker compose exec -T db pg_dump -U prontuario -d prontuario -Fc |
  aws s3 cp - "s3://$BACKUP_BUCKET/$key" --region "$REGION" --sse AES256 --only-show-errors
size=$(aws s3api head-object --region "$REGION" --bucket "$BACKUP_BUCKET" --key "$key" --query ContentLength --output text)
[ "$size" -gt 1000 ] || { echo "backup suspeito ($size bytes)" >&2; exit 1; }
echo "backup ok: s3://$BACKUP_BUCKET/$key ($size bytes)"
