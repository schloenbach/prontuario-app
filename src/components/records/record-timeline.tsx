"use client";

import { useState } from "react";
import { cn } from "@/components/ui";
import { RecordForm } from "./record-form";

export type EntryView = {
  id: string;
  kind: "typed" | "transcribed";
  dateLabel: string;
  sessionLabel: string | null;
  createdLabel: string;
  content: string;
  amendsId: string | null;
  amendsLabel: string | null;
  correctedBy: string[]; // rótulos de quando foi corrigido
};

export function RecordTimeline({
  entries,
  patientId,
  today,
  dictationAvailable,
}: {
  entries: EntryView[];
  patientId: string;
  today: string;
  dictationAvailable: boolean;
}) {
  const [amending, setAmending] = useState<string | null>(null);

  if (!entries.length) {
    return <p className="rounded-2xl bg-surface p-6 text-center text-sm text-muted">Nenhum registro ainda.</p>;
  }

  return (
    <ol className="flex flex-col gap-3">
      {entries.map((e) => (
        <li
          key={e.id}
          id={`registro-${e.id}`}
          className={cn("scroll-mt-20 rounded-2xl bg-surface p-4 sm:p-5 print:border print:border-border", e.amendsId && "ring-1 ring-warning/40")}
        >
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h3 className="font-mono text-[13px] font-medium text-muted">
              {e.dateLabel}
              {e.sessionLabel && <> · sessão {e.sessionLabel}</>}
            </h3>
            <div className="flex gap-2 text-xs">
              {e.amendsId && <span className="rounded-full bg-warning-soft px-2 py-0.5 font-semibold text-warning">Correção</span>}
              {e.kind === "transcribed" ? (
                <span className="rounded-full bg-lavender px-2 py-0.5 font-semibold text-primary-strong">ditado</span>
              ) : (
                <span className="py-0.5 font-semibold text-muted">texto</span>
              )}
            </div>
          </div>
          {e.amendsLabel && (
            <p className="mt-1 text-xs text-muted">
              Corrige o{" "}
              <a href={`#registro-${e.amendsId}`} className="underline">
                registro de {e.amendsLabel}
              </a>
            </p>
          )}
          <p className="mt-2 whitespace-pre-wrap text-[15px] leading-relaxed text-[#33364A]">{e.content}</p>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <span>
              Registrado em {e.createdLabel}
              {e.correctedBy.length > 0 && ` · corrigido em ${e.correctedBy.join(", ")}`}
            </span>
            {amending !== e.id && (
              <button onClick={() => setAmending(e.id)} className="hover:text-foreground">
                Adicionar correção
              </button>
            )}
          </div>
          {amending === e.id && (
            <div className="mt-4 border-t border-border pt-4">
              <RecordForm
                patientId={patientId}
                sessions={[]}
                today={today}
                amends={{ id: e.id, label: e.createdLabel }}
                dictationAvailable={dictationAvailable}
                onDone={() => setAmending(null)}
              />
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}
