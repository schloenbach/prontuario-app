/** Utilitários de formatação/parse (pt-BR). Puros: usados no servidor e no cliente. */

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function formatMoney(cents: number | null | undefined) {
  return cents == null ? "—" : brl.format(cents / 100);
}

/** "R$ 1.234,56", "150", "150,5" → centavos. Retorna null se inválido. */
export function parseMoney(input: string | null | undefined): number | null {
  if (!input) return null;
  let s = input.replace(/[R$\s]/g, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

/** Centavos → valor para campo de formulário ("150,00") */
export function moneyInputValue(cents: number | null | undefined) {
  return cents == null ? "" : (cents / 100).toFixed(2).replace(".", ",");
}

export function onlyDigits(s: string) {
  return s.replace(/\D/g, "");
}

export function isValidCpf(input: string) {
  const cpf = onlyDigits(input);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const digit = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(cpf[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return digit(9) === Number(cpf[9]) && digit(10) === Number(cpf[10]);
}

export function formatCpf(input: string) {
  const d = onlyDigits(input);
  return d.length === 11 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : input;
}

export const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"] as const;
export const WEEKDAYS_SHORT = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"] as const;

export const INTERVAL_LABEL: Record<number, string> = {
  1: "Semanal",
  2: "Quinzenal",
  4: "Mensal (a cada 4 semanas)",
};

/** "2026-12-08" → "08/12/2026" */
export function formatDate(iso: string | null | undefined) {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

/** "14:00:00" → "14:00" */
export function formatTime(t: string) {
  return t.slice(0, 5);
}

export function ageFrom(birthIso: string | null, todayIso: string) {
  if (!birthIso) return null;
  const [by, bm, bd] = birthIso.split("-").map(Number);
  const [ty, tm, td] = todayIso.split("-").map(Number);
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}

export const MONTH_NAMES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
] as const;

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "2026-12-10" → "Quinta, 10 de dezembro" */
export function formatLongDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${WEEKDAYS[wd]}, ${d} de ${MONTH_NAMES[m - 1]}`;
}

/** "2026-12-10" → "Dezembro" */
export const monthName = (iso: string) => capitalize(MONTH_NAMES[Number(iso.slice(5, 7)) - 1]);

/** "2025-03-01" → "março de 2025" */
export const monthYear = (iso: string) => `${MONTH_NAMES[Number(iso.slice(5, 7)) - 1]} de ${iso.slice(0, 4)}`;

/** "14:00" → "14h00", como no design. */
export const hourLabel = (t: string) => t.replace(":", "h");
