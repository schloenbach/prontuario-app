import Link from "next/link";
import { AppointmentCard } from "@/components/agenda/appointment-card";
import { NewAppointmentButton } from "@/components/agenda/new-appointment-button";
import { toAppointmentView } from "@/components/agenda/to-view";
import { requireUser } from "@/lib/auth/dal";
import { ensureAppointmentsUntil, listAppointments } from "@/lib/data/agenda";
import { patientOptions } from "@/lib/data/session-options";
import { WEEKDAYS } from "@/lib/format";
import { addDays, localToInstant, startOfWeek, todayIn } from "@/lib/schedule";

export default async function AgendaPage({ searchParams }: PageProps<"/agenda">) {
  const user = await requireUser();
  const { semana } = await searchParams;
  const today = todayIn(user.timezone);
  const base = typeof semana === "string" && /^\d{4}-\d{2}-\d{2}$/.test(semana) ? semana : today;
  const weekStart = startOfWeek(base);
  const weekEnd = addDays(weekStart, 7);

  await ensureAppointmentsUntil(user.id, user.timezone, weekEnd);
  const [rows, options] = await Promise.all([
    listAppointments(
      user.id,
      localToInstant(weekStart, "00:00", user.timezone),
      localToInstant(weekEnd, "00:00", user.timezone),
    ),
    patientOptions(user.id),
  ]);
  const now = new Date();
  const items = rows.map((r) => toAppointmentView(r, user.timezone, now));
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const fmt = (d: string) => d.split("-").reverse().slice(0, 2).join("/");

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Agenda</h1>
          <p className="text-sm text-muted">
            {fmt(weekStart)} a {fmt(addDays(weekStart, 6))}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href={`/agenda?semana=${addDays(weekStart, -7)}`} className="rounded-lg border border-border bg-surface px-3 py-2 text-sm" aria-label="Semana anterior">
            ←
          </Link>
          <Link href="/agenda" className="rounded-lg border border-border bg-surface px-3 py-2 text-sm">
            Hoje
          </Link>
          <Link href={`/agenda?semana=${addDays(weekStart, 7)}`} className="rounded-lg border border-border bg-surface px-3 py-2 text-sm" aria-label="Próxima semana">
            →
          </Link>
          <NewAppointmentButton patients={options} defaultDate={weekStart <= today && today < weekEnd ? today : weekStart} />
        </div>
      </div>

      {days.map((day, i) => {
        const dayItems = items.filter((a) => a.date === day);
        const isToday = day === today;
        return (
          <section key={day} className="flex flex-col gap-2">
            <h2 className={isToday ? "font-semibold text-primary" : "font-medium"}>
              {WEEKDAYS[(i + 1) % 7]}, {fmt(day)}
              {isToday && " · hoje"}
            </h2>
            {dayItems.length ? (
              dayItems.map((a) => <AppointmentCard key={a.id} appt={a} />)
            ) : (
              <p className="text-sm text-muted">Sem sessões</p>
            )}
          </section>
        );
      })}
    </div>
  );
}
