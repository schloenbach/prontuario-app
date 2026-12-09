import Link from "next/link";
import { Alert, Card } from "@/components/ui";
import { readPendingGoogleSignup } from "../../actions";
import { GoogleSignupForm } from "./google-signup-form";

export default async function GoogleSignupPage() {
  const identity = await readPendingGoogleSignup();
  if (!identity) {
    return (
      <Card className="flex flex-col gap-4">
        <Alert>O tempo para concluir o cadastro acabou.</Alert>
        <Link href="/entrar" className="text-center text-sm font-medium text-primary hover:underline">
          Voltar e entrar com o Google
        </Link>
      </Card>
    );
  }
  return (
    <Card className="flex flex-col gap-5">
      <div>
        <h1 className="text-3xl font-bold leading-tight">Concluir cadastro</h1>
        <p className="mt-1 text-sm text-muted">
          Conta Google: <span className="font-medium text-foreground">{identity.email}</span>
        </p>
      </div>
      <GoogleSignupForm defaultName={identity.name} />
    </Card>
  );
}
