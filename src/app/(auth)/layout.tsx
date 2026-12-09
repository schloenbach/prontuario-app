import { Suspense } from "react";
import { Logo } from "@/components/brand/logo";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          <Logo size={44} />
          <p className="text-sm text-muted">Agenda, prontuário e financeiro do consultório.</p>
        </div>
        <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-surface" />}>{children}</Suspense>
        <p className="mt-6 text-center text-xs text-muted">
          Dados criptografados · Acesso protegido · Em conformidade com a LGPD
        </p>
      </div>
    </main>
  );
}
