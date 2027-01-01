import type { Axes, Boundary, Policy } from "./space";

export function Shape({ values, scale }: { values: number[]; scale: number }) {
  const [x, y, z] = values;
  const k = 80 / scale;
  if (!values.length) return <svg aria-hidden="true" viewBox="-60 -50 120 100">
    <rect x="-9" y="-9" width="18" height="18" fill="currentColor" />
  </svg>;
  if (values.length <= 2) {
    const width = Math.max(1, k * x);
    const height = Math.max(1, k * (y || 1));
    return <svg aria-hidden="true" viewBox="-60 -50 120 100">
      <rect x={-width / 2} y={-height / 2} width={width} height={height} fill="currentColor" />
    </svg>;
  }
  // Orthographic projection. All items in one gallery use the same camera and scale.
  const a = Math.max(.9, k * x / 2);
  const b = Math.max(.9, k * y / 2);
  const h = Math.max(.9, k * z / 2);
  const c = Math.sqrt(3) / 2;
  const back = [(b - a) * c / 2, -(a + b) / 4 - h / 2];
  const left = [back[0] - b * c, back[1] + b / 2];
  const right = [back[0] + a * c, back[1] + a / 2];
  const front = [-back[0], -back[1] - h];
  const down = ([u, v]: number[]) => [u, v + h];
  return <svg aria-hidden="true" viewBox="-60 -50 120 100">
    <polygon points={[back, right, down(right), down(front), down(left), left].join(" ")} fill="#bfc0b6" />
    <polygon points={[right, down(right), down(front), front].join(" ")} fill="#a5a69d" />
    <polygon points={[back, right, front, left].join(" ")} fill="#d8d8ce" />
  </svg>;
}

// These proportions only draw the point, line, plane and volume icons.
const samples = [[], [11], [7, 7], [5, 5, 5]];

export function AxisDiagram({axes}: {axes: Axes}) {
  if (axes === "v") return <svg aria-hidden="true" viewBox="-60 -50 120 100" fill="currentColor">
    <path d="M-36 -12 L4 -32 L35 -2 L-12 26 Z M-36 -12 L35 -2 M35 -2 L25 34"
      stroke="currentColor" strokeWidth="2.4" fill="none" />
    {[[-36,-12],[4,-32],[35,-2],[-12,26],[25,34]].map(([x,y]) =>
      <circle key={x} cx={x} cy={y} r="7" />)}
  </svg>;
  const values = samples[axes];
  if (values) return <Shape values={values} scale={values[0] || 1} />;
  return <svg aria-hidden="true" viewBox="-60 -50 120 100" fill="currentColor">
    <text textAnchor="middle" y=".34em" fontFamily="SuisseBPIntl, sans-serif"
      fontSize={Math.min(76, 160 / String(axes).length)}>{axes}</text>
  </svg>;
}

export const boundaryMeaning: Record<Policy, string> = {
  constant: "Use the same value for every exterior cell",
  wrap: "Copy cells from the opposite side",
  edge: "Repeat the nearest edge cell",
  reflect: "Mirror the cells without repeating the edge cell",
  symmetric: "Mirror the cells, repeating the edge cell",
};

// Interior cells 0–4. Each entry supplies the next position to the left,
// starting at −1. Rotate the same path for the matching read on the right.
const leftSources: Record<Policy, number[]> = {
  constant: [],
  wrap: [4],
  edge: [0, 0],
  reflect: [1, 2],
  symmetric: [0, 1],
};

function Flow({from, to, rise}: {from: number; to: number; rise: number}) {
  const radius = Math.min(10, (from - to) / 2);
  return <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path className="b-read" pathLength="1"
      d={`M${from} -12 V${radius - rise} q0 ${-radius} ${-radius} ${-radius} H${to + radius} q${-radius} 0 ${-radius} ${radius} V-13`} />
    <path d={`M${to - 4.5} -18 l4.5 5 4.5 -5`} />
  </g>;
}

export function BoundaryDiagram({boundary, pending = false}: {boundary: Boundary; pending?: boolean}) {
  const sources = leftSources[boundary.policy];
  // Reflect mirrors through the end cell. Symmetric mirrors half a cell farther out.
  const mirrorX = boundary.policy === "reflect" ? 40 : boundary.policy === "symmetric" ? 50 : null;
  const value = !pending && boundary.policy === "constant" ? String(boundary.value) : "";
  return <svg viewBox="-90 -48 180 96" fill="currentColor" aria-hidden="true">
    {[0, 1, 2, 3, 4].map(i =>
      <rect key={i} x={(i - 2) * 20 - 8} y="-8" width="16" height="16"
        opacity={sources.includes(i) || sources.includes(4 - i) ? 1 : .24} />)}
    {[-1, 1].map(side => <g key={side}>
      {Array.from({length:sources.length || 1}, (_, i) =>
        <rect key={i} x={side * (60 + i * 20) - 8} y="-8" width="16" height="16"
          fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray="2.4 1.6" />)}
      {mirrorX !== null && <g transform={`translate(${side * mirrorX} 0)`}>
        {/* Cover the adjacent dashed edge before drawing the mirror axis. */}
        <line y1="-18" y2="18" stroke="var(--replica-black)" strokeWidth="6.5" />
        <line y1="-18" y2="18" stroke="currentColor" strokeWidth="1.2" />
      </g>}
      {boundary.policy === "constant"
        ? <text x={side * 60} y="4" textAnchor="middle" fontFamily="Sometype"
            fontSize={value.length === 2 ? 10 : 13}>{value.length > 2 ? "c" : value}</text>
        : <g transform={side === -1 ? undefined : "rotate(180)"}>
            {sources.map((source, i) =>
              <Flow key={i} from={(source - 2) * 20} to={-60 - i * 20}
                rise={sources.length === 1 ? 38 : 28 + i * 16} />)}
          </g>}
    </g>)}
  </svg>;
}
