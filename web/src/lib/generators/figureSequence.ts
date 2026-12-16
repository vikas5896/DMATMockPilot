import { createRng, type Rng } from "../rng";
import type {
  Difficulty,
  FigColor,
  Figure,
  FigureSequenceItem,
  Frame,
  GeneratedItem,
  Level,
  Shape,
} from "../exam/types";

export const SIZE = 4;
const FRAMES = 6; // 4 shown + 2 to find
const COLORS: FigColor[] = ["green", "blue", "red", "yellow"];
const ORIENTED: Shape[] = ["arrow", "triangle"];
const SYMMETRIC: Shape[] = ["diamond", "circle", "square"];

/** Outer ring of the 4×4 grid, clockwise from the top-left corner. */
export const RING: [number, number][] = [
  [0, 0], [0, 1], [0, 2], [0, 3], [1, 3], [2, 3], [3, 3], [3, 2], [3, 1], [3, 0], [2, 0], [1, 0],
];

/** grow: the step gets bigger each time, by growBy (default 1): e.g. 1, 3, 5, 7 when growBy = 2 */
type Motion =
  | { kind: "line"; dr: number; dc: number; step: number; grow: boolean; growBy?: number }
  | { kind: "ring"; dir: 1 | -1; step: number; grow: boolean; growBy?: number }
  | { kind: "static" };

type Spec = {
  shape: Shape;
  colors: FigColor[]; // cycle; length 1 = never changes
  start: { row: number; col: number };
  rot0: number;
  spin: number; // degrees per step: 0, 90, -90, 180
  /** repeating turn pattern, e.g. [180, 90] = 180°, 90°, 180°, 90° …; overrides spin (version 1 only) */
  turns?: number[];
  /** x + 1 turns: spin, then 2 × spin, then 3 × spin … (e.g. 90°, 180°, 270°) */
  spinGrow?: boolean;
  motion: Motion;
};

const isOriented = (s: Shape) => ORIENTED.includes(s);
const norm = (deg: number) => ((deg % 360) + 360) % 360;

/**
 * Question generator versions (stored on each attempt, so old attempts keep their questions):
 * 1 = original. 2 = official rules: a diagonal mover turns back the same way at an edge (instead of bouncing
 * off at an angle), and very hard rotations are constant or x + 1 turns only (no alternating turn patterns).
 */
export const FS_GEN = 2;

/** Simulate all 6 frames of one figure. */
function simulate(spec: Spec, gen = FS_GEN): Figure[] {
  const out: Figure[] = [];
  let { row, col } = spec.start;
  let dr = spec.motion.kind === "line" ? spec.motion.dr : 0;
  let dc = spec.motion.kind === "line" ? spec.motion.dc : 0;
  let ringIdx = RING.findIndex(([r, c]) => r === row && c === col);
  let rot = spec.rot0;
  for (let f = 0; f < FRAMES; f++) {
    out.push({
      shape: spec.shape,
      color: spec.colors[f % spec.colors.length],
      row,
      col,
      rot: isOriented(spec.shape) ? norm(rot) : 0,
    });
    // transition f -> f+1
    const m = spec.motion;
    if (m.kind === "line") {
      const steps = m.step + (m.grow ? f * (m.growBy ?? 1) : 0);
      for (let s = 0; s < steps; s++) {
        const out = (r: number, c: number) => r < 0 || r >= SIZE || c < 0 || c >= SIZE;
        if (gen >= 2) {
          // official rule: at an edge the figure turns back along the same line
          if (out(row + dr, col + dc)) {
            dr = -dr;
            dc = -dc;
          }
          if (out(row + dr, col + dc)) break; // a 1-field line: cannot move (rejected by valid)
        } else {
          if (row + dr < 0 || row + dr >= SIZE) dr = -dr;
          if (col + dc < 0 || col + dc >= SIZE) dc = -dc;
        }
        row += dr;
        col += dc;
      }
    } else if (m.kind === "ring") {
      const steps = m.step + (m.grow ? f * (m.growBy ?? 1) : 0);
      ringIdx = (((ringIdx + m.dir * steps) % RING.length) + RING.length) % RING.length;
      [row, col] = RING[ringIdx];
    }
    rot += spec.turns ? spec.turns[f % spec.turns.length] : spec.spinGrow ? spec.spin * (f + 1) : spec.spin;
  }
  return out;
}

