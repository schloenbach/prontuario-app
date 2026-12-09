import { requireUser } from "@/lib/auth/dal";
import { todayIn } from "@/lib/schedule";
import { PatientForm } from "../patient-form";

export default async function NewPatientPage() {
  const user = await requireUser();
  const today = todayIn(user.timezone);
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <h1 className="text-[28px] font-bold leading-tight">Novo paciente</h1>
      <PatientForm
        today={today}
        initial={{
          fullName: "",
          document: "",
          birthDate: "",
          startDate: today,
          phone: "",
          email: "",
          sessionPrice: "",
          paymentDay: "",
          sessionDurationMin: 50,
          online: false,
          meetingUrl: "",
          notes: "",
          status: "active",
          schedules: [{ key: "new-0", interval: 1, weekday: 1, time: "", from: today, count: "" }],
        }}
      />
    </div>
  );
}
