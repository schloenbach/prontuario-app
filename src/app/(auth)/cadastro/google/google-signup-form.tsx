"use client";

import { useActionState } from "react";
import { Alert, Button, Field, Input } from "@/components/ui";
import { signupWithGoogle } from "../../actions";

export function GoogleSignupForm({ defaultName }: { defaultName: string }) {
  const [state, action, pending] = useActionState(signupWithGoogle, undefined);
  const fe = state?.fieldErrors;
  const v = state?.values;
  return (
    <form action={action} className="flex flex-col gap-4">
      {state?.error && <Alert>{state.error}</Alert>}
      <Field label="Nome completo" error={fe?.name}>
        <Input name="name" defaultValue={v?.name ?? defaultName} autoComplete="name" required />
      </Field>
      <Field label="CRP (opcional)" error={fe?.crp}>
        <Input name="crp" defaultValue={v?.crp} placeholder="00/00000" />
      </Field>
      <Field label="Código de convite" error={fe?.invite}>
        <Input name="invite" defaultValue={v?.invite} autoComplete="off" required autoFocus />
      </Field>
      <Button type="submit" disabled={pending}>
        {pending ? "Criando…" : "Criar conta"}
      </Button>
    </form>
  );
}