const figKey = (f: Figure) => `${f.shape}|${f.color}|${f.row}|${f.col}|${f.rot}`;
export const frameKey = (fr: Frame) => fr.map(figKey).sort().join(";");
const noOverlap = (fr: Frame) => new Set(fr.map((f) => `${f.row},${f.col}`)).size === fr.length;

function frames(specs: Spec[], gen = FS_GEN): Frame[] {
  const per = specs.map((s) => simulate(s, gen));
  return Array.from({ length: FRAMES }, (_, f) => per.map((figs) => figs[f]));
}

// ---------- random specs by difficulty ----------
const DIRS: [number, number][] = [
  [-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1],
];

type Knobs = { figures: [number, number]; grow: number; spin: number; color: number; ring: number; bigStep: number };
const KNOBS: Record<Difficulty, Knobs> = {
  low: { figures: [1, 1], grow: 0, spin: 0.15, color: 0.2, ring: 0.3, bigStep: 0.15 },
  medium: { figures: [1, 2], grow: 0.35, spin: 0.4, color: 0.35, ring: 0.35, bigStep: 0.25 },
  high: { figures: [2, 3], grow: 0.4, spin: 0.5, color: 0.45, ring: 0.35, bigStep: 0.3 },
};

function randomSpec(rng: Rng, k: Knobs, usedShapes: Set<string>): Spec {
  const wantSpin = rng.chance(k.spin);
  const shapePool = (wantSpin ? ORIENTED : [...SYMMETRIC, ...ORIENTED]).filter((s) => !usedShapes.has(s));
  const shape = rng.pick(shapePool.length ? shapePool : ORIENTED);
  usedShapes.add(shape);
  const base = rng.pick(COLORS);
  const colors: FigColor[] = rng.chance(k.color)
    ? rng.chance(0.6)
      ? [base, rng.pick(COLORS.filter((c) => c !== base))]
      : rng.shuffle(COLORS).slice(0, 3)
    : [base];
  const grow = rng.chance(k.grow);
  const step = grow ? 1 : rng.chance(k.bigStep) ? 2 : 1;
  let motion: Motion;
  let start: { row: number; col: number };
  if (rng.chance(k.ring)) {
    const idx = rng.int(0, RING.length - 1);
    start = { row: RING[idx][0], col: RING[idx][1] };
    motion = { kind: "ring", dir: rng.chance(0.5) ? 1 : -1, step, grow };
  } else {
    const [dr, dc] = rng.pick(DIRS);
    start = { row: rng.int(0, SIZE - 1), col: rng.int(0, SIZE - 1) };
    motion = { kind: "line", dr, dc, step, grow };
  }
  const spin = isOriented(shape) && wantSpin ? rng.pick([90, -90, 180]) : 0;
  return { shape, colors, start, rot0: rng.pick([0, 90, 180, 270]), spin, motion };
}

/**
 * Very hard: 4 figures, each with at least one extra twist (3-colour cycle, steps growing by 1 or 2, or an
 * alternating turn pattern). Patterns repeat within the 3 visible steps (a, b, a / c0, c1, c2, c0), so the
 * rule can be proven from pictures 1–4 alone.
 */
const TURN_PATTERNS = [[180, 90], [90, 180], [180, -90], [-90, 180], [90, -90]];

