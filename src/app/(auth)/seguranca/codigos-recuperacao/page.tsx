import { Card } from "@/components/ui";
import { requireUser } from "@/lib/auth/dal";
import { RecoveryCodes } from "./recovery-codes";

export default async function RecoveryCodesPage() {
  await requireUser();
  return (
    <Card className="flex flex-col gap-5">
      <div>
        <h1 className="text-3xl font-bold leading-tight">Códigos de recuperação</h1>
        <p className="mt-1 text-sm text-muted">
          Se você perder o celular, cada código permite entrar uma única vez. Gerar novos códigos invalida os
          anteriores.
        </p>
      </div>
      <RecoveryCodes />
    </Card>
  );
}
