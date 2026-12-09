"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Avatar, Card, Input, Pill } from "@/components/ui";

type Row = { id: string; fullName: string; status: string; online: boolean; schedule: string | null };

const STATUS: Record<string, string> = { active: "Em atendimento", paused: "Pausado", discharged: "Alta" };

const normalize = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export function PatientList({ patients }: { patients: Row[] }) {
  const [q, setQ] = useState("");
  const [showInactive, setShowInactive] = useState(false);
  const filtered = useMemo(
    () =>
      patients.filter(
        (p) => (showInactive || p.status === "active") && normalize(p.fullName).includes(normalize(q)),
      ),
    [patients, q, showInactive],
  );

  if (!patients.length) {
    return (
      <Card className="text-center">
        <p className="text-muted">Nenhum paciente cadastrado ainda.</p>
        <Link href="/pacientes/novo" className="mt-2 inline-block font-medium text-primary hover:underline">
          Cadastrar o primeiro paciente
        </Link>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input
          type="search"
          placeholder="Buscar pelo nome"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="h-12 rounded-[14px] border-[#DDD8CC] sm:flex-1"
        />
        <label className="flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
          Mostrar pausados e altas
        </label>
      </div>
      <ul className="flex flex-col gap-2.5">
        {filtered.map((p) => (
          <li key={p.id}>
            <Link href={`/pacientes/${p.id}`} className="flex items-center gap-3 rounded-2xl border border-border bg-surface px-3.5 py-3 hover:border-[#B5AE9F]">
              <Avatar name={p.fullName} size={44} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-base font-semibold">{p.fullName}</div>
                <div className="truncate text-sm text-muted">
                  {p.schedule ?? "Sem horário fixo"}
                  {p.online && " · online"}
                </div>
              </div>
              {p.status !== "active" && (
                <Pill>{STATUS[p.status]}</Pill>
              )}
            </Link>
          </li>
        ))}
        {!filtered.length && <li className="rounded-2xl border border-border bg-surface px-4 py-6 text-center text-sm text-muted">Nenhum resultado</li>}
      </ul>
    </div>
  );
}