function randomVeryHardSpec(rng: Rng, usedShapes: Set<string>, gen = FS_GEN): { spec: Spec; twists: number } {
  const pool = [...SYMMETRIC, ...ORIENTED].filter((s) => !usedShapes.has(s));
  const shape = rng.pick(pool);
  usedShapes.add(shape);
  let twists = 0;
  const cycle = rng.chance(0.55);
  const colors: FigColor[] = cycle ? rng.shuffle(COLORS).slice(0, 3) : [rng.pick(COLORS)];
  if (cycle) twists++;
  const grow = rng.chance(0.65);
  const growBy = grow ? rng.pick([1, 2, 2]) : 1;
  const step = grow ? rng.pick([1, 1, 2]) : rng.pick([1, 2, 3]);
  if (grow) twists += growBy;
  let motion: Motion;
  let start: { row: number; col: number };
  if (rng.chance(0.5)) {
    const idx = rng.int(0, RING.length - 1);
    start = { row: RING[idx][0], col: RING[idx][1] };
    motion = { kind: "ring", dir: rng.chance(0.5) ? 1 : -1, step, grow, growBy };
  } else {
    const [dr, dc] = rng.pick(DIRS);
    start = { row: rng.int(0, SIZE - 1), col: rng.int(0, SIZE - 1) };
    motion = { kind: "line", dr, dc, step, grow, growBy };
  }
  let spin = 0;
  let turns: number[] | undefined;
  let spinGrow: boolean | undefined;
  if (isOriented(shape)) {
    if (rng.chance(0.6)) {
      if (gen >= 2) {
        // x + 1 turns: 90°, 180°, 270° … (clockwise or anticlockwise)
        spin = rng.pick([90, -90]);
        spinGrow = true;
      } else {
        turns = rng.pick(TURN_PATTERNS);
      }
      twists += 2;
    } else {
      spin = rng.pick([90, -90, 180]);
      twists++;
    }
  }
  return { spec: { shape, colors, start, rot0: rng.pick([0, 90, 180, 270]), spin, turns, ...(spinGrow ? { spinGrow } : {}), motion }, twists };
}

/** Every figure must visibly change each step, figures never overlap, and the line must not repeat early. */
function valid(specs: Spec[], fr: Frame[], gen = FS_GEN): boolean {
  if (!fr.every(noOverlap)) return false;
  for (let f = 1; f < FRAMES; f++) {
    for (let i = 0; i < specs.length; i++) {
      const a = fr[f - 1][i], b = fr[f][i];
      if (a.row === b.row && a.col === b.col && a.rot === b.rot && a.color === b.color) return false;
      // version 2: a moving figure really moves every step (no stuck 1-field diagonals, no 2-field ping-pong landing in place)
      if (gen >= 2 && specs[i].motion.kind !== "static" && a.row === b.row && a.col === b.col) return false;
    }
  }
  const keys = fr.map(frameKey);
  return new Set(keys).size === FRAMES; // no repeated picture, so the answer is not a copy
}

// ---------- wrong options ----------
function mutations(rng: Rng, specs: Spec[]): Spec[][] {
  const out: Spec[][] = [];
  specs.forEach((s, i) => {
    const swap = (patch: Partial<Spec>) => out.push(specs.map((x, j) => (j === i ? { ...x, ...patch } : x)));
    const m = s.motion;
    if (m.kind === "line") {
      swap({ motion: { ...m, grow: !m.grow } });
      swap({ motion: { ...m, step: m.step === 1 ? 2 : 1 } });
      swap({ motion: { ...m, dr: m.dc, dc: m.dr } });
      swap({ motion: { ...m, dr: -m.dr, dc: -m.dc } });
    } else if (m.kind === "ring") {
      swap({ motion: { ...m, grow: !m.grow } });
      swap({ motion: { ...m, dir: m.dir === 1 ? -1 : 1 } });
      swap({ motion: { ...m, step: m.step + 1 } });
    }
    if ((m.kind === "line" || m.kind === "ring") && m.grow && (m.growBy ?? 1) > 1) {
      swap({ motion: { ...m, growBy: 1 } });
    }
    if (s.spinGrow) {
      swap({ spinGrow: undefined }); // forgets that the turn grows (x + 1)
    }
    if (s.turns) {
      swap({ turns: undefined, spin: s.turns[0] });
      swap({ turns: undefined, spin: s.turns[1] });
      swap({ turns: [s.turns[1], s.turns[0]] });
    } else if (s.spin !== 0) {
      swap({ spin: -s.spin });
      swap({ spin: s.spin === 180 ? 90 : 180 });
    } else if (isOriented(s.shape)) {
      swap({ spin: rng.pick([90, -90]) });
    }
    if (s.colors.length > 1) swap({ colors: [...s.colors].reverse() });
  });
  return out;
}

