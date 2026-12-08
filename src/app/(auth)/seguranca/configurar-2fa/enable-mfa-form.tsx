"use client";

import { useActionState } from "react";
import { Alert, Button, Field, Input } from "@/components/ui";
import { enableMfa } from "../../actions";

export function EnableMfaForm() {
  const [state, action, pending] = useActionState(enableMfa, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      {state?.error && <Alert>{state.error}</Alert>}
      <Field label="Código do app">
        <Input
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={6}
          placeholder="000000"
          className="text-center font-mono text-lg tracking-[0.4em]"
          required
        />
      </Field>
      <Button type="submit" disabled={pending}>
        {pending ? "Ativando…" : "Ativar"}
      </Button>
    </form>
  );
}
