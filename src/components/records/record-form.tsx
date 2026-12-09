"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { createRecordEntry } from "@/app/(app)/pacientes/[id]/prontuario/actions";
import { Alert, Button, Field, Input } from "@/components/ui";
import { Dictation } from "./dictation";

export type SessionOption = { id: string; label: string; hasRecord: boolean };

export function RecordForm({
  patientId,
  sessions,
  defaultSessionId,
  today,
  amends,
  dictationAvailable,
  onDone,
}: {
  patientId: string;
  sessions: SessionOption[];
  defaultSessionId?: string;
  today: string;
  amends?: { id: string; label: string };
  dictationAvailable: boolean;
  onDone?: () => void;
}) {
  const [state, formAction] = useActionState(createRecordEntry, undefined);
  const [pending, startTransition] = useTransition();
  const [content, setContent] = useState("");
  const [dictated, setDictated] = useState(false);
  const [sessionId, setSessionId] = useState(defaultSessionId ?? "");
  const lastSaved = useRef<number | undefined>(undefined);
  const textRef = useRef<HTMLTextAreaElement>(null);

  // Limpa o formulário depois de salvar
  useEffect(() => {
    if (state?.savedAt && state.savedAt !== lastSaved.current) {
      lastSaved.current = state.savedAt;
      setContent("");
      setDictated(false);
      onDone?.();
    }
  }, [state, onDone]);

  // Avisa antes de sair com texto não salvo
  useEffect(() => {
    if (!content) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [content]);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => formAction(fd));
      }}
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="patientId" value={patientId} />
      <input type="hidden" name="kind" value={dictated ? "transcribed" : "typed"} />
      {amends && <input type="hidden" name="amendsId" value={amends.id} />}
      {state?.error && <Alert>{state.error}</Alert>}

      {amends ? (
        <p className="text-sm text-muted">
          Correção do registro de {amends.label}. O registro original é mantido no histórico.
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Sessão">
            <select
              name="appointmentId"
              value={sessionId}
              onChange={(e) => setSessionId(e.target.value)}
              className="h-11 w-full rounded-xl border border-border bg-surface px-3 text-base sm:text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            >
              <option value="">Sem sessão vinculada</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                  {s.hasRecord ? " · já tem registro" : ""}
                </option>
              ))}
            </select>
          </Field>
          {!sessionId && (
            <Field label="Data">
              <Input name="entryDate" type="date" defaultValue={today} max={today} required />
            </Field>
          )}
        </div>
      )}

      <Field label={amends ? "Texto da correção" : "Evolução"}>
        <textarea
          ref={textRef}
          name="content"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={8}
          placeholder={dictationAvailable ? "Digite ou use o ditado…" : "Digite a evolução…"}
          className="rounded-xl border border-border bg-surface p-3 text-base leading-relaxed focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 sm:text-sm"
          required
        />
      </Field>

      {dictationAvailable && (
        <Dictation
          disabled={pending}
          onText={(text) => {
            setDictated(true);
            setContent((c) => (c.trim() ? `${c.trimEnd()}\n\n${text}` : text));
            requestAnimationFrame(() => textRef.current?.focus());
          }}
        />
      )}
      {dictated && (
        <p className="-mt-2 text-xs text-muted">Revise o texto transcrito antes de salvar. O áudio não foi guardado.</p>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {onDone && (
          <Button type="button" variant="ghost" onClick={onDone}>
            Cancelar
          </Button>
        )}
        <Button type="submit" disabled={pending || !content.trim()}>
          {pending ? "Salvando…" : amends ? "Salvar correção" : "Salvar evolução"}
        </Button>
      </div>
    </form>
  );
}
