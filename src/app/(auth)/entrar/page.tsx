import Link from "next/link";
import { GoogleButton } from "@/components/auth/google-button";
import { Alert, Card } from "@/components/ui";
import { LoginForm } from "./login-form";

export default async function LoginPage({ searchParams }: PageProps<"/entrar">) {
  const { motivo } = await searchParams;
  return (
    <Card className="flex flex-col gap-5">
      <h1 className="text-3xl font-bold leading-tight">Entrar</h1>
      {motivo === "tentativas" && (
        <Alert>Muitas tentativas de verificação. Entre novamente.</Alert>
      )}
      {motivo === "google" && <Alert>Não foi possível entrar com o Google. Tente novamente.</Alert>}
      {motivo === "bloqueado" && <Alert>Muitas tentativas. Tente novamente em alguns minutos.</Alert>}
      <GoogleButton />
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
