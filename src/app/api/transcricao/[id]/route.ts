import { audit } from "@/lib/audit";
import { getVerifiedUser } from "@/lib/auth/dal";
import {
  cancelTranscription,
  finishTranscription,
  pushAudio,
  TranscriptionError,
} from "@/lib/transcription";

const MAX_CHUNK_BYTES = 256 * 1024; // ~8 s de áudio por requisição

/**
 * POST ?acao=audio  corpo = PCM 16 kHz mono 16-bit → texto parcial
 * POST ?acao=fim    → texto final
 * POST ?acao=cancelar
 * O áudio fica só em memória durante o ditado e não é gravado em lugar nenhum.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/transcricao/[id]">) {
  const user = await getVerifiedUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const { id } = await ctx.params;
  const action = new URL(request.url).searchParams.get("acao");

  try {
    if (action === "audio") {
      const body = Buffer.from(await request.arrayBuffer());
      if (!body.length || body.length > MAX_CHUNK_BYTES) {
        return Response.json({ error: "Pedaço de áudio inválido" }, { status: 400 });
      }
      return Response.json(pushAudio(user.id, id, body));
    }
    if (action === "fim") {
      const { text, seconds } = await finishTranscription(user.id, id);
      // Nunca registrar o conteúdo na auditoria
      await audit("record.transcribe", { userId: user.id, meta: { step: "finish", seconds } });
      return Response.json({ text });
    }
    if (action === "cancelar") {
      cancelTranscription(user.id, id);
      return Response.json({ ok: true });
    }
    return Response.json({ error: "Ação inválida" }, { status: 400 });
  } catch (e) {
    if (e instanceof TranscriptionError) return Response.json({ error: e.message }, { status: 409 });
    console.error("transcrição: falha", e instanceof Error ? e.message : e);
    return Response.json({ error: "Falha na transcrição" }, { status: 502 });
  }
}
