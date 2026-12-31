export const bit = (frame, row, col) => (frame[row] >> col) & 1;

export function kindAt(row, col, focus) {
  if (!focus) return "";
  const dr = Math.abs(row - focus.row);
  const dc = Math.abs(col - focus.col);
  if (dr === 0 && dc === 0) return "selected";
  if (dr + dc === 1) return "cardinal";
  if (dr === 1 && dc === 1) return "diagonal";
  return "";
}

export function inspect(frame, row, col, rule) {
  let cardinal = 0;
  let diagonal = 0;
  for (
    let r = Math.max(0, row - 1);
    r <= Math.min(frame.length - 1, row + 1);
    r++
  ) {
    for (
      let c = Math.max(0, col - 1);
      c <= Math.min(frame.length - 1, col + 1);
      c++
    ) {
      const kind = kindAt(r, c, { row, col });
      if (kind === "cardinal") cardinal += bit(frame, r, c);
      if (kind === "diagonal") diagonal += bit(frame, r, c);
    }
  }
  const self = bit(frame, row, col);
  const index = self + 2 * Number(cardinal >= 3) + 4 * Number(diagonal >= 3);
  return { self, cardinal, diagonal, index, result: (rule >> index) & 1 };
}

// Catalog seeds have deterministic initial states. Legacy sample links carry recorded tracks.
export function framesFor(seed, size, rule, count) {
  const recorded = seed.grids?.[size]?.[rule];
  if (recorded) return recorded.slice(0, count);
  const frames = [seed.initialStates[size]];
  while (frames.length < count) {
    const previous = frames[frames.length - 1];
    const next = [];
    for (let row = 0; row < size; row++) {
      let bits = 0;
      for (let col = 0; col < size; col++) {
        bits |= inspect(previous, row, col, rule).result << col;
      }
      next.push(bits);
    }
    frames.push(next);
  }
  return frames;
}

// PE serializes x down rows and y across columns.
export function drawGrid(canvas, frame, {focus = null, board = false} = {}) {
  const n = frame.length;
  const size = board ? 720 : n;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  const step = size / n;
  ctx.fillStyle = board ? "#1a1c1c" : "#dcd9d1";
  ctx.fillRect(0, 0, size, size);
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const on = bit(frame, r, c);
      const x = c * step, y = r * step;
      if (board || on) {
        ctx.fillStyle = board ? (on ? "#f9f4eb" : "#303232") : "#1a1c1c";
        const gap = board ? 1 : 0;
        ctx.fillRect(x + gap, y + gap, step - 2 * gap, step - 2 * gap);
      }
      const kind = kindAt(r, c, focus);
      if (kind) {
        ctx.strokeStyle = {selected:"#e75d60", cardinal:"#76a339", diagonal:"#417e95"}[kind];
        ctx.lineWidth = step * .095;
        const inset = ctx.lineWidth;
        ctx.strokeRect(x+inset,y+inset,step-2*inset,step-2*inset);
      }
    }
  }
}
