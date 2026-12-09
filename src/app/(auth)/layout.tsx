import { Suspense } from "react";
import { Logo } from "@/components/brand/logo";
import { Icon } from "@/components/ui";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="theme-night flex flex-1 justify-center px-6 pt-16 pb-8 sm:items-center sm:pt-10">
      <div className="flex w-full max-w-sm flex-col gap-8">
        <Logo size={44} />
        <Suspense fallback={<div className="h-64" />}>{children}</Suspense>
        <p className="mt-auto flex items-center justify-center gap-2 pt-4 text-center text-[13px] text-muted">
          <Icon name="lock" size={14} />
          Prontuários criptografados · LGPD
        </p>
      </div>
    </main>
  );
}
