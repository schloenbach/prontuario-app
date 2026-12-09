import type { ComponentProps, ReactNode } from "react";

export function cn(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

export function Button({
  variant = "primary",
  className,
  ...props
}: ComponentProps<"button"> & { variant?: "primary" | "secondary" | "ghost" | "danger" }) {
  return (
    <button
      className={cn(
        "inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
        "disabled:cursor-not-allowed disabled:opacity-60",
        variant === "primary" && "bg-primary text-primary-foreground hover:bg-primary-strong",
        variant === "secondary" && "border border-border bg-surface hover:bg-background",
        variant === "ghost" && "hover:bg-background",
        variant === "danger" && "bg-danger text-white hover:brightness-110",
        className,
      )}
      {...props}
    />
  );
}

export function Field({
  label,
  error,
  hint,
  children,
}: {
  label: string;
  error?: string[] | string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  const msg = Array.isArray(error) ? error[0] : error;
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="font-medium">{label}</span>
      {children}
      {hint && !msg && <span className="text-xs text-muted">{hint}</span>}
      {msg && <span className="text-xs text-danger">{msg}</span>}
    </label>
  );
}

export function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      className={cn(
        "h-11 rounded-xl border border-border bg-surface px-3 text-base sm:text-sm",
        "focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20",
        className,
      )}
      {...props}
    />
  );
}

export function Card({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("card rounded-2xl bg-surface p-6", className)} {...props} />;
}

export function Alert({ tone = "danger", children }: { tone?: "danger" | "success" | "info"; children: ReactNode }) {
  return (
    <div
      role="alert"
      className={cn(
        "rounded-lg border px-3 py-2 text-sm",
        tone === "danger" && "border-transparent bg-danger-soft text-danger",
        tone === "success" && "border-transparent bg-success-soft text-success",
        tone === "info" && "border-border bg-background text-foreground",
      )}
    >
      {children}
    </div>
  );
}

/** Rótulo de seção: caixa-alta pequena, como "ANTES" / "DEPOIS" no design. */
export function SectionLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <h2 className={cn("font-sans text-[13px] font-bold uppercase tracking-[0.06em] text-muted", className)}>{children}</h2>;
}

type Tone = "success" | "warning" | "danger" | "brand" | "neutral";
const PILL: Record<Tone, string> = {
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
  brand: "bg-lavender text-primary-strong",
  neutral: "bg-background text-muted",
};

/** Selo de status: sempre com texto, nunca só cor. */
export function Pill({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold", PILL[tone], className)}>
      {children}
    </span>
  );
}

/** Botão quadrado de 44px (voltar, setas, +). */
export const iconButtonClass = (variant: "surface" | "primary" = "surface") =>
  cn(
    "inline-flex size-11 shrink-0 items-center justify-center rounded-[14px] transition",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
    variant === "primary" ? "bg-primary text-white hover:bg-primary-strong" : "border border-border bg-surface text-foreground hover:bg-background",
  );

const ICONS = {
  back: <path d="M12 4l-6 6 6 6" />,
  next: <path d="M8 4l6 6-6 6" />,
  plus: <path d="M10 4v12M4 10h12" />,
  edit: <path d="M4 16v-3l8.5-8.5a2.1 2.1 0 0 1 3 3L7 16H4z" />,
  lock: (
    <>
      <rect x="4" y="9" width="12" height="8" rx="2" />
      <path d="M7 9V7a3 3 0 0 1 6 0v2" />
    </>
  ),
};

export function Icon({ name, size = 20, className }: { name: keyof typeof ICONS; size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {ICONS[name]}
    </svg>
  );
}

/** Iniciais do paciente (máx. 2 letras). */
export function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

export function Avatar({ name, size = 56 }: { name: string; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center bg-night font-display font-bold text-signal"
      style={{ width: size, height: size, borderRadius: size * 0.32, fontSize: size * 0.36 }}
    >
      {initials(name)}
    </span>
  );
}
