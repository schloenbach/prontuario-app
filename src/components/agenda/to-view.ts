import type { AgendaItem } from "@/lib/data/agenda";
import { instantToLocal } from "@/lib/schedule";
import type { AppointmentView } from "./appointment-card";

/** Converte a linha do banco em dados serializáveis já no fuso do profissional. */
export function toAppointmentView(a: AgendaItem, tz: string, now: Date): AppointmentView {
  const start = instantToLocal(a.startsAt, tz);
  const end = instantToLocal(new Date(a.startsAt.getTime() + a.durationMin * 60_000), tz);
  return {
    id: a.id,
    patientId: a.patientId,
    patientName: a.patientName,
    date: start.date,
    time: start.time,
    endTime: end.time,
    durationMin: a.durationMin,
    status: a.status,
    chargeOnMiss: a.chargeOnMiss,
    priceCents: a.priceCents,
    online: a.online,
    meetingUrl: a.meetingUrl,
    chargeStatus: a.chargeStatus,
    isPast: a.startsAt.getTime() <= now.getTime(),
    isOngoing: a.startsAt.getTime() <= now.getTime() && now.getTime() < a.startsAt.getTime() + a.durationMin * 60_000,
  };
}
