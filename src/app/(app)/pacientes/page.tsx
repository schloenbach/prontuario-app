import Link from "next/link";
import { Icon, iconButtonClass } from "@/components/ui";
import { requireUser } from "@/lib/auth/dal";
import { listActiveSchedules, listPatients } from "@/lib/data/patients";
import { formatTime, INTERVAL_LABEL, WEEKDAYS } from "@/lib/format";
import { weekdayOf } from "@/lib/schedule";
import { PatientList } from "./patient-list";

export default async function PatientsPage() {
  const user = await requireUser();
  const [patients, schedules] = await Promise.all([listPatients(user.id), listActiveSchedules(user.id)]);

  const scheduleText = new Map<string, string[]>();
  for (const s of schedules) {
    const label = `${WEEKDAYS[weekdayOf(s.startsOn)]} ${formatTime(s.startTime)}${s.intervalWeeks > 1 ? ` · ${INTERVAL_LABEL[s.intervalWeeks].split(" ")[0].toLowerCase()}` : ""}`;
    scheduleText.set(s.patientId, [...(scheduleText.get(s.patientId) ?? []), label]);
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-sm text-muted">
            {patients.filter((p) => p.status === "active").length} em atendimento
          </p>
          <h1 className="mt-1 text-[28px] font-bold leading-tight">Pacientes</h1>
        </div>
        <Link href="/pacientes/novo" className={iconButtonClass("primary")} aria-label="Novo paciente">
          <Icon name="plus" />
        </Link>
      </div>
      <PatientList
        patients={patients.map((p) => ({
          id: p.id,
          fullName: p.fullName,
          status: p.status,
          online: p.online,
          schedule: scheduleText.get(p.id)?.join(", ") ?? null,
        }))}
      />
    </div>
  );
}
