import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// Simula o Transcribe: consome o áudio e devolve resultados parciais/finais
const sent: { chunks: number; bytes: number; params?: Record<string, unknown> } = { chunks: 0, bytes: 0 };
const mode = { fail: false };
vi.mock("@aws-sdk/client-transcribe-streaming", () => {
  class StartStreamTranscriptionCommand {
    constructor(public input: Record<string, unknown>) {}
  }
  class TranscribeStreamingClient {
    async send(cmd: StartStreamTranscriptionCommand) {
      sent.params = cmd.input;
      const it = (cmd.input.AudioStream as AsyncIterable<{ AudioEvent: { AudioChunk: Uint8Array } }>)[Symbol.asyncIterator]();
      // Como o serviço real: a resposta só chega depois do primeiro áudio
      const first = await it.next();
      if (mode.fail) throw new Error("AccessDeniedException");
      const audio = {
        async *[Symbol.asyncIterator]() {
          if (!first.done) yield first.value;
          for (let r = await it.next(); !r.done; r = await it.next()) yield r.value;
        },
      };
      async function* results() {
        let n = 0;
        for await (const ev of audio) {
          sent.chunks++;
          sent.bytes += ev.AudioEvent.AudioChunk.length;
          n++;
          yield { TranscriptEvent: { Transcript: { Results: [{ IsPartial: true, Alternatives: [{ Transcript: `parcial ${n}` }] }] } } };
          if (n === 2) yield { TranscriptEvent: { Transcript: { Results: [{ IsPartial: false, Alternatives: [{ Transcript: "Paciente relata melhora." }] }] } } };
        }
        yield { TranscriptEvent: { Transcript: { Results: [{ IsPartial: false, Alternatives: [{ Transcript: "Segue em acompanhamento." }] }] } } };
      }
      return { TranscriptResultStream: results() };
    }
  }
  return { StartStreamTranscriptionCommand, TranscribeStreamingClient };
});

describe("awsTranscribe", () => {
  it("envia PCM em pedaços pequenos e junta os trechos finais", async () => {
    const { awsTranscribe } = await import("./aws");
    const t = await awsTranscribe({ sampleRate: 16000, language: "pt-BR" });
    t.push(Buffer.alloc(20 * 1024)); // dividido em 3 eventos (8k, 8k, 4k)
    await new Promise((r) => setTimeout(r, 10));
    expect(t.snapshot().final).toBe("Paciente relata melhora.");
    const text = await t.finish();
    expect(text).toBe("Paciente relata melhora. Segue em acompanhamento.");
    expect(sent.chunks).toBe(3);
    expect(sent.bytes).toBe(20 * 1024);
    expect(sent.params).toMatchObject({ LanguageCode: "pt-BR", MediaEncoding: "pcm", MediaSampleRateHertz: 16000 });
  });

  it("cria o ditado sem esperar áudio (o serviço só responde depois do primeiro áudio)", async () => {
    const { awsTranscribe } = await import("./aws");
    const started = await Promise.race([
      awsTranscribe({ sampleRate: 16000, language: "pt-BR" }).then(() => "ok"),
      new Promise((r) => setTimeout(() => r("travou"), 200)),
    ]);
    expect(started).toBe("ok");
  });

  it("repassa a falha do serviço no próximo envio de áudio", async () => {
    mode.fail = true;
    const { awsTranscribe } = await import("./aws");
    const t = await awsTranscribe({ sampleRate: 16000, language: "pt-BR" });
    t.push(Buffer.alloc(1024));
    await new Promise((r) => setTimeout(r, 10));
    expect(() => t.snapshot()).toThrow("AccessDeniedException");
    await expect(t.finish()).rejects.toThrow("AccessDeniedException");
    mode.fail = false;
  });
});
