import { connection } from "next/server";
import { Fragment, Suspense } from "react";
import { getPack, listPacks } from "@/lib/access";
import { PLAN_PACK } from "@/lib/pricing";
import { getPublicBatches } from "@/lib/batch-store";
import { autoPromo } from "@/lib/promo";

/**
 * Text with live pack prices, so marketing copy always matches /packs.
 * Tokens: {section-pack} → price with the automatic offer (e.g. "₹479 ₹599̶"), {full-pack:base} → the regular price,
 * {packs-from} → the lowest price anyone pays for a pack today, {class-from} → the cheapest open live course (not the
 * webinar) with its automatic offer. Prices come from Admin → Packs, Live batches and Promo codes.
 */
export function PriceText({ text }: { text: string }) {
  const parts = text.split(/(\{[a-z0-9-]+(?::base)?\})/g);
  return (
    <>
      {parts.map((p, i) => {
        const m = p.match(/^\{([a-z0-9-]+)(:base)?\}$/);
        if (!m) return <Fragment key={i}>{p}</Fragment>;
        return (
          <Suspense key={i} fallback={<span className="inline-block h-[0.9em] w-12 animate-pulse rounded bg-zinc-200 align-middle" />}>
            <LivePrice slug={m[1]} base={!!m[2]} />
          </Suspense>
        );
      })}
    </>
  );
}

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

async function offerPrice(slug: string, price: number, kind: "pack" | "class" = "pack"): Promise<number> {
  const o = await autoPromo({ kind, slug }).catch(() => null);
  return o?.finalPriceInr ?? price;
}

function Was({ now, base }: { now: number; base: number }) {
  if (now >= base) return <>{rupees(base)}</>;
  return (
    <span className="whitespace-nowrap">
      {rupees(now)}{" "}
      <s className="font-normal opacity-60" aria-label={`was ${rupees(base)}`}>
        {rupees(base)}
      </s>
    </span>
  );
}

async function LivePrice({ slug, base }: { slug: string; base: boolean }) {
  await connection(); // automatic offers can start, expire or run out at any time
  if (slug === "class-from") {
    const courses = (await getPublicBatches()).filter((b) => b.kind !== "webinar" && b.status === "open" && (b.priceInr ?? 0) > 0);
    if (!courses.length) return <>per course</>;
    const offers = await Promise.all(courses.map(async (b) => ({ base: b.priceInr!, now: await offerPrice(b.slug, b.priceInr!, "class") })));
    const best = offers.reduce((a, b) => (b.now < a.now ? b : a));
    return base ? <>{rupees(best.base)}</> : <Was now={best.now} base={best.base} />;
  }
  if (slug === "packs-from") {
    const packs = (await listPacks({ publishedOnly: true })).filter((p) => p.slug !== PLAN_PACK && p.priceInr != null);
    if (!packs.length) return null;
    const prices = await Promise.all(packs.map((p) => offerPrice(p.slug, p.priceInr!)));
    return <>{rupees(Math.min(...prices))}</>;
  }
  const pack = await getPack(slug);
  if (pack?.priceInr == null) return null;
  if (base) return <>{rupees(pack.priceInr)}</>;
  return <Was now={await offerPrice(slug, pack.priceInr)} base={pack.priceInr} />;
}
