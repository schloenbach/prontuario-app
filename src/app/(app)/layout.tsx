import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/dal";
import { logout } from "../(auth)/actions";
import { Logo } from "@/components/brand/logo";
import { BottomNav, TopNav } from "@/components/brand/app-nav";

async function UserMenu() {
  const user = await requireUser();
  return (
    <form action={logout} className="flex items-center gap-3 text-sm">
      <span className="hidden text-muted sm:inline">{user.name}</span>
      <button className="rounded-lg px-3 py-1.5 text-muted hover:bg-background hover:text-foreground">Sair</button>
    </form>
  );
}

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="sticky top-0 z-10 print:hidden border-b border-border bg-surface/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
          <Link href="/painel" aria-label="escuta: início">
            <Logo size={30} />
          </Link>
          <TopNav />
          <Suspense>
            <UserMenu />
          </Suspense>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-24 sm:pb-6 print:p-0">
        <Suspense fallback={<div className="h-40 animate-pulse rounded-2xl bg-surface" />}>{children}</Suspense>
      </main>
      {/* Navegação inferior no celular */}
      <BottomNav />
    </div>
  );
}
