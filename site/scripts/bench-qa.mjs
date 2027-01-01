import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import puppeteer from "puppeteer-core";

const url = new URL("/bench/", process.env.LOCAL_BASE_URL || "http://localhost:3000").href;
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", headless: true,
});
const errors = [];

async function open(context, width, height, reduced = false) {
  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));
  const mobile = width < 700;
  await page.setViewport({width, height, isMobile:mobile, hasTouch:mobile});
  if (reduced) await page.emulateMediaFeatures([{name:"prefers-reduced-motion", value:"reduce"}]);
  await page.goto(url, {waitUntil:"networkidle2"});
  await page.evaluate(async () => { await document.fonts.ready; });
  return page;
}

async function visible(page, selector) {
  const boxes = await page.$$eval(selector, nodes => {
    const pane = document.querySelector(".b-page").getBoundingClientRect();
    const overlays = [...document.querySelectorAll(".replica-menu, .b-bar")].map(el => el.getBoundingClientRect());
    return nodes.map(node => {
      const box = node.getBoundingClientRect();
      const row = node.closest(".b-track")?.getBoundingClientRect() ?? pane;
      return box.width > 0 && box.height > 0 && box.left >= row.left - 1 && box.right <= row.right + 1 &&
        box.top >= pane.top - 1 && box.bottom <= pane.bottom + 1 &&
        overlays.every(other => box.bottom <= other.top || box.top >= other.bottom ||
          box.right <= other.left || box.left >= other.right);
    });
  });
  assert.ok(boxes.length && boxes.every(Boolean), selector + " must be fully visible");
}

async function constants(context, width, height, values) {
  const page = await open(context, width, height);
  await page.click(".b-axes h2 button");
  await page.click(".b-boundary h2 button");
  await page.waitForFunction(() => !document.querySelector(".b-boundary").getAnimations().length);
  await page.click('[aria-label="Add boundary"]');
  await page.keyboard.press("Enter");
  const field = await page.$eval("input.b-value", el => {
    const style = getComputedStyle(el);
    return {focused:el === document.activeElement, placeholder:getComputedStyle(el, "::placeholder").opacity,
      fill:style.backgroundColor, outline:style.outlineStyle, border:style.borderWidth, shadow:style.boxShadow};
  });
  assert.deepEqual(field, {focused:true, placeholder:"0", fill:"rgb(255, 255, 255)",
    outline:"none", border:"0px", shadow:"none"});
  await page.keyboard.sendCharacter(values);
  await page.keyboard.press("Enter");
  assert.ok(await page.evaluate(() => document.activeElement.matches("input.b-value:focus") &&
    document.activeElement.selectionStart === document.activeElement.selectionEnd));
  assert.ok(await page.$eval(".b-page", el => el.getBoundingClientRect().bottom >= innerHeight - 1));
  assert.ok(await page.$eval(".b-boundary .b-track", el => el.lastElementChild.offsetTop > el.firstElementChild.offsetTop));
  await visible(page, ".b-boundary .b-track > *");
  await page.close();
}

async function addAfterConstant(context) {
  const page = await open(context, 1440, 820);
  const plus = ".b-boundary .b-slot";
  const track = ".b-boundary .b-track";
  await page.click(".b-tags button:nth-child(2)");
  await page.waitForFunction(() => !document.querySelector(".b-boundary").getAnimations().length);
  await page.click(plus);
  await page.keyboard.press("Enter");
  await page.keyboard.type("7");
  const start = await page.$eval(track, el => el.firstElementChild.getBoundingClientRect().left);
  await page.click(plus);
  const frames = await page.$eval(track, el => {
    const card = el.querySelector('[data-card="Constant 7"]');
    const picker = el.querySelector(".b-picker");
    const slides = [...card.getAnimations(), ...picker.getAnimations()];
    const gap = parseFloat(getComputedStyle(el).columnGap);
    const frames = [0, 80, 180, 550].map(time => {
      for (const slide of slides) { slide.pause(); slide.currentTime = time; }
      const {left, right} = card.getBoundingClientRect();
      return {left, error:Math.abs(picker.getBoundingClientRect().left - right - gap)};
    });
    slides.forEach(slide => slide.finish());
    return frames;
  });
  assert.ok(Math.abs(frames[0].left - start) < 1 && frames[0].left > frames.at(-1).left);
  assert.ok(frames.every(f => f.error < 1), "Constant slides with the picker without pressing Enter");
  // A list expands only after the click. The new picker follows all the values.
  await page.keyboard.press("Enter");
  await page.keyboard.sendCharacter("-1, 0.5");
  await page.click(plus);
  assert.deepEqual(await page.$$eval(track + " > [data-card]", cards => cards.map(c => c.dataset.card)),
    ["Constant 7", "Constant -1", "Constant 0.5"]);
  assert.ok(await page.$(track + " > .b-picker:nth-child(4) .b-pick:focus"));
  await page.close();
}

