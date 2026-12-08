"use client";

import { useActionState } from "react";
import { Alert, Button, Field, Input } from "@/components/ui";
import { signup } from "../actions";

export function SignupForm() {
  const [state, action, pending] = useActionState(signup, undefined);
  const fe = state?.fieldErrors;
  const v = state?.values;
  return (
    <form action={action} className="flex flex-col gap-4">
      {state?.error && <Alert>{state.error}</Alert>}
      <Field label="Nome completo" error={fe?.name}>
        <Input name="name" defaultValue={v?.name} autoComplete="name" required />
      </Field>
      <Field label="E-mail" error={fe?.email}>
        <Input name="email" defaultValue={v?.email} type="email" autoComplete="email" required />
      </Field>
      <Field label="CRP (opcional)" error={fe?.crp}>
        <Input name="crp" defaultValue={v?.crp} placeholder="00/00000" />
      </Field>
      <Field label="Senha" error={fe?.password} hint="Mínimo de 12 caracteres. Uma frase funciona bem.">
        <Input name="password" type="password" autoComplete="new-password" minLength={12} required />
      </Field>
      <Field label="Confirmar senha" error={fe?.confirm}>
        <Input name="confirm" type="password" autoComplete="new-password" required />
      </Field>
      <Field label="Código de convite" error={fe?.invite}>
        <Input name="invite" defaultValue={v?.invite} autoComplete="off" required />
      </Field>
      <Button type="submit" disabled={pending}>
        {pending ? "Criando…" : "Criar conta"}
      </Button>
    </form>
  );
}
