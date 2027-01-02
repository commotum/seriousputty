import assert from "node:assert/strict";
import puppeteer from "puppeteer-core";

const url = new URL("/bench/", process.env.LOCAL_BASE_URL || "http://localhost:3000").href;
// The main Bench suite samples motion. Here we exercise the resting layout,
// including touch devices on both sides of the site's grid breakpoints.
const screens = [
  [320, 568, true], [568, 320, true], [640, 260, true], [375, 667, true], [390, 844, true],
  [844, 390, true], [768, 1024, true], [1024, 768, true],
  [1000, 700, false], [1366, 768, false], [1920, 1080, false], [3440, 720, false], [3440, 1440, false],
];
const axes = ["T + 0D", "T + 1D", "T + 2D", "T + 3D", "T + 7D", "T + V"];
const policies = ["Constant -1", "Constant 0.5", "Wrap", "Edge", "Reflect", "Symmetric"];
const build = ".b-bar button:first-child";
const review = ".b-bar button:nth-child(2)";
const menu = ".replica-hamburger";
const addAxis = ".b-axes .b-slot";
const addBoundary = ".b-boundary .b-slot";

// Panels may extend below the fold. Their cards, text and controls must
// still fit their containers without clipping or colliding with neighbors.
async function layout(page, state) {
  const problems = await page.evaluate(() => {
    const problems = [];
    const visible = selector => [...document.querySelectorAll(selector)].filter(el => el.getClientRects().length);
    const describe = el => el.className + " " + (el.ariaLabel || el.textContent.trim().slice(0, 20));
    function inside(el, parent) {
      const r = el.getBoundingClientRect(), box = parent.getBoundingClientRect();
      if (r.left < box.left - 1 || r.right > box.right + 1 || r.top < box.top - 1 || r.bottom > box.bottom + 1)
        problems.push(describe(el) + " outside " + describe(parent));
    }
    // The error region is a transparent overlay. Measure the actual message.
    function bounds(el) {
      if (!el.matches("[role=alert]")) return el.getBoundingClientRect();
      const label = document.createRange();
      label.selectNodeContents(el);
      return label.getBoundingClientRect();
    }
    function separate(nodes) {
      nodes.forEach((el, i) => {
        const r = bounds(el);
        for (const other of nodes.slice(i + 1)) {
          const b = bounds(other);
          if (r.left < b.right - 1 && b.left < r.right - 1 && r.top < b.bottom - 1 && b.top < r.bottom - 1)
            problems.push(describe(el) + " overlaps " + describe(other));
        }
      });
    }
    // Measure against the site grid independently of the editor's sizing rules.
    const root = getComputedStyle(document.documentElement);
    function pixels(name) {
      const value = root.getPropertyValue(name).trim();
      return parseFloat(value) * (value.endsWith("rem") ? parseFloat(root.fontSize) : 1);
    }
    const margin = pixels("--ll-grid-margin"), gap = pixels("--ll-grid-gap");
    const pitch = (innerWidth - 2 * margin + gap) / Number(root.getPropertyValue("--ll-col-count"));
    function onGrid(el) {
      const {left, right} = bounds(el);
      for (const inset of [left, innerWidth - right]) {
        const column = Math.round((inset - margin) / pitch);
        if (!(column >= 0 && Math.abs(inset - margin - column * pitch) < 1))
          problems.push(describe(el) + " off grid at inset " + inset);
      }
    }
    for (const row of visible(".b-config > .b-head, .b-field")) {
      onGrid(row);
      const {left, right} = bounds(row);
      if (Math.abs(left + right - innerWidth) > 1) problems.push(describe(row) + " off center");
    }
    for (const rail of visible(".b-head .b-track")) onGrid(rail);
    for (const card of visible(".b-field .b-track > *")) {
      const folded = card.closest(".b-field").dataset.compact === "true";
      const span = (folded ? 1 : 2) + Number(innerWidth < 500);
      const {left, width} = bounds(card);
      const slot = span * pitch - gap;
      if (Math.abs(width - slot) < 1) onGrid(card);
      else {
        // Height-constrained editors still center on their allocated columns.
        const origin = left - (slot - width) / 2 - margin;
        if (folded || width > slot || width < 130 || Math.abs(origin - Math.round(origin / pitch) * pitch) > 1)
          problems.push(describe(card) + " off its " + span + "-column slot");
      }
    }
    for (const el of visible("html, .b-page, .b-track, .b-pick, .b-caption, .b-spec, .b-policies, .b-result, .b-download")) {
      const r = el.getBoundingClientRect();
      if (el.scrollWidth > el.clientWidth + 1 || r.left < -1 || r.right > innerWidth + 1)
        problems.push(describe(el) + " overflows horizontally");
    }
    for (const track of visible(".b-track")) {
      separate([...track.children]);
      for (const card of track.children) {
        inside(card, track);
        for (const el of card.querySelectorAll("button, input, label, [role=alert], .b-caption")) inside(el, card);
        separate([...card.querySelectorAll(".b-pick, .b-remove, input, [role=alert]")]);
      }
    }
    for (const row of visible(".b-head, .b-field, .b-result, .b-bar, .b-policies"))
      separate([...row.children].filter(el => el.getClientRects().length));
    const previews = visible(".b-mini");
    if (previews.length) {
      const heading = bounds(document.querySelector(".b-head h1"));
      const sign = bounds(document.querySelector(".b-head .b-sign"));
      if (Math.abs(bounds(previews[0]).top - heading.top) > 1 ||
          previews.some(el => bounds(el).left < sign.right - 1))
        problems.push("Space previews must start beside the heading and wrap to the right of the toggle");
    }
    // Check the automatic reveal before the next pointer action can scroll.
    const overlays = visible(".replica-menu, .b-bar");
    for (const el of visible(".b-pick:enabled, input:focus, [role=alert]")) {
      const r = bounds(el);
      if (r.top < -1 || r.bottom > innerHeight + 1) problems.push(describe(el) + " outside viewport");
      separate([el, ...overlays]);
    }
    const bar = document.querySelector(".b-bar").getBoundingClientRect();
    if (bar.left < 0 || bar.right > innerWidth || bar.bottom > innerHeight) problems.push("View bar clipped");
    return problems;
  });
  assert.deepEqual(problems, [], state);
}

