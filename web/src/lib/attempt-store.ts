import "server-only";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { attempts, type AttemptRow } from "@/db/schema";
import type { CatalogTest } from "@/lib/exam/catalog";
import { scoreAttempt } from "@/lib/exam/score-attempt";
import { FS_GEN } from "@/lib/generators/figureSequence";
import { genOf, newAttempt, type Attempt } from "@/lib/exam/tests";

export async function getAttempt(studentId: number, testId: string): Promise<AttemptRow | null> {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(attempts)
    .where(and(eq(attempts.studentId, studentId), eq(attempts.testId, testId)));
  return row ?? null;
}

export async function listAttempts(studentId: number): Promise<AttemptRow[]> {
  const db = await getDb();
  return db.select().from(attempts).where(eq(attempts.studentId, studentId));
}

/** True once the student has clicked Start (opening the test page alone creates an attempt in "intro"). */
export const attemptStarted = (row: AttemptRow | null | undefined) =>
  !!row && (row.status === "completed" || (row.data as Attempt | null)?.status !== "intro");

export type CatalogStatus = { status: "in_progress" | "completed"; score: number | null; maxScore: number | null };

/** Status of every test the student has actually started, for the test catalogue. */
export async function catalogStatuses(studentId: number): Promise<Record<string, CatalogStatus>> {
  const rows = await listAttempts(studentId);
  return Object.fromEntries(
    rows
      .filter((r) => attemptStarted(r))
      .map((r) => [r.testId, { status: r.status as CatalogStatus["status"], score: r.score, maxScore: r.maxScore }]),
  );
}

/** The student's attempt for this test; created on first visit (one per student and test). */
export async function getOrCreateAttempt(studentId: number, test: CatalogTest): Promise<AttemptRow> {
  const existing = await getAttempt(studentId, test.id);
  // only opened, never started, and made for other texts or an older question plan: start fresh
  const stale = (d: Attempt) => (d.textSet ?? 1) !== test.textSet || d.plan !== test.plan || genOf(d) !== FS_GEN;
  if (existing && !attemptStarted(existing) && stale(existing.data as Attempt)) {
    const db = await getDb();
    await db
      .update(attempts)
      .set({ data: newAttempt(test.kind, test.seed, test.textSet, test.plan), updatedAt: new Date() })
      .where(eq(attempts.id, existing.id));
    return (await getAttempt(studentId, test.id))!;
  }
  if (existing) return existing;
  const db = await getDb();
  await db
    .insert(attempts)
    .values({ studentId, testId: test.id, data: newAttempt(test.kind, test.seed, test.textSet, test.plan) })
    .onConflictDoNothing();
  return (await getAttempt(studentId, test.id))!;
}

/**
 * Save progress. Refused once the attempt is completed (one go per test), and only accepted if the
 * data belongs to this attempt (same test type and seed).
 */
export async function saveAttemptData(
  studentId: number,
  testId: string,
  data: Attempt,
): Promise<{ ok: boolean; error?: string }> {
  const row = await getAttempt(studentId, testId);
  if (!row) return { ok: false, error: "Attempt not found." };
  if (row.status === "completed") return { ok: false, error: "This test is already completed." };
  const stored = row.data as Attempt;
  if (
    data?.kind !== stored.kind ||
    data?.seed !== stored.seed ||
    (data?.textSet ?? 1) !== (stored.textSet ?? 1) ||
    data?.plan !== stored.plan ||
    genOf(data) !== genOf(stored) ||
    !Array.isArray(data.answers)
  ) {
    return { ok: false, error: "Invalid attempt data." };
  }
  const finished = data.status === "finished";
  const db = await getDb();
  if (finished) {
    const { score, max } = scoreAttempt(data);
    await db
      .update(attempts)
      .set({ data, status: "completed", score, maxScore: max, completedAt: new Date(), updatedAt: new Date() })
      .where(eq(attempts.id, row.id));
  } else {
    await db.update(attempts).set({ data, updatedAt: new Date() }).where(eq(attempts.id, row.id));
  }
  return { ok: true };
}
