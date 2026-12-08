import { audit } from "@/lib/audit";
import { getVerifiedUser } from "@/lib/auth/dal";
import { SAMPLE_RATE, startTranscription, TranscriptionError } from "@/lib/transcription";

/** Inicia um ditado. O áudio chega depois, em pedaços, em /api/transcricao/[id]. */
export async function POST() {
  const user = await getVerifiedUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  try {
    const id = await startTranscription(user.id);
    await audit("record.transcribe", { userId: user.id, meta: { step: "start" } });
    return Response.json({ id, sampleRate: SAMPLE_RATE });
  } catch (e) {
    if (e instanceof TranscriptionError) return Response.json({ error: e.message }, { status: 503 });
    console.error("transcrição: falha ao iniciar", e instanceof Error ? e.message : e);
    return Response.json({ error: "Não foi possível iniciar a transcrição" }, { status: 502 });
  }
}
