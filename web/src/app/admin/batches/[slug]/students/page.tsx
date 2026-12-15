import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AdminShell, Loading } from "@/components/admin/AdminShell";
import { formatRange } from "@/content/site/batches";
import { requireAdmin } from "@/lib/auth";
import { batchDashboard, columnAverages, fmtPct, KIND_COLUMNS, type DashboardRow } from "@/lib/batch-dashboard";
import { getStoredBatch } from "@/lib/batch-store";
import { CATALOG_KINDS, TESTS_PER_KIND } from "@/lib/exam/catalog";
import { waLink } from "@/lib/wa-templates";
import { ClearEnrolmentsForm } from "./ClearEnrolmentsForm";

export const metadata = { title: "Batch dashboard" };
type Params = Promise<{ slug: string }>;
type SP = Promise<{ [k: string]: string | string[] | undefined }>;

export default function BatchDashboardPage({ params, searchParams }: { params: Params; searchParams: SP }) {
  return (
    <Suspense fallback={<Loading />}>
      <Dashboard params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const SORTS = {
  name: { label: "Name", fn: (a: DashboardRow, b: DashboardRow) => (a.name ?? a.email).localeCompare(b.name ?? b.email) },
  avg: { label: "Average % (high first)", fn: (a: DashboardRow, b: DashboardRow) => (b.avg ?? -1) - (a.avg ?? -1) },
  low: { label: "Average % (low first)", fn: (a: DashboardRow, b: DashboardRow) => (a.avg ?? 101) - (b.avg ?? 101) },
  done: { label: "Tests done", fn: (a: DashboardRow, b: DashboardRow) => b.done - a.done },
  last: { label: "Last activity", fn: (a: DashboardRow, b: DashboardRow) => (b.last?.getTime() ?? 0) - (a.last?.getTime() ?? 0) },
} as const;
type SortKey = keyof typeof SORTS;

/** Green from 70%, amber from 50%, red below. */
const tone = (p: number | null) =>
  p == null ? "text-zinc-400" : p >= 70 ? "bg-emerald-50 text-emerald-800" : p >= 50 ? "bg-amber-50 text-amber-800" : "bg-rose-50 text-rose-800";

const ago = (d: Date | null) => {
  if (!d) return "never";
  const days = Math.floor((Date.now() - d.getTime()) / 86_400_000);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
};

async function Dashboard({ params, searchParams }: { params: Params; searchParams: SP }) {
  const email = await requireAdmin();
  const { slug } = await params;
  const sp = await searchParams;
  const batch = await getStoredBatch(slug);
  if (!batch) notFound();

  const sortKey: SortKey = typeof sp.sort === "string" && sp.sort in SORTS ? (sp.sort as SortKey) : "name";
  const rows = (await batchDashboard(slug)).sort(SORTS[sortKey].fn);
  const col = columnAverages(rows);
  const active = rows.filter((r) => r.tests.length > 0).length;
  const totalDone = rows.reduce((n, r) => n + r.done, 0);

  return (
    <AdminShell
      email={email}
      active="/admin/batches"
      title={`Dashboard: ${batch.title}`}
      actions={
        <div className="flex gap-2">
          <a
            href={`/admin/batches/${slug}/students/export`}
            className="rounded-md border border-zinc-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-zinc-50"
          >
            Download CSV
          </a>
          <Link href="/admin/batches" className="rounded-md border border-zinc-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-zinc-50">
            ← All batches
          </Link>
        </div>
      }
    >
      <p className="mb-4 text-sm text-zinc-500">
        {formatRange(batch.start, batch.end)} · {batch.days}, {batch.time}
      </p>
      {sp.cleared && (
        <p className="mb-4 rounded-md bg-zinc-100 px-4 py-2 text-sm">
          {sp.cleared} enrolment(s) removed. Student accounts, test scores and pack access were kept.
        </p>
      )}

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Students enrolled", String(rows.length)],
          ["Started at least one test", `${active} of ${rows.length}`],
          ["Tests completed", String(totalDone)],
          ["Batch average", fmtPct(col.overall)],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl border border-zinc-200 bg-white p-4">
            <p className="text-xs uppercase tracking-wide text-zinc-500">{k}</p>
            <p className="mt-1 text-2xl font-bold">{v}</p>
          </div>
        ))}
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-zinc-500">Sort by:</span>
        {(Object.keys(SORTS) as SortKey[]).map((k) => (
          <Link
            key={k}
            href={`?sort=${k}`}
            className={`rounded-full px-3 py-1 ${k === sortKey ? "bg-brand text-white" : "bg-zinc-100 hover:bg-zinc-200"}`}
          >
            {SORTS[k].label}
          </Link>
        ))}
      </div>

      {rows.length === 0 ? (
        <p className="rounded-xl border border-zinc-200 bg-white p-6 text-sm text-zinc-500">No students enrolled in this batch yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-zinc-50 text-left text-xs uppercase tracking-wide text-zinc-500">
              <tr>
                <th className="px-4 py-3">Student</th>
                {CATALOG_KINDS.map((k) => (
                  <th key={k} className="px-3 py-3 text-center">
                    {KIND_COLUMNS[k]}
                    <span className="block font-normal normal-case">avg % · done</span>
                  </th>
                ))}
                <th className="px-3 py-3 text-center">Overall</th>
                <th className="px-3 py-3">Last activity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              <tr className="bg-zinc-50/60 text-xs font-semibold">
                <td className="px-4 py-2 text-zinc-500">Batch average</td>
                {CATALOG_KINDS.map((k) => (
                  <td key={k} className="px-3 py-2 text-center">
                    {fmtPct(col[k])}
                  </td>
                ))}
                <td className="px-3 py-2 text-center">{fmtPct(col.overall)}</td>
                <td />
              </tr>
              {rows.map((r) => (
                <tr key={r.id} className="align-top">
                  <td className="px-4 py-3">
                    <Link href={`/admin/students/${r.id}`} className="font-medium hover:text-brand">
                      {r.name ?? r.email}
                    </Link>
                    <p className="text-xs text-zinc-500">
                      {r.email}
                      {r.phone && (
                        <>
                          {" · "}
                          <a href={waLink(r.phone, "")} target="_blank" rel="noreferrer" className="text-emerald-700 underline">
                            WhatsApp
                          </a>
                        </>
                      )}
                    </p>
                    {r.tests.length > 0 && (
                      <details className="mt-1 text-xs">
                        <summary className="cursor-pointer text-brand">Every test ({r.tests.length})</summary>
                        <ul className="mt-1 space-y-0.5">
                          {r.tests.map((t) => (
                            <li key={t.testId}>
                              {t.title}:{" "}
                              <span className="font-semibold">
                                {t.status === "completed" ? `${t.score}/${t.maxScore} (${fmtPct(t.pct)})` : "in progress"}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </td>
                  {CATALOG_KINDS.map((k) => {
                    const s = r.kinds[k];
                    return (
                      <td key={k} className="px-3 py-3 text-center">
                        <span className={`inline-block min-w-12 rounded-md px-2 py-1 font-semibold ${tone(s.avg)}`}>{fmtPct(s.avg)}</span>
                        <span className="block text-xs text-zinc-500">
                          {s.done}/{TESTS_PER_KIND}
                          {s.inProgress > 0 && ` · ${s.inProgress} open`}
                        </span>
                      </td>
                    );
                  })}
                  <td className="px-3 py-3 text-center">
                    <span className={`inline-block min-w-12 rounded-md px-2 py-1 font-bold ${tone(r.avg)}`}>{fmtPct(r.avg)}</span>
                    <span className="block text-xs text-zinc-500">{r.done} done</span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-zinc-600">{ago(r.last)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-xs text-zinc-500">
        Average % counts completed tests only. &quot;open&quot; = started but not finished. Green from 70%, amber 50–69%, red below 50%.
      </p>

      {rows.length > 0 && <ClearEnrolmentsForm slug={slug} title={batch.title} count={rows.length} />}
    </AdminShell>
  );
}
