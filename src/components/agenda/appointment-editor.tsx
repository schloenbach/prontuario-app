"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { saveAppointment } from "@/app/(app)/agenda/actions";
import { Alert, Button, Field, Input } from "@/components/ui";
import { moneyInputValue } from "@/lib/format";

type PatientOption = { id: string; fullName: string; priceCents: number | null; online: boolean; meetingUrl: string | null; durationMin: number };

type Props =
  | {
      appt: {
        id: string;
        patientName: string;
        date: string;
        time: string;
        durationMin: number;
        priceCents: number | null;
        online: boolean;
        meetingUrl: string | null;
      };
      patients?: undefined;
      defaultDate?: undefined;
      onClose: () => void;
    }
  | { appt?: undefined; patients: PatientOption[]; defaultDate: string; onClose: () => void };

/** Diálogo para remarcar/editar uma sessão ou criar uma sessão avulsa. */
export function AppointmentEditor(props: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const { appt } = props;
  const [patientId, setPatientId] = useState(props.patients?.[0]?.id ?? "");
  const selected = props.patients?.find((p) => p.id === patientId);
  const [online, setOnline] = useState(appt?.online ?? selected?.online ?? false);

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  const defaults = appt ?? {
    date: props.defaultDate,
    time: "",
    durationMin: selected?.durationMin ?? 50,
    priceCents: selected?.priceCents ?? null,
    meetingUrl: selected?.meetingUrl ?? null,
  };

  return (
    <dialog
      ref={ref}
      onClose={props.onClose}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-border bg-surface p-0 text-foreground backdrop:bg-black/40"
    >
      <form
        key={patientId}
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          start(async () => {
            const r = await saveAppointment(fd);
            if (r.ok) ref.current?.close();
            else setError(r.error);
          });
        }}
        className="flex flex-col gap-4 p-6"
      >
        <h2 className="text-lg font-semibold">{appt ? `Sessão de ${appt.patientName}` : "Nova sessão avulsa"}</h2>
        {appt && (
          <p className="-mt-2 text-sm text-muted">Alterações valem só para esta sessão; o horário fixo continua igual.</p>
        )}
        {error && <Alert>{error}</Alert>}
        {appt ? (
          <input type="hidden" name="id" value={appt.id} />
        ) : (
          <Field label="Paciente">
            <select
              name="patientId"
              value={patientId}
              onChange={(e) => {
                setPatientId(e.target.value);
                setOnline(props.patients.find((p) => p.id === e.target.value)?.online ?? false);
              }}
              className="h-11 w-full rounded-xl border border-border bg-surface px-3 text-base sm:text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              required
            >
              {props.patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName}
                </option>
              ))}
            </select>
          </Field>
        )}
        {/* Data com linha própria: no iPhone ela aparece por extenso */}
        <Field label="Data">
          <Input name="date" type="date" defaultValue={defaults.date} required />
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Horário">
            <Input name="time" type="time" defaultValue={defaults.time} required />
          </Field>
          <Field label="Minutos">
            <Input name="durationMin" type="number" min={10} max={240} defaultValue={defaults.durationMin} required />
          </Field>
          <Field label="Valor">
            <Input name="price" inputMode="decimal" defaultValue={moneyInputValue(defaults.priceCents)} />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="online" checked={online} onChange={(e) => setOnline(e.target.checked)} />
          Online
        </label>
        {online && (
          <Field label="Link da chamada">
            <Input name="meetingUrl" type="url" defaultValue={defaults.meetingUrl ?? ""} placeholder="https://" />
          </Field>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => ref.current?.close()}>
            Cancelar
          </Button>
          <Button type="submit" disabled={pending}>
            {pending ? "Salvando…" : "Salvar"}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
