import Link from "next/link";
import { ChargeList } from "@/components/finance/charge-list";
import { ManualChargeButton } from "@/components/finance/manual-charge-button";
import { RegisterPaymentButton } from "@/components/finance/register-payment-button";
import { MonthlyChart } from "@/components/finance/monthly-chart";
import { Card, cn, Icon, iconButtonClass, SectionLabel } from "@/components/ui";
import { requireUser } from "@/lib/auth/dal";
import { addMonths, listCharges, groupOpenByPatient, listOpenCharges, monthLabel, monthlySeries, monthSummary, type ChargeFilter } from "@/lib/data/finance";
import { patientOptions } from "@/lib/data/session-options";
import { formatMoney } from "@/lib/format";
import { todayIn } from "@/lib/schedule";

const FILTERS: { key: ChargeFilter; label: string }[] = [
  { key: "todos", label: "Todos" },
  { key: "pendentes", label: "A receber" },
  { key: "pagos", label: "Pagos" },
  { key: "atrasados", label: "Em atraso" },
];

export default async function FinancePage({ searchParams }: PageProps<"/financeiro">) {
  const user = await requireUser();
  const sp = await searchParams;
  const today = todayIn(user.timezone);
  const month = typeof sp.mes === "string" && /^\d{4}-\d{2}$/.test(sp.mes) ? sp.mes : today.slice(0, 7);
  const filter = FILTERS.some((f) => f.key === sp.filtro) ? (sp.filtro as ChargeFilter) : "todos";

  const [summary, series, charges, options, open] = await Promise.all([
    monthSummary(user.id, month, today),
    monthlySeries(user.id, month),
    listCharges(user.id, month, filter, today),
    patientOptions(user.id),
    listOpenCharges(user.id),
  ]);
  const payable = groupOpenByPatient(open);

  const href = (m: string, f: ChargeFilter = filter) => `/financeiro?mes=${m}${f !== "todos" ? `&filtro=${f}` : ""}`;

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted">Financeiro · {month.slice(0, 4)}</p>
          <h1 className="mt-1 text-[28px] font-bold leading-tight">{monthLabel(month, true).split(" de ")[0]}</h1>
        </div>
        <div className="flex gap-2">
          <Link href={href(addMonths(month, -1))} className={iconButtonClass()} aria-label="Mês anterior">
            <Icon name="back" size={18} />
          </Link>
          <Link href={href(addMonths(month, 1))} className={iconButtonClass()} aria-label="Próximo mês">
            <Icon name="next" size={18} />
          </Link>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        {month !== today.slice(0, 7) && (
          <Link href={href(today.slice(0, 7))} className="inline-flex h-10 items-center rounded-xl border border-border bg-surface px-3 font-semibold hover:bg-lavender">
            Mês atual
          </Link>
        )}
        <Link href={`/financeiro/relatorio?mes=${month}`} className="inline-flex h-10 items-center rounded-xl border border-border bg-surface px-3 font-semibold hover:bg-lavender">
          Relatório
        </Link>
        <ManualChargeButton patients={options} today={today} />
        <RegisterPaymentButton patients={payable} today={today} label="Registrar pagamento" />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Recebido" value={formatMoney(summary.receivedInMonth)} hint="Pagamentos no mês" tone="text-success" />
        <Stat
          label="A receber"
          value={formatMoney(summary.pending)}
          hint={`do faturado no mês`}
          tone="text-warning"
        />
        <Stat
          label="Faturado"
          value={formatMoney(summary.billed)}
          hint={`${summary.sessions} ${summary.sessions === 1 ? "lançamento" : "lançamentos"}`}
        />
        <Link href={href(month, "atrasados")} className="contents">
          <Stat
            label="Em atraso"
            value={formatMoney(summary.overdue)}
            hint={summary.overdueCount ? `${summary.overdueCount} vencidos · ver` : "Nada vencido"}
            tone={summary.overdueCount > 0 ? "text-danger" : undefined}
            alert={summary.overdueCount > 0}
          />
        </Link>
      </div>

      <Card>
        <MonthlyChart data={series} selected={month} />
      </Card>

      <section className="flex flex-col gap-3">
        <SectionLabel className="mt-2">Lançamentos do mês</SectionLabel>
        <nav className="flex gap-1 overflow-x-auto" aria-label="Filtrar lançamentos">
          {FILTERS.map((f) => (
            <Link
              key={f.key}
              href={href(month, f.key)}
              className={cn(
                "shrink-0 rounded-full border px-3.5 py-2 text-sm font-semibold",
                f.key === filter ? "border-night bg-night text-primary-foreground" : "border-border bg-surface text-muted hover:text-foreground",
              )}
            >
              {f.label}
            </Link>
          ))}
        </nav>
        {filter === "atrasados" && <p className="text-sm text-muted">Lançamentos vencidos de todos os meses.</p>}
        <ChargeList charges={charges} today={today} />
      </section>
    </div>
  );
}

function Stat({ label, value, hint, alert, tone }: { label: string; value: string; hint: string; alert?: boolean; tone?: string }) {
  return (
    <div className={cn("rounded-2xl border bg-surface p-4", alert ? "border-danger/40" : "border-border")}>
      <div className="text-[13px] text-muted">{label}</div>
      <div className={cn("mt-0.5 text-2xl font-bold sm:text-[26px]", tone)}>{value}</div>
      <div className={cn("mt-0.5 text-[13px]", alert ? "text-danger" : "text-muted")}>{hint}</div>
    </div>
  );
}
