import { drawGrid, framesFor } from "./grid.js";
import { bitAt, drawTrackFrame, dyadradsRows, trackBits } from "./tracks.js";
import { voxelPreview } from "./voxels.js";

function kindOf(seed,layout) {
  if (!seed.track) return "grid";
  return ["history","line",null,"volume"][layout.shape.length];
}

function scalarBits(bytes,first,last) {
  const bits = document.createElement("span");
  bits.className = "lagcounts-bits";
  bits.setAttribute("role","img");
  const values = [];
  for (let t=first; t<=last; t++) {
    const value = bitAt(bytes,t);
    const square = document.createElement("span");
    square.dataset.bit = value;
    square.title = "t = " + t + " · " + value;
    bits.append(square);
    values.push(value);
  }
  bits.setAttribute("aria-label","t = " + first + "–" + last + ", " + values.join(" "));
  return bits;
}

let playing;
// Keep every seed addressable while limiting rasterization to the visible part of the collection.
const nearby = new IntersectionObserver(records => {
  for (const {target,isIntersecting} of records) {
    if (!target.isConnected) continue;
    if (isIntersecting) target.mount();
    else target.release();
  }
},{rootMargin:"160px 0px"});

class SeedPlayback extends HTMLElement {
  connectedCallback() { nearby.observe(this); }
  disconnectedCallback() { nearby.unobserve(this); this.release(); }
}
customElements.define("seed-playback",SeedPlayback);

const controls = document.createElement("template");
controls.innerHTML = '<button class="play-image" type="button"><span class="seed-image"></span><span class="play-caption mono"></span></button><button type="button" class="seed-reset mono" hidden>Reset</button>';

export function seedPlayback(seed,layout) {
  const host = document.createElement("seed-playback");
  const kind = kindOf(seed,layout);
  host.dataset.kind = kind;
  const start = kind === "history" ? layout.prefix-1 : 0;
  const end = layout.frameCount-1;
  let t = start, timer = null, grids, canvas, voxel;
  host.append(controls.content.cloneNode(true));
  const button = host.firstElementChild, reset = host.lastElementChild;
  const image = button.firstElementChild, caption = button.lastElementChild;
  function status() {
    const action = timer !== null ? "Pause" : t === end ? "Replay" : "Play";
    const time = kind === "history" ? (t-layout.prefix+1) + "–" + t : String(t);
    caption.textContent = action + " · t = " + time;
    button.setAttribute("aria-label",action + " " + seed.name + ", t = " + time);
    button.setAttribute("aria-pressed",String(timer !== null));
    reset.hidden = t === start;
    host.dataset.time = t;
  }
  function paint() {
    if (kind === "grid") {
      if (!grids || t >= grids.length) grids = framesFor(seed,seed.sourceWidth,seed.originalRule,t === start ? 1 : layout.frameCount);
      drawGrid(canvas,grids[t]);
    } else if (kind === "line") drawTrackFrame(canvas,seed,layout,t);
    else if (kind === "volume") voxel.setFrame(t);
    else image.replaceChildren(scalarBits(trackBits(seed),t-layout.prefix+1,t));
  }
  host.mount = () => {
    if (image.firstChild) return;
    if (kind === "grid" || kind === "line") {
      canvas = document.createElement("canvas");
      image.append(canvas);
    } else if (kind === "volume") {
      voxel = voxelPreview(trackBits(seed),layout.shape,seed.name,t);
      image.append(voxel);
    }
    paint();
  };
  host.pause = () => {
    clearInterval(timer);
    timer = null;
    if (playing === host) playing = null;
    status();
  };
  host.release = () => {
    if (!image.firstChild) return;
    if (timer !== null) host.pause();
    image.replaceChildren();
    grids = canvas = voxel = null;
  };
  button.onclick = () => {
    host.mount();
    if (timer !== null) return host.pause();
    playing?.pause();
    playing = host;
    t = t === end ? start : t+1;
    if (t < end) timer = setInterval(() => {
      t++;
      if (t === end) host.pause();
      paint();
      status();
    },240);
    paint();
    status();
  };
  reset.onclick = () => { host.pause(); t=start; host.mount(); paint(); status(); button.focus({preventScroll:true}); };
  status();
  return host;
}