function nudges(rng: Rng, fr: Frame): Frame[] {
  const out: Frame[] = [];
  fr.forEach((fig, i) => {
    for (const [dr, dc] of DIRS) {
      const r = fig.row + dr, c = fig.col + dc;
      if (r < 0 || c < 0 || r >= SIZE || c >= SIZE) continue;
      out.push(fr.map((g, j) => (j === i ? { ...g, row: r, col: c } : g)));
    }
    if (isOriented(fig.shape)) out.push(fr.map((g, j) => (j === i ? { ...g, rot: norm(g.rot + 90) } : g)));
    const color = rng.pick(COLORS.filter((c) => c !== fig.color));
    out.push(fr.map((g, j) => (j === i ? { ...g, color } : g)));
  });
  return rng.shuffle(out);
}

function buildOptions(
  rng: Rng,
  specs: Spec[],
  truth: Frame[],
  f: number,
  gen = FS_GEN,
): { options: Frame[]; answer: number } | null {
  const correct = truth[f];
  const ck = frameKey(correct);
  const shownKey = truth.slice(0, 4).map(frameKey).join("/");
  const seen = new Set([ck]);
  const pool: Frame[] = [];
  const add = (fr: Frame) => {
    const k = frameKey(fr);
    if (seen.has(k) || !noOverlap(fr)) return;
    seen.add(k);
    pool.push(fr);
  };
  for (const ms of rng.shuffle(mutations(rng, specs))) {
    const alt = frames(ms, gen);
    // a wrong rule that also explains the 4 shown pictures would be a second correct answer
    if (alt.slice(0, 4).map(frameKey).join("/") === shownKey) continue;
    add(alt[f]);
  }
  for (const fr of nudges(rng, correct)) add(fr);
  if (pool.length < 2) return null;
  // pool starts with rule-based mistakes (most plausible), then small nudges
  const first = pool[0];
  const second = pool[1 + rng.int(0, Math.min(pool.length - 2, 3))];
  const options = rng.shuffle([correct, first, second]);
  return { options, answer: options.findIndex((o) => frameKey(o) === ck) };
}

// ---------- explanation ----------
const DIR_NAME: Record<string, string> = {
  "-1,0": "up", "1,0": "down", "0,-1": "left", "0,1": "right",
  "-1,-1": "diagonally up-left", "-1,1": "diagonally up-right", "1,-1": "diagonally down-left", "1,1": "diagonally down-right",
};

