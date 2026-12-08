"use client";

import { useEffect, useRef, useState } from "react";
import { formatMoney } from "@/lib/format";

type Point = { month: string; label: string; paid: number; pending: number };

/*
 * Colunas empilhadas por mês: Recebido (base) + A receber (topo).
 * Cores: slots 1 e 2 da paleta categórica validada (azul / laranja).
 * O laranja fica abaixo de 3:1 no fundo claro → tabela de dados sempre disponível.
 */
const SERIES = [
  { key: "paid", label: "Recebido", color: "#257de0" },
  { key: "pending", label: "A receber", color: "#f47230" },
] as const;

const H = 180; // altura da área de plotagem
const PAD_TOP = 8;
const BAR_MAX = 24;
const GAP = 2;
const RADIUS = 4;

function niceMax(v: number) {
  if (v <= 0) return 100_00;
  const exp = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / exp;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return step * exp;
}

const compact = (cents: number) =>
  `R$ ${new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 }).format(cents / 100)}`;

/** Retângulo com cantos arredondados só em cima (ponta do dado), reto na base. */
function topRoundedRect(x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, h, w / 2);
  return `M${x},${y + h} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h} Z`;
}

export function MonthlyChart({ data, selected }: { data: Point[]; selected: string }) {
  const [hover, setHover] = useState<number | null>(null);
  // Mede a largura real para manter o texto em tamanho legível (sem escalar o SVG)
  const boxRef = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(600);
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const max = niceMax(Math.max(...data.map((d) => d.paid + d.pending)));
  const ticks = [0, max / 2, max];
  const LEFT = 60;
  const slot = (W - LEFT) / data.length;
  const barW = Math.min(BAR_MAX, slot * 0.5);
  const y = (v: number) => PAD_TOP + H - (v / max) * H;

  const active = hover;

  return (
    <figure className="flex flex-col gap-3">
      <figcaption className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">Faturamento por mês da sessão</span>
        <span className="flex gap-4 text-xs text-muted">
          {SERIES.map((s) => (
            <span key={s.key} className="flex items-center gap-1.5">
              <span className="inline-block size-2.5 rounded-sm" style={{ background: s.color }} />
              {s.label}
            </span>
          ))}
        </span>
      </figcaption>

      <div ref={boxRef} className="relative">
        <svg width={W} height={PAD_TOP + H + 24} viewBox={`0 0 ${W} ${PAD_TOP + H + 24}`} className="block" role="img" aria-label="Gráfico de faturamento mensal; os valores estão na tabela abaixo">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={LEFT} x2={W} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeWidth={1} />
              <text x={LEFT - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--muted)">
                {compact(t)}
              </text>
            </g>
          ))}
          {data.map((d, i) => {
            const cx = LEFT + slot * i + slot / 2;
            const x = cx - barW / 2;
            const paidH = (d.paid / max) * H;
            const pendH = (d.pending / max) * H;
            const base = PAD_TOP + H;
            // Segmento de baixo fica reto se houver segmento acima; o topo da pilha é arredondado
            const paidTop = d.pending > 0;
            return (
              <g key={d.month} opacity={active == null || active === i ? 1 : 0.55}>
                {paidH > 0 &&
                  (paidTop ? (
                    <rect x={x} y={base - paidH} width={barW} height={paidH} fill={SERIES[0].color} />
                  ) : (
                    <path d={topRoundedRect(x, base - paidH, barW, paidH, RADIUS)} fill={SERIES[0].color} />
                  ))}
                {pendH > 0 && (
                  <path
                    d={topRoundedRect(x, base - paidH - pendH - (paidH > 0 ? GAP : 0), barW, pendH, RADIUS)}
                    fill={SERIES[1].color}
                  />
                )}
                <text
                  x={cx}
                  y={base + 16}
                  textAnchor="middle"
                  fontSize={11}
                  fill={d.month === selected ? "var(--foreground)" : "var(--muted)"}
                  fontWeight={d.month === selected ? 600 : 400}
                >
                  {d.label}
                </text>
                {/* Área de toque maior que a barra */}
                <rect
                  x={LEFT + slot * i}
                  y={PAD_TOP}
                  width={slot}
                  height={H + 24}
                  fill="transparent"
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                  onTouchStart={() => setHover(i)}
                />
              </g>
            );
          })}
        </svg>

        {hover != null && (
          <div
            className="pointer-events-none absolute top-0 z-10 rounded-lg border border-border bg-surface px-3 py-2 text-xs shadow-sm"
            style={{
              left: `${((LEFT + slot * hover + slot / 2) / W) * 100}%`,
              transform: `translateX(${hover > data.length / 2 ? "-100%" : "0"})`,
            }}
          >
            <div className="mb-1 font-medium">{data[hover].label}</div>
            {SERIES.map((s) => (
              <div key={s.key} className="flex items-center gap-2">
                <span className="inline-block size-2 rounded-sm" style={{ background: s.color }} />
                <span className="text-muted">{s.label}</span>
                <span className="ml-auto pl-3 tabular-nums">{formatMoney(data[hover][s.key])}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <details className="text-sm">
        <summary className="cursor-pointer text-muted">Ver tabela</summary>
        <table className="mt-2 w-full text-left tabular-nums">
          <thead className="text-xs text-muted">
            <tr>
              <th className="py-1 font-normal">Mês</th>
              <th className="py-1 text-right font-normal">Recebido</th>
              <th className="py-1 text-right font-normal">A receber</th>
              <th className="py-1 text-right font-normal">Total</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.month} className="border-t border-border">
                <td className="py-1">{d.label}</td>
                <td className="py-1 text-right">{formatMoney(d.paid)}</td>
                <td className="py-1 text-right">{formatMoney(d.pending)}</td>
                <td className="py-1 text-right">{formatMoney(d.paid + d.pending)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