// The first four selected ranks share their cells and palette at every preview size.
async function axisArt(page, selector) {
  const {cells, faces, rank} = await page.$$eval(selector, ([point, row, plane, volume, custom]) => {
    const fill = el => getComputedStyle(el).fill;
    const cells = [point, row, plane].map(card => [...card.querySelectorAll("rect")].map(el => {
      const {x, y, width, height} = el.getBoundingClientRect();
      return {x, y, width, height, fill:fill(el)};
    }));
    const faces = [...volume.querySelectorAll("polygon")].map(fill);
    const text = custom.querySelector("svg text");
    return {cells, faces, rank:[text.textContent, getComputedStyle(text).fontWeight]};
  });
  assert.deepEqual(rank, ["7D", "700"], selector + " custom rank");
  const paper = "rgb(249, 244, 235)";
  assert.deepEqual(cells.map(group => group.length), [1, 5, 9]);
  const side = cells[0][0].width;
  assert.ok(side > 0 && cells.flat().every(cell => cell.fill === paper &&
    Math.abs(cell.width - side) < .05 && Math.abs(cell.height - side) < .05), selector + " equal square cells");
  const gaps = (group, axis) => {
    const starts = [...new Set(group.map(cell => cell[axis]))].sort((a, b) => a - b);
    return starts.slice(1).map((start, i) => start - starts[i] - side);
  };
  const spacing = [gaps(cells[1], "x"), gaps(cells[2], "x"), gaps(cells[2], "y")];
  assert.deepEqual(spacing.map(group => group.length), [4, 2, 2]);
  const min = Math.min(...spacing.flat());
  assert.ok(min > 0 && Math.max(...spacing.flat()) - min < .05, selector + " consistent grid gaps");
  // Seven voxels are visible. The eighth projects directly behind the center one.
  const voxel = [paper, "rgb(224, 220, 211)", "rgb(198, 194, 186)"];
  assert.deepEqual(faces.sort(), Array(7).fill(voxel).flat().sort(), selector + " shaded voxel faces");
}

