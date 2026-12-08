import { Suspense } from "react";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="text-xl font-semibold tracking-tight text-primary">Prontuário</div>
          <p className="mt-1 text-sm text-muted">Seus registros clínicos, protegidos.</p>
        </div>
        <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-surface" />}>{children}</Suspense>
        <p className="mt-6 text-center text-xs text-muted">
          Dados criptografados · Verificação em duas etapas · Em conformidade com a LGPD
        </p>
      </div>
    </main>
  );
}
