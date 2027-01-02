import type { Axes, Boundary, Policy } from "./space";

const cellSize = 18;
const cos30 = Math.sqrt(3) / 2;
const shapeColors = {top:"#d8d8ce", left:"#bfc0b6", right:"#a5a69d"};
const voxelColors = {top:"currentColor", left:"#e0dcd3", right:"#c6c2ba"};

// Scale from a 3px gap on the 234px reference card. Each SVG has its own viewBox and inset.
function cardGap(viewBoxWidth: number, widthPercent: number) {
  const referenceSvgWidth = 234 * widthPercent / 100;
  return 3 * viewBoxWidth / referenceSvgWidth;
}

export function Shape({ values, scale }: { values: number[]; scale: number }) {
  const [x, y, z] = values;
  const k = 80 / scale;
  if (!values.length) return rectangle(cellSize, cellSize);
  if (values.length <= 2) {
    return rectangle(Math.max(1, k * x), Math.max(1, k * (y || 1)));
  }
  const edge = (length: number) => Math.max(.9, k * length / 2);
  return <svg aria-hidden="true" viewBox="-60 -50 120 100">
    {boxFaces(edge(x), edge(y), edge(z), shapeColors)}
  </svg>;
}

function rectangle(width: number, height: number) {
  return <svg aria-hidden="true" viewBox="-60 -50 120 100">
    <rect x={-width / 2} y={-height / 2} width={width} height={height} fill="currentColor" />
  </svg>;
}

// Orthographic projection with the same camera for every shape.
function boxFaces(a: number, b: number, h: number, colors: typeof shapeColors) {
  const back = [(b - a) * cos30 / 2, -(a + b) / 4 - h / 2];
  const left = [back[0] - b * cos30, back[1] + b / 2];
  const right = [back[0] + a * cos30, back[1] + a / 2];
  const front = [-back[0], -back[1] - h];
  const down = ([u, v]: number[]) => [u, v + h];
  return <>
    <polygon points={[back, right, down(right), down(front), down(left), left].join(" ")} fill={colors.left} />
    <polygon points={[right, down(right), down(front), front].join(" ")} fill={colors.right} />
    <polygon points={[back, right, front, left].join(" ")} fill={colors.top} />
  </>;
}

function cells(columns: number, rows: number, gap: number) {
  const pitch = cellSize + gap;
  return Array.from({length: columns * rows}, (_, i) => {
    const x = (i % columns - (columns - 1) / 2) * pitch;
    const y = (Math.floor(i / columns) - (rows - 1) / 2) * pitch;
    return <rect key={i} x={x - cellSize / 2} y={y - cellSize / 2} width={cellSize} height={cellSize} />;
  });
}

// In this isometric view of a 2 × 2 × 2 volume, the front voxel hides the back one.
const voxelCenters = [[0,0], [0,-1], [cos30,-.5], [cos30,.5], [0,1], [-cos30,.5], [-cos30,-.5]];
function voxels(gap: number) {
  const radius = 48;
  const edge = (radius - gap / cos30) / 3;
  const pitch = radius - edge;
  const cube = boxFaces(edge, edge, edge, voxelColors);
  return voxelCenters.map(([x,y], i) =>
    <g key={i} transform={`translate(${x * pitch} ${y * pitch})`}>{cube}</g>);
}

function axisMark(axes: Axes, gap: number) {
  if (axes === 0) return cells(1, 1, gap);
  if (axes === 1) return cells(5, 1, gap);
  if (axes === 2) return cells(3, 3, gap);
  if (axes === 3) return voxels(gap);
  if (axes === "v") return <>
    <path d="M-36 -12 L4 -32 L35 -2 L-12 26 Z M-36 -12 L35 -2 M35 -2 L25 34"
      stroke="currentColor" strokeWidth="2.4" fill="none" />
    {[[-36,-12],[4,-32],[35,-2],[-12,26],[25,34]].map(([x,y]) =>
      <circle key={x} cx={x} cy={y} r="7" />)}
  </>;
  const label = axes + "D";
  return <text textAnchor="middle" y=".355em" fontFamily="SuisseBPIntl, sans-serif" fontWeight={700}
    fontSize={Math.min(51, 160 / label.length)}>{label}</text>;
}

const axisWidths = {card:66, folded:62, mini:75, review:100};

export function AxisDiagram({axes, size}: {axes: Axes; size: keyof typeof axisWidths}) {
  const width = axisWidths[size];
  return <svg aria-hidden="true" viewBox="-60 -50 120 100" width={`${width}%`} fill="currentColor">
    {axisMark(axes, cardGap(120, width))}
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

const boundaryWidth = 89;
const boundaryPitch = 20;
const boundaryCell = boundaryPitch - cardGap(180, boundaryWidth);

function boundarySquare(center: number) {
  return {x:center - boundaryCell / 2, y:-boundaryCell / 2, width:boundaryCell, height:boundaryCell};
}

export function BoundaryDiagram({boundary, pending = false}: {boundary: Boundary; pending?: boolean}) {
  const sources = leftSources[boundary.policy];
  // Reflect mirrors through the end cell. Symmetric mirrors half a cell farther out.
  const mirrorX = boundary.policy === "reflect" ? 40 : boundary.policy === "symmetric" ? 50 : null;
  const value = !pending && boundary.policy === "constant" ? String(boundary.value) : "";
  return <svg viewBox="-90 -48 180 96" width={`${boundaryWidth}%`} fill="currentColor" aria-hidden="true">
    {[0, 1, 2, 3, 4].map(i =>
      <rect key={i} {...boundarySquare((i - 2) * boundaryPitch)}
        opacity={sources.includes(i) || sources.includes(4 - i) ? 1 : .24} />)}
    {[-1, 1].map(side => <g key={side}>
      {Array.from({length:sources.length || 1}, (_, i) =>
        <rect key={i} {...boundarySquare(side * (3 + i) * boundaryPitch)}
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
              <Flow key={i} from={(source - 2) * boundaryPitch} to={-(3 + i) * boundaryPitch}
                rise={sources.length === 1 ? 38 : 28 + i * 16} />)}
          </g>}
    </g>)}
  </svg>;
}