async function motion(page) {
  await page.click(".b-axes h2 button");
  await page.waitForFunction(() => !document.querySelector(".b-axes").getAnimations().length);
  // Seek through the transition so even slow CI machines inspect early frames.
  const samples = await page.evaluate(async () => {
    const row = document.querySelector(".b-axes");
    const next = document.querySelector(".b-boundary h2");
    const before = next.getBoundingClientRect().top;
    row.querySelector("h2 button").click();
    await Promise.resolve();
    const body = row.querySelector(".b-field-content");
    const animations = [...row.getAnimations(), ...body.getAnimations()];
    const duration = animations[0].effect.getTiming().duration;
    const frames = [];
    for (let time = 0; time <= duration; time += 5) {
      for (const animation of animations) {
        animation.pause();
        animation.currentTime = time;
      }
      const slot = body.querySelector(".b-slot").getBoundingClientRect();
      const heading = next.getBoundingClientRect().top;
      const visible = Number(getComputedStyle(body).opacity) > 0;
      frames.push({visible, moved:heading - before, overlap:visible && slot.bottom > heading});
    }
    for (const animation of animations) animation.finish();
    return {duration, frames};
  });
  assert.ok(samples.duration <= 200);
  assert.ok(!samples.frames[0].visible && samples.frames.at(-1).visible);
  assert.ok(!samples.frames.some(frame => frame.overlap));
  assert.ok(samples.frames.find(frame => frame.visible).moved > .8 * samples.frames.at(-1).moved);
  await page.waitForFunction(() => !document.querySelector(".b-axes").getAnimations().length);
  await visible(page, ".b-axes .b-slot");
}

