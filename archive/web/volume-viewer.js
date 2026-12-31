import { catalogURL } from "./catalog.js";
import { trackBits } from "./tracks.js";
import { mountVoxelScene } from "./voxel-scene.js";
import { volumeTable } from "./volume-table.js";

export function mountVolumeViewer(parent,world,seed,state) {
  const layout = world.shapes[seed.sourceWidth];
  const bytes = trackBits(seed);
  const end = layout.frameCount-1;
  const root = document.createElement("section");
  root.className = "voxel-viewer";
  root.setAttribute("aria-label","Voxel viewer");
  root.innerHTML = `
    <div class="volume-controls mono"><div class="view-switch" role="group" aria-label="Volume view">
      <button data-view="solid">3D</button><button data-view="compare">Compare</button>
    </div></div>
    <div class="voxel-solid">
      <div class="voxel-stage"></div>
      <div class="orbit-tools mono"><span>Drag to rotate</span><button type="button">Reset view</button></div>
    </div>
    <div class="voxel-generations" hidden></div>
    <div class="voxel-playback mono" role="group" aria-label="Playback controls">
      <button id="back" aria-label="Previous frame">Prev</button><button id="play">Play</button>
      <button id="step" aria-label="Next frame">Next</button>
      <input id="time" type="range" aria-label="Generation" min="0" max="${end}" value="0" step="1"><output></output>
    </div>`;
  parent.append(root);
  const get = selector => root.querySelector(selector);
  let mode = state.view || "solid";
  let frame = 0, timer = null, scene;
  function stop() {
    clearInterval(timer);
    timer = null;
    get("#play").textContent = "Play";
    get("#play").setAttribute("aria-pressed","false");
  }
  function renderFrame() {
    scene ??= mountVoxelScene(get(".voxel-stage"),bytes,layout.shape,seed.name);
    scene.setFrame(frame);
    get("#time").value = frame;
    get("output").textContent = "t = " + frame + " / " + end;
    get("#back").disabled = frame === 0;
    get("#step").disabled = frame === end;
  }
  function showTable() {
    const table = volumeTable(world,seed,state,(compare,control) => {
      state.compare = compare;
      history.replaceState(history.state,"",catalogURL(state));
      showTable();
      get("#"+control)?.focus({preventScroll:true});
    });
    get(".voxel-generations").replaceChildren(table);
  }
  function showMode() {
    for (const button of root.querySelectorAll("[data-view]")) {
      button.setAttribute("aria-pressed",String(button.dataset.view === mode));
    }
    get(".voxel-solid").hidden = mode !== "solid";
    get(".voxel-generations").hidden = mode !== "compare";
    get(".voxel-playback").hidden = mode === "compare";
    if (mode === "compare") { stop(); showTable(); }
    else {
      get(".voxel-generations").replaceChildren();
      renderFrame();
      scene.redraw();
    }
  }
  for (const button of root.querySelectorAll("[data-view]")) {
    button.onclick = () => {
      mode = button.dataset.view;
      state.view = mode;
      history.replaceState(history.state,"",catalogURL(state));
      showMode();
    };
  }
  function seek(t) { stop(); frame=t; renderFrame(); }
  get(".orbit-tools button").onclick = () => scene.reset();
  get("#back").onclick = () => seek(frame-1);
  get("#step").onclick = () => seek(frame+1);
  get("#time").oninput = event => seek(Number(event.target.value));
  get("#play").onclick = () => {
    if (timer !== null) return stop();
    if (frame === end) { frame = 0; renderFrame(); }
    get("#play").textContent = "Pause";
    get("#play").setAttribute("aria-pressed","true");
    timer = setInterval(() => { frame++; renderFrame(); if (frame === end) stop(); },240);
  };
  showMode();
  return () => {stop(); scene?.dispose();};
}
