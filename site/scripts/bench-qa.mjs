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
  await visible(page, ".b-boundary .b-track > *, .b-shape h2 button, .b-shape .b-sign");
  await page.close();
}

async function motion(page) {
  await page.click(".b-boundary h2 button");
  await page.waitForFunction(() => !document.querySelector(".b-boundary").getAnimations().length);
  // Seek through the transition so even slow CI machines inspect early frames.
  const samples = await page.evaluate(async () => {
    const row = document.querySelector(".b-boundary");
    const next = document.querySelector(".b-shape h2");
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
  await page.waitForFunction(() => !document.querySelector(".b-boundary").getAnimations().length);
  await visible(page, ".b-boundary .b-slot");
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
const shapes = async page => page.$$eval(".b-shape-count", els => els.map(el => el.textContent));
const values = async page => page.$$eval(".b-length-card input", els => els.map(el => el.value));
const inspect = rank => '[aria-label^="Inspect ' + rank + 'D shapes"]';
const review = ".b-bar button:nth-child(2)";

async function addShape(page, rank, type = "values") {
  await page.click('[aria-label="Add shape group"]');
  assert.deepEqual(await page.$$eval(".b-shape .b-pick", els => els.map(el => el.textContent)),["0D","1D","2D","3D"]);
  await page.click('[aria-label="Rank ' + rank + '"]');
  if (!rank) return;
  const modes = ".b-length-card:has(+ .b-slot) .b-length-mode button";
  assert.deepEqual(await page.$$eval(modes, els => els.map(el=>el.textContent)),["Values","Range"]);
  if (type === "range") await page.click(modes + ":last-child");
  assert.equal(await page.evaluate(() => document.activeElement.ariaLabel),type === "values" ? "Lengths" : "From");
}

async function lengthModes(context) {
  const page = await open(context, 1440, 820, true);
  await page.click(".b-config .b-tags button:last-child");
  await addShape(page,2);
  const check = () => page.$eval(".b-length-card", card => {
    const inputs = [...card.querySelectorAll("input")];
    const modes = card.querySelector(".b-length-mode");
    const rect = card.getBoundingClientRect();
    const left = modes.firstElementChild.getBoundingClientRect();
    const right = modes.lastElementChild.getBoundingClientRect();
    for (const input of inputs) {
      const style = getComputedStyle(input);
      if (style.backgroundColor !== "rgba(0, 0, 0, 0)" || style.borderBottomWidth !== "1px") return null;
    }
    const editor = card.querySelector(".b-length-editor").getBoundingClientRect();
    const gap = left.top - inputs[0].getBoundingClientRect().bottom;
    if (Math.abs(rect.left+rect.right-left.left-right.right) > 1 ||
      Math.abs(rect.top+rect.bottom-editor.top-editor.bottom) > 1 || gap <= 0 || gap > 16) return null;
    return inputs[0].getBoundingClientRect().bottom;
  });
  const baseline = await check();
  assert.ok(baseline);
  const range = ".b-length-mode button:last-child", list = ".b-length-mode button:first-child";
  await page.click(range);
  assert.deepEqual(await values(page),["","",""]);
  assert.equal(await page.$(".b-shape input[placeholder]"),null);
  assert.equal(await check(),baseline);
  await page.keyboard.type("5");
  await page.click(list);
  await page.click(range);
  await page.click(".b-group-dimensions button:last-child");
  await page.click(".b-group-dimensions button:nth-child(2)");
  assert.deepEqual(await values(page),["5","",""]);
  await page.keyboard.press("Tab");
  await page.keyboard.type("12");
  await page.keyboard.press("Tab");
  await page.keyboard.type("2");
  await page.click(list);
  assert.deepEqual(await values(page),["5, 7, 9, 11"]);
  assert.deepEqual(await shapes(page),["3D [ 64 ]"]);
  await page.click(range);
  assert.deepEqual(await values(page),["5","12","2"]);
  await page.click(list);
  await page.keyboard.down("Control");
  await page.keyboard.press("a");
  await page.keyboard.up("Control");
  await page.keyboard.sendCharacter("7, 10, 12");
  await page.click(range);
  assert.deepEqual(await values(page),["","",""]);
  await page.click(list);
  assert.deepEqual(await values(page),["7, 10, 12"]);
  await page.close();
}

async function desktop(context, directory) {
  const page = await open(context, 1440, 820);
  await motion(page);
  await page.click('[aria-label="Add boundary"]');
  await page.keyboard.press("Enter");
  await page.keyboard.sendCharacter("0, 1, 2");
  await page.keyboard.press("Enter");
  await visible(page, ".b-boundary .b-track > *");
  await page.click(".b-shape h2 button");
  await page.waitForFunction(() => !document.querySelector(".b-shape").getAnimations().length);
  await visible(page,".b-shape .b-slot");
  await addShape(page,2);
  assert.deepEqual(await values(page),[""]);
  assert.equal(await page.$(".b-config select"),null);
  assert.equal(await page.$eval(".b-shape input:focus:placeholder-shown", input => input.placeholder),"5, 10, 15");
  assert.deepEqual(await shapes(page),[]);
  await page.keyboard.type("12.5");
  assert.equal(await page.$(".b-shape input:placeholder-shown"),null);
  await page.click(review);
  await page.waitForFunction(() => document.activeElement.ariaInvalid === "true");
  assert.match(await count(page),/ 0 environments/);
  await page.keyboard.press("Escape");
  await addShape(page,2);
  await page.keyboard.sendCharacter("8, 12, 8");
  await page.keyboard.press("Enter");
  assert.deepEqual(await values(page),["8, 12"]);
  await visible(page, ".b-shape-count");
  await page.click(inspect(2));
  await visible(page, ".b-inspect-head, .b-inspect .b-track");
  await page.click('.b-shape-card[data-index="1"]');
  assert.deepEqual(await shapes(page),["2D [ 3 ]"]);
  assert.equal(await count(page),"[ 9 environments ]");
  await page.click(review);
  assert.deepEqual(await page.$$eval(".b-spec h2", els => els.map(el => el.textContent)), ["8 × 8","12 × 8","12 × 12"]);
  const plan = await download(page,directory);
  assert.equal(plan.environments,9);
  assert.deepEqual(plan.spaces[0].exclude,[[8,12]]);
  assert.deepEqual(plan.spaces[0].sizes,[{axes:["x"],values:[8,12]},{axes:["y"],values:[8,12]}]);
  assert.deepEqual(plan.spaces[0].boundaries.map(b=>b.value),[0,1,2]);
  await page.close();
}

async function separate(context, directory) {
  const page = await open(context, 1440, 820, true);
  await page.click('[aria-label="Add boundary"]');
  await page.keyboard.press("Enter");
  await page.keyboard.type("0");
  await page.keyboard.press("Enter");
  await page.click(".b-boundary h2 button");
  await page.click(".b-shape h2 button");
  for (const [rank, length] of [[1,"123"],[2,"11"],[3,"5"]]) {
    await addShape(page,rank);
    await page.keyboard.type(length);
    await page.keyboard.press("Enter");
  }
  await visible(page,".b-shape .b-track > *, .b-shape-count");
  assert.deepEqual(await shapes(page),["1D [ 1 ]","2D [ 1 ]","3D [ 1 ]"]);
  await addShape(page,2);
  await page.keyboard.type("15");
  await page.keyboard.press("Enter");
  assert.deepEqual(await shapes(page),["1D [ 1 ]","2D [ 2 ]","3D [ 1 ]"]);
  await page.click(".b-length-card:nth-child(4) .b-remove");
  await addShape(page,0);
  assert.equal(await page.evaluate(() => document.activeElement.ariaLabel),"0D scalar");
  assert.equal(await count(page),"[ 4 environments ]");
  await page.click('[aria-label="Add shape group"]');
  assert.ok(await page.$eval('[aria-label="Rank 0"]', el => el.disabled));
  await page.keyboard.press("Escape");
  await page.click('[aria-label="Remove scalar"]');
  await page.click(review);
  assert.deepEqual(await page.$$eval(".b-spec h2", els => els.map(el => el.textContent)),["123","11 × 11","5 × 5 × 5"]);
  const spec = await download(page,directory);
  assert.equal(spec.environments,3);
  assert.deepEqual(spec.spaces.map(s => s.sizes.map(axis => axis.values)),[[[123]],[[11],[11]],[[5],[5],[5]]]);
  await page.close();
}

async function shared(context, directory) {
  const page = await open(context, 1440, 900, true);
  await page.click(".b-boundary .b-slot");
  await page.click(".b-boundary .b-pick:nth-child(2)");
  await page.click(".b-boundary h2 button");
  await page.click(".b-shape h2 button");
  await addShape(page,1,"range");
  assert.deepEqual(await values(page),["","",""]);
  await page.keyboard.type("5");
  await page.click(".b-shape h2 button");
  await page.click(review);
  await page.waitForFunction(() => document.activeElement.ariaLabel === "To");
  await visible(page,".b-length-error");
  await page.keyboard.type("30");
  await page.keyboard.press("Enter");
  assert.deepEqual(await values(page),["5","30","1"]);
  assert.equal(await count(page),"[ 26 environments ]");
  assert.deepEqual(await shapes(page),["1D [ 26 ]"]);
  await page.click(".b-group-dimensions button:nth-child(2)");
  await page.click(".b-group-dimensions button:nth-child(3)");
  assert.deepEqual(await shapes(page),["1D [ 26 ]","2D [ 676 ]","3D [ 17,576 ]"]);
  await addShape(page,1);
  await page.keyboard.sendCharacter("5, 31");
  await page.keyboard.press("Enter");
  assert.deepEqual(await shapes(page),["1D [ 27 ]","2D [ 676 ]","3D [ 17,576 ]"]);
  await page.focus('[aria-label="To"]');
  await page.keyboard.type("38");
  assert.deepEqual(await values(page),["5","38","1","5, 31"]);
  await page.keyboard.press("Escape");
  assert.deepEqual(await values(page),["5","30","1","5, 31"]);
  await page.click(inspect(3));
  await page.click('.b-shape-card[data-index="1"]');
  await page.click(inspect(2));
  await page.click('.b-shape-card[data-index="1"]');
  assert.deepEqual(await shapes(page),["1D [ 27 ]","2D [ 675 ]","3D [ 17,575 ]"]);
  await page.click(".b-inspect-head button");
  assert.deepEqual(await shapes(page),["1D [ 27 ]","2D [ 676 ]","3D [ 17,575 ]"]);
  await page.keyboard.down("Meta");
  await page.keyboard.press("z");
  await page.keyboard.up("Meta");
  assert.deepEqual(await shapes(page),["1D [ 27 ]","2D [ 675 ]","3D [ 17,575 ]"]);
  await page.keyboard.down("Meta");
  await page.keyboard.down("Shift");
  await page.keyboard.press("z");
  await page.keyboard.up("Shift");
  await page.keyboard.up("Meta");
  assert.deepEqual(await shapes(page),["1D [ 27 ]","2D [ 676 ]","3D [ 17,575 ]"]);
  await page.click(".b-shape h2 button");
  await page.click(".b-length-preview");
  assert.deepEqual(await values(page),["5","30","1","5, 31"]);
  await page.reload({waitUntil:"networkidle2"});
  await page.click(".replica-hamburger");
  await page.click(".replica-menu-row");
  await page.click(".b-length-preview");
  assert.deepEqual(await values(page),["5","30","1","5, 31"]);
  await page.click(review);
  const spec = await download(page,directory);
  assert.equal(spec.environments,18278);
  assert.deepEqual(spec.spaces.find(s => s.axes.length === 4).exclude,[[5,5,6]]);
  assert.equal(spec.spaces.find(s => s.axes.length === 3).sizes[0].values.length,26);
  assert.deepEqual(spec.spaces.filter(s => s.axes.length === 2).map(s => s.sizes[0].values.length),[26,1]);
  await page.close();
}

async function large(context) {
  const page = await open(context, 1366, 768, true);
  await page.click(".b-shape h2 button");
  await addShape(page,3,"range");
  await page.keyboard.type("1");
  await page.keyboard.press("Tab");
  await page.keyboard.type("256");
  await page.keyboard.press("Enter");
  await visible(page,".b-shape-count");
  await page.click(inspect(3));
  await visible(page, ".b-inspect-head, .b-inspect .b-track");
  await page.click('[aria-label="Next shapes"]');
  await page.waitForSelector('.b-shape-card[tabindex="0"]:not([data-index="0"])');
  await page.focus('.b-shape-card[tabindex="0"]');
  await page.keyboard.press("End");
  await page.waitForFunction(() => document.activeElement.dataset.index === "16777215");
  assert.equal(await page.evaluate(() => document.activeElement.textContent), "256 × 256 × 256");
  await page.keyboard.press("Home");
  await page.waitForFunction(() => document.activeElement.dataset.index === "0");
  assert.ok(await page.$$eval(".b-shape-card", cards => cards.length < 64));
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(() => document.activeElement.title), "Inspect 3D shapes");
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
  await run(lengthModes);
  await run(desktop);
  await run(separate);
  await run(shared);
  await run(large);
  await run(context => constants(context, 1366, 768, "0, 1, 2, 3, 4, 5"));
  assert.deepEqual(errors, []);
  console.log("Bench passed at 1440 and 1366 px on " + url);
} finally {
  await browser.close();
}