function scalarSequence(seed,layout) {
  const bytes = trackBits(seed);
  const sequence = document.createElement("div");
  sequence.className = "scalar-sequence";
  sequence.setAttribute("role","group");
  sequence.setAttribute("aria-label",seed.name + ", " + layout.frameCount + " successive bits, first " + layout.prefix + " are the seed");
  // The seed and the continuation share the same time axis. Place labels at intervals along it.
  for (let t=0; t<layout.frameCount;) {
    const end = Math.min(layout.frameCount,t === 0 ? layout.prefix : t+32);
    const group = document.createElement("span");
    group.className = "scalar-range";
    const label = document.createElement("span");
    label.className = "mono";
    label.textContent = t === 0 ? "Seed · t = 0–" + (end-1) : "t = " + t;
    group.append(scalarBits(bytes,t,end-1),label);
    t = end;
    sequence.append(group);
  }
  return sequence;
}

function episodeStates(seed,layout) {
  const kind = kindOf(seed,layout);
  if (kind === "history") return scalarSequence(seed,layout);
  const times = Array.from({length:layout.frameCount},(_,t)=>t);
  if (kind === "line") return dyadradsRows(seed,layout,times);
  const strip = document.createElement("div");
  strip.className = "spatial-sequence";
  const grids = kind === "grid" ? framesFor(seed,seed.sourceWidth,seed.originalRule,layout.frameCount) : null;
  for (const t of times) {
    const fig = document.createElement("figure");
    if (grids) {
      const canvas = document.createElement("canvas");
      drawGrid(canvas,grids[t]);
      canvas.setAttribute("role","img");
      canvas.setAttribute("aria-label",seed.name + ", t = " + t);
      fig.append(canvas);
    } else fig.append(voxelPreview(trackBits(seed),layout.shape,seed.name,t,false));
    const label = document.createElement("figcaption");
    label.className = "mono";
    label.textContent = "t = " + t;
    fig.append(label);
    strip.append(fig);
  }
  return strip;
}

class EpisodeStates extends HTMLElement {
  connectedCallback() { nearby.observe(this); }
  disconnectedCallback() { nearby.unobserve(this); this.release(); }
  mount() {
    if (!this.firstChild) this.append(episodeStates(this.entry.seed,this.entry.layout));
  }
  release() { if (this.firstChild) this.replaceChildren(); }
}
customElements.define("episode-states",EpisodeStates);

export function episodeSheet(entries,makeLabel,keyFor) {
  const sheet = document.createElement("div");
  sheet.className = "episode-sheet";
  sheet.tabIndex = 0;
  sheet.setAttribute("role","region");
  sheet.setAttribute("aria-label","Episodes. Scroll horizontally through time and vertically through episodes.");
  const body = document.createElement("div");
  body.className = "episode-body";
  sheet.append(body);
  for (const entry of entries) {
    const row = document.createElement("section");
    row.className = "episode-row";
    row.id = entry.id;
    row.dataset.key = keyFor(entry);
    const label = makeLabel(entry);
    label.classList.add("episode-label");
    const states = document.createElement("episode-states");
    states.entry = entry;
    states.className = "episode-states";
    states.dataset.kind = kindOf(entry.seed,entry.layout);
    states.style.setProperty("--steps",entry.layout.frameCount);
    if (states.dataset.kind === "line") states.style.setProperty("--native-width",entry.layout.shape[0] + "px");
    row.append(label,states);
    body.append(row);
  }
  // Trackpads and touch use native scrolling. A mouse can drag anywhere on the strip.
  let drag;
  sheet.addEventListener("pointerdown",event => {
    if (event.pointerType !== "mouse" || event.button !== 0 || !event.target.closest(".episode-states")) return;
    sheet.focus({preventScroll:true});
    drag = {x:event.clientX,y:event.clientY,left:sheet.scrollLeft,top:sheet.scrollTop};
    sheet.setPointerCapture(event.pointerId);
  });
  sheet.addEventListener("pointermove",event => {
    if (!drag) return;
    sheet.dataset.dragging = "";
    sheet.scrollTo(drag.left+drag.x-event.clientX,drag.top+drag.y-event.clientY);
  });
  sheet.addEventListener("lostpointercapture",() => {drag=null; delete sheet.dataset.dragging;});
  return sheet;
}
