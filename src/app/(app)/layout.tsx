import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/dal";
import { logout } from "../(auth)/actions";

const nav = [
  { href: "/painel", label: "Início" },
  { href: "/agenda", label: "Agenda" },
  { href: "/pacientes", label: "Pacientes" },
  { href: "/financeiro", label: "Financeiro" },
];

async function UserMenu() {
  const user = await requireUser();
  return (
    <form action={logout} className="flex items-center gap-3 text-sm">
      <span className="hidden text-muted sm:inline">{user.name}</span>
      <button className="rounded-lg px-3 py-1.5 hover:bg-background">Sair</button>
    </form>
  );
}

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="sticky top-0 z-10 print:hidden border-b border-border bg-surface/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
          <Link href="/painel" className="font-semibold text-primary">
            Prontuário
          </Link>
          <nav className="hidden gap-1 sm:flex">
            {nav.map((n) => (
              <Link key={n.href} href={n.href} className="rounded-lg px-3 py-1.5 text-sm hover:bg-background">
                {n.label}
              </Link>
            ))}
          </nav>
          <Suspense>
            <UserMenu />
          </Suspense>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-24 sm:pb-6 print:p-0">
        <Suspense fallback={<div className="h-40 animate-pulse rounded-2xl bg-surface" />}>{children}</Suspense>
      </main>
      {/* Navegação inferior no celular */}
      <nav className="fixed inset-x-0 bottom-0 grid grid-cols-4 border-t border-border bg-surface sm:hidden print:hidden">
        {nav.map((n) => (
          <Link key={n.href} href={n.href} className="py-3 text-center text-xs font-medium">
            {n.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
