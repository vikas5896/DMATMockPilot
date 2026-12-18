import { childSeed } from "../rng";
import type { GeneratedItem, ItemType, Level, SubtestSpec } from "../exam/types";
import { generateEquations, type EquationStyle } from "./equations";
import { FS_GEN, generateFigureSequence } from "./figureSequence";
import { generateLatinSquare } from "./latinSquare";
import { buildSubjectItems } from "@/content/subject";

type Generated = Exclude<ItemType, "passage-mcq">; // passage questions are authored, not generated

// only Figure Sequences has a "very hard" level; the others treat it as hard
const base = (d: Level) => (d === "very-high" ? "high" : d);

const GENERATORS: Record<Generated, (seed: number, d: Level, style?: string, gen?: number) => GeneratedItem> = {
  "figure-sequence": (seed, d, style, gen) => generateFigureSequence(seed, d, gen, style === "tricky"),
  equations: (seed, d, style) => generateEquations(seed, base(d), (style as EquationStyle) ?? "standard"),
  "latin-square": (seed, d) => generateLatinSquare(seed, base(d)),
};

export function generateItem(type: Generated, seed: number, difficulty: Level, style?: string, gen = FS_GEN): GeneratedItem {
  return GENERATORS[type](seed, difficulty, style, gen);
}

/**
 * Build every item of a subtest from one test seed (deterministic). gen = the attempt's question generator
 * version (attempts made before version 2 pass 1, so they keep exactly the questions they were given).
 */
export function buildSubtest(spec: SubtestSpec, seed: number, textSet = 1, gen = FS_GEN): GeneratedItem[] {
  if (spec.itemType === "passage-mcq") return buildSubjectItems(seed, textSet);
  return spec.difficultyPlan.map((d, i) =>
    generateItem(spec.itemType as Generated, childSeed(seed, i), d, spec.stylePlan?.[i], gen),
  );
}
