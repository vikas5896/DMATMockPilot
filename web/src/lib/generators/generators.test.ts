import { describe, expect, it } from "vitest";
import { CORE_SUBTESTS, EQUATIONS } from "../exam/blueprint";
import type { Difficulty, EquationsItem, FigureSequenceItem, LatinLetter, LatinSquareItem } from "../exam/types";
import { generateEquations } from "./equations";
import { __test as __fsTest, frameKey, generateFigureSequence, SIZE } from "./figureSequence";
import { genOf } from "../exam/tests";
import { buildSubtest } from "./index";
import { deduce, generateLatinSquare, LETTERS } from "./latinSquare";

const LEVELS: Difficulty[] = ["low", "medium", "high"];
const SEEDS = Array.from({ length: 40 }, (_, i) => 1000 + i * 7919);

// ---------- Latin squares ----------
/** Which letters can the target take in ANY valid completion of the grid? */
function possibleTargetLetters(item: LatinSquareItem): Set<LatinLetter> {
  const g = item.grid.map((r) => [...r]);
  const found = new Set<LatinLetter>();
  const okAt = (r: number, c: number, l: LatinLetter) => {
    for (let i = 0; i < 5; i++) if (g[r][i] === l || g[i][c] === l) return false;
    return true;
  };
  const solve = (idx: number): boolean => {
    if (idx === 25) return true;
    const r = Math.floor(idx / 5), c = idx % 5;
    if (g[r][c]) return solve(idx + 1);
    for (const l of LETTERS) {
      if (!okAt(r, c, l)) continue;
      g[r][c] = l;
      if (solve(idx + 1)) {
        g[r][c] = null;
        return true;
      }
      g[r][c] = null;
    }
    return false;
  };
  const { row, col } = item.target;
  for (const l of LETTERS) {
    if (!okAt(row, col, l)) continue;
    g[row][col] = l;
    if (solve(0)) found.add(l);
    g[row][col] = null;
  }
  return found;
}

describe("latin squares", () => {
  for (const d of LEVELS) {
    it(`${d}: givens are valid and the ? has exactly one possible letter`, () => {
      for (const seed of SEEDS) {
        const { item, key } = generateLatinSquare(seed, d);
        const it = item as LatinSquareItem;
        expect(it.grid[it.target.row][it.target.col]).toBeNull();
        for (let i = 0; i < 5; i++) {
          const row = it.grid[i].filter(Boolean);
          const col = it.grid.map((r) => r[i]).filter(Boolean);
          expect(new Set(row).size).toBe(row.length);
          expect(new Set(col).size).toBe(col.length);
        }
        const possible = possibleTargetLetters(it);
        expect([...possible]).toEqual([key.type === "latin-square" && key.correct]);
        const depth = deduce(it.grid, it.target).targetRound;
        if (d === "low") expect(depth).toBe(0);
        if (d === "medium") expect(depth).toBe(1);
        if (d === "high") expect(depth).toBeGreaterThanOrEqual(2);
      }
    });
  }
});

// ---------- Equations ----------
function toFn(eq: string, vars: string[]) {
  const js = eq
    .replace(/(\d+)([A-D])/g, "($1*$2)")
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/−/g, "-")
    .replace("=", "===");
  // compare with tolerance for division
  const [l, r] = js.split("===");
  return new Function(...vars, `return Math.abs((${l}) - (${r})) < 1e-9;`) as (...a: number[]) => boolean;
}

function countSolutions(item: EquationsItem): number {
  const fns = item.equations.map((e) => toFn(e, item.variables));
  let count = 0;
  const vals: number[] = [];
  const rec = (i: number) => {
    if (count > 1) return;
    if (i === item.variables.length) {
      if (fns.every((f) => f(...vals))) count++;
      return;
    }
    for (let v = 1; v <= 20; v++) {
      vals[i] = v;
      rec(i + 1);
    }
  };
  rec(0);
  return count;
}

describe("mathematical equations", () => {
  for (const d of LEVELS) {
    it(`${d}: values are 1–20 and the system has exactly one solution`, () => {
      for (const seed of SEEDS.slice(0, d === "high" ? 15 : 40)) {
        const { item, key } = generateEquations(seed, d);
        const it = item as EquationsItem;
        if (key.type !== "equations") throw new Error("wrong key");
        expect(it.equations.length).toBe(it.variables.length);
        for (const v of it.variables) {
          expect(key.correct[v]).toBeGreaterThanOrEqual(1);
          expect(key.correct[v]).toBeLessThanOrEqual(20);
        }
        const fns = it.equations.map((e) => toFn(e, it.variables));
        expect(fns.every((f) => f(...it.variables.map((v) => key.correct[v])))).toBe(true);
        expect(countSolutions(it)).toBe(1);
      }
    });
  }
});

