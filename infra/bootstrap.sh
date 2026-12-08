#!/bin/bash
# Preparação única da conta AWS. Rode no AWS CloudShell (região São Paulo), logado como
# administrador da conta: no CloudShell, "Actions → Upload file", envie este arquivo e rode
#
#   bash bootstrap.sh
#
# Cria (só o que ainda não existe; pode rodar de novo sem problema):
#   - bucket do estado do Terraform
#   - provedor OIDC do GitHub + papel que o GitHub Actions usa para aplicar o Terraform
#   - segredos da aplicação no SSM Parameter Store (chave mestra, chave HMAC, senha do banco…)
#   - alertas de orçamento por e-mail
set -euo pipefail

REGION="sa-east-1"
NAME="prontuario"
REPO="schloenbach/prontuario-app"
# O GitHub identifica o repositório com IDs imutáveis no token OIDC (dono@id/repo@id)
REPO_IDS="schloenbach@315928522/prontuario-app@1488632633"
PREFIX="/prontuario"
export AWS_REGION="$REGION" AWS_DEFAULT_REGION="$REGION"

ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
echo "Conta: $ACCOUNT  Região: $REGION"

# ---------- Estado do Terraform ----------
BUCKET="$NAME-tfstate-$ACCOUNT"
if aws s3api head-bucket --bucket "$BUCKET" 2>/dev/null; then
  echo "✓ bucket $BUCKET já existe"
else
  aws s3api create-bucket --bucket "$BUCKET" \
    --create-bucket-configuration LocationConstraint="$REGION" >/dev/null
  aws s3api put-public-access-block --bucket "$BUCKET" --public-access-block-configuration \
    BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
  aws s3api put-bucket-versioning --bucket "$BUCKET" --versioning-configuration Status=Enabled
  aws s3api put-bucket-encryption --bucket "$BUCKET" --server-side-encryption-configuration \
    '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}'
  echo "✓ bucket $BUCKET criado"
fi

# ---------- GitHub OIDC (sem chaves de acesso guardadas no GitHub) ----------
OIDC_ARN="arn:aws:iam::$ACCOUNT:oidc-provider/token.actions.githubusercontent.com"
if aws iam get-open-id-connect-provider --open-id-connect-provider-arn "$OIDC_ARN" >/dev/null 2>&1; then
  echo "✓ provedor OIDC do GitHub já existe"
else
  aws iam create-open-id-connect-provider --url https://token.actions.githubusercontent.com \
    --client-id-list sts.amazonaws.com >/dev/null
  echo "✓ provedor OIDC do GitHub criado"
fi

# Papel do Terraform: só o ambiente "producao" deste repositório pode assumir.
ROLE="$NAME-github-infra"
TRUST=$(cat <<JSON
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Principal": { "Federated": "$OIDC_ARN" },
    "Action": "sts:AssumeRoleWithWebIdentity",
    "Condition": {
      "StringEquals": {
        "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
        "token.actions.githubusercontent.com:sub": [
          "repo:$REPO_IDS:environment:producao",
          "repo:$REPO:environment:producao"
        ]
      }
    }
  }]
}
JSON
)
if aws iam get-role --role-name "$ROLE" >/dev/null 2>&1; then
  aws iam update-assume-role-policy --role-name "$ROLE" --policy-document "$TRUST"
  echo "✓ papel $ROLE já existe (confiança atualizada)"
else
  aws iam create-role --role-name "$ROLE" --assume-role-policy-document "$TRUST" \
    --max-session-duration 3600 --description "Terraform do prontuario via GitHub Actions" >/dev/null
  echo "✓ papel $ROLE criado"
fi
# O Terraform cria rede, instância, papéis IAM etc.; precisa de permissão ampla.
aws iam attach-role-policy --role-name "$ROLE" \
  --policy-arn arn:aws:iam::aws:policy/AdministratorAccess

# ---------- Segredos da aplicação ----------
NEW_SECRETS=()
put_secret() { # nome valor
  if aws ssm get-parameter --name "$PREFIX/$1" >/dev/null 2>&1; then
    echo "✓ segredo $PREFIX/$1 já existe (mantido)"
  else
    aws ssm put-parameter --name "$PREFIX/$1" --type SecureString --value "$2" >/dev/null
    echo "✓ segredo $PREFIX/$1 criado"
    NEW_SECRETS+=("$1")
  fi
}
put_secret master_key_v1 "$(openssl rand -base64 32)"
put_secret hmac_key "$(openssl rand -base64 32)"
put_secret db_password "$(openssl rand -hex 24)"
put_secret signup_invite_code "$(openssl rand -hex 6)"
put_secret transcribe_provider "disabled"
put_secret totp_issuer "Prontuario"

# ---------- Alertas de custo ----------
if aws budgets describe-budget --account-id "$ACCOUNT" --budget-name "$NAME-uso" >/dev/null 2>&1; then
  echo "✓ alertas de orçamento já existem"
else
  read -rp "E-mail para alertas de custo: " EMAIL
  notify() { # tipo limite%
    printf '{"Notification":{"NotificationType":"%s","ComparisonOperator":"GREATER_THAN","Threshold":%s,"ThresholdType":"PERCENTAGE"},"Subscribers":[{"SubscriptionType":"EMAIL","Address":"%s"}]}' "$1" "$2" "$EMAIL"
  }
  # 1) Consumo bruto (antes dos créditos): avisa se o ritmo de gasto dos créditos subir.
  aws budgets create-budget --account-id "$ACCOUNT" --budget '{
    "BudgetName": "'"$NAME"'-uso", "BudgetType": "COST", "TimeUnit": "MONTHLY",
    "BudgetLimit": {"Amount": "25", "Unit": "USD"},
    "CostTypes": {"IncludeCredit": false, "IncludeRefund": false}
  }' --notifications-with-subscribers "[$(notify ACTUAL 80),$(notify FORECASTED 100)]"
  # 2) Dinheiro de verdade (depois dos créditos): qualquer centavo cobrado.
  aws budgets create-budget --account-id "$ACCOUNT" --budget '{
    "BudgetName": "'"$NAME"'-cobranca-real", "BudgetType": "COST", "TimeUnit": "MONTHLY",
    "BudgetLimit": {"Amount": "1", "Unit": "USD"},
    "CostTypes": {"IncludeCredit": true}
  }' --notifications-with-subscribers "[$(notify ACTUAL 1)]"
  echo "✓ alertas criados (confirme a inscrição no e-mail da AWS, se pedido)"
fi

cat <<TXT

================================================================================
Pronto. Próximos passos no GitHub ($REPO):
  Settings → Secrets and variables → Actions → aba "Variables" → New variable
    Nome: AWS_ACCOUNT_ID    Valor: $ACCOUNT
Depois: Actions → "Infraestrutura" → Run workflow (ação: apply).
================================================================================
TXT

if [ ${#NEW_SECRETS[@]} -gt 0 ]; then
  cat <<TXT

IMPORTANTE — guarde AGORA uma cópia fora da AWS (gerenciador de senhas) destes valores.
Sem a chave mestra, os dados criptografados (prontuários, CPFs) não podem ser recuperados,
nem mesmo a partir dos backups.
TXT
  for n in "${NEW_SECRETS[@]}"; do
    case "$n" in master_key_v1 | hmac_key | signup_invite_code)
      printf '  %-20s %s\n' "$n" "$(aws ssm get-parameter --name "$PREFIX/$n" --with-decryption --query Parameter.Value --output text)" ;;
    esac
  done
  echo
  echo "(Para ver de novo depois: AWS Console → Systems Manager → Parameter Store → $PREFIX/…)"
fi
