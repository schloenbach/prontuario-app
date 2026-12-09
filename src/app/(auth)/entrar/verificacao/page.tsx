import { redirect } from "next/navigation";
import { Card } from "@/components/ui";
import { requirePendingSession } from "@/lib/auth/dal";
import { MfaForm } from "./mfa-form";

export default async function VerifyPage() {
  const { session, user } = await requirePendingSession();
  if (!user.totpEnabled) redirect("/seguranca/configurar-2fa");
  if (session.mfaVerified) redirect("/painel");
  return (
    <Card className="flex flex-col gap-5">
      <div>
        <h1 className="text-3xl font-bold leading-tight">Verificação em duas etapas</h1>
        <p className="mt-1 text-sm text-muted">Abra seu app autenticador e digite o código de 6 dígitos.</p>
      </div>
      <MfaForm />
    </Card>
  );
}
