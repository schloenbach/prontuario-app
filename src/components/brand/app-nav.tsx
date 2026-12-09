"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { cn } from "@/components/ui";

const icons = {
  inicio: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  agenda: (
    <>
      <rect x="4" y="5" width="16" height="15" rx="3" />
      <path d="M4 10h16M9 3v4M15 3v4" />
    </>
  ),
  pacientes: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20c1.5-4 4.5-6 8-6s6.5 2 8 6" />
    </>
  ),
  financeiro: <path d="M4 19V9M10 19V5M16 19v-7M21 19H3" />,
};

const nav = [
  { href: "/painel", label: "Hoje", icon: icons.inicio },
  { href: "/agenda", label: "Agenda", icon: icons.agenda },
  { href: "/pacientes", label: "Pacientes", icon: icons.pacientes },
  { href: "/financeiro", label: "Financeiro", icon: icons.financeiro },
];

type IsActive = (href: string) => boolean;
const none: IsActive = () => false;

/** O caminho atual é dinâmico: a navegação aparece já pronta e o destaque entra em seguida. */
function WithActive({ render }: { render: (isActive: IsActive) => React.ReactNode }) {
  const path = usePathname();
  return render((href) => path === href || path.startsWith(href + "/"));
}

export function TopNav() {
  return (
    <Suspense fallback={<TopNavView isActive={none} />}>
      <WithActive render={(isActive) => <TopNavView isActive={isActive} />} />
    </Suspense>
  );
}

export function BottomNav() {
  return (
    <Suspense fallback={<BottomNavView isActive={none} />}>
      <WithActive render={(isActive) => <BottomNavView isActive={isActive} />} />
    </Suspense>
  );
}

function TopNavView({ isActive }: { isActive: IsActive }) {
  return (
    <nav className="hidden gap-1 sm:flex">
      {nav.map((n) => (
        <Link
          key={n.href}
          href={n.href}
          aria-current={isActive(n.href) ? "page" : undefined}
          className={cn(
            "rounded-lg px-3 py-1.5 text-sm font-medium",
            isActive(n.href) ? "bg-lavender text-primary-strong" : "text-muted hover:bg-background hover:text-foreground",
          )}
        >
          {n.label}
        </Link>
      ))}
    </nav>
  );
}

function BottomNavView({ isActive }: { isActive: IsActive }) {
  return (
    <nav className="fixed inset-x-0 bottom-0 grid grid-cols-4 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] sm:hidden print:hidden">
      {nav.map((n) => (
        <Link
          key={n.href}
          href={n.href}
          aria-current={isActive(n.href) ? "page" : undefined}
          className={cn(
            "flex flex-col items-center gap-1 py-2.5 text-xs font-semibold",
            isActive(n.href) ? "text-primary" : "text-muted",
          )}
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            {n.icon}
          </svg>
          {n.label}
        </Link>
      ))}
    </nav>
  );
}
