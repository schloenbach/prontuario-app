import { Card } from "@/components/ui";
import { requireUser } from "@/lib/auth/dal";

export default async function DashboardPage() {
  const user = await requireUser();
  const firstName = user.name.split(" ")[0];
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Olá, {firstName}</h1>
      <Card>
        <p className="text-sm text-muted">Sessões de hoje, pendências e resumo financeiro aparecerão aqui.</p>
      </Card>
    </div>
  );
}
