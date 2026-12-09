import Link from "next/link";
import { AppointmentCard } from "@/components/agenda/appointment-card";
import { NewAppointmentButton } from "@/components/agenda/new-appointment-button";
import { toAppointmentView } from "@/components/agenda/to-view";
import { cn, Icon, iconButtonClass } from "@/components/ui";
import { requireUser } from "@/lib/auth/dal";
import { ensureAppointmentsUntil, listAppointments } from "@/lib/data/agenda";
import { patientOptions } from "@/lib/data/session-options";
import { monthName, WEEKDAYS_SHORT } from "@/lib/format";
import { addDays, diffDays, localToInstant, startOfWeek, todayIn } from "@/lib/schedule";

const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

export default async function AgendaPage({ searchParams }: PageProps<"/agenda">) {
  const user = await requireUser();
  const { semana, dia } = await searchParams;
  const today = todayIn(user.timezone);
  // ?dia= escolhe o dia; ?semana= (links antigos) abre a semana no mesmo dia da semana de hoje
  const selected = isDate(dia) ? dia : isDate(semana) ? addDays(startOfWeek(semana), diffDays(today, startOfWeek(today))) : today;
  const weekStart = startOfWeek(selected);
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
  const dayItems = items.filter((a) => a.date === selected);
  const active = dayItems.filter((a) => a.status !== "cancelled").length;
  const offset = diffDays(selected, weekStart);
  const inThisWeek = startOfWeek(today) === weekStart;

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h1 className="text-[28px] font-bold leading-tight">{monthName(selected)}</h1>
          {!inThisWeek && (
            <Link href="/agenda" className="text-sm font-semibold text-primary hover:underline">
              Hoje
            </Link>
          )}
        </div>
        <div className="flex gap-2">
          <Link href={`/agenda?dia=${addDays(weekStart, offset - 7)}`} className={iconButtonClass()} aria-label="Semana anterior">
            <Icon name="back" size={18} />
          </Link>
          <Link href={`/agenda?dia=${addDays(weekStart, offset + 7)}`} className={iconButtonClass()} aria-label="Próxima semana">
            <Icon name="next" size={18} />
          </Link>
        </div>
      </div>

      <nav className="grid grid-cols-7 gap-1.5 text-center sm:gap-2" aria-label="Dias da semana">
        {days.map((d) => {
          const isSel = d === selected;
          const has = items.some((a) => a.date === d && a.status !== "cancelled");
          return (
            <Link
              key={d}
              href={`/agenda?dia=${d}`}
              aria-current={isSel ? "date" : undefined}
              className={cn(
                "flex h-16 flex-col items-center justify-center gap-0.5 rounded-[14px] text-xs font-medium uppercase",
                isSel ? "bg-night text-white" : "bg-surface text-foreground hover:bg-lavender",
              )}
            >
              {WEEKDAYS_SHORT[(diffDays(d, weekStart) + 1) % 7]}
              <span
                className={cn(
                  "font-mono text-lg normal-case",
                  isSel ? "text-signal" : d === today ? "text-primary" : "",
                )}
              >
                {Number(d.slice(8))}
              </span>
              <span className={cn("size-1 rounded-full", has ? (isSel ? "bg-white/70" : "bg-primary") : "bg-transparent")} />
            </Link>
          );
        })}
      </nav>

      <div className="flex items-center gap-3.5 text-[13px] text-muted">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px] bg-primary" />
          Presencial
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px] bg-signal" />
          Online
        </span>
        <span className="ml-auto">
          {active ? `${active} ${active === 1 ? "sessão" : "sessões"}` : "Sem sessões"}
          {selected === today && " · hoje"}
        </span>
      </div>

      <ol className="flex flex-col gap-2.5">
        {dayItems.map((a) => (
          <li key={a.id} className="grid grid-cols-[52px_minmax(0,1fr)] items-start gap-2.5">
            <span className="pt-4 font-mono text-[13px] text-muted">{a.time}</span>
            <AppointmentCard appt={a} layout="timeline" />
          </li>
        ))}
        <li className="grid grid-cols-[52px_minmax(0,1fr)] items-center gap-2.5">
          <span />
          <NewAppointmentButton patients={options} defaultDate={selected} variant="dashed" />
        </li>
      </ol>
    </div>
  );
}
