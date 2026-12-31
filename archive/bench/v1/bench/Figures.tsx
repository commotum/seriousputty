import type { Boundary } from "./space";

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

export const boundaryMeaning = {
  Fixed: "Return the fixed value",
  Periodic: "Wrap to the opposite end",
  Reflective: "Mirror across the edge",
  Clamp: "Use the nearest edge",
  Strict: "Reject reads beyond the edge",
};

export function Edge({ policy, fixed }: { policy: Boundary; fixed: number }) {
  const target = { Periodic: 4, Reflective: 1, Clamp: 0, Strict: -1, Fixed: -1 }[policy];
  const end = 38 + 20 * target;
  return <svg viewBox="0 0 136 66" fill="currentColor" aria-hidden="true">
    {Array.from({ length: 5 }, (_, i) => (
      <rect key={i} x={30 + i * 20} y="37" width="16" height="16" opacity={target === i ? 1 : .22} />
    ))}
    <rect x="4" y="37" width="16" height="16" fill="none" stroke="currentColor" strokeDasharray="2 2" />
    {target >= 0 ? <>
      <path className="b-read" d={'M12 32V25 Q12 10 25 10 H' + (end - 13) + ' Q' + end + ' 10 ' + end + ' 25V31'}
        stroke="currentColor" strokeWidth="1.5" fill="none" pathLength="1" />
      <path d={'M' + (end - 4) + ' 27l4 5 4-5'} strokeWidth="1.5" fill="none" stroke="currentColor"/>
    </> : <>
      <path d="M12 32V11m-4 16 4 5 4-5" stroke="currentColor" strokeWidth="1.5" fill="none" />
      {policy === "Fixed"
        ? <text x="12" y="49" textAnchor="middle" fontSize="12" fontFamily="Sometype">{fixed}</text>
        : <path d="M8 41l8 8m0-8-8 8" stroke="currentColor" strokeWidth="1.5" />}
    </>}
  </svg>;
}
