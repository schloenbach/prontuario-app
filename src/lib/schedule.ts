/**
 * Regras de agenda (puras, sem banco). Datas "civis" (sem hora) são strings
 * YYYY-MM-DD; horários são HH:MM no fuso do profissional.
 */
import { TZDate } from "@date-fns/tz";

export type DateStr = string; // YYYY-MM-DD

const DAY_MS = 86_400_000;

function toUtcMidnight(d: DateStr) {
  const [y, m, day] = d.split("-").map(Number);
  return Date.UTC(y, m - 1, day);
}

function fromUtcMidnight(ms: number): DateStr {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(d: DateStr, days: number): DateStr {
  return fromUtcMidnight(toUtcMidnight(d) + days * DAY_MS);
}

export function diffDays(a: DateStr, b: DateStr) {
  return Math.round((toUtcMidnight(a) - toUtcMidnight(b)) / DAY_MS);
}

/** 0 = domingo ... 6 = sábado */
export function weekdayOf(d: DateStr) {
  return new Date(toUtcMidnight(d)).getUTCDay();
}

/** Próxima data (>= d) que cai no dia da semana pedido */
export function nextWeekday(d: DateStr, weekday: number): DateStr {
  return addDays(d, (weekday - weekdayOf(d) + 7) % 7);
}

/** Segunda-feira da semana de `d` */
export function startOfWeek(d: DateStr): DateStr {
  return addDays(d, -((weekdayOf(d) + 6) % 7));
}

/** Data civil de hoje no fuso informado */
export function todayIn(tz: string, now = new Date()): DateStr {
  return new TZDate(now, tz).toISOString().slice(0, 10);
}

/** Data/hora local (no fuso) → instante */
export function localToInstant(date: DateStr, time: string, tz: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  return new Date(new TZDate(y, m - 1, d, hh, mm, 0, tz).getTime());
}

/** Instante → { date, time } no fuso */
export function instantToLocal(instant: Date, tz: string) {
  const z = new TZDate(instant, tz);
  const iso = z.toISOString(); // ex.: 2026-12-08T14:00:00.000-03:00
  return { date: iso.slice(0, 10) as DateStr, time: iso.slice(11, 16) };
}

export type SeriesRule = {
  intervalWeeks: number;
  startsOn: DateStr;
  endsOn: DateStr | null;
  occurrences: number | null;
};

/**
 * Datas das sessões da regra no intervalo (after, until], respeitando
 * data final e quantidade máxima de sessões.
 */
export function occurrenceDates(rule: SeriesRule, after: DateStr | null, until: DateStr): DateStr[] {
  const step = rule.intervalWeeks * 7;
  const out: DateStr[] = [];
  const limit = rule.endsOn && rule.endsOn < until ? rule.endsOn : until;
  for (let i = 0, d = rule.startsOn; d <= limit; i++, d = addDays(d, step)) {
    if (rule.occurrences != null && i >= rule.occurrences) break;
    if (after == null || d > after) out.push(d);
  }
  return out;
}

/**
 * Vencimento de uma sessão: se o paciente tem dia de pagamento, é a próxima
 * ocorrência desse dia a partir da data da sessão (ajustado para meses curtos);
 * senão, a própria data da sessão.
 */
export function dueDateFor(serviceDate: DateStr, paymentDay: number | null): DateStr {
  if (!paymentDay) return serviceDate;
  const [y, m, d] = serviceDate.split("-").map(Number);
  const clamp = (yy: number, mm: number) => {
    const last = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
    const day = Math.min(paymentDay, last);
    return `${yy}-${String(mm).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  };
  const thisMonth = clamp(y, m);
  if (Number(thisMonth.slice(8)) >= d) return thisMonth;
  return m === 12 ? clamp(y + 1, 1) : clamp(y, m + 1);
}