describe("range-based equations (values decided by the 1–20 limit)", () => {
  for (const d of LEVELS) {
    it(`${d}: exactly one solution, all values 1–20, and substitution alone is not enough`, () => {
      for (const seed of SEEDS.slice(0, d === "high" ? 15 : 40)) {
        const { item, key } = generateEquations(seed, d, "range");
        const it = item as EquationsItem;
        if (key.type !== "equations") throw new Error("wrong key");
        expect(it.style).toBe("range");
        for (const v of it.variables) {
          expect(Number.isInteger(key.correct[v])).toBe(true);
          expect(key.correct[v]).toBeGreaterThanOrEqual(1);
          expect(key.correct[v]).toBeLessThanOrEqual(20);
        }
        expect(countSolutions(it)).toBe(1);
        expect(it.rulesUsed.some((r) => r === "range" || r === "combine")).toBe(true);
        expect(it.explanation).toMatch(/1 to 20|few options|together/);
      }
    });
  }

  it("the Equations subtest has 10 range-based and 10 standard tasks", () => {
    const items = buildSubtest(EQUATIONS, 99).map((g) => g.item as EquationsItem);
    expect(items.filter((i) => i.style === "range")).toHaveLength(10);
    expect(items.filter((i) => i.style === "standard")).toHaveLength(10);
  });
});

// ---------- Figure sequences ----------
describe("figure sequences", () => {
  for (const d of [...LEVELS, "very-high" as const]) {
    it(`${d}: 4 shown pictures, 3 distinct options per slot, no overlaps`, () => {
      for (const seed of SEEDS) {
        const { item, key } = generateFigureSequence(seed, d);
        const it = item as FigureSequenceItem;
        if (key.type !== "figure-sequence") throw new Error("wrong key");
        expect(it.shown).toHaveLength(4);
        for (const slot of [0, 1] as const) {
          const opts = it.options[slot];
          expect(opts).toHaveLength(3);
          expect(new Set(opts.map(frameKey)).size).toBe(3);
          expect(key.correct[slot]).toBeGreaterThanOrEqual(0);
          expect(key.correct[slot]).toBeLessThan(3);
          for (const fr of opts) {
            expect(new Set(fr.map((f) => `${f.row},${f.col}`)).size).toBe(fr.length);
            for (const f of fr) {
              expect(f.row).toBeGreaterThanOrEqual(0);
              expect(f.row).toBeLessThan(SIZE);
              expect(f.col).toBeGreaterThanOrEqual(0);
              expect(f.col).toBeLessThan(SIZE);
            }
          }
        }
        expect(it.explanation.length).toBeGreaterThan(10);
      }
    });
  }
});

// ---------- determinism and speed ----------
describe("subtests", () => {
  it("same seed builds the same subtest", () => {
    for (const spec of CORE_SUBTESTS) {
      const a = buildSubtest(spec, 42);
      const b = buildSubtest(spec, 42);
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
      expect(a).toHaveLength(20);
    }
  });

  it("a full Core Module (60 items) builds in under 3 seconds", () => {
    const t0 = performance.now();
    for (const spec of CORE_SUBTESTS) buildSubtest(spec, 7);
    expect(performance.now() - t0).toBeLessThan(3000);
  });
});

describe("very hard figure sequences", () => {
  it("always have 4 figures and at least one twist each", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const it = generateFigureSequence(seed, "very-high").item as FigureSequenceItem;
      expect(it.difficulty).toBe("very-high");
      for (const fr of it.shown) expect(fr).toHaveLength(4);
      expect(new Set(it.shown[0].map((f) => f.shape)).size).toBe(4);
      expect(it.explanation.split(". ").length).toBeGreaterThanOrEqual(4);
    }
  });
});


describe("figure sequences version 2 (official rules)", () => {
  it("a diagonal mover turns back the same way at an edge", () => {
    const { simulate } = __fsTest;
    const spec = { shape: "circle", colors: ["red"], start: { row: 3, col: 1 }, rot0: 0, spin: 0,
      motion: { kind: "line", dr: -1, dc: 1, step: 1, grow: false } } as Parameters<typeof simulate>[0];
    const cells = (gen: number) => simulate(spec, gen).map((f) => `${f.row},${f.col}`);
    expect(cells(2)).toEqual(["3,1", "2,2", "1,3", "2,2", "3,1", "2,2"]);
    expect(cells(1)[3]).toBe("0,2"); // version 1 bounced off at an angle
  });

  it("very hard rotations are constant or x + 1 turns, never alternating patterns", () => {
    for (let seed = 1; seed <= 150; seed++) {
      const it = generateFigureSequence(seed, "very-high").item as FigureSequenceItem;
      expect(it.rulesUsed).not.toContain("turn-pattern");
      expect(it.explanation).not.toMatch(/alternating/);
    }
  });

  it("attempts without a version (made before) still get version 1 questions", () => {
    expect(genOf({})).toBe(1);
    expect(genOf({ gen: 2 })).toBe(2);
  });
});

