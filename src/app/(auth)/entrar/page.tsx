import Link from "next/link";
import { Alert, Card } from "@/components/ui";
import { LoginForm } from "./login-form";

export default async function LoginPage({ searchParams }: PageProps<"/entrar">) {
  const { motivo } = await searchParams;
  return (
    <Card className="flex flex-col gap-5">
      <h1 className="text-lg font-semibold">Entrar</h1>
      {motivo === "tentativas" && (
        <Alert>Muitas tentativas de verificação. Entre novamente.</Alert>
      )}
      <LoginForm />
      <p className="text-center text-sm text-muted">
        Recebeu um convite?{" "}
        <Link href="/cadastro" className="font-medium text-primary hover:underline">
          Criar conta
        </Link>
      </p>
    </Card>
  );
}
