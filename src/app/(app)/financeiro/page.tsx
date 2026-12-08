import Link from "next/link";
import { ChargeList } from "@/components/finance/charge-list";
import { ManualChargeButton } from "@/components/finance/manual-charge-button";
import { MonthlyChart } from "@/components/finance/monthly-chart";
import { Card, cn } from "@/components/ui";
import { requireUser } from "@/lib/auth/dal";
import { addMonths, listCharges, monthLabel, monthlySeries, monthSummary, type ChargeFilter } from "@/lib/data/finance";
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

  const [summary, series, charges, options] = await Promise.all([
    monthSummary(user.id, month, today),
    monthlySeries(user.id, month),
    listCharges(user.id, month, filter, today),
    patientOptions(user.id),
  ]);

  const href = (m: string, f: ChargeFilter = filter) => `/financeiro?mes=${m}${f !== "todos" ? `&filtro=${f}` : ""}`;

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Financeiro</h1>
          <p className="text-sm text-muted">{monthLabel(month, true)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={href(addMonths(month, -1))} className="rounded-lg border border-border bg-surface px-3 py-2 text-sm" aria-label="Mês anterior">
            ←
          </Link>
          <Link href={href(today.slice(0, 7))} className="rounded-lg border border-border bg-surface px-3 py-2 text-sm">
            Mês atual
          </Link>
          <Link href={href(addMonths(month, 1))} className="rounded-lg border border-border bg-surface px-3 py-2 text-sm" aria-label="Próximo mês">
            →
          </Link>
          <Link href={`/financeiro/relatorio?mes=${month}`} className="rounded-lg border border-border bg-surface px-3 py-2 text-sm">
            Relatório
          </Link>
          <ManualChargeButton patients={options} today={today} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Recebido no mês" value={formatMoney(summary.receivedInMonth)} hint="Pela data do pagamento" />
        <Stat
          label="Faturado"
          value={formatMoney(summary.billed)}
          hint={`${summary.sessions} ${summary.sessions === 1 ? "lançamento" : "lançamentos"} no mês`}
        />
        <Stat label="A receber" value={formatMoney(summary.pending)} hint="Do faturado no mês" />
        <Link href={href(month, "atrasados")} className="contents">
          <Stat
            label="Em atraso"
            value={formatMoney(summary.overdue)}
            hint={summary.overdueCount ? `${summary.overdueCount} vencidos · ver` : "Nada vencido"}
            alert={summary.overdueCount > 0}
          />
        </Link>
      </div>

      <Card>
        <MonthlyChart data={series} selected={month} />
      </Card>

      <section className="flex flex-col gap-3">
        <nav className="flex gap-1 overflow-x-auto" aria-label="Filtrar lançamentos">
          {FILTERS.map((f) => (
            <Link
              key={f.key}
              href={href(month, f.key)}
              className={cn(
                "shrink-0 rounded-full px-3 py-1.5 text-sm",
                f.key === filter ? "bg-foreground text-background" : "bg-surface text-muted hover:text-foreground",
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

function Stat({ label, value, hint, alert }: { label: string; value: string; hint: string; alert?: boolean }) {
  return (
    <div className={cn("rounded-2xl border bg-surface p-4", alert ? "border-danger/40" : "border-border")}>
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-1 text-xl font-semibold tabular-nums">{value}</div>
      <div className={cn("mt-1 text-xs", alert ? "text-danger" : "text-muted")}>{hint}</div>
    </div>
  );
}
