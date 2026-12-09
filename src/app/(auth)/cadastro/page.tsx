import Link from "next/link";
import { GoogleButton } from "@/components/auth/google-button";
import { Card } from "@/components/ui";
import { SignupForm } from "./signup-form";

export default function SignupPage() {
  return (
    <Card className="flex flex-col gap-5">
      <div>
        <h1 className="text-3xl font-bold leading-tight">Criar conta</h1>
        <p className="mt-1 text-sm text-muted">Acesso por convite durante o piloto.</p>
      </div>
      <GoogleButton label="Criar conta com Google" />
      <SignupForm />
      <p className="text-center text-sm text-muted">
        Já tem conta?{" "}
        <Link href="/entrar" className="font-medium text-primary hover:underline">
          Entrar
        </Link>
      </p>
    </Card>
  );
}
