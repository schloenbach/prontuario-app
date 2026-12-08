import Link from "next/link";
import { AppointmentCard } from "@/components/agenda/appointment-card";
import { toAppointmentView } from "@/components/agenda/to-view";
import { Card } from "@/components/ui";
import { requireUser } from "@/lib/auth/dal";
import { ensureAppointmentsUntil, listAppointments } from "@/lib/data/agenda";
import { addDays, localToInstant, todayIn } from "@/lib/schedule";

export default async function DashboardPage() {
  const user = await requireUser();
  const tz = user.timezone;
  const today = todayIn(tz);
  await ensureAppointmentsUntil(user.id, tz, addDays(today, 14));

  const now = new Date();
  const startOfToday = localToInstant(today, "00:00", tz);
  const [todayRows, pendingRows] = await Promise.all([
    listAppointments(user.id, startOfToday, localToInstant(addDays(today, 1), "00:00", tz)),
    // Sessões dos últimos 60 dias ainda sem presença registrada
    listAppointments(user.id, localToInstant(addDays(today, -60), "00:00", tz), startOfToday, { status: "scheduled" }),
  ]);
  const todayItems = todayRows.map((r) => toAppointmentView(r, tz, now));
  const pendingItems = pendingRows.map((r) => toAppointmentView(r, tz, now));

  const firstName = user.name.split(" ")[0];
  const remaining = todayItems.filter((a) => a.status === "scheduled" && !a.isPast).length;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8">
      <div>
        <h1 className="text-2xl font-semibold">Olá, {firstName}</h1>
        <p className="text-sm text-muted">
          {todayItems.length
            ? `${todayItems.length} ${todayItems.length === 1 ? "sessão" : "sessões"} hoje${remaining ? `, ${remaining} pela frente` : ""}.`
            : "Nenhuma sessão hoje."}
        </p>
      </div>

      {pendingItems.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">Confirmar presença ({pendingItems.length})</h2>
          <p className="-mt-1 text-sm text-muted">Sessões passadas sem registro. A confirmação gera o lançamento no financeiro.</p>
          {pendingItems.map((a) => (
            <AppointmentCard key={a.id} appt={a} showDate />
          ))}
        </section>
      )}

      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Hoje</h2>
          <Link href="/agenda" className="text-sm text-primary hover:underline">
            Ver semana →
          </Link>
        </div>
        {todayItems.length ? (
          todayItems.map((a) => <AppointmentCard key={a.id} appt={a} />)
        ) : (
          <Card>
            <p className="text-sm text-muted">
              Sem sessões hoje.{" "}
              <Link href="/pacientes/novo" className="text-primary hover:underline">
                Cadastrar paciente
              </Link>
            </p>
          </Card>
        )}
      </section>
    </div>
  );
}
