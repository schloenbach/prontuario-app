"use client";

import { useActionState, useState } from "react";
import { Alert, Button, Field, Input } from "@/components/ui";
import { verifyMfa } from "../../actions";

export function MfaForm() {
  const [state, action, pending] = useActionState(verifyMfa, undefined);
  const [recovery, setRecovery] = useState(false);
  return (
    <form action={action} className="flex flex-col gap-4">
      {state?.error && <Alert>{state.error}</Alert>}
      <input type="hidden" name="mode" value={recovery ? "recovery" : "totp"} />
      {recovery ? (
        <Field label="Código de recuperação" hint="Um dos códigos que você guardou ao ativar a verificação.">
          <Input key="rec" name="code" autoComplete="off" placeholder="xxxxx-xxxxx" required autoFocus />
        </Field>
      ) : (
        <Field label="Código">
          <Input
            key="totp"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
            placeholder="000000"
            className="text-center font-mono text-lg tracking-[0.4em]"
            required
            autoFocus
          />
        </Field>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? "Verificando…" : "Verificar"}
      </Button>
      <button
        type="button"
        onClick={() => setRecovery((r) => !r)}
        className="text-sm text-muted hover:text-foreground"
      >
        {recovery ? "Usar o app autenticador" : "Perdeu o celular? Usar código de recuperação"}
      </button>
    </form>
  );
}
