import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/dal";
import { getPatient, listActiveSchedules } from "@/lib/data/patients";
import { moneyInputValue } from "@/lib/format";
import { todayIn, weekdayOf } from "@/lib/schedule";
import { PatientForm } from "../../patient-form";

export default async function EditPatientPage({ params }: PageProps<"/pacientes/[id]/editar">) {
  const { id } = await params;
  const user = await requireUser();
  const patient = await getPatient(user.id, id);
  if (!patient) notFound();
  const schedules = await listActiveSchedules(user.id, id);
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <h1 className="text-[28px] font-bold leading-tight">Editar paciente</h1>
      <PatientForm
        today={todayIn(user.timezone)}
        initial={{
          id: patient.id,
          fullName: patient.fullName,
          document: patient.document ?? "",
          birthDate: patient.birthDate ?? "",
          startDate: patient.startDate ?? "",
          phone: patient.phone ?? "",
          email: patient.email ?? "",
          sessionPrice: moneyInputValue(patient.sessionPriceCents),
          paymentDay: patient.paymentDay?.toString() ?? "",
          sessionDurationMin: patient.sessionDurationMin,
          online: patient.online,
          meetingUrl: patient.meetingUrl ?? "",
          notes: patient.notes ?? "",
          status: patient.status,
          schedules: schedules.map((s) => ({
            key: s.id,
            id: s.id,
            interval: s.intervalWeeks,
            weekday: weekdayOf(s.startsOn),
            time: s.startTime.slice(0, 5),
            from: s.startsOn,
            count: s.occurrences?.toString() ?? "",
          })),
        }}
      />
    </div>
  );
}