function describe(s: Spec, gen = FS_GEN): { text: string; rules: string[] } {
  const name = `${s.colors[0]} ${s.shape}`;
  const rules: string[] = [];
  const parts: string[] = [];
  const m = s.motion;
  const stepWords = (step: number, grow: boolean, by = 1) =>
    grow
      ? `${step} field${step > 1 ? "s" : ""}, then ${step + by}, then ${step + 2 * by} (${by === 1 ? "one" : by} more each time)`
      : `${step} field${step > 1 ? "s" : ""} each time`;
  if (m.kind === "line") {
    const diag = m.dr !== 0 && m.dc !== 0;
    const edge = gen >= 2 && diag ? "turns back the same way at the edge" : "bounces off the edge";
    parts.push(`moves ${DIR_NAME[`${m.dr},${m.dc}`]} by ${stepWords(m.step, m.grow, m.growBy)} and ${edge}`);
    rules.push(diag ? "diagonal" : "straight", "bounce");
    if (m.grow) rules.push("growing-steps");
  } else if (m.kind === "ring") {
    parts.push(`runs ${m.dir === 1 ? "clockwise" : "anticlockwise"} along the outer border by ${stepWords(m.step, m.grow, m.growBy)}`);
    rules.push("border-path");
    if (m.grow) rules.push("growing-steps");
  }
  const turnWord = (t: number) => (t === 180 ? "180°" : `90° ${t > 0 ? "clockwise" : "anticlockwise"}`);
  if (s.turns) {
    parts.push(`turns ${turnWord(s.turns[0])}, then ${turnWord(s.turns[1])}, and keeps alternating`);
    rules.push("rotation", "turn-pattern");
  } else if (s.spinGrow) {
    const w = s.spin > 0 ? "clockwise" : "anticlockwise";
    parts.push(`turns ${w} by 90°, then 180°, then 270° (x + 1 turns)`);
    rules.push("rotation", "growing-turns");
  } else if (s.spin !== 0) {
    parts.push(s.spin === 180 ? "turns 180°" : `turns 90° ${s.spin > 0 ? "clockwise" : "anticlockwise"}`);
    rules.push("rotation");
  }
  if (s.colors.length > 1) {
    parts.push(`changes colour in the order ${s.colors.join(" → ")}`);
    rules.push("colour");
  }
  return { text: `The ${name} ${parts.join(", ")}.`, rules };
}

// ---------- public ----------
function randomSpecs(rng: Rng, difficulty: Level, gen: number): Spec[] | null {
  const used = new Set<string>();
  if (difficulty === "very-high") {
    const made = Array.from({ length: 4 }, () => randomVeryHardSpec(rng, used, gen));
    // every figure has a twist, and the set as a whole is clearly harder than "hard"
    if (made.some((m) => m.twists === 0) || made.reduce((n, m) => n + m.twists, 0) < 7) return null;
    return made.map((m) => m.spec);
  }
  const k = KNOBS[difficulty];
  const count = rng.int(k.figures[0], k.figures[1]);
  return Array.from({ length: count }, () => randomSpec(rng, k, used));
}

/** gen = question generator version of the attempt (see FS_GEN); old attempts pass 1 to keep their questions. */
export function generateFigureSequence(seed: number, difficulty: Level, gen = FS_GEN): GeneratedItem {
  const rng = createRng(seed);
  for (let attempt = 0; attempt < 3000; attempt++) {
    const specs = randomSpecs(rng, difficulty, gen);
    if (!specs) continue;
    const fr = frames(specs, gen);
    if (!valid(specs, fr, gen)) continue;
    const o5 = buildOptions(rng, specs, fr, 4, gen);
    const o6 = buildOptions(rng, specs, fr, 5, gen);
    if (!o5 || !o6) continue;
    const described = specs.map((s) => describe(s, gen));
    const item: FigureSequenceItem = {
      type: "figure-sequence",
      id: `fs-${seed}-${difficulty}`,
      seed,
      difficulty,
      shown: fr.slice(0, 4),
      options: [o5.options, o6.options],
      explanation: described.map((d) => d.text).join(" "),
      rulesUsed: [...new Set(described.flatMap((d) => d.rules))],
    };
    return { item, key: { type: "figure-sequence", correct: [o5.answer, o6.answer] } };
  }
  throw new Error(`figure-sequence: could not build ${difficulty} item for seed ${seed}`);
}

/** Exposed for tests: rebuild the true 5th and 6th frames from the item's rule simulation. */
export const __test = { simulate, frames, valid, RING };
