"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { Alert, Button, Card, Field, Input } from "@/components/ui";
import { formatCpf, INTERVAL_LABEL, WEEKDAYS } from "@/lib/format";
import { savePatient } from "./actions";

export type PatientFormValues = {
  id?: string;
  fullName: string;
  document: string;
  birthDate: string;
  startDate: string;
  phone: string;
  email: string;
  sessionPrice: string;
  paymentDay: string;
  sessionDurationMin: number;
  online: boolean;
  meetingUrl: string;
  notes: string;
  status: "active" | "paused" | "discharged";
  schedules: ScheduleRow[];
};

export type ScheduleRow = {
  key: string;
  id?: string;
  interval: number;
  weekday: number;
  time: string;
  from: string;
  count: string;
};

const selectClass =
  "h-11 w-full rounded-xl border border-border bg-surface px-3 text-base sm:text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

export function PatientForm({ initial, today }: { initial: PatientFormValues; today: string }) {
  const [state, formAction] = useActionState(savePatient, undefined);
  const [pending, startTransition] = useTransition();
  const [rows, setRows] = useState<ScheduleRow[]>(initial.schedules);
  const [online, setOnline] = useState(initial.online);
  const [status, setStatus] = useState(initial.status);
  const fe = state?.fieldErrors;

  const update = (key: string, patch: Partial<ScheduleRow>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  return (
    <form
      // onSubmit (em vez de action) para não limpar o formulário quando há erro de validação
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => formAction(fd));
      }}
      className="flex flex-col gap-6"
    >
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      {state?.error && <Alert>{state.error}</Alert>}

      <Card className="grid gap-4 sm:grid-cols-2">
        <h2 className="font-semibold sm:col-span-2">Dados do paciente</h2>
        <div className="sm:col-span-2">
          <Field label="Nome completo" error={fe?.fullName}>
            <Input name="fullName" defaultValue={initial.fullName} required autoFocus={!initial.id} />
          </Field>
        </div>
        <Field label="CPF" error={fe?.document} hint="Guardado de forma criptografada">
          <Input
            name="document"
            defaultValue={initial.document ? formatCpf(initial.document) : ""}
            inputMode="numeric"
            placeholder="000.000.000-00"
            onBlur={(e) => (e.currentTarget.value = formatCpf(e.currentTarget.value))}
          />
        </Field>
        <Field label="Data de nascimento" error={fe?.birthDate}>
          <Input name="birthDate" type="date" defaultValue={initial.birthDate} />
        </Field>
        <Field label="Telefone" error={fe?.phone}>
          <Input name="phone" type="tel" defaultValue={initial.phone} placeholder="(00) 00000-0000" />
        </Field>
        <Field label="E-mail" error={fe?.email}>
          <Input name="email" type="email" defaultValue={initial.email} />
        </Field>
        <Field label="Data de início do acompanhamento" error={fe?.startDate}>
          <Input name="startDate" type="date" defaultValue={initial.startDate} />
        </Field>
        <Field label="Situação">
          <select
            name="status"
            value={status}
            onChange={(e) => setStatus(e.target.value as PatientFormValues["status"])}
            className={selectClass}
          >
            <option value="active">Em atendimento</option>
            <option value="paused">Pausado</option>
            <option value="discharged">Alta</option>
          </select>
        </Field>
      </Card>

      <Card className="grid gap-4 sm:grid-cols-3">
        <h2 className="font-semibold sm:col-span-3">Sessões e cobrança</h2>
        <Field label="Valor da sessão" error={fe?.sessionPrice}>
          <Input name="sessionPrice" inputMode="decimal" defaultValue={initial.sessionPrice} placeholder="R$ 0,00" />
        </Field>
        <Field label="Dia de pagamento" error={fe?.paymentDay} hint="Opcional. Ex.: 10 = todo dia 10">
          <Input name="paymentDay" type="number" min={1} max={31} defaultValue={initial.paymentDay} />
        </Field>
        <Field label="Duração (min)" error={fe?.sessionDurationMin}>
          <Input name="sessionDurationMin" type="number" min={10} max={240} defaultValue={initial.sessionDurationMin} />
        </Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-3">
          <input type="checkbox" name="online" checked={online} onChange={(e) => setOnline(e.target.checked)} />
          Atendimento online
        </label>
        {online && (
          <div className="sm:col-span-3">
            <Field label="Link da chamada" error={fe?.meetingUrl} hint="Meet, Zoom etc. Aparece na agenda.">
              <Input name="meetingUrl" type="url" defaultValue={initial.meetingUrl} placeholder="https://" />
            </Field>
          </div>
        )}
      </Card>

      {status === "active" && (
        <Card className="flex flex-col gap-4">
          <div>
            <h2 className="font-semibold">Horário fixo</h2>
            <p className="mt-1 text-sm text-muted">
              As sessões entram na agenda automaticamente. Você pode alterar uma sessão específica na agenda.
            </p>
          </div>
          {rows.map((r, i) => (
            <div key={r.key} className="grid grid-cols-2 gap-3 rounded-xl border border-border p-3 sm:grid-cols-5">
              <input type="hidden" name="schedule_id" value={r.id ?? ""} />
              <Field label="Frequência">
                <select
                  name="schedule_interval"
                  value={r.interval}
                  onChange={(e) => update(r.key, { interval: Number(e.target.value) })}
                  className={selectClass}
                >
                  {[1, 2, 4].map((n) => (
                    <option key={n} value={n}>
                      {INTERVAL_LABEL[n]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Dia">
                <select
                  name="schedule_weekday"
                  value={r.weekday}
                  onChange={(e) => update(r.key, { weekday: Number(e.target.value) })}
                  className={selectClass}
                >
                  {WEEKDAYS.map((w, n) => (
                    <option key={n} value={n}>
                      {w}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Horário">
                <Input
                  name="schedule_time"
                  type="time"
                  value={r.time}
                  onChange={(e) => update(r.key, { time: e.target.value })}
                  required
                />
              </Field>
              <Field label="Nº de sessões" hint="Vazio = sem fim">
                <Input
                  name="schedule_count"
                  type="number"
                  min={1}
                  value={r.count}
                  onChange={(e) => update(r.key, { count: e.target.value })}
                />
              </Field>
              {/* Data por extenso não cabe em meia coluna no celular */}
              <div className="col-span-2 sm:col-span-1">
                <Field label="A partir de">
                  <Input
                    name="schedule_from"
                    type="date"
                    value={r.from}
                    onChange={(e) => update(r.key, { from: e.target.value })}
                  />
                </Field>
              </div>
              <div className="col-span-2 flex justify-end sm:col-span-5">
                <button
                  type="button"
                  className="text-sm text-danger hover:underline"
                  onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
                >
                  Remover horário {rows.length > 1 ? i + 1 : ""}
                </button>
              </div>
            </div>
          ))}
          <Button
            type="button"
            variant="secondary"
            onClick={() =>
              setRows((rs) => [
                ...rs,
                { key: crypto.randomUUID(), interval: 1, weekday: 1, time: "", from: today, count: "" },
              ])
            }
          >
            + Adicionar horário
          </Button>
        </Card>
      )}

      <Card className="flex flex-col gap-2">
        <Field label="Observações administrativas" hint="Contato de emergência, convênio etc. Criptografado. Não use para registro clínico.">
          <textarea
            name="notes"
            defaultValue={initial.notes}
            rows={3}
            className="rounded-lg border border-border bg-surface p-3 text-base focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 sm:text-sm"
          />
        </Field>
      </Card>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Link
          href={initial.id ? `/pacientes/${initial.id}` : "/pacientes"}
          className="inline-flex h-11 items-center justify-center rounded-lg px-4 text-sm hover:bg-surface"
        >
          Cancelar
        </Link>
        <Button type="submit" disabled={pending}>
          {pending ? "Salvando…" : "Salvar paciente"}
        </Button>
      </div>
    </form>
  );
}
