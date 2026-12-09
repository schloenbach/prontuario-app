import Link from "next/link";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/dal";
import { monthLabel, monthSummary, receiptsReport } from "@/lib/data/finance";
import { formatCpf, formatDate, formatMoney } from "@/lib/format";
import { todayIn } from "@/lib/schedule";
import { PrintButton } from "./print-button";

export default async function ReportPage({ searchParams }: PageProps<"/financeiro/relatorio">) {
  const user = await requireUser();
  const { mes } = await searchParams;
  const today = todayIn(user.timezone);
  const month = typeof mes === "string" && /^\d{4}-\d{2}$/.test(mes) ? mes : today.slice(0, 7);
  const [rows, summary] = await Promise.all([receiptsReport(user.id, month), monthSummary(user.id, month, today)]);
  await audit("finance.report", { userId: user.id, meta: { month, format: "view" } });

  const total = rows.reduce((s, r) => s + r.amountCents, 0);
  const missingReceipt = rows.filter((r) => !r.receiptIssued).length;

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 print:max-w-none">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/financeiro?mes=${month}`} className="text-sm text-muted hover:text-foreground">
          ← Financeiro
        </Link>
        <div className="flex gap-2">
          <a href={`/financeiro/relatorio/csv?mes=${month}`} className="rounded-lg border border-border bg-surface px-3 py-2 text-sm">
            Baixar planilha (CSV)
          </a>
          <PrintButton />
        </div>
      </div>

      <header>
        <h1 className="text-[28px] font-bold leading-tight">Relatório de recebimentos</h1>
        <p className="text-sm text-muted">{monthLabel(month, true)}</p>
        <p className="mt-1 text-sm">
          {user.name}
          {user.crp && ` · CRP ${user.crp}`}
        </p>
      </header>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Box label="Recebido no mês" value={formatMoney(total)} />
        <Box label="Faturado (sessões do mês)" value={formatMoney(summary.billed)} />
        <Box label="A receber (do mês)" value={formatMoney(summary.pending)} />
        <Box label="Recibos pendentes" value={String(missingReceipt)} />
      </div>

      <p className="text-sm text-muted">
        Recebimentos pela data do pagamento, base para o carnê-leão e para a emissão de recibos no Receita Saúde.
      </p>

      <div className="overflow-x-auto rounded-2xl border border-border bg-surface print:border-0">
        <table className="w-full text-left text-sm tabular-nums">
          <thead className="text-xs text-muted">
            <tr className="border-b border-border">
              <th className="px-3 py-2 font-normal">Pagamento</th>
              <th className="px-3 py-2 font-normal">Paciente</th>
              <th className="px-3 py-2 font-normal">CPF</th>
              <th className="px-3 py-2 font-normal">Referente a</th>
              <th className="px-3 py-2 font-normal">Forma</th>
              <th className="px-3 py-2 text-right font-normal">Valor</th>
              <th className="px-3 py-2 font-normal">Recibo</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-border last:border-0">
                <td className="px-3 py-2">{formatDate(r.paidAt)}</td>
                <td className="px-3 py-2">{r.patientName}</td>
                <td className="whitespace-nowrap px-3 py-2">{r.document ? formatCpf(r.document) : "—"}</td>
                <td className="px-3 py-2">
                  {r.description} {formatDate(r.serviceDate)}
                </td>
                <td className="px-3 py-2">{r.paymentMethod ?? "—"}</td>
                <td className="px-3 py-2 text-right">{formatMoney(r.amountCents)}</td>
                <td className="px-3 py-2">{r.receiptIssued ? "Emitido" : "Pendente"}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-muted">
                  Nenhum recebimento neste mês.
                </td>
              </tr>
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr className="border-t border-border font-medium">
                <td colSpan={5} className="px-3 py-2">
                  Total
                </td>
                <td className="px-3 py-2 text-right">{formatMoney(total)}</td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <p className="hidden text-xs text-muted print:block">
        Documento com dados pessoais (LGPD). Gerado em {formatDate(today)}. Guarde em local seguro.
      </p>
    </div>
  );
}

function Box({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-4">
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-1 text-lg font-semibold tabular-nums">{value}</div>
    </div>
  );
}
