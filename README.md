# Prontuário

Sistema de prontuário, agenda e financeiro para psicólogos. Piloto.

## Princípios

- **Sigilo por padrão**: o conteúdo do prontuário (texto e áudio), os documentos dos pacientes e os segredos de 2FA são
  criptografados pela aplicação (envelope AES-256-GCM, ver `src/lib/crypto.ts`) antes de chegar ao banco. A chave
  mestra fica fora do banco.
- **Verificação em duas etapas obrigatória** (TOTP + códigos de recuperação).
- **Auditoria**: acessos e alterações relevantes ficam em `audit_logs`, sem conteúdo clínico.
- **Prontuário append-only**: nada é apagado ou editado; correções são novas entradas. Um trigger no banco recusa
  UPDATE/DELETE/TRUNCATE em `record_entries`. A retenção mínima é de 5 anos (Resolução CFP 001/2009).
- **Ditado sem guardar áudio**: o navegador envia PCM 16 kHz em pedaços de 1 s para o servidor, que repassa em
  streaming ao Amazon Transcribe (`TRANSCRIBE_PROVIDER=aws`). O áudio só existe em memória durante o ditado; apenas o
  texto revisado é salvo (criptografado). Em desenvolvimento, `TRANSCRIBE_PROVIDER=dev` simula a transcrição.

## Produção

AWS (São Paulo), um servidor com Docker Compose; passo a passo, custos e operação em
[`infra/README.md`](infra/README.md).

## Rodando localmente

Requisitos: Node 22+, Docker.

```bash
cp .env.example .env.local      # preencha MASTER_KEY_V1 e HMAC_KEY com `npm run gen:key`
docker compose up -d            # Postgres local
npm install
set -a; . ./.env.local; set +a; npm run db:migrate
npm run dev
```

Acesse http://localhost:3000/cadastro e use o `SIGNUP_INVITE_CODE` definido no `.env.local`.

## Scripts

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Servidor de desenvolvimento |
| `npm test` | Testes (vitest) |
| `npm run typecheck` | Checagem de tipos |
| `npm run db:generate` | Gera migration a partir de `src/db/schema.ts` |
| `npm run db:migrate` | Aplica migrations |
| `npm run gen:key` | Gera uma chave aleatória de 32 bytes (base64) |

## Estrutura

```
src/
  app/(auth)/     login, cadastro, 2FA
  app/(app)/      área logada (painel, agenda, pacientes, financeiro)
  db/schema.ts    modelo de dados
  lib/crypto.ts   criptografia de campos sensíveis
  lib/auth/       senha (argon2id), TOTP, sessões, camada de acesso
  lib/audit.ts    log de auditoria
  proxy.ts        redirecionamento otimista para o login
```
