import "server-only";
import {
  StartStreamTranscriptionCommand,
  TranscribeStreamingClient,
  type AudioStream,
  type LanguageCode,
} from "@aws-sdk/client-transcribe-streaming";
import { AsyncQueue, joinText, type TranscriptionProvider } from "./types";

/*
 * Amazon Transcribe (streaming). O áudio vai direto da memória do servidor
 * para o serviço, sem ser gravado em disco nem no S3. Credenciais: papel IAM
 * da instância (cadeia padrão do SDK). Região: TRANSCRIBE_REGION (ex.: sa-east-1).
 *
 * Importante (LGPD): ativar na conta AWS a política de "AI services opt-out"
 * para que o conteúdo não seja usado pela AWS para melhorar o serviço.
 */
let client: TranscribeStreamingClient | null = null;

const MAX_CHUNK = 8 * 1024; // pedaços pequenos (~250 ms a 16 kHz)

export const awsTranscribe: TranscriptionProvider = async ({ sampleRate, language }) => {
  client ??= new TranscribeStreamingClient({ region: process.env.TRANSCRIBE_REGION || "sa-east-1" });
  const queue = new AsyncQueue<Buffer>();
  const finals: string[] = [];
  let partial = "";
  const abort = new AbortController();

  async function* audio(): AsyncIterable<AudioStream> {
    for await (const chunk of queue) {
      for (let i = 0; i < chunk.length; i += MAX_CHUNK) {
        yield { AudioEvent: { AudioChunk: chunk.subarray(i, i + MAX_CHUNK) } };
      }
    }
  }

  // Não esperar a resposta aqui: o Transcribe só responde depois de receber áudio, e o áudio
  // só chega depois que o ditado é criado. Esperar causaria um impasse (timeout de 15 s).
  let failure: Error | null = null;
  const done = (async () => {
    const response = await client!.send(
      new StartStreamTranscriptionCommand({
        LanguageCode: language as LanguageCode,
        MediaEncoding: "pcm",
        MediaSampleRateHertz: sampleRate,
        AudioStream: audio(),
      }),
      { abortSignal: abort.signal },
    );
    for await (const event of response.TranscriptResultStream ?? []) {
      for (const result of event.TranscriptEvent?.Transcript?.Results ?? []) {
        const text = result.Alternatives?.[0]?.Transcript ?? "";
        if (result.IsPartial) partial = text;
        else {
          finals.push(text);
          partial = "";
        }
      }
    }
  })().catch((e: unknown) => {
    if (abort.signal.aborted) return;
    failure = e instanceof Error ? e : new Error(String(e));
    queue.end();
  });

  const check = () => {
    if (failure) throw failure;
  };

  return {
    push: (chunk) => {
      check();
      queue.push(chunk);
    },
    snapshot: () => {
      check();
      return { final: joinText(finals), partial };
    },
    async finish() {
      queue.end();
      await done;
      check();
      return joinText([...finals, partial]);
    },
    abort() {
      queue.end();
      abort.abort();
    },
  };
};
