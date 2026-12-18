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
const COLORS_V1: FigColor[] = ["green", "blue", "red", "yellow"];
/** version 3 adds the other colours seen in the real exam */
const COLORS_V4: FigColor[] = [...COLORS_V1, "white", "black", "pink", "orange"];
const colorPool = (gen: number) => (gen >= 3 ? COLORS_V4 : COLORS_V1);
const ORIENTED_V1: Shape[] = ["arrow", "triangle"];
const SYMMETRIC_V1: Shape[] = ["diamond", "circle", "square"];
/** version 3 adds shapes seen in the real exam (oriented ones can turn; the others look the same when turned) */
const ORIENTED_V3: Shape[] = [...ORIENTED_V1, "lshape", "tshape", "pie", "crescent", "chevron", "trapezoid", "semicircle"];
const SYMMETRIC_V3: Shape[] = [...SYMMETRIC_V1, "hexagon", "star", "cross", "pentagon"];
const orientedPool = (gen: number) => (gen >= 3 ? ORIENTED_V3 : ORIENTED_V1);
const symmetricPool = (gen: number) => (gen >= 3 ? SYMMETRIC_V3 : SYMMETRIC_V1);
const SHAPE_NAME: Partial<Record<Shape, string>> = {
  lshape: "L-shape", tshape: "T-shape", pie: "pac-man (circle with a mouth)", crescent: "crescent", semicircle: "half circle",
};

/** Outer ring of the 4×4 grid, clockwise from the top-left corner. */
export const RING: [number, number][] = [
  [0, 0], [0, 1], [0, 2], [0, 3], [1, 3], [2, 3], [3, 3], [3, 2], [3, 1], [3, 0], [2, 0], [1, 0],
];

/** grow: the step gets bigger each time, by growBy (default 1): e.g. 1, 3, 5, 7 when growBy = 2 */
type Motion =
  | { kind: "line"; dr: number; dc: number; step: number; grow: boolean; growBy?: number }
  | { kind: "ring"; dir: 1 | -1; step: number; grow: boolean; growBy?: number }
  /** direction cycle (version 3): 1 field each time in the order dirs[0], dirs[1] …, then repeats */
  | { kind: "cycle"; dirs: [number, number][] }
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

const isOriented = (s: Shape) => ORIENTED_V3.includes(s);
const norm = (deg: number) => ((deg % 360) + 360) % 360;

/**
 * Question generator versions (stored on each attempt, so old attempts keep their questions):
 * 1 = original. 2 = official rules: a diagonal mover turns back the same way at an edge (instead of bouncing
 * off at an angle), and very hard rotations are constant or x + 1 turns only (no alternating turn patterns).
 * 3 = more of the real exam: shapes hexagon, star, cross, pentagon, L-shape, T-shape, pac-man, crescent, chevron,
 *     trapezoid, half circle; colours white, black, pink, orange; direction cycles (e.g. up → right → down → left);
 *     hard tasks can use x + 2 steps and x + 1 turns; very hard tasks can use a 2-colour alternation.
 */
