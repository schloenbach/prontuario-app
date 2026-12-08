# Infraestrutura (AWS, região São Paulo)

Piloto barato e simples: **um servidor** (EC2 `t4g.micro`, Graviton) rodando Docker Compose com
Postgres, a aplicação e o Caddy (HTTPS automático via Let's Encrypt).

```
Internet ──443──▶ Caddy ──▶ app (Next.js) ──▶ Postgres (disco EBS separado, criptografado)
                                   │
            SSM Parameter Store ◀──┘ segredos (chave mestra, HMAC, senha do banco)
            S3 ◀── backup diário (pg_dump, 35 dias)      ECR ◀── imagens (GitHub Actions)
```

- Sem SSH: o acesso ao servidor é pelo **Session Manager** (console AWS → EC2 → Conectar).
- Sem chaves de acesso no GitHub: o Actions entra na AWS por **OIDC**, com papéis restritos.
- Discos criptografados, IMDSv2, só as portas 80/443 abertas, backups com SSE e só via HTTPS.
- Atualizações de segurança do sistema: todo domingo às 04:00 (Brasília), com reinício se preciso.

## Custo estimado

| Item | US$/mês (aprox.) |
|---|---|
| EC2 t4g.micro (sa-east-1) | ~10 |
| EBS gp3 20 GB (sistema 12 + dados 8) | ~3 |
| IPv4 público (Elastic IP) | ~3,6 |
| S3 (backups) + ECR (imagens) | < 1 |
| **Total** | **~15–18** |

Na conta nova (Free Plan) isso sai dos créditos (US$ 100 + até US$ 100 por atividades). O Free
Plan **acaba em 6 meses ou quando os créditos acabarem**; antes disso a AWS avisa e é preciso
decidir se passa para o plano pago. Nada é cobrado sem esse upgrade.
O bootstrap cria dois alertas por e-mail: consumo bruto acima de US$ 20 (80% de 25) e qualquer
cobrança real acima de US$ 0,01.

## Primeira instalação

1. **Bootstrap (uma vez)** — no console AWS, região *América do Sul (São Paulo)*, abra o
   **CloudShell**, envie `infra/bootstrap.sh` (Actions → Upload file) e rode `bash bootstrap.sh`.
   Ele cria o bucket do estado do Terraform, o acesso do GitHub (OIDC), os segredos e os alertas.
   **Guarde a `master_key_v1` e a `hmac_key` que ele mostra num gerenciador de senhas.** Sem a
   chave mestra os prontuários e CPFs ficam ilegíveis, inclusive nos backups.
2. **GitHub** — Settings → Secrets and variables → Actions → *Variables* → `AWS_ACCOUNT_ID`
   com o número da conta (o bootstrap mostra).
3. **Infra** — Actions → *Infraestrutura* → Run workflow → `apply`. Leva ~3 min. Ao final, o
   log mostra `url` (ex.: `https://54-232-10-20.sslip.io`).
4. **Aplicação** — Actions → *Testes e deploy* → Run workflow. Depois disso, todo push na `main`
   testa e publica sozinho. Espere ~2 min após o passo 3 para o servidor terminar de se preparar.
5. Abra a `url`, clique em *Criar conta* e use o código de convite `signup_invite_code`
   (Parameter Store → `/prontuario/signup_invite_code`).

## Domínio próprio

Até ter domínio, o endereço é `<ip>.sslip.io` (DNS público que aponta para o IP; o certificado
HTTPS é emitido normalmente). Com o domínio (ex.: registro.br):

1. Crie um registro **A** apontando `app.seudominio.com.br` para o `public_ip`.
2. Em `infra/variables.tf`, defina `site_domain` com esse nome e rode *Infraestrutura → apply*.
3. No servidor (Session Manager): `sudo sed -i 's/^SITE_DOMAIN=.*/SITE_DOMAIN="app.seudominio.com.br"/' /etc/prontuario.conf`
   e rode *Testes e deploy* de novo. (O `user_data` só roda na criação do servidor.)

## Ditado (Amazon Transcribe)

Vem **desligado** (`/prontuario/transcribe_provider = disabled`). Por padrão a AWS pode usar
conteúdo enviado a serviços de IA como o Transcribe para melhorar os serviços; para dados de
saúde, o recomendado é desligar esse uso **antes** de ativar o ditado. O desligamento oficial é
uma política de *opt-out de serviços de IA* do AWS Organizations, e entrar no Organizations
converte a conta do Free Plan para o plano pago (os créditos continuam valendo). Quando decidir:

1. Ative o opt-out de serviços de IA (Organizations → Policies → AI services opt-out policies).
2. Mude o parâmetro `/prontuario/transcribe_provider` para `aws` e rode *Testes e deploy*.

O áudio nunca é gravado: vai direto do navegador para o Transcribe e só o texto é salvo.

## Login com Google

1. No [Google Cloud Console](https://console.cloud.google.com/), crie um projeto e configure a
   **tela de consentimento OAuth** (tipo *Externo*, escopos padrão: e-mail e perfil).
2. Em **Credenciais → Criar credenciais → ID do cliente OAuth → Aplicativo da Web**, adicione o URI de
   redirecionamento `https://<endereço do app>/api/auth/google/callback`.
3. No CloudShell, grave o ID e o segredo e rode *Testes e deploy*:
   ```bash
   aws ssm put-parameter --region sa-east-1 --name /prontuario/google_client_id --type SecureString --value "<id>"
   aws ssm put-parameter --region sa-east-1 --name /prontuario/google_client_secret --type SecureString --value "<segredo>"
   ```
O botão "Entrar com Google" só aparece quando os dois parâmetros existem. Quem não tem conta passa
pelo cadastro com o código de convite. Ao trocar de domínio, atualize o URI no Google.

## Verificação em duas etapas

Obrigatória por padrão. Durante os testes com dados fictícios dá para deixá-la opcional:
`/prontuario/mfa_required = false` (e rodar o deploy). Volte para `true` antes de usar dados reais.
O login com Google não pede o app autenticador (conta com a segurança da conta Google).

## Operação

Entre no servidor pelo Session Manager e use `sudo -i`:

```bash
cd /opt/prontuario && docker compose ps            # estado
docker compose logs --tail 100 app                 # logs da aplicação
systemctl start prontuario-backup                  # backup agora
aws s3 ls s3://prontuario-backups-<conta>/postgres/ # lista backups
./restore.sh postgres/prontuario-<data>.dump      # restaura um backup
```

O `restore.sh` faz um backup antes de restaurar e pede confirmação.

**Rotação da chave mestra**: crie `/prontuario/master_key_v2` no Parameter Store e rode o deploy;
dados novos passam a usar a v2 e os antigos continuam legíveis com a v1 (não apague a v1).

**Desligar tudo**: *Infraestrutura* com `terraform destroy` não apaga o disco de dados nem o
bucket de backups (`prevent_destroy`); remova-os à mão depois de ter certeza.
