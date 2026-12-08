import "server-only";
import { randomUUID } from "node:crypto";
import type { LiveTranscription, TranscriptionProvider } from "./types";

export const SAMPLE_RATE = 16_000;
/** Limite por ditado (o profissional pode fazer vários ditados por evolução). */
export const MAX_SECONDS = 15 * 60;
const IDLE_TIMEOUT_MS = 45_000;
const MAX_PER_USER = 2;

async function provider(): Promise<TranscriptionProvider | null> {
  switch (process.env.TRANSCRIBE_PROVIDER) {
    case "aws":
      return (await import("./aws")).awsTranscribe;
    case "dev":
      return (await import("./dev")).devTranscribe;
    default:
      return null;
  }
}

type Live = { id: string; userId: string; t: LiveTranscription; bytes: number; lastSeen: number };

// Estado em memória do processo (uma instância de servidor no piloto).
const g = globalThis as unknown as { __transcriptions?: Map<string, Live> };
const sessions = (g.__transcriptions ??= new Map());

function sweep() {
  const now = Date.now();
  for (const [id, s] of sessions) {
    if (now - s.lastSeen > IDLE_TIMEOUT_MS) {
      s.t.abort();
      sessions.delete(id);
    }
  }
}

export async function transcriptionAvailable() {
  return (await provider()) != null;
}

export class TranscriptionError extends Error {}

export async function startTranscription(userId: string) {
  sweep();
  const p = await provider();
  if (!p) throw new TranscriptionError("Transcrição não configurada");
  const mine = [...sessions.values()].filter((s) => s.userId === userId);
  if (mine.length >= MAX_PER_USER) {
    // Encerra o ditado mais antigo (ex.: aba esquecida aberta)
    mine[0].t.abort();
    sessions.delete(mine[0].id);
  }
  const t = await p({ sampleRate: SAMPLE_RATE, language: "pt-BR" });
  const id = randomUUID();
  sessions.set(id, { id, userId, t, bytes: 0, lastSeen: Date.now() });
  return id;
}

function get(userId: string, id: string) {
  const s = sessions.get(id);
  if (!s || s.userId !== userId) throw new TranscriptionError("Ditado não encontrado ou expirado");
  s.lastSeen = Date.now();
  return s;
}

export function pushAudio(userId: string, id: string, chunk: Buffer) {
  const s = get(userId, id);
  if (chunk.length % 2 !== 0) throw new TranscriptionError("Áudio inválido");
  s.bytes += chunk.length;
  if (s.bytes > MAX_SECONDS * SAMPLE_RATE * 2) throw new TranscriptionError("Limite de 15 minutos por ditado");
  s.t.push(chunk);
  return s.t.snapshot();
}

export async function finishTranscription(userId: string, id: string) {
  const s = get(userId, id);
  sessions.delete(id);
  const text = await s.t.finish();
  return { text, seconds: Math.round(s.bytes / (SAMPLE_RATE * 2)) };
}

export function cancelTranscription(userId: string, id: string) {
  const s = sessions.get(id);
  if (s && s.userId === userId) {
    s.t.abort();
    sessions.delete(id);
  }
}
