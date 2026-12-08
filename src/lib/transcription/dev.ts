import "server-only";
import { joinText, type TranscriptionProvider } from "./types";

/**
 * Transcritor de desenvolvimento: não envia áudio a lugar nenhum. Gera um texto
 * simulado proporcional à duração, para testar o fluxo sem conta na AWS.
 */
export const devTranscribe: TranscriptionProvider = async ({ sampleRate }) => {
  let bytes = 0;
  const finals: string[] = [];
  const seconds = () => Math.round(bytes / (sampleRate * 2));
  return {
    push(chunk) {
      const before = Math.floor(seconds() / 5);
      bytes += chunk.length;
      if (Math.floor(seconds() / 5) > before) finals.push(`[trecho ditado ${finals.length + 1}]`);
    },
    snapshot: () => ({ final: joinText(finals), partial: bytes ? "…" : "" }),
    async finish() {
      return joinText([...finals, `[Transcrição simulada de ${seconds()}s de áudio. Configure o AWS Transcribe para transcrever de verdade.]`]);
    },
    abort() {},
  };
};
