import { describe, expect, it } from "vitest";
import { buildSubtest } from "@/lib/generators";
import { childSeed } from "@/lib/rng";
import { CATALOG, catalogTest, parseTestId } from "./catalog";
import { scoreAttempt } from "./score-attempt";
import { newAttempt, subtestsFor, TESTS } from "./tests";
import { FIGURE_SEQUENCES } from "./blueprint";

describe("test catalogue", () => {
  it("has 5 test types × 10 tests, with only test 1 free", () => {
    expect(CATALOG).toHaveLength(5);
    for (const g of CATALOG) {
      expect(g.tests).toHaveLength(10);
      expect(g.tests.filter((t) => t.free).map((t) => t.number)).toEqual([1]);
    }
  });

  it("every test has a fixed, unique seed (same questions for everyone)", () => {
    const all = CATALOG.flatMap((g) => g.tests);
    expect(new Set(all.map((t) => t.seed)).size).toBe(all.length);
    expect(catalogTest("full", 3).seed).toBe(catalogTest("full", 3).seed);
  });

  it("parses test ids and rejects bad ones", () => {
    expect(parseTestId("full-1")?.title).toBe("Full dMAT Mock 1");
    expect(parseTestId("latin-squares-10")?.free).toBe(false);
    for (const bad of ["full", "full-0", "full-11", "core-1", "../full-1", "full-1x"]) expect(parseTestId(bad)).toBeNull();
  });
});

describe("server-side scoring", () => {
  it("scores an empty attempt as 0 and a perfect Latin Squares attempt as full marks", () => {
    const t = catalogTest("latin-squares", 1);
    const empty = newAttempt(t.kind, t.seed);
    expect(scoreAttempt(empty)).toEqual({ score: 0, max: 20 });

    const items = buildSubtest(TESTS[t.kind].subtests[0], childSeed(t.seed, 1));
    const perfect = { ...empty, answers: [items.map((g) => (g.key.type === "latin-square" ? g.key.correct : null))] };
    expect(scoreAttempt(perfect)).toEqual({ score: 20, max: 20 });
  });

  it("the full mock is out of 60 Core tasks plus all Subject questions", () => {
    const t = catalogTest("full", 1);
    const { max } = scoreAttempt(newAttempt(t.kind, t.seed));
    expect(max).toBe(60 + TESTS.subject.subtests[0].count);
  });
});

describe("Figure Sequences challenge plan", () => {
  it("tests 1–2 keep the rising order (Test 1 with tricky options); tests 3–10 mix 5 easy, 5 medium, 5 hard and 5 very hard", () => {
    for (let n = 1; n <= 10; n++) {
      const t = catalogTest("figure-sequences", n);
      const a = newAttempt(t.kind, t.seed, t.textSet, t.plan);
      const plan = subtestsFor(a)[0].difficultyPlan;
      if (n < 3) {
        // Test 1: tricky options (2+ mistakes in every wrong option); Test 2: original
        expect(t.plan).toBe(n === 1 ? "fs-tricky" : undefined);
        expect(plan).toEqual(FIGURE_SEQUENCES.difficultyPlan);
        expect(subtestsFor(a)[0].stylePlan).toEqual(n === 1 ? Array(20).fill("tricky") : undefined);
        continue;
      }
      expect(t.plan).toBe("fs-mixed");
      for (const d of ["low", "medium", "high", "very-high"]) expect(plan.filter((x) => x === d)).toHaveLength(5);
      // shuffled, not grouped by level
      const sorted = [...plan].sort((x, y) => ["low", "medium", "high", "very-high"].indexOf(x) - ["low", "medium", "high", "very-high"].indexOf(y));
      expect(plan).not.toEqual(sorted);
      const { max } = scoreAttempt(a);
      expect(max).toBe(20);
    }
  });

  it("attempts made before the plan existed keep their original questions", () => {
    const t = catalogTest("figure-sequences", 5);
    const old = newAttempt(t.kind, t.seed); // no plan stored
    expect(subtestsFor(old)[0].difficultyPlan).toEqual(FIGURE_SEQUENCES.difficultyPlan);
  });

  it("other section tests never get the mixed plan", () => {
    expect(catalogTest("equations", 5).plan).toBeUndefined();
    expect(catalogTest("full", 5).plan).toBeUndefined();
  });
});

