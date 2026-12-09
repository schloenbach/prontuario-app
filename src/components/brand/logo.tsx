import { cn } from "@/components/ui";

/** Ícone "escuta": ondas de frequência; a barra menta marca o agora. Só uma barra menta, sem gradiente. */
export function LogoIcon({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className={className}>
      <rect width="64" height="64" rx="18" fill="#4B3FE0" />
      <rect x="14" y="27" width="6" height="10" rx="3" fill="#FFFFFF" />
      <rect x="24" y="18" width="6" height="28" rx="3" fill="#FFFFFF" />
      <rect x="34" y="22" width="6" height="20" rx="3" fill="#2FD3A0" />
      <rect x="44" y="28" width="6" height="8" rx="3" fill="#FFFFFF" />
    </svg>
  );
}

/** Ícone + nome. O espaço livre ao redor deve ser de meia altura do ícone. */
export function Logo({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoIcon size={size} />
      <span
        className="font-display font-bold leading-none tracking-[-0.04em] text-foreground"
        style={{ fontSize: Math.round(size * 0.68) }}
      >
        escuta
      </span>
    </span>
  );
}
