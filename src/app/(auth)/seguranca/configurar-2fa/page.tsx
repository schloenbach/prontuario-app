import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { Card } from "@/components/ui";
import { requirePendingSession } from "@/lib/auth/dal";
import { newTotpSecret, totpQrCodeDataUrl } from "@/lib/auth/totp";
import { ctx, decryptString, encryptString } from "@/lib/crypto";
import { EnableMfaForm } from "./enable-mfa-form";

export default async function SetupMfaPage() {
  const { session, user } = await requirePendingSession();
  if (user.totpEnabled) redirect(session.mfaVerified ? "/painel" : "/entrar/verificacao");

  // Reaproveita o segredo pendente para que recarregar a página não invalide o QR já escaneado
  let secret: string;
  if (user.totpSecretEnc) {
    secret = decryptString(user.totpSecretEnc, ctx.totpSecret(user.id));
  } else {
    secret = newTotpSecret();
    await db
      .update(schema.users)
      .set({ totpSecretEnc: encryptString(secret, ctx.totpSecret(user.id)) })
      .where(eq(schema.users.id, user.id));
  }
  const qr = await totpQrCodeDataUrl(secret, user.email);

  return (
    <Card className="flex flex-col gap-5">
      <div>
        <h1 className="text-3xl font-bold leading-tight">Ative a verificação em duas etapas</h1>
        <p className="mt-1 text-sm text-muted">
          Protege os dados dos seus pacientes mesmo se alguém descobrir sua senha. Use o app Senhas do
          iPhone, Google Authenticator, Microsoft Authenticator ou Authy.
        </p>
      </div>
      <ol className="flex list-decimal flex-col gap-4 pl-5 text-sm">
        <li>
          Escaneie o QR code com o app:
          {/* eslint-disable-next-line @next/next/no-img-element -- data URL gerada no servidor */}
          <img src={qr} alt="QR code para o app autenticador" width={200} height={200} className="mt-3 rounded-lg border border-border" />
          <details className="mt-2 text-xs text-muted">
            <summary className="cursor-pointer">Não consegue escanear? Digite a chave</summary>
            <code className="mt-1 block break-all rounded bg-background p-2 font-mono">{secret}</code>
          </details>
        </li>
        <li>Digite o código de 6 dígitos que aparece no app.</li>
      </ol>
      <EnableMfaForm />
    </Card>
  );
}
