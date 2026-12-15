"use client";

import { useActionState } from "react";
import { clearBatchEnrolmentsAction, type ClearState } from "@/app/admin/actions";

/** "Clear this batch" box at the bottom of the dashboard. The admin must type the batch slug to confirm. */
export function ClearEnrolmentsForm({ slug, title, count }: { slug: string; title: string; count: number }) {
  const [state, action, pending] = useActionState<ClearState, FormData>(clearBatchEnrolmentsAction, {});
  return (
    <details className="mt-10 rounded-xl border border-rose-200 bg-rose-50/40 p-4 text-sm">
      <summary className="cursor-pointer font-semibold text-rose-800">After the batch ends: clear this batch</summary>
      <div className="mt-3 space-y-3">
        <p>
          This removes all {count} enrolment(s) from <strong>{title}</strong>, so the dashboard starts empty. It cannot be undone.
          Student accounts, their test scores, payments and Full Pack access are <strong>kept</strong>.
        </p>
        <p>
          <a href={`/admin/batches/${slug}/students/export`} className="font-semibold text-brand underline">
            Download the CSV first
          </a>{" "}
          to keep a copy of the results.
        </p>
        <form action={action} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="slug" value={slug} />
          <label className="flex items-center gap-2">
            Type <code className="rounded bg-white px-1">{slug}</code> to confirm:
            <input name="confirm" autoComplete="off" className="rounded-md border border-zinc-300 px-2 py-1" />
          </label>
          <button disabled={pending} className="rounded-md bg-rose-700 px-4 py-1.5 font-semibold text-white hover:bg-rose-800 disabled:opacity-50">
            {pending ? "Removing…" : "Remove all enrolments"}
          </button>
        </form>
        {state.error && <p className="text-rose-700">{state.error}</p>}
      </div>
    </details>
  );
}