async function cardGaps(page) {
  const gaps = await page.evaluate(labels => labels.flatMap(label => {
    const card = document.querySelector('.b-field [data-card="' + label + '"]');
    // Only compare interior cells, excluding dashed exterior reads.
    const cells = [...card.querySelectorAll("rect")].filter(el => getComputedStyle(el).fill !== "none")
      .map(el => el.getBoundingClientRect());
    const row = cells.filter(cell => cell.top === cells[0].top).sort((a, b) => a.left - b.left);
    return row.slice(1).map((cell, i) => ({label, gap:cell.left - row[i].right, width:card.getBoundingClientRect().width}));
  }), ["T + 1D", "T + 2D", "Wrap", "Symmetric", "Reflect"]);
  assert.equal(gaps.length, 4 + 2 + 3 * 4);
  for (const {label, gap, width} of gaps)
    assert.ok(gap > 0 && Math.abs(gap - width * 3 / 234) < .01, label + " gap scales from 3px at 234px");
}

// Scroll vertically as a user can, then hit-test the control before sending
// a real pointer event. A covered button must not pass via a DOM click.
async function target(page, selector, label) {
  const point = await page.$$eval(selector, (nodes, label) => {
    const el = nodes.find(node => node.getClientRects().length && (!label || node.textContent.trim() === label));
    if (!el || el.disabled) return "missing or disabled";
    el.scrollIntoView({block:"center", inline:"nearest", behavior:"instant"});
    const r = el.getBoundingClientRect();
    const x = r.x + r.width / 2, y = r.y + r.height / 2;
    const hit = document.elementFromPoint(x, y);
    if (!el.contains(hit)) return "covered by " + (hit?.className || "viewport edge");
    return {x, y};
  }, label);
  assert.equal(typeof point, "object", [selector, label, point].join(" "));
  return point;
}