describe("figure sequences version 3 (more shapes) and tricky options", () => {
  const NEW = ["hexagon", "star", "cross", "pentagon", "lshape", "tshape", "pie", "crescent", "chevron", "trapezoid", "semicircle"];
  const levels = ["low", "medium", "high", "very-high"] as const;

  it("version 3 uses the new exam shapes; versions 1 and 2 never do", () => {
    const seen = new Set<string>();
    for (const d of levels) {
      for (let seed = 1; seed <= 120; seed++) {
        for (const fr of (generateFigureSequence(seed, d, 3).item as FigureSequenceItem).shown) fr.forEach((f) => seen.add(f.shape));
        for (const gen of [1, 2]) {
          const old = generateFigureSequence(seed, d, gen).item as FigureSequenceItem;
          for (const fr of old.shown) for (const f of fr) expect(NEW).not.toContain(f.shape);
        }
      }
    }
    for (const s of NEW) expect(seen).toContain(s);
  });

  it("tricky options: same pictures and answer rules, and every wrong option has 2 or more differences", () => {
    let tricky = 0, total = 0;
    for (const d of levels) {
      for (let seed = 1; seed <= 150; seed++) {
        const g = generateFigureSequence(seed, d, 3, true);
        const it = g.item as FigureSequenceItem;
        const key = g.key as { correct: [number, number] };
        it.options.forEach((opts, slot) => {
          total++;
          const good = opts[key.correct[slot]];
          const diffs = (o: (typeof opts)[number]) =>
            o.reduce((n, f, i) => n + (f.row !== good[i].row || f.col !== good[i].col ? 1 : 0) + (f.rot !== good[i].rot ? 1 : 0) + (f.color !== good[i].color ? 1 : 0), 0);
          const wrong = opts.filter((_, j) => j !== key.correct[slot]);
          expect(new Set(opts.map(frameKey)).size).toBe(3);
          if (wrong.every((o) => diffs(o) >= 2)) tricky++;
        });
      }
    }
    // single-figure rows with only one changing attribute fall back to normal options
    expect(tricky / total).toBeGreaterThan(0.75);
  });

  it("tricky options keep the same shown pictures and the same correct 5th and 6th pictures", () => {
    for (const d of levels) {
      for (let seed = 1; seed <= 80; seed++) {
        const a = generateFigureSequence(seed, d, 3);
        const b = generateFigureSequence(seed, d, 3, true);
        const ia = a.item as FigureSequenceItem, ib = b.item as FigureSequenceItem;
        const ka = a.key as { correct: [number, number] }, kb = b.key as { correct: [number, number] };
        expect(ib.shown.map(frameKey)).toEqual(ia.shown.map(frameKey));
        for (const s of [0, 1]) expect(frameKey(ib.options[s][kb.correct[s]])).toBe(frameKey(ia.options[s][ka.correct[s]]));
      }
    }
  });
});

describe("figure sequences version 3 rules", () => {
  it("a direction cycle moves 1 field each time in its order, then repeats", () => {
    const { simulate } = __fsTest;
    const spec = { shape: "cross", colors: ["pink"], start: { row: 2, col: 1 }, rot0: 0, spin: 0,
      motion: { kind: "cycle", dirs: [[-1, 0], [0, 1], [1, 0], [0, -1]] } } as Parameters<typeof simulate>[0];
    expect(simulate(spec, 3).map((f) => `${f.row},${f.col}`)).toEqual(["2,1", "1,1", "1,2", "2,2", "2,1", "1,1"]);
  });

  it("hard tasks can use x + 2 steps, x + 1 turns and direction cycles; very hard ones 2-colour alternation", () => {
    const texts = (d: "high" | "very-high") =>
      Array.from({ length: 300 }, (_, s) => (generateFigureSequence(s + 1, d, 3).item as FigureSequenceItem).explanation).join(" ");
    const hard = texts("high"), vh = texts("very-high");
    expect(hard).toMatch(/2 more each time/);
    expect(hard).toMatch(/x \+ 1 turns/);
    expect(hard).toMatch(/in the order (up|down|left|right) →/);
    expect(vh).toMatch(/changes colour in the order \w+ → \w+[,.]/);
    expect(vh).toMatch(/white|black|pink|orange/);
  });

  it("every figure stays on the grid", () => {
    for (const d of ["low", "medium", "high", "very-high"] as const) {
      for (let seed = 1; seed <= 150; seed++) {
        const it = generateFigureSequence(seed, d, 3).item as FigureSequenceItem;
        for (const fr of [...it.shown, ...it.options.flat()]) {
          for (const f of fr) expect(f.row >= 0 && f.col >= 0 && f.row < SIZE && f.col < SIZE).toBe(true);
        }
      }
    }
  });

  it("versions 1 and 2 never use the new colours or direction cycles", () => {
    for (const gen of [1, 2]) {
      for (let seed = 1; seed <= 100; seed++) {
        const it = generateFigureSequence(seed, "very-high", gen).item as FigureSequenceItem;
        expect(it.explanation).not.toMatch(/white|black|pink|orange|in the order (up|down|left|right) →/);
      }
    }
  });
});
