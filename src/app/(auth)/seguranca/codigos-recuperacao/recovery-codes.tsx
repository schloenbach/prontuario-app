"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Alert, Button } from "@/components/ui";
import { regenerateRecoveryCodes } from "../../actions";

export function RecoveryCodes() {
  const [state, action, pending] = useActionState(regenerateRecoveryCodes, null);
  const [saved, setSaved] = useState(false);

  if (!state) {
    return (
      <form action={action}>
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Gerando…" : "Gerar meus códigos"}
        </Button>
      </form>
    );
  }

  const text = state.recoveryCodes.join("\n");
  return (
    <div className="flex flex-col gap-4">
      <Alert tone="info">Guarde estes códigos agora. Eles não serão exibidos de novo.</Alert>
      <pre className="grid grid-cols-2 gap-2 rounded-lg bg-background p-4 font-mono text-sm">
        {state.recoveryCodes.map((c) => (
          <span key={c}>{c}</span>
        ))}
      </pre>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="secondary" onClick={() => navigator.clipboard.writeText(text)}>
          Copiar
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
            const a = Object.assign(document.createElement("a"), { href: url, download: "codigos-recuperacao.txt" });
            a.click();
            URL.revokeObjectURL(url);
          }}
        >
          Baixar
        </Button>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
        Guardei os códigos em local seguro
      </label>
      {saved ? (
        <Link
          href="/painel"
          className="inline-flex h-11 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
        >
          Continuar
        </Link>
      ) : (
        <Button disabled>Continuar</Button>
      )}
    </div>
  );
}