async function download(page, directory) {
  await page.click(".b-download");
  for (let i = 0; i < 50; i++) {
    await delay(50);
    try { return JSON.parse(await readFile(join(directory, "space.json"), "utf8")); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
  }
  assert.fail("Missing space.json");
}

const count = async page => page.$eval(".b-count", el => el.textContent.trim());
const axes = page => page.$$eval(".b-axes-card", els => els.map(el => el.dataset.card));
const review = ".b-bar button:nth-child(2)";
const add = ".b-axes .b-slot";
const pick = n => ".b-axes .b-pick:nth-child(" + n + ")";

async function choose(page, n) {
  await page.click(add);
  await page.click(pick(n));
}

// Check the motion itself, including transient clipping between resting states.
async function resize(context) {
  const page = await open(context, 1440, 820);
  const result = await page.evaluate(async () => {
    const config = document.querySelector(".b-config");
    const row = config.querySelector(".b-axes");
    const rect = el => el.getBoundingClientRect();
    const width = () => Math.round(rect(config.querySelector(".b-head")).width);
    async function change(selector, sample = false) {
      config.querySelector(selector).click();
      await new Promise(requestAnimationFrame);
      const animations = config.getAnimations({subtree:true});
      const frames = [];
      if (sample) {
        for (const animation of animations) animation.pause();
        for (const t of [0,80,180,300,550]) {
          for (const animation of animations) animation.currentTime = t;
          const cards = [...row.querySelector(".b-track").children];
          const sign = rect(config.querySelector(".b-head .b-sign"));
          frames.push({
            left:rect(row.querySelector("h2")).left,
            next:rect(config.querySelector(".b-boundary h2")).top,
            outside:cards.map(rect).some(box => box.left < 0 || box.right > innerWidth),
            lines:new Set(cards.map(card => card.offsetTop)).size,
            underSign:document.elementsFromPoint(sign.right - 2, sign.top + sign.height / 2)
              .some(el => el.matches(".b-mini")),
          });
        }
      }
      animations.forEach(animation => animation.finish());
      await new Promise(requestAnimationFrame);
      return frames;
    }
    const initial = width();
    for (const rank of [0, 1, 2, 3]) {
      await change(".b-axes .b-slot");
      await change('[data-axes="' + rank + '"]');
    }
    const grow = await change(".b-axes .b-slot", true);
    await change('[data-axes="v"]');
    const full = width();
    const wrap = await change(".b-axes .b-slot", true);
    await change(".b-axes .b-picker .b-remove");
    const fold = await change(".b-axes .b-sign", true);
    const compact = width();
    const previews = [...row.querySelectorAll(".b-axes-card")].map(rect);
    const spare = previews[0].left - rect(row).left;
    const pitch = previews[1].left - previews[0].left;
    const collapse = await change(".b-head .b-sign", true);
    const closed = width();
    await change(".b-head .b-sign");
    await change(".b-axes .b-sign");
    const reopened = width();
    const remove = await change(".b-axes-card:nth-child(2) .b-remove", true);
    return {initial, grow, full, wrap, fold, compact, spare, pitch, collapse, closed, reopened, remove};
  });
  const {initial, grow, full, wrap, fold, compact, closed, reopened, remove} = result;
  assert.ok(initial <= closed && closed < compact && compact < full);
  // Five previews start in column four, leaving one empty column after (+).
  assert.ok(Math.abs(result.spare - 3 * result.pitch) < 1);
  assert.deepEqual([initial, full, compact, closed], [437, 1360, 899, 668]);
  assert.ok(result.collapse.every(frame => !frame.underSign), "Space previews stay clear of the moving +");
  assert.equal(reopened,full);
  assert.ok(grow[0].left > grow[1].left && grow[1].left > grow.at(-1).left);
  for (const frames of [fold,remove])
    assert.ok(frames[0].left < frames[1].left && frames[1].left < frames.at(-1).left);
  assert.ok([grow,fold,remove].flat().every(f => !f.outside && f.lines === 1));
  assert.ok(wrap[0].next < wrap[1].next && wrap[1].next < wrap.at(-1).next);
  assert.equal(wrap.at(-1).lines,2);
  await page.close();
}

async function checkPicker(page, field) {
  const boxes = await page.$$eval(field + " .b-pick", buttons => buttons.map(button => {
    const label = document.createRange();
    label.selectNodeContents(button);
    const style = getComputedStyle(button);
    return {x:button.offsetLeft, y:button.offsetTop, width:button.offsetWidth,
      fit:label.getBoundingClientRect().width + parseFloat(style.paddingLeft) + parseFloat(style.paddingRight)};
  }));
  const fit = Math.max(...boxes.map(box => box.fit));
  assert.ok(boxes.every(box => Math.abs(box.width - fit) < 1), field + " fits the widest padded label");
  if (field === ".b-axes") {
    const [a,b,c,d,n,v] = boxes;
    assert.ok([b,c,d].every(box => box.x === a.x) && a.y < b.y && b.y < c.y && c.y < d.y);
    assert.ok(n.x === v.x && n.x > a.x + a.width && n.y === b.y && v.y === c.y);
  }
}

async function desktop(context, directory) {
  const page = await open(context, 1440, 820);
  assert.deepEqual(await page.$$eval(".b-field", fields => fields.map(f =>
    [f.dataset.field, f.querySelector("h2 button").ariaExpanded])), [["Axes","true"],["Boundary","false"]]);
  assert.equal(await count(page), "[ 0 spaces ]");
  assert.equal(await page.$(".b-config select, .b-length-card, .b-shapes, .b-shape"), null);
  await motion(page);
  await page.click(add);
  assert.deepEqual(await page.$$eval(".b-axes .b-pick", els => els.map(el => el.textContent)),
    ["T + 0D", "T + 1D", "T + 2D", "T + 3D", "T + ND", "T + V"]);
  await visible(page, ".b-axes .b-pick, .b-axes .b-slot, .b-boundary h2 button");
  await checkPicker(page, ".b-axes");
  await page.keyboard.press("Enter");
  assert.equal(await count(page), "[ 1 space ]");
  await page.click(add);
  assert.equal(await page.$eval(pick(1), el => el.disabled), true);
  for (const [key, label] of [["ArrowRight","T + ND"], ["ArrowDown","T + V"], ["ArrowLeft","T + 2D"]]) {
    await page.keyboard.press(key);
    assert.equal(await page.evaluate(() => document.activeElement.textContent), label);
  }
  await page.keyboard.press("Enter");
  await choose(page, 2);
  await choose(page, 4);
  const labels = ["T + 0D","T + 2D","T + 1D","T + 3D"];
  assert.deepEqual(await axes(page), labels);
  await page.click(".b-boundary h2 button");
  await page.waitForFunction(() => !document.querySelector(".b-boundary").getAnimations().length);
  await page.click('[aria-label="Add boundary"]');
  await checkPicker(page, ".b-boundary");
  await page.keyboard.press("Enter");
  await page.keyboard.sendCharacter("0, 1, 2");
  await page.keyboard.press("Enter");
  await visible(page, ".b-boundary .b-track > *, .b-axes .b-track > *");
  assert.equal(await count(page), "[ 10 spaces ]");
  await page.click(review);
  assert.deepEqual(await page.$$eval(".b-spec h2", els => els.map(el => el.textContent)), labels);
  const plan = await download(page,directory);
  assert.equal(plan.count,10);
  assert.equal(plan.schema, "seriousputty.space.v3");
  assert.deepEqual(plan.spaces.map(s => s.spatial_ndim),[0,2,1,3]);
  assert.deepEqual(plan.spaces[0],{spatial_ndim:0,coordinates:"cartesian",boundaries:[null]});
  assert.deepEqual(plan.spaces[1].boundaries.map(b=>b.value),[0,1,2]);
  await page.close();
}

async function custom(context, directory) {
  const page = await open(context, 1366, 768, true);
  await choose(page,2);
  await choose(page,6);
  await choose(page,5);
  const input = ".b-dimension input";
  const style = await page.$eval(input, el => {
    const css = getComputedStyle(el);
    return [el === document.activeElement, el.value, el.placeholder, css.backgroundColor, css.borderBottomWidth];
  });
  assert.deepEqual(style, [true,"","","rgba(0, 0, 0, 0)","1px"]);
  await page.keyboard.type("1");
  await page.keyboard.press("Enter");
  assert.match(await page.$eval('[role="alert"]', el => el.textContent), /already selected/);
  await page.keyboard.press("Backspace");
  await page.keyboard.type("2.5");
  await page.click(".b-axes h2 button");
  await page.click(review);
  await page.waitForSelector(".b-dimension input:focus[aria-invalid=true]", {timeout:3000});
  await visible(page, ".b-dimension, .b-dimension [role=alert]");
  await page.keyboard.type("6");
  await page.keyboard.press("Enter");
  assert.deepEqual(await axes(page),["T + 1D","T + V","T + 6D"]);
  await page.click('[aria-label="Change T + 6D"]');
  await page.keyboard.press("Enter");
  assert.equal(await page.$eval(input, el => el.value),"6");
  await page.keyboard.type("9");
  await page.keyboard.press("Escape");
  assert.deepEqual(await axes(page),["T + 1D","T + V","T + 6D"]);
  await page.click(".b-boundary h2 button");
  await page.click(".b-boundary .b-slot");
  await page.click(".b-boundary .b-pick:nth-child(2)");
  await page.click(review);
  const plan = await download(page,directory);
  assert.equal(plan.count,3);
  assert.deepEqual(plan.spaces,[
    {spatial_ndim:1, coordinates:"cartesian", boundaries:[{policy:"wrap"}]},
    {spatial_ndim:1, coordinates:"relational", boundaries:[null]},
    {spatial_ndim:6, coordinates:"cartesian", boundaries:[{policy:"wrap"}]},
  ]);
  await page.close();
}

async function history(context) {
  const page = await open(context, 1440, 820, true);
  await choose(page,1);
  await choose(page,4);
  await page.click('[aria-label="Change T + 0D"]');
  await page.click(pick(5));
  await page.keyboard.type("8");
  await page.click(".b-axes h2 button");
  assert.deepEqual(await axes(page),["T + 8D","T + 3D"]);
  await page.click('[aria-label="Expand T + 8D"]');
  await page.click('[aria-label="Remove T + 3D"]');
  await page.keyboard.down("Meta");
  await page.keyboard.press("z");
  assert.deepEqual(await axes(page),["T + 8D","T + 3D"]);
  await page.keyboard.down("Shift");
  await page.keyboard.press("z");
  await page.keyboard.up("Shift");
  await page.keyboard.up("Meta");
  assert.deepEqual(await axes(page),["T + 8D"]);
  await page.click(".b-head h1 button");
  await page.click(".b-mini");
  for (const i of [1,2,3,4,6]) await choose(page,i);
  assert.ok(await page.$eval(".b-axes .b-track", el => el.lastElementChild.offsetTop > el.firstElementChild.offsetTop));
  await visible(page, ".b-axes .b-track > *, .b-boundary h2 button, .b-boundary .b-sign");
  const labels = await axes(page);
  await page.reload({waitUntil:"networkidle2"});
  await page.click(".replica-hamburger");
  await page.click(".replica-menu-row");
  assert.deepEqual(await axes(page),labels);
  await page.close();
}

async function run(test) {
  const directory = await mkdtemp(join(tmpdir(), "bench-qa-"));
  const context = await browser.createBrowserContext({downloadBehavior:{policy:"allow", downloadPath:directory}});
  try { await test(context, directory); }
  finally {
    await context.close();
    await rm(directory, {recursive:true, force:true});
  }
}

try {
  await run(resize);
  await run(addAfterConstant);
  await run(desktop);
  await run(custom);
  await run(history);
  await run(context => constants(context, 1366, 768, "0, 1, 2, 3, 4, 5"));
  assert.deepEqual(errors, []);
  console.log("Bench passed at 1440 and 1366 px on " + url);
} finally {
  await browser.close();
}
