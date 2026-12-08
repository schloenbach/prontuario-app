import Link from "next/link";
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
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Pacientes</h1>
        <Link
          href="/pacientes/novo"
          className="inline-flex h-11 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
        >
          + Novo paciente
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
