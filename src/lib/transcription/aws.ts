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

  const response = await client.send(
    new StartStreamTranscriptionCommand({
      LanguageCode: language as LanguageCode,
      MediaEncoding: "pcm",
      MediaSampleRateHertz: sampleRate,
      AudioStream: audio(),
    }),
    { abortSignal: abort.signal },
  );

  const done = (async () => {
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
  })();

  return {
    push: (chunk) => queue.push(chunk),
    snapshot: () => ({ final: joinText(finals), partial }),
    async finish() {
      queue.end();
      await done;
      return joinText([...finals, partial]);
    },
    abort() {
      queue.end();
      abort.abort();
    },
  };
};
