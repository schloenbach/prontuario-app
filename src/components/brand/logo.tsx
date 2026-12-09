import { cn } from "@/components/ui";

/** Marca Escuta: círculo de tinta, arco de escuta e o ponto laranja do "agora". */
export function LogoIcon({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className={className}>
      <circle cx="32" cy="32" r="30" fill="#161616" />
      <circle cx="32" cy="32" r="9" fill="#E8472B" />
      <path d="M18 32a14 14 0 0 1 28 0" fill="none" stroke="#F3F0E8" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoIcon size={size} />
      <span className="font-bold leading-none tracking-[-0.03em] text-foreground" style={{ fontSize: Math.round(size * 0.64) }}>
        Escuta
      </span>
    </span>
  );
}