export const FS_GEN = 3;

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
    } else if (m.kind === "cycle") {
      const [dr2, dc2] = m.dirs[f % m.dirs.length];
      row += dr2;
      col += dc2;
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

/** version 3 knobs: cycle = direction cycle, x2 = growing steps go 1, 3, 5 (x + 2), spinGrow = x + 1 turns */
type Knobs = {
  figures: [number, number]; grow: number; spin: number; color: number; ring: number; bigStep: number;
  cycle: number; x2: number; spinGrow: number;
};
const KNOBS: Record<Difficulty, Knobs> = {
  low: { figures: [1, 1], grow: 0, spin: 0.15, color: 0.2, ring: 0.3, bigStep: 0.15, cycle: 0, x2: 0, spinGrow: 0 },
  medium: { figures: [1, 2], grow: 0.35, spin: 0.4, color: 0.35, ring: 0.35, bigStep: 0.25, cycle: 0.15, x2: 0, spinGrow: 0 },
  high: { figures: [2, 3], grow: 0.4, spin: 0.5, color: 0.45, ring: 0.35, bigStep: 0.3, cycle: 0.2, x2: 0.35, spinGrow: 0.35 },
};

/** direction cycles: the 4 straight directions as a loop, clockwise or anticlockwise, from any start */
const UP: [number, number] = [-1, 0], RIGHT: [number, number] = [0, 1], DOWN: [number, number] = [1, 0], LEFT: [number, number] = [0, -1];
const CW = [UP, RIGHT, DOWN, LEFT];
function randomCycle(rng: Rng): [number, number][] {
  const loop = rng.chance(0.5) ? CW : [...CW].reverse();
  const k = rng.int(0, 3);
  return [...loop.slice(k), ...loop.slice(0, k)];
}

function randomSpec(rng: Rng, k: Knobs, usedShapes: Set<string>, gen = FS_GEN): Spec {
  const ORIENTED = orientedPool(gen);
  const wantSpin = rng.chance(k.spin);
  const shapePool = (wantSpin ? ORIENTED : [...symmetricPool(gen), ...ORIENTED]).filter((s) => !usedShapes.has(s));
  const shape = rng.pick(shapePool.length ? shapePool : ORIENTED);
  usedShapes.add(shape);
  const COLORS = colorPool(gen);
  const base = rng.pick(COLORS);
  const colors: FigColor[] = rng.chance(k.color)
    ? rng.chance(0.6)
      ? [base, rng.pick(COLORS.filter((c) => c !== base))]
      : rng.shuffle(COLORS).slice(0, 3)
    : [base];
  const grow = rng.chance(k.grow);
  const step = grow ? 1 : rng.chance(k.bigStep) ? 2 : 1;
  const growBy = gen >= 3 && grow && rng.chance(k.x2) ? 2 : undefined;
  let motion: Motion;
  let start: { row: number; col: number };
  if (gen >= 3 && rng.chance(k.cycle)) {
    start = { row: rng.int(0, SIZE - 1), col: rng.int(0, SIZE - 1) };
    motion = { kind: "cycle", dirs: randomCycle(rng) };
  } else if (rng.chance(k.ring)) {
    const idx = rng.int(0, RING.length - 1);
    start = { row: RING[idx][0], col: RING[idx][1] };
    motion = { kind: "ring", dir: rng.chance(0.5) ? 1 : -1, step, grow, ...(growBy ? { growBy } : {}) };
  } else {
    const [dr, dc] = rng.pick(DIRS);
    start = { row: rng.int(0, SIZE - 1), col: rng.int(0, SIZE - 1) };
    motion = { kind: "line", dr, dc, step, grow, ...(growBy ? { growBy } : {}) };
  }
  let spin = isOriented(shape) && wantSpin ? rng.pick([90, -90, 180]) : 0;
  // version 3, hard: x + 1 turns (90°, 180°, 270° …)
  const spinGrow = gen >= 3 && spin !== 0 && rng.chance(k.spinGrow);
  if (spinGrow && spin === 180) spin = 90;
  return { shape, colors, start, rot0: rng.pick([0, 90, 180, 270]), spin, ...(spinGrow ? { spinGrow } : {}), motion };
}

/**
 * Very hard: 4 figures, each with at least one extra twist (3-colour cycle, steps growing by 1 or 2, or an
 * alternating turn pattern). Patterns repeat within the 3 visible steps (a, b, a / c0, c1, c2, c0), so the
 * rule can be proven from pictures 1–4 alone.
 */
const TURN_PATTERNS = [[180, 90], [90, 180], [180, -90], [-90, 180], [90, -90]];

function randomVeryHardSpec(rng: Rng, usedShapes: Set<string>, gen = FS_GEN): { spec: Spec; twists: number } {
  const pool = [...symmetricPool(gen), ...orientedPool(gen)].filter((s) => !usedShapes.has(s));
  const shape = rng.pick(pool);
  usedShapes.add(shape);
  let twists = 0;
  const COLORS = colorPool(gen);
  const cycle = rng.chance(0.55);
  // version 3: the colour change can also be a 2-colour alternation
  const nCol = gen >= 3 && cycle && rng.chance(0.4) ? 2 : 3;
  const colors: FigColor[] = cycle ? rng.shuffle(COLORS).slice(0, nCol) : [rng.pick(COLORS)];
  if (cycle) twists++;
  const grow = rng.chance(0.65);
  const growBy = grow ? rng.pick([1, 2, 2]) : 1;
  const step = grow ? rng.pick([1, 1, 2]) : rng.pick([1, 2, 3]);
  if (grow) twists += growBy;
  let motion: Motion;
  let start: { row: number; col: number };
  if (gen >= 3 && rng.chance(0.2)) {
    // direction cycle (1 field each time), replaces the growing step
    start = { row: rng.int(0, SIZE - 1), col: rng.int(0, SIZE - 1) };
    motion = { kind: "cycle", dirs: randomCycle(rng) };
    if (grow) twists -= growBy;
    twists++;
  } else if (rng.chance(0.5)) {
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
  // a direction cycle can leave the grid (only possible from version 3)
  if (fr.some((x) => x.some((g) => g.row < 0 || g.col < 0 || g.row >= SIZE || g.col >= SIZE))) return false;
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
function mutations(rng: Rng, specs: Spec[], gen = FS_GEN): Spec[][] {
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
    } else if (m.kind === "cycle") {
      // skips a direction / goes round the other way / repeats the same direction
      swap({ motion: { ...m, dirs: [...m.dirs.slice(1), m.dirs[0]] } });
      swap({ motion: { ...m, dirs: [m.dirs[0], ...m.dirs.slice(1).reverse()] } });
      swap({ motion: { kind: "line", dr: m.dirs[0][0], dc: m.dirs[0][1], step: 1, grow: false } });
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
    if (gen >= 3 && s.colors.length > 2) swap({ colors: s.colors.slice(0, 2) }); // 3 colours mistaken for 2
    if (gen >= 3 && s.spinGrow && s.motion.kind !== "static") swap({ spinGrow: undefined, spin: -s.spin });
  });
  return out;
}

function nudges(rng: Rng, fr: Frame, gen = FS_GEN): Frame[] {
  const COLORS = colorPool(gen);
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
  for (const ms of rng.shuffle(mutations(rng, specs, gen))) {
    const alt = frames(ms, gen);
    // a wrong rule that also explains the 4 shown pictures would be a second correct answer
    if (alt.slice(0, 4).map(frameKey).join("/") === shownKey) continue;
    add(alt[f]);
  }
  for (const fr of nudges(rng, correct, gen)) add(fr);
  if (pool.length < 2) return null;
  // pool starts with rule-based mistakes (most plausible), then small nudges
  const first = pool[0];
  const second = pool[1 + rng.int(0, Math.min(pool.length - 2, 3))];
  const options = rng.shuffle([correct, first, second]);
  return { options, answer: options.findIndex((o) => frameKey(o) === ck) };
}

// ---------- tricky options: the options can't be used as a shortcut ----------
type Attr = "pos" | "rot" | "color";
const attrKey = (f: Figure, a: Attr) => (a === "pos" ? `${f.row},${f.col}` : a === "rot" ? `${f.rot}` : f.color);
const withAttr = (f: Figure, a: Attr, src: Figure): Figure =>
  a === "pos" ? { ...f, row: src.row, col: src.col } : a === "rot" ? { ...f, rot: src.rot } : { ...f, color: src.color };

/**
 * Wrong options with 2 or more mistakes each, built per "unit" (one attribute of one figure that changes in the
 * row: its field, its turn or its colour). For each unit the 3 options show either 3 different states, a decoy
 * (both wrong options agree on the same wrong state, so "pick what most options show" fails), or one wrong
 * option keeping the right state. The correct option never wins the "most common state" vote, and with 2+
 * figures, at least 3 figures (or all) look different across the options: every figure has to be traced.
 * Returns null when the row has too few changing units (then the normal options are used).
 */
function trickyOptions(rng: Rng, specs: Spec[], truth: Frame[], f: number, gen: number): { options: Frame[]; answer: number } | null {
  const correct = truth[f];
  const n = correct.length;
  const shownKey = truth.slice(0, 4).map(frameKey).join("/");
  const shownKeys = new Set(truth.slice(0, 4).map(frameKey));
  // units = attributes that change in the row
  const units: { fig: number; attr: Attr; wrong: Figure[] }[] = [];
  for (let i = 0; i < n; i++) {
    for (const attr of ["pos", "rot", "color"] as Attr[]) {
      if (new Set(truth.map((fr) => attrKey(fr[i], attr))).size > 1) units.push({ fig: i, attr, wrong: [] });
    }
  }
  if (units.length < 2) return null;
  const addWrong = (u: (typeof units)[number], src: Figure) => {
    const k = attrKey(src, u.attr);
    if (k === attrKey(correct[u.fig], u.attr) || u.wrong.some((w) => attrKey(w, u.attr) === k)) return;
    u.wrong.push(src);
  };
  // rule mistakes first (most plausible) …
  for (const ms of rng.shuffle(mutations(rng, specs, gen))) {
    const alt = frames(ms, gen);
    if (alt.slice(0, 4).map(frameKey).join("/") === shownKey) continue;
    for (const u of units) addWrong(u, alt[f][u.fig]);
  }
  // … then small slips, only where a unit still has fewer than 2 wrong states
  for (const u of units) {
    const g = correct[u.fig];
    if (u.wrong.length >= 2) continue;
    if (u.attr === "pos") {
      for (const [dr, dc] of rng.shuffle(DIRS)) {
        const r = g.row + dr, c = g.col + dc;
        if (r >= 0 && c >= 0 && r < SIZE && c < SIZE) addWrong(u, { ...g, row: r, col: c });
      }
    } else if (u.attr === "rot") {
      for (const d of [90, 180, 270]) addWrong(u, { ...g, rot: norm(g.rot + d) });
    } else {
      // colours from the figure's own cycle first (a colour it never has is too easy to rule out)
      for (const col of [...rng.shuffle(specs[u.fig].colors), ...rng.shuffle(colorPool(gen))]) addWrong(u, { ...g, color: col });
    }
  }
  const usable = units.filter((u) => u.wrong.length > 0);
  if (usable.length < 2) return null;
  const figsVaried = Math.min(new Set(usable.map((u) => u.fig)).size, 3);
  const ck = frameKey(correct);
  let best: { a: Frame; b: Frame; splits: number } | null = null;
  for (let t = 0; t < 600; t++) {
    const a = correct.map((g) => ({ ...g }));
    const b = correct.map((g) => ({ ...g }));
    const kinds: string[] = [];
    for (const u of usable) {
      const choices = u.wrong.length >= 2 ? ["split", "split", "decoy", "oneA", "oneB"] : ["decoy", "oneA", "oneB"];
      const kind = rng.pick(choices);
      kinds.push(kind);
      const [w1, w2] = rng.shuffle(u.wrong);
      if (kind === "split") {
        a[u.fig] = withAttr(a[u.fig], u.attr, w1);
        b[u.fig] = withAttr(b[u.fig], u.attr, w2);
      } else if (kind === "decoy") {
        a[u.fig] = withAttr(a[u.fig], u.attr, w1);
        b[u.fig] = withAttr(b[u.fig], u.attr, w1);
      } else if (kind === "oneA") a[u.fig] = withAttr(a[u.fig], u.attr, w1);
      else b[u.fig] = withAttr(b[u.fig], u.attr, w1);
    }
    const ka = frameKey(a), kb = frameKey(b);
    if (!noOverlap(a) || !noOverlap(b) || new Set([ck, ka, kb]).size < 3 || shownKeys.has(ka) || shownKeys.has(kb)) continue;
    const errs = (x: Frame) => usable.filter((u) => attrKey(x[u.fig], u.attr) !== attrKey(correct[u.fig], u.attr)).length;
    if (errs(a) < 2 || errs(b) < 2) continue;
    const opts = [correct, a, b];
    const varied = new Set(usable.filter((u) => new Set(opts.map((o) => attrKey(o[u.fig], u.attr))).size > 1).map((u) => u.fig)).size;
    if (varied < figsVaried) continue;
    if (usable.length >= 3) {
      if (!kinds.includes("decoy")) continue;
      // "most common state" vote per unit: the correct option must not win it
      const score = [0, 0, 0];
      for (const u of usable) {
        const ks = opts.map((o) => attrKey(o[u.fig], u.attr));
        ks.forEach((k, j) => {
          if (ks.filter((x) => x === k).length === 2) score[j]++;
        });
      }
      if (score[0] >= Math.max(score[1], score[2])) continue;
    }
    const splits = kinds.filter((k) => k === "split").length;
    if (!best || splits > best.splits) best = { a, b, splits };
    if (splits >= 2) break;
  }
  if (!best) return null;
  const options = rng.shuffle([correct, best.a, best.b]);
  return { options, answer: options.findIndex((o) => frameKey(o) === ck) };
}

// ---------- explanation ----------
const DIR_NAME: Record<string, string> = {
  "-1,0": "up", "1,0": "down", "0,-1": "left", "0,1": "right",
  "-1,-1": "diagonally up-left", "-1,1": "diagonally up-right", "1,-1": "diagonally down-left", "1,1": "diagonally down-right",
};

function describe(s: Spec, gen = FS_GEN): { text: string; rules: string[] } {
  const name = `${s.colors[0]} ${SHAPE_NAME[s.shape] ?? s.shape}`;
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
  } else if (m.kind === "cycle") {
    const order = m.dirs.map(([a, b]) => DIR_NAME[`${a},${b}`]).join(" → ");
    parts.push(`moves 1 field each time in the order ${order}, then repeats`);
    rules.push("direction-cycle");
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
  return Array.from({ length: count }, () => randomSpec(rng, k, used, gen));
}

/**
 * gen = question generator version of the attempt (see FS_GEN); old attempts pass 1 to keep their questions.
 * tricky = every wrong option has 2 or more mistakes, so comparing the options does not show what to trace.
 */
export function generateFigureSequence(seed: number, difficulty: Level, gen = FS_GEN, tricky = false): GeneratedItem {
  const rng = createRng(seed);
  for (let attempt = 0; attempt < 3000; attempt++) {
    const specs = randomSpecs(rng, difficulty, gen);
    if (!specs) continue;
    const fr = frames(specs, gen);
    if (!valid(specs, fr, gen)) continue;
    const o5 = (tricky && trickyOptions(rng, specs, fr, 4, gen)) || buildOptions(rng, specs, fr, 4, gen);
    const o6 = (tricky && trickyOptions(rng, specs, fr, 5, gen)) || buildOptions(rng, specs, fr, 5, gen);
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
