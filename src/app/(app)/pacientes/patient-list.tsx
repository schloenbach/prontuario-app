"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Card, Input } from "@/components/ui";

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
          placeholder="Buscar por nome"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="flex-1"
        />
        <label className="flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
          Mostrar pausados e altas
        </label>
      </div>
      <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
        {filtered.map((p) => (
          <li key={p.id}>
            <Link href={`/pacientes/${p.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-background">
              <div className="min-w-0">
                <div className="truncate font-medium">{p.fullName}</div>
                <div className="truncate text-sm text-muted">
                  {p.schedule ?? "Sem horário fixo"}
                  {p.online && " · online"}
                </div>
              </div>
              {p.status !== "active" && (
                <span className="shrink-0 rounded-full bg-background px-2 py-0.5 text-xs text-muted">
                  {STATUS[p.status]}
                </span>
              )}
            </Link>
          </li>
        ))}
        {!filtered.length && <li className="px-4 py-6 text-center text-sm text-muted">Nenhum resultado</li>}
      </ul>
    </div>
  );
}
