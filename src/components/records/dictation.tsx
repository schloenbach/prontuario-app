"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/components/ui";
import { concatFloat32, downsample, floatTo16BitPcm } from "./pcm";

const TARGET_RATE = 16000;
const FLUSH_MS = 1000;
const MAX_SECONDS = 15 * 60;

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
  const r = useRef<{
    id?: string;
    stream?: MediaStream;
    ctx?: AudioContext;
    buffer: Float32Array[];
    queue: Promise<void>;
    timer?: ReturnType<typeof setInterval>;
    started: number;
    failed: boolean;
    live: { final: string; partial: string };
  }>({ buffer: [], queue: Promise.resolve(), started: 0, failed: false, live: { final: "", partial: "" } });

  const teardown = () => {
    const s = r.current;
    if (s.timer) clearInterval(s.timer);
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
      node.port.onmessage = (e) => s.buffer.push(e.data as Float32Array);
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

  return (
    <div className="flex flex-col gap-2">
      {phase === "idle" || phase === "starting" ? (
        <button
          type="button"
          onClick={start}
          disabled={disabled || phase === "starting"}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-medium hover:bg-background disabled:opacity-60"
        >
          <MicIcon />
          {phase === "starting" ? "Preparando…" : "Ditar"}
        </button>
      ) : (
        <div className="flex flex-col gap-2 rounded-lg border border-danger/30 bg-danger/5 p-3">
          <div className="flex items-center gap-3">
            <span className={cn("size-2.5 rounded-full bg-danger", phase === "recording" && "animate-pulse")} />
            <span className="font-mono text-sm tabular-nums">{mmss}</span>
            <span className="text-sm text-muted">{phase === "recording" ? "Gravando — fale normalmente" : "Finalizando transcrição…"}</span>
          </div>
          <p className="min-h-10 text-sm">
            {live.final}
            {live.partial && <span className="text-muted"> {live.partial}</span>}
          </p>
          {phase === "recording" && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={stop}
                className="h-10 flex-1 rounded-lg bg-danger px-4 text-sm font-medium text-white"
              >
                Parar e usar o texto
              </button>
              <button type="button" onClick={cancel} className="h-10 rounded-lg px-3 text-sm text-muted hover:bg-surface">
                Descartar
              </button>
            </div>
          )}
        </div>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  );
}

function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" strokeLinecap="round" />
    </svg>
  );
}
