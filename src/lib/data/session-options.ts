import "server-only";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/db";

const { patients } = schema;

/** Pacientes ativos para o seletor de "nova sessão". */
export async function patientOptions(userId: string) {
  return db
    .select({
      id: patients.id,
      fullName: patients.fullName,
      priceCents: patients.sessionPriceCents,
      online: patients.online,
      meetingUrl: patients.meetingUrl,
      durationMin: patients.sessionDurationMin,
    })
    .from(patients)
    .where(and(eq(patients.userId, userId), eq(patients.status, "active"), isNull(patients.archivedAt)))
    .orderBy(asc(patients.fullName));
}
