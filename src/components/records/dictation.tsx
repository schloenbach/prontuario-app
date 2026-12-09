"use client";

import { useEffect, useRef, useState } from "react";
import { concatFloat32, downsample, floatTo16BitPcm } from "./pcm";

const TARGET_RATE = 16000;
const FLUSH_MS = 1000;
const MAX_SECONDS = 15 * 60;
const BARS = 16;

// Processador de áudio: copia as amostras do microfone para a thread principal
const WORKLET = `
class PcmCapture extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) this.port.postMessage(ch.slice(0));
    return true;
  }
}
registerProcessor("pcm-capture", PcmCapture);
`;

type Phase = "idle" | "starting" | "recording" | "finishing";

async function api(path: string, body?: BodyInit) {
  const res = await fetch(path, {
    method: "POST",
    body,
    headers: body ? { "Content-Type": "application/octet-stream" } : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Falha na transcrição");
  return data;
}

/**
 * Botão de ditado: grava, transcreve ao vivo e entrega o texto para revisão.
 * O áudio só existe na memória durante o ditado; nada é salvo.
 */
export function Dictation({ onText, disabled }: { onText: (text: string) => void; disabled?: boolean }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [seconds, setSeconds] = useState(0);
  const [live, setLive] = useState({ final: "", partial: "" });
  const [error, setError] = useState<string | null>(null);
  const [levels, setLevels] = useState<number[]>([]);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (phase === "recording") panel.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [phase]);
  const r = useRef<{
    levels: number[];
    meter?: ReturnType<typeof setInterval>;
    id?: string;
    stream?: MediaStream;
    ctx?: AudioContext;
    buffer: Float32Array[];
    queue: Promise<void>;
    timer?: ReturnType<typeof setInterval>;
    started: number;
    failed: boolean;
    live: { final: string; partial: string };
  }>({ levels: [], buffer: [], queue: Promise.resolve(), started: 0, failed: false, live: { final: "", partial: "" } });

  const teardown = () => {
    const s = r.current;
    if (s.timer) clearInterval(s.timer);
    if (s.meter) clearInterval(s.meter);
    s.meter = undefined;
    s.levels = [];
    setLevels([]);
    s.stream?.getTracks().forEach((t) => t.stop());
    s.ctx?.close().catch(() => {});
    s.stream = undefined;
    s.ctx = undefined;
    s.timer = undefined;
  };

  // Garante que o microfone é liberado ao sair da página
  useEffect(() => () => {
    const s = r.current;
    if (s.id) navigator.sendBeacon?.(`/api/transcricao/${s.id}?acao=cancelar`);
    teardown();
  }, []);

  const flush = () => {
    const s = r.current;
    if (!s.id || !s.ctx || !s.buffer.length) return;
    const samples = downsample(concatFloat32(s.buffer.splice(0)), s.ctx.sampleRate, TARGET_RATE);
    const body = floatTo16BitPcm(samples);
    const id = s.id;
    s.queue = s.queue.then(async () => {
      if (s.failed) return;
      try {
        const snap = await api(`/api/transcricao/${id}?acao=audio`, body);
        s.live = snap;
        setLive(snap);
      } catch (e) {
        s.failed = true;
        setError(e instanceof Error ? e.message : "Falha na transcrição");
      }
    });
  };

  async function start() {
    setError(null);
    setLive({ final: "", partial: "" });
    setPhase("starting");
    const s = r.current;
    s.failed = false;
    s.live = { final: "", partial: "" };
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
      s.stream = stream;
      const { id } = await api("/api/transcricao");
      s.id = id;
      const ctx = new AudioContext();
      s.ctx = ctx;
      const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
      await ctx.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      const source = ctx.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(ctx, "pcm-capture");
      node.port.onmessage = (e) => {
        const chunk = e.data as Float32Array;
        s.buffer.push(chunk);
        // Nível de volume só para a animação das barras
        let sum = 0;
        for (let i = 0; i < chunk.length; i++) sum += chunk[i] * chunk[i];
        s.levels.push(Math.sqrt(sum / chunk.length));
        if (s.levels.length > 64) s.levels.splice(0, s.levels.length - 64);
      };
      s.meter = setInterval(() => {
        const recent = s.levels.slice(-BARS * 3);
        const bars = Array.from({ length: BARS }, (_, i) => Math.max(...recent.slice(i * 3, i * 3 + 3), 0));
        setLevels(bars);
      }, 120);
      // Saída muda: necessária para o navegador processar o nó
      const mute = ctx.createGain();
      mute.gain.value = 0;
      source.connect(node).connect(mute).connect(ctx.destination);
      s.started = Date.now();
      setSeconds(0);
      s.timer = setInterval(() => {
        const sec = Math.floor((Date.now() - s.started) / 1000);
        setSeconds(sec);
        flush();
        if (sec >= MAX_SECONDS) void stop();
      }, FLUSH_MS);
      setPhase("recording");
    } catch (e) {
      teardown();
      if (s.id) void api(`/api/transcricao/${s.id}?acao=cancelar`).catch(() => {});
      s.id = undefined;
      setPhase("idle");
      const name = e instanceof DOMException ? e.name : "";
      setError(
        name === "NotAllowedError"
          ? "Permita o uso do microfone no navegador para ditar."
          : name === "NotFoundError"
            ? "Nenhum microfone encontrado."
            : e instanceof Error
              ? e.message
              : "Não foi possível iniciar o ditado",
      );
    }
  }

  async function stop() {
    const s = r.current;
    if (!s.id) return;
    setPhase("finishing");
    flush();
    teardown();
    const id = s.id;
    s.id = undefined;
    await s.queue;
    try {
      if (s.failed) throw new Error("A transcrição foi interrompida. O texto parcial foi mantido.");
      const { text } = await api(`/api/transcricao/${id}?acao=fim`);
      if (text) onText(text);
    } catch (e) {
      const partialText = [s.live.final, s.live.partial].join(" ").trim();
      if (partialText) onText(partialText);
      setError(e instanceof Error ? e.message : "Falha na transcrição");
    } finally {
      setPhase("idle");
      setLive({ final: "", partial: "" });
    }
  }

  async function cancel() {
    const s = r.current;
    teardown();
    if (s.id) await api(`/api/transcricao/${s.id}?acao=cancelar`).catch(() => {});
    s.id = undefined;
    s.buffer = [];
    setPhase("idle");
    setLive({ final: "", partial: "" });
  }

  const mmss = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

  const live_text = (
    <>
      {live.final}
      {live.partial && <span className="text-white/60"> {live.partial}</span>}
    </>
  );

  return (
    <div className="flex flex-col gap-2">
      {phase === "idle" || phase === "starting" ? (
        <button
          type="button"
          onClick={start}
          disabled={disabled || phase === "starting"}
          className="inline-flex h-14 items-center justify-center gap-2.5 rounded-2xl bg-night px-4 text-base font-semibold text-white hover:bg-[#1E2140] disabled:opacity-60"
        >
          <span className="size-2.5 rounded-full bg-signal" />
          {phase === "starting" ? "Preparando o microfone…" : "Ditar evolução"}
        </button>
      ) : (
        <div ref={panel} className="flex flex-col items-center gap-4 rounded-3xl bg-night px-5 py-7 text-white">
          <div className="font-mono text-[13px] font-medium uppercase tracking-[0.08em] text-signal">
            {phase === "recording" ? "● Gravando" : "Finalizando…"}
          </div>
          <div className="font-mono text-5xl font-bold tabular-nums tracking-tight">{mmss}</div>
          <div aria-hidden className="flex h-14 items-center gap-1">
            {Array.from({ length: BARS }, (_, i) => {
              const v = levels[i] ?? 0;
              const h = Math.round(8 + Math.min(1, v * 6) * 48);
              return (
                <span
                  key={i}
                  className="w-[5px] rounded-[3px] transition-[height] duration-100"
                  style={{ height: h, background: v > 0.01 ? "#8A80F7" : "#3A3D55" }}
                />
              );
            })}
          </div>
          {(live.final || live.partial) && (
            <p className="max-h-40 w-full overflow-y-auto text-left text-[15px] leading-relaxed text-white/90">{live_text}</p>
          )}
          {phase === "recording" && (
            <div className="flex items-center gap-7">
              <button
                type="button"
                onClick={cancel}
                aria-label="Descartar ditado"
                className="flex size-[52px] items-center justify-center rounded-full border border-[#585B70] text-white hover:bg-white/10"
              >
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M3 3l10 10M13 3L3 13" />
                </svg>
              </button>
              <button
                type="button"
                onClick={stop}
                aria-label="Parar e usar o texto"
                className="flex size-[76px] items-center justify-center rounded-full bg-signal hover:brightness-105"
              >
                <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="5" y="5" width="14" height="14" rx="3" fill="#12142A" />
                </svg>
              </button>
              <span className="w-[52px]" />
            </div>
          )}
          {phase === "recording" && <p className="text-[13px] text-[#C9CBE0]">Parar insere o texto para você revisar. O áudio não é guardado.</p>}
        </div>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  );
}
