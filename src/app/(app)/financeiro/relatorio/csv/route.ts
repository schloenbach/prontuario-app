import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth/dal";
import { receiptsReport } from "@/lib/data/finance";
import { formatCpf } from "@/lib/format";
import { todayIn } from "@/lib/schedule";

/** CSV dos recebimentos do mês (separador ";" e vírgula decimal, para abrir direto no Excel em pt-BR). */
export async function GET(request: Request) {
  const user = await requireUser();
  const mes = new URL(request.url).searchParams.get("mes");
  const month = mes && /^\d{4}-\d{2}$/.test(mes) ? mes : todayIn(user.timezone).slice(0, 7);
  const rows = await receiptsReport(user.id, month);
  await audit("finance.report", { userId: user.id, meta: { month, format: "csv" } });

  const esc = (v: string) => {
    // Neutraliza fórmulas (CSV injection) e aspas
    const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const header = ["Data do pagamento", "Paciente", "CPF", "Descrição", "Data da sessão", "Forma", "Valor", "Recibo emitido"];
  const lines = rows.map((r) =>
    [
      r.paidAt ?? "",
      r.patientName,
      r.document ? formatCpf(r.document) : "",
      r.description,
      r.serviceDate,
      r.paymentMethod ?? "",
      (r.amountCents / 100).toFixed(2).replace(".", ","),
      r.receiptIssued ? "Sim" : "Não",
    ]
      .map(esc)
      .join(";"),
  );
  const body = "﻿" + [header.map(esc).join(";"), ...lines].join("\r\n");

  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="recebimentos-${month}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
