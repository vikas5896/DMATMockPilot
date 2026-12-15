import { currentAdmin } from "@/lib/auth";
import { batchDashboard, KIND_COLUMNS } from "@/lib/batch-dashboard";
import { CATALOG_KINDS } from "@/lib/exam/catalog";

/** CSV of one batch: every enrolled student with average % and tests done per test type. Admins only. */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  if (!(await currentAdmin())) return new Response("Not allowed", { status: 401 });
  const { slug } = await params;
  const rows = await batchDashboard(slug);
  const cell = (v: unknown) => {
    let s = v instanceof Date ? v.toISOString() : v == null ? "" : String(v);
    if (/^[=+\-@]/.test(s)) s = `'${s}`; // stop spreadsheets from running formulas
    return `"${s.replace(/"/g, '""')}"`;
  };
  const r1 = (p: number | null) => (p == null ? "" : Math.round(p));
  const lines = [
    [
      "name",
      "email",
      "phone",
      "enrolled",
      ...CATALOG_KINDS.flatMap((k) => [`${KIND_COLUMNS[k]} avg %`, `${KIND_COLUMNS[k]} done`]),
      "overall avg %",
      "tests done",
      "last activity",
      "results",
    ].join(","),
    ...rows.map((r) =>
      [
        r.name,
        r.email,
        r.phone,
        r.enrolledAt,
        ...CATALOG_KINDS.flatMap((k) => [r1(r.kinds[k].avg), r.kinds[k].done]),
        r1(r.avg),
        r.done,
        r.last,
        r.tests.map((t) => `${t.testId}:${t.status === "completed" ? `${t.score}/${t.maxScore}` : "in progress"}`).join("; "),
      ]
        .map(cell)
        .join(","),
    ),
  ];
  return new Response("\uFEFF" + lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${slug}-results-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
