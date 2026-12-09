/**
 * Distribui um pagamento entre as cobranças em aberto, da mais antiga para a mais nova.
 * Cobranças cobertas por inteiro são quitadas; se sobrar um valor que não cobre a
 * próxima, ele vira um pagamento parcial dela.
 */
export type OpenCharge = { id: string; amountCents: number };

export type Allocation = {
  /** Cobranças quitadas por inteiro */
  full: string[];
  /** Pagamento parcial da cobrança seguinte, se houver */
  partial: { id: string; paidCents: number; remainingCents: number } | null;
  /** Valor que excede o total em aberto */
  excessCents: number;
};

export function allocatePayment(open: OpenCharge[], amountCents: number): Allocation {
  let left = Math.max(0, Math.round(amountCents));
  const full: string[] = [];
  let partial: Allocation["partial"] = null;
  for (const c of open) {
    if (left <= 0) break;
    if (c.amountCents <= 0) continue;
    if (left >= c.amountCents) {
      full.push(c.id);
      left -= c.amountCents;
    } else {
      partial = { id: c.id, paidCents: left, remainingCents: c.amountCents - left };
      left = 0;
    }
  }
  return { full, partial, excessCents: left };
}
