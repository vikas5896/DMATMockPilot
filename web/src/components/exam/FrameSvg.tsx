import type { FigColor, Figure, Frame } from "@/lib/exam/types";

const CELL = 20;
const GRID = 4;
export const FILL: Record<FigColor, string> = {
  green: "#1f8a5b",
  blue: "#2563eb",
  red: "#d43c3c",
  yellow: "#e8b20c",
  white: "#ffffff",
  black: "#2b2f36",
  pink: "#e64f9a",
  orange: "#f08a24",
};

const pts = (p: [number, number][], k: number) => p.map(([x, y]) => `${(x * k).toFixed(2)},${(y * k).toFixed(2)}`).join(" ");
const ring = (n: number, r: number, start: number) =>
  Array.from({ length: n }, (_, i): [number, number] => {
    const a = ((start + (360 / n) * i) * Math.PI) / 180;
    return [r * Math.cos(a), r * Math.sin(a)];
  });

/** Shapes added in question generator version 3; oriented ones point UP at rot 0. */
function NewShape({ kind, s, common }: { kind: Figure["shape"]; s: number; common: Record<string, string | number> }) {
  switch (kind) {
    case "hexagon":
      return <polygon points={pts(ring(6, 1, 0), s)} {...common} />;
    case "pentagon":
      return <polygon points={pts(ring(5, 1, -90), s)} {...common} />;
    case "star": {
      const outer = ring(5, 1, -90), inner = ring(5, 0.45, -54);
      return <polygon points={pts(outer.flatMap((o, i) => [o, inner[i]]), s)} {...common} />;
    }
    case "cross":
      return (
        <polygon
          points={pts([[-0.34, -1], [0.34, -1], [0.34, -0.34], [1, -0.34], [1, 0.34], [0.34, 0.34], [0.34, 1], [-0.34, 1], [-0.34, 0.34], [-1, 0.34], [-1, -0.34], [-0.34, -0.34]], s)}
          {...common}
        />
      );
    case "lshape":
      return <polygon points={pts([[-0.65, -1], [-0.15, -1], [-0.15, 0.5], [0.75, 0.5], [0.75, 1], [-0.65, 1]], s)} {...common} />;
    case "tshape":
      return <polygon points={pts([[-1, -1], [1, -1], [1, -0.5], [0.25, -0.5], [0.25, 1], [-0.25, 1], [-0.25, -0.5], [-1, -0.5]], s)} {...common} />;
    case "chevron":
      return <polygon points={pts([[0, -1], [1, 0.55], [0.55, 0.9], [0, 0.05], [-0.55, 0.9], [-1, 0.55]], s)} {...common} />;
    case "trapezoid":
      return <polygon points={pts([[-0.45, -0.7], [0.45, -0.7], [1, 0.7], [-1, 0.7]], s)} {...common} />;
    case "pie": {
      // circle with a 90° mouth pointing up
      const r = s, x = (r * Math.SQRT1_2).toFixed(2);
      return <path d={`M0,0 L${x},-${x} A${r},${r} 0 1 1 -${x},-${x} Z`} {...common} />;
    }
    case "crescent": {
      // horns point up
      const r = s, x = (0.9615 * r).toFixed(2), y = (-0.275 * r).toFixed(2);
      return <path d={`M-${x},${y} A${r},${r} 0 1 0 ${x},${y} A${r},${r} 0 0 1 -${x},${y} Z`} {...common} />;
    }
    case "semicircle": {
      // round side up
      const r = s, y = (0.35 * r).toFixed(2);
      return <path d={`M${-r},${y} A${r},${r} 0 0 1 ${r},${y} Z`} {...common} />;
    }
    default:
      return null;
  }
}

function FigureShape({ f }: { f: Figure }) {
  const cx = f.col * CELL + CELL / 2;
  const cy = f.row * CELL + CELL / 2;
  const s = 6.5; // half size
  const common = { fill: FILL[f.color], stroke: "#1f2328", strokeWidth: 0.8 };
  let shape;
  switch (f.shape) {
    case "diamond":
      shape = <polygon points={`0,${-s} ${s},0 0,${s} ${-s},0`} {...common} />;
      break;
    case "circle":
      shape = <circle r={s - 1} {...common} />;
      break;
    case "square":
      shape = <rect x={-s + 1.5} y={-s + 1.5} width={2 * s - 3} height={2 * s - 3} {...common} />;
      break;
    case "triangle":
      shape = <polygon points={`0,${-s} ${s},${s - 1} ${-s},${s - 1}`} {...common} />;
      break;
    case "arrow":
      // points up at rot 0
      shape = (
        <polygon
          points={`0,${-s} ${s},-0.5 2.5,-0.5 2.5,${s} -2.5,${s} -2.5,-0.5 ${-s},-0.5`}
          {...common}
        />
      );
      break;
    default:
      shape = <NewShape kind={f.shape} s={s} common={common} />;
  }
  return <g transform={`translate(${cx} ${cy}) rotate(${f.rot})`}>{shape}</g>;
}

/** One 4×4 picture. */
export function FrameSvg({ frame, size = 80, title }: { frame: Frame | null; size?: number; title?: string }) {
  const px = GRID * CELL;
  return (
    <svg
      viewBox={`-1 -1 ${px + 2} ${px + 2}`}
      width={size}
      height={size}
      role="img"
      aria-label={title ?? "picture"}
      className="block bg-white"
    >
      {Array.from({ length: GRID + 1 }, (_, i) => (
        <g key={i} stroke="#1f2328" strokeWidth={i === 0 || i === GRID ? 1.2 : 0.6}>
          <line x1={0} x2={px} y1={i * CELL} y2={i * CELL} />
          <line y1={0} y2={px} x1={i * CELL} x2={i * CELL} />
        </g>
      ))}
      {frame?.map((f, i) => <FigureShape key={i} f={f} />)}
      {!frame && (
        <text x={px / 2} y={px / 2 + 7} textAnchor="middle" fontSize={20} fontWeight={700} fill="#1f2328">
          ?
        </text>
      )}
    </svg>
  );
}
