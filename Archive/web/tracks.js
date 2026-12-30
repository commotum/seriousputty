// Native PE axis order is t, x, y, z. Each track is one contiguous little-bit-first stream.
const decoded = new WeakMap();
const ink = "#383a39";
const paper = "#dcd9d1";

export function trackBits(seed) {
  if (!decoded.has(seed)) {
    decoded.set(seed, Uint8Array.from(atob(seed.track), char => char.charCodeAt(0)));
  }
  return decoded.get(seed);
}

export function bitAt(bytes, index) {
  return (bytes[Math.floor(index / 8)] >>> (index % 8)) & 1;
}

export function shapeLabel(layout) {
  return layout.shape.length ? layout.shape.join("×") : layout.prefix + "-bit history";
}

function surface(canvas, width, height) {
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext("2d");
}

function drawLine(canvas, bytes, start, length) {
  const ctx = surface(canvas, length, 1);
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, length, 1);
  ctx.fillStyle = ink;
  for (let x = 0; x < length; x++) {
    if (bitAt(bytes, start + x)) ctx.fillRect(x, 0, 1, 1);
  }
}

function timeLabel(first,last = first) {
  return first === last ? "t = " + first : "t = " + first + "–" + last;
}

export function drawTrackFrame(canvas, seed, layout, t) {
  const bytes = trackBits(seed);
  if (layout.shape.length !== 1) throw new RangeError("Expected a 1D track");
  const [width] = layout.shape;
  drawLine(canvas,bytes,t*width,width);
  canvas.className = "track-line";
  canvas.style.setProperty("--native-width",width + "px");
  canvas.setAttribute("role","img");
  canvas.setAttribute("aria-label",seed.name + ", " + timeLabel(t));
}

// A Dyadrads state is one unbroken line of x cells. Space between rows denotes time.
export function dyadradsRows(seed,layout,frames) {
  const list = document.createElement("span");
  list.className = "dyadrads-states";
  list.setAttribute("role","list");
  list.setAttribute("aria-label",seed.name + " generations");
  list.style.setProperty("--native-width",layout.shape[0] + "px");
  for (const t of frames) {
    const row = document.createElement("span");
    row.className = "dyadrads-state";
    row.setAttribute("role","listitem");
    const time = document.createElement("span");
    time.className = "state-time mono";
    time.textContent = timeLabel(t);
    time.setAttribute("aria-hidden","true");
    const canvas = document.createElement("canvas");
    drawTrackFrame(canvas,seed,layout,t);
    row.append(time,canvas);
    list.append(row);
  }
  return list;
}
