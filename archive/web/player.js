import { bit, drawGrid, framesFor, inspect, kindAt } from "./grid.js";

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const field = (key, label) =>
  "<div><dt>" + label + '</dt><dd data-field="' + key + '"></dd></div>';
const select = (id, text, options) =>
  "<label>" +
  text +
  ' <span class="select-wrap"><select class="control-select" id="' +
  id +
  '">' +
  options
    .map(
      ([value, label]) => '<option value="' + value + '">' + label + "</option>"
    )
    .join("") +
  "</select></span></label>";

export function openPlayer(
  main,
  world,
  seed,
  initialWidth,
  initialRule,
  remember
) {
  let n = initialWidth,
    rule = initialRule,
    t = 0;
  let row = Math.floor(n / 2),
    col = Math.floor(n / 2);
  let timer = null;
  const loadFrames = () => framesFor(seed, n, rule, world.shapes[n].frameCount);
  let frames = loadFrames();
  const $ = (selector) => main.querySelector(selector);
  const set = (name, value) => {
    $('[data-field="' + name + '"]').textContent = value;
  };
  main.innerHTML = `
    <article class="player">
      <div class="player-title"><h1>${seed.name}</h1></div>
      <div class="player-body">
        <figure class="board-pane">
          <canvas id="board" tabindex="0" role="group" aria-label="State grid"></canvas>
          <figcaption class="legend mono"><span class="selected">Cell</span> <span class="cardinal">Cardinal</span> <span class="diagonal">Diagonal</span></figcaption>
        </figure>
        <section class="inspection" aria-label="Cell inspector">
          <div class="options">${select("shape", "Grid", [[11,"11 × 11"],[15,"15 × 15"]])}
            ${select("rule", "Rule", seed.rules.map(r => [r,String(r)]))}</div>
          <p class="mono" data-field="mode"></p><h2 data-field="coords"></h2>
          <dl class="details">${field("self","Current value")}${field("cardinal","Cardinal neighbors")}${field("diagonal","Diagonal neighbors")}</dl>
          <p class="mono">Rule <span data-field="rule"></span> · lookup bits 0–7</p>
          <div class="table-bits"></div><p data-field="result"></p>
        </section>
      </div>
      <section class="sequence"><h2>Sequence view</h2><p class="mono" data-field="stride"></p>
        <p data-field="address"></p><div class="strip-wrap" tabindex="0" role="region" aria-label="Flattened state"><div class="strip"></div></div>
      </section>
      <details class="source"><summary>Episode source</summary><dl>${field("replay","Replay")}${field("layout","Layout")}
        ${seed.episode ? `<div><dt>Original episode</dt><dd>${seed.episode}</dd></div>` : ""}
        <div><dt>Seed</dt><dd>${seed.family}${seed.rng ? " · RNG " + seed.rng : ""}${seed.catalogIndex === null ? "" : " · catalog index " + seed.catalogIndex}</dd></div>
        <div><dt>Ankos</dt><dd>${world.ankos}</dd></div></dl></details>
    </article>
    <div class="rail playback" aria-label="Playback controls">
      <button id="back" aria-label="Previous frame">Prev</button><button id="play">Play</button><button id="step" aria-label="Next frame">Step</button>
      <input id="time" type="range" min="0" step="1" aria-label="Frame"><span data-field="time"></span>
    </div>`;
  const board = $("#board"),
    strip = $(".strip"),
    wrap = $(".strip-wrap");
  const slider = $("#time");
  $("#shape").value = n;
  $("#rule").value = rule;

  function stop() {
    if (timer !== null) clearInterval(timer);
    timer = null;
    $("#play").textContent = "Play";
    $("#play").setAttribute("aria-pressed", "false");
  }

  function updateStrip(frame, center) {
    if (strip.children.length !== n * n) {
      strip.innerHTML = "";
      for (let i = 0; i < n * n; i++) {
        const token = document.createElement("button");
        token.type = "button";
        token.dataset.i = i;
        token.tabIndex = -1;
        strip.append(token);
      }
    }
    Array.from(strip.children).forEach((token, i) => {
      const r = Math.floor(i / n),
        c = i % n,
        value = bit(frame, r, c);
      const kind = kindAt(r, c, { row, col });
      token.className = ["token", value ? "on" : "", kind].join(" ");
      token.textContent = value;
      token.title =
        "Cell (" +
        (r - Math.floor(n / 2)) +
        ", " +
        (c - Math.floor(n / 2)) +
        "), frame index " +
        i +
        ", offset " +
        (i - row * n - col) +
        " from selection, value " +
        value;
      token.setAttribute("aria-label", token.title);
    });
    if (center) {
      const selected = strip.children[row * n + col];
      const box = selected.getBoundingClientRect();
      const viewport = wrap.getBoundingClientRect();
      wrap.scrollLeft +=
        box.left - viewport.left - (wrap.clientWidth - box.width) / 2;
    }
  }

  function render(center = false) {
    const list = frames,
      frame = list[t],
      last = t === list.length - 1;
    const layout = world.shapes[n],
      half = Math.floor(n / 2);
    const cell = inspect(frame, row, col, rule);
    const i = row * n + col;
    drawGrid(board, frame, { board: true, focus: { row, col } });
    set(
      "mode",
      !seed.episode ? "Catalog replay" :
        n === seed.sourceWidth && rule === seed.originalRule ? "Manifest episode" : "Controlled replay"
    );
    board.setAttribute(
      "aria-label",
      "State grid. Selected cell x " +
        (row - half) +
        ", y " +
        (col - half) +
        ", value " +
        cell.self +
        ". Arrow keys move the selection."
    );
    set("time", t + " / " + (list.length - 1));
    set("coords", "Cell (" + (row - half) + ", " + (col - half) + ")");
    set("self", cell.self);
    set(
      "cardinal",
      cell.cardinal + " / 4 active · bit " + Number(cell.cardinal >= 3)
    );
    set(
      "diagonal",
      cell.diagonal + " / 4 active · bit " + Number(cell.diagonal >= 3)
    );
    set("rule", rule);
    $(".table-bits").innerHTML = Array.from(
      { length: 8 },
      (_, j) =>
        '<span title="Lookup bit ' +
        j +
        '"' +
        (j === cell.index ? ' class="active"' : "") +
        ">" +
        ((rule >> j) & 1) +
        "</span>"
    ).join("");
    if (last) {
      set(
        "result",
        "Final recorded state. This neighborhood selects bit " +
          cell.index +
          " (" +
          cell.result +
          "). The export ends here."
      );
    } else {
      const next = bit(list[t + 1], row, col);
      set(
        "result",
        "Lookup bit " +
          cell.index +
          " gives " +
          cell.result +
          ". At t = " +
          (t + 1) +
          " this cell " +
          (next === cell.self ? "stays " : "changes to ") +
          next +
          "."
      );
    }
    set("stride", "One row = " + n + " tokens");
    if (last) {
      set(
        "address",
        "Frame index " +
          i +
          " · final target state. This frame has no input sequence position."
      );
    } else {
      const offset = t * n * n + i;
      set(
        "address",
        "Frame index " +
          i +
          " · sequence index " +
          (layout.prefix + offset) +
          " · RoPE position " +
          (layout.firstPosition + offset) +
          " · PE coordinates [" +
          [t + 1, row - half, col - half, 0].join(", ") +
          "]"
      );
    }
    set(
      "replay",
      !seed.episode ? `Ankos structured catalog entry ${seed.catalogIndex} at ${seed.sourceWidth}×${seed.sourceWidth}. The catalog preview uses rule ${seed.originalRule}.` :
      n === seed.sourceWidth && rule === seed.originalRule
        ? "Original PE episode"
        : "Controlled replay using the original seed recipe and RNG. Source grid " +
            seed.sourceWidth +
            " × " +
            seed.sourceWidth +
            ", source rule " +
            seed.originalRule +
            "."
    );
    set("layout", layout.stream + " · fixed-zero boundary");
    updateStrip(frame, center);
    $("#back").disabled = t === 0;
    $("#step").disabled = last;
    slider.max = list.length - 1;
    slider.value = t;
    slider.setAttribute(
      "aria-valuetext",
      "Frame " + t + " of " + (list.length - 1)
    );
  }

  function changeFrame(value) {
    stop();
    t = clamp(value, 0, frames.length - 1);
    render();
  }

  function selectCell(r, c) {
    row = clamp(r, 0, n - 1);
    col = clamp(c, 0, n - 1);
    render(true);
  }

  board.addEventListener("click", (event) => {
    const box = board.getBoundingClientRect();
    selectCell(
      Math.floor(((event.clientY - box.top) * n) / box.height),
      Math.floor(((event.clientX - box.left) * n) / box.width)
    );
  });
  function move(event) {
    const dirs = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    };
    const d = dirs[event.key];
    if (d) {
      event.preventDefault();
      selectCell(row + d[0], col + d[1]);
    }
  }
  board.addEventListener("keydown", move);
  wrap.addEventListener("keydown", move);
  strip.addEventListener("click", (event) => {
    const item = event.target.closest("button");
    if (item) {
      const i = Number(item.dataset.i);
      selectCell(Math.floor(i / n), i % n);
    }
  });
  $("#play").addEventListener("click", () => {
    if (timer !== null) {
      stop();
      return;
    }
    if (t === frames.length - 1) {
      t = 0;
      render();
    }
    $("#play").textContent = "Pause";
    $("#play").setAttribute("aria-pressed", "true");
    timer = setInterval(() => {
      t++;
      render();
      if (t >= frames.length - 1) stop();
    }, 400);
  });
  $("#back").addEventListener("click", () => changeFrame(t - 1));
  $("#step").addEventListener("click", () => changeFrame(t + 1));
  slider.addEventListener("input", () => changeFrame(Number(slider.value)));
  $("#rule").addEventListener("change", (event) => {
    rule = Number(event.target.value);
    frames = loadFrames();
    remember(n, rule);
    changeFrame(0);
  });
  $("#shape").addEventListener("change", (event) => {
    stop();
    const previousHalf = Math.floor(n / 2);
    n = Number(event.target.value);
    frames = loadFrames();
    const shift = Math.floor(n / 2) - previousHalf;
    t = clamp(t, 0, frames.length - 1);
    remember(n, rule);
    selectCell(row + shift, col + shift);
  });
  render(true);
  return stop;
}
