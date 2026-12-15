import { inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { attempts, type ClassEnrollment } from "@/db/schema";
import { CATALOG_KINDS, parseTestId, type CatalogKind } from "@/lib/exam/catalog";
import { listEnrollments } from "@/lib/payments";

/** Column titles for the batch dashboard, one per test type. */
export const KIND_COLUMNS: Record<CatalogKind, string> = {
  full: "Full Mocks",
  "figure-sequences": "Figure Sequences",
  equations: "Equations",
  "latin-squares": "Latin Squares",
  subject: "GAM",
};

export type TestResult = { testId: string; title: string; status: "in_progress" | "completed"; pct: number | null; score: number | null; maxScore: number | null; at: Date };
export type KindStats = { done: number; inProgress: number; avg: number | null };
export type DashboardRow = {
  id: number;
  name: string | null;
  email: string;
  phone: string | null;
  enrolledAt: Date;
  enrolment: ClassEnrollment;
  kinds: Record<CatalogKind, KindStats>;
  done: number;
  avg: number | null;
  last: Date | null;
  tests: TestResult[];
};

const pctOf = (score: number | null, max: number | null) => (score != null && max ? (score / max) * 100 : null);
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** Everyone enrolled in a batch, with the average % of their completed tests per test type. */
export async function batchDashboard(classSlug: string): Promise<DashboardRow[]> {
  const enrolled = await listEnrollments(classSlug);
  if (enrolled.length === 0) return [];
  const db = await getDb();
  const rows = await db
    .select()
    .from(attempts)
    .where(inArray(attempts.studentId, enrolled.map((r) => r.s.id)));

  return enrolled.map(({ e, s }) => {
    const tests: TestResult[] = rows
      .filter((a) => a.studentId === s.id)
      .map((a) => ({
        testId: a.testId,
        title: parseTestId(a.testId)?.title ?? a.testId,
        status: a.status === "completed" ? ("completed" as const) : ("in_progress" as const),
        pct: a.status === "completed" ? pctOf(a.score, a.maxScore) : null,
        score: a.score,
        maxScore: a.maxScore,
        at: a.completedAt ?? a.updatedAt,
      }))
      .sort((x, y) => y.at.getTime() - x.at.getTime());

    const kinds = Object.fromEntries(
      CATALOG_KINDS.map((k) => {
        const mine = tests.filter((t) => parseTestId(t.testId)?.kind === k);
        const pcts = mine.flatMap((t) => (t.pct == null ? [] : [t.pct]));
        return [k, { done: pcts.length, inProgress: mine.filter((t) => t.status === "in_progress").length, avg: mean(pcts) }];
      }),
    ) as Record<CatalogKind, KindStats>;

    const all = tests.flatMap((t) => (t.pct == null ? [] : [t.pct]));
    return {
      id: s.id,
      name: s.name,
      email: s.email,
      phone: s.phone,
      enrolledAt: e.createdAt,
      enrolment: e,
      kinds,
      done: all.length,
      avg: mean(all),
      last: tests[0]?.at ?? null,
      tests,
    };
  });
}

/** Batch-wide average per test type (average of the students' averages, only students who took that type). */
export function columnAverages(rows: DashboardRow[]) {
  const out = Object.fromEntries(
    CATALOG_KINDS.map((k) => [k, mean(rows.flatMap((r) => (r.kinds[k].avg == null ? [] : [r.kinds[k].avg!])))]),
  ) as Record<CatalogKind, number | null>;
  return { ...out, overall: mean(rows.flatMap((r) => (r.avg == null ? [] : [r.avg]))) };
}

export const fmtPct = (p: number | null) => (p == null ? "–" : `${Math.round(p)}%`);