async function exercise(page, touch) {
  async function press(selector, label) {
    const {x, y} = await target(page, selector, label);
    if (touch) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    // View changes restore the saved scroll offset on the next frame.
    await page.evaluate(() => new Promise(requestAnimationFrame));
  }
  const text = selector => page.$eval(selector, el => el.textContent.trim());
  const labels = selector => page.$$eval(selector, els => els.map(el => el.textContent.trim()));
  const count = async n => assert.equal(await text(".b-count"), "[ " + n + " spaces ]");
  async function enter(value) {
    await page.keyboard.sendCharacter(value);
    await page.keyboard.press("Enter");
  }
  async function menuAction(label) {
    await press(menu);
    await press(".replica-menu-row", label);
  }
  async function foldSpace(previews, state) {
    const width = () => page.$eval(".b-config > .b-head", el => el.getBoundingClientRect().width);
    const before = await width();
    await press(".b-head .b-sign");
    assert.equal((await page.$$(".b-mini")).length, previews);
    assert.ok(await width() <= before + 1, state + " widened the panel");
    await layout(page, state);
  }

  await count(0);
  await layout(page, "empty editor");
  await foldSpace(0, "empty folded space");
  await press(".b-head .b-sign");
  await press(review);
  assert.equal(await page.$eval(".b-download", el => el.disabled), true);
  await layout(page, "empty review");
  await press(build);

  await press(addAxis);
  await layout(page, "axes picker");
  await page.keyboard.press("ArrowRight");
  assert.equal(await text(":focus"), "T + ND");
  await page.keyboard.press("Escape");
  assert.equal(await page.$(".b-picker"), null);
  for (const option of ["0", "1", "2", "3", "n", "v"]) {
    await press(addAxis);
    await press('.b-pick[data-axes="' + option + '"]');
    if (option === "0") {
      await foldSpace(1, "folded space with one axis");
      await press(".b-mini");
    }
    if (option === "n") {
      await enter("1");
      assert.match(await text("[role=alert]"), /already selected/);
      await layout(page, "invalid dimension");
      await page.keyboard.press("Backspace");
      await enter("7");
    }
  }
  assert.deepEqual(await labels(".b-axes .b-caption"), axes);
  await axisArt(page, ".b-axes-card");
  await press(".b-axes .b-sign");
  await layout(page, "folded axes");
  await axisArt(page, ".b-axes-card");
  await press(".b-axes .b-face");
  await foldSpace(axes.length, "folded space");
  await axisArt(page, ".b-mini");
  await press(".b-mini");
  await press(".b-count");
  assert.match(await text(".b-review"), /Add a boundary/);
  await layout(page, "review without boundaries");
  await page.keyboard.press("Escape");
  await page.evaluate(() => new Promise(requestAnimationFrame));

  await press(".b-tags button", "Boundary");
  assert.equal(await page.$eval(".b-axes", el => el.hidden), true);
  await press(addBoundary);
  await layout(page, "boundary picker");
  await press(".b-boundary .b-pick", "Constant");
  await enter("x");
  assert.match(await text("[role=alert]"), /numbers/);
  await layout(page, "invalid constant");
  await page.keyboard.press("Backspace");
  // The next + must commit both constants and open a picker in one tap.
  await page.keyboard.sendCharacter("-1, 0.5");
  for (const policy of policies.slice(2)) {
    await press(addBoundary);
    await press(".b-boundary .b-pick", policy);
  }
  await count(27);
  await press(".b-tags button", "Boundary");
  await layout(page, "all cards");
  await cardGaps(page);
  await press(".b-boundary h2 button");
  await press(".b-axes h2 button");
  await layout(page, "both rows folded");
  await cardGaps(page);
  await foldSpace(axes.length, "folded space from two folded rows");
  await press(".b-mini");
  await press(".b-tags button", "Axes");
  assert.equal(await page.$eval(".b-boundary", el => el.hidden), true);
  await press('[aria-label="Remove T + 7D"]');
  await count(21);
  await menuAction("Undo");
  await count(27);
  await menuAction("Redo");
  await count(21);
  await menuAction("Undo");

  await press(review);
  await layout(page, "full review");
  assert.deepEqual(await labels(".b-spec h2"), axes);
  await axisArt(page, ".b-spec");
  const results = await page.$$eval(".b-policies", rows =>
    rows.map(row => [...row.querySelectorAll("span")].map(el => el.textContent.trim())));
  assert.deepEqual(results, [["No spatial boundary"], policies, policies, policies, policies, policies.slice(0, 2)]);
  await target(page, ".b-download");
  await press(build);
  await page.reload({waitUntil:"networkidle2"});
  await count(0);
  await press(menu);
  await target(page, "a.replica-menu-row");
  await page.keyboard.press("Escape");
  await press(menu);
  assert.equal(await page.$eval(".replica-menu-nav", nav => nav.scrollTop), 0);
  await press(".replica-menu-row", "Resume last space");
  await count(27);
  await layout(page, "resumed draft");
  await menuAction("Reset space");
  await count(0);
  await layout(page, "reset editor");
}

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", headless: true,
});
try {
  for (const [width, height, touch] of screens) {
    const context = await browser.createBrowserContext();
    const size = width + "×" + height + (touch ? " touch" : " mouse");
    try {
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.setViewport({width, height, isMobile:touch, hasTouch:touch});
      await page.emulateMediaFeatures([{name:"prefers-reduced-motion", value:"reduce"}]);
      await page.goto(url, {waitUntil:"networkidle2"});
      await page.evaluate(async () => { await document.fonts.ready; });
      await exercise(page, touch);
      assert.deepEqual(errors, []);
      console.log("Bench passed at " + size);
    } catch (error) {
      throw new Error("Bench failed at " + size, {cause:error});
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
