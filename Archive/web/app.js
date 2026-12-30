import { seedPlayback, episodeSheet } from "./seed-views.js";
import { openPlayer } from "./player.js";
import { shapeLabel } from "./tracks.js";
import { catalogURL, datasets, families, formatCount, gridWorld, parseRoute, seedEntries, slug } from "./catalog.js";

const main = document.querySelector("main");
const menu = document.querySelector(".menu");
const worlds = new Map();
let leavePage = () => {};
let navigation = 0;
const worldURL = world => catalogURL({world});
menu.querySelector("nav").innerHTML = '<a href="#worlds">All worlds</a>' + Object.entries(datasets)
  .map(([id,label]) => `<a href="${worldURL(id)}">${label}</a>`).join("");

function loadWorld(id) {
  if (!worlds.has(id)) {
    const filename = id === gridWorld ? "dyadaxes" : id;
    const pending = fetch("data/" + filename + ".json").then(response => {
      if (!response.ok) throw new Error("Could not load " + filename);
      return response.json();
    }).catch(error => { worlds.delete(id); throw error; });
    worlds.set(id, pending);
  }
  return worlds.get(id);
}

function heading(label,title) {
  return `<div class="index-heading"><p>[ ${label} ]</p><h1>${title}</h1></div>`;
}

function sizeName(world, size) {
  return world.dataset === gridWorld ? size + "×" + size : shapeLabel(world.shapes[size]);
}

function linkTo(label,href) {
  const link = document.createElement("a");
  link.textContent = label;
  link.href = href;
  return link;
}

function crumbs(state,seed) {
  const nav = document.createElement("nav");
  nav.className = "crumbs mono";
  nav.setAttribute("aria-label","Breadcrumb");
  nav.append(linkTo("All seeds",catalogURL({page:"worlds",view:state.view})),
    linkTo(datasets[state.world],catalogURL({world:state.world,view:state.view})),
    linkTo(seed.name,catalogURL({...state,page:"seeds",pattern:null,seed:seed.id})));
  return nav;
}

function selectControl(label, id, pairs, current, onChange) {
  const wrap = document.createElement("label");
  wrap.append(label + " ");
  const select = document.createElement("select");
  select.id = id;
  for (const [value, text] of pairs) select.add(new Option(text, value));
  select.value = String(current);
  select.onchange = () => onChange(select.value);
  wrap.append(select);
  return wrap;
}

function seedKey(entry,state) {
  return state.world ? entry.seed.id : entry.world.dataset + ":" + entry.seed.id;
}

function targetID(state) {
  if (!state.seed) return null;
  return "seed-" + (state.world ? state.world + "-" + state.seed : state.seed.replace(":","-"));
}

function currentSeed(tools,state) {
  const sheet = main.querySelector(".episode-sheet");
  const top = Math.max(tools.getBoundingClientRect().bottom,sheet?.getBoundingClientRect().top || 0);
  const selected = document.getElementById(targetID(state));
  const box = selected?.getBoundingClientRect();
  if (box && box.top < innerHeight && box.bottom > top) return selected;
  const collection = sheet || main.querySelector(".seed-grid");
  if (!collection) return null;
  const bounds = collection.getBoundingClientRect();
  const x = bounds.left + parseFloat(getComputedStyle(collection).paddingLeft) + 12;
  const y = Math.max(top,bounds.top) + 3;
  return y < innerHeight ? document.elementFromPoint(x,y)?.closest(".seed-tile,.episode-row") : null;
}

function browseTools(state,catalogs) {
  const tools = document.createElement("div");
  tools.className = "browse-tools mono";
  const views = document.createElement("nav");
  views.className = "catalog-views";
  views.setAttribute("aria-label","Viewing mode");
  for (const mode of ["index","scroll"]) {
    const a = linkTo(mode === "index" ? "Index" : "Scroll",catalogURL({...state,view:mode}));
    a.id = "view-" + mode;
    if (mode === (state.view || "index")) a.setAttribute("aria-current","page");
    a.onclick = event => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (a.hasAttribute("aria-current")) return;
      const current = currentSeed(tools,state);
      navigate(catalogURL({...state,view:mode,seed:current?.dataset.key}),{focus:"#view-"+mode});
    };
    views.append(a);
  }
  tools.append(views);
  const change = (field,value) => {
    const next = {...state,seed:null,[field]:value};
    if (field === "pattern" && !state.world) next.page = value ? "patterns" : "worlds";
    navigate(catalogURL(next),{focus:"#browse-"+field});
  };
  const names = new Map();
  for (const world of catalogs) for (const seed of world.specimens) {
    if (seed.pattern && (!state.family || seed.patternFamily === state.family)) names.set(slug(seed.pattern),seed.pattern);
  }
  if (names.size > 1 || state.pattern) {
    const patterns = [...names].sort((a,b)=>a[1].localeCompare(b[1]));
    tools.append(selectControl("Pattern","browse-pattern",[["","All"],...patterns],state.pattern || "",v=>change("pattern",v)));
  }
  tools.append(selectControl("Order","browse-order",[["family","Catalog"],["name","Name A–Z"]],state.order === "name" ? "name" : "family",v=>change("order",v)));
  if (state.family) tools.append(linkTo(families[state.family] + " ×",catalogURL({...state,family:"",seed:null})));
  if (state.view === "scroll" && state.world) {
    const axis = document.createElement("span");
    axis.className = "view-axis";
    axis.textContent = state.world === "1d-dyadrads" ? "Position → · Time ↓" : "Time →";
    tools.append(axis);
  }
  return tools;
}

function seedLabel(entry,state) {
  const {world,seed} = entry;
  const label = document.createElement("div");
  const otherView = state.view === "scroll" ? "index" : "scroll";
  const title = linkTo(seed.name,catalogURL({...state,seed:seedKey(entry,state),view:otherView}));
  title.className = "seed-name";
  title.title = otherView === "scroll" ? "See this seed through time" : "Show this seed in the index";
  const meta = document.createElement("p");
  meta.className = "seed-meta mono";
  const size = sizeName(world,seed.sourceWidth);
  meta.textContent = [!state.world && datasets[world.dataset],size,"Rule " + seed.originalRule].filter(Boolean).join(" · ");
  label.append(title,meta);
  if (state.view === "scroll") {
    const src = document.createElement("p");
    src.className = "seed-meta mono";
    src.textContent = seed.episode ? "PE episode " + seed.episode : "Ankos catalog preview";
    label.append(src);
  }
  if (world.dataset === gridWorld) {
    const inspect = linkTo("Inspect cells ↗",catalogURL({...state,world:world.dataset,page:"player",seed:seed.id}));
    inspect.className = "inspect-link mono";
    label.append(inspect);
  }
  return label;
}

function sizeRail(state,world,count) {
  const rail = document.createElement("div");
  rail.className = "rail filters";
  rail.setAttribute("role","group");
  rail.setAttribute("aria-label","Seed count and source size");
  const sizes = world ? Object.keys(world.shapes) : [];
  for (const size of sizes.length > 1 ? ["all",...sizes] : []) {
    const button = document.createElement("button");
    button.textContent = size === "all" ? "All" : sizeName(world,size);
    button.dataset.size = size;
    button.setAttribute("aria-pressed",String(state.size === size));
    button.onclick = () => {
      if (state.size !== size) navigate(catalogURL({...state,size,seed:null}),{focus:'button[data-size="'+size+'"]'});
    };
    rail.append(button);
  }
  const output = document.createElement("output");
  output.textContent = "[ " + formatCount(count) + (count === 1 ? " seed ]" : " seeds ]");
  rail.append(output);
  return rail;
}

function drawSeeds(state,catalogs) {
  const world = state.world ? catalogs[0] : null;
  const entries = seedEntries(catalogs,state);
  const title = world ? datasets[world.dataset].split(" ")[1] + " seeds" : "Seed index";
  main.innerHTML = heading(world ? datasets[world.dataset].split(" ")[0] + " · Structured seeds" : "Four worlds",title);
  main.append(browseTools(state,catalogs));
  if (state.view === "scroll") {
    main.append(episodeSheet(entries,entry => seedLabel(entry,state),entry => seedKey(entry,state)));
  } else {
    const grid = document.createElement("div");
    grid.className = "seed-grid";
    for (const entry of entries) {
      const tile = document.createElement("article");
      tile.className = "seed-tile";
      tile.id = entry.id;
      tile.dataset.key = seedKey(entry,state);
      tile.append(seedPlayback(entry.seed,entry.layout),seedLabel(entry,state));
      grid.append(tile);
    }
    main.append(grid);
  }
  if (!entries.length) {
    const empty = document.createElement("p");
    empty.className = "empty-seeds";
    empty.append("No seeds match these filters. ",linkTo("Clear filters",catalogURL({page:world ? "seeds" : "worlds",world:world?.dataset,view:state.view})));
    main.append(empty);
  }
  main.append(sizeRail(state,world,entries.length));
}

function drawPlayer(state,world) {
  const seed = world.specimens.find(s => s.id === state.seed);
  if (!seed) return missing(world.dataset);
  if (state.size !== "all" && String(seed.sourceWidth) !== state.size) state.size = "all";
  if (state.family && seed.patternFamily !== state.family) state.family = "";
  if (world.dataset === gridWorld) {
    const grid = Object.hasOwn(world.shapes,state.grid) ? Number(state.grid) : seed.sourceWidth;
    const rule = state.rule != null && seed.rules.includes(Number(state.rule)) ? Number(state.rule) : seed.originalRule;
    leavePage = openPlayer(main,world,seed,grid,rule,(grid,rule) => {
      history.replaceState(history.state,"",catalogURL({...state,grid,rule}));
    });
  } else {
    Object.assign(state,{page:"seeds",pattern:null,seed:seed.id});
    history.replaceState(history.state,"",catalogURL(state));
    document.title = datasets[state.world] + " · Seeds · Serious Putty";
    return drawSeeds(state,[world]);
  }
  main.querySelector(".player-title").prepend(crumbs(state,seed));
}

function missing(world) {
  main.innerHTML = heading("Page not found","Page not found");
  const nav = document.createElement("nav");
  nav.className = "crumbs mono";
  nav.append(linkTo("All seeds","#worlds"));
  if (Object.hasOwn(datasets,world)) nav.innerHTML += `<a href="${worldURL(world)}">${datasets[world]}</a>`;
  main.querySelector(".index-heading").append(nav);
}

function navigate(hash, options = {}) {
  const y = window.scrollY;
  const sheet = main.querySelector(".episode-sheet");
  const sheetPosition = sheet && [sheet.scrollLeft,sheet.scrollTop];
  if (!options.replace) history.replaceState({y,sheetPosition},"",location.href);
  const method = options.replace || location.hash === hash ? "replaceState" : "pushState";
  history[method]({},"",hash);
  render({...options,y:options.keep ? y : undefined,sheetPosition:options.keep ? sheetPosition : null});
}

async function render(options = {}) {
  const number = ++navigation;
  const state = parseRoute(location.hash);
  leavePage();
  leavePage = () => {};
  menu.open = false;
  const activeWorld = Object.hasOwn(datasets,state.world);
  menu.querySelector(".current-world").textContent = activeWorld ? state.world.slice(0,2).toUpperCase() : "Worlds";
  menu.querySelector("summary").setAttribute("aria-label",activeWorld ? "Switch world, current world " + datasets[state.world] : "Switch world");
  const title = activeWorld ? datasets[state.world] + (state.page === "player" ? " · Player" : " · Seeds") : "Seed index";
  document.title = title + " · Serious Putty";
  for (const a of document.querySelectorAll(".sections a,.menu nav a,.brand")) {
    const path = a.hash.split("?")[0];
    a.href = path + (state.view === "scroll" ? "?view=scroll" : "");
    const current = activeWorld ? path === worldURL(state.world) : path === "#worlds";
    if (current) a.setAttribute("aria-current","location"); else a.removeAttribute("aria-current");
  }
  const ids = activeWorld ? [state.world] : Object.keys(datasets);
  if (ids.some(id => !worlds.has(id))) main.innerHTML = '<p class="load-error" role="status">Loading seeds…</p>';
  main.setAttribute("aria-busy","true");
  try {
    if (state.page === "missing" || (state.world && !activeWorld)) return missing();
    const catalogs = await Promise.all(ids.map(loadWorld));
    if (number !== navigation) return;
    if (activeWorld && state.size !== "all" && !Object.hasOwn(catalogs[0].shapes,state.size)) return missing(state.world);
    if (state.page === "player") drawPlayer(state,catalogs[0]);
    else drawSeeds(state,catalogs);
  } catch (error) {
    if (number !== navigation) return;
    if (error instanceof RangeError) missing(state.world);
    else {
      main.innerHTML = '<p class="load-error">The catalog could not be loaded. <button type="button">Retry</button></p>';
      main.querySelector("button").onclick = () => render(options);
      console.error(error);
    }
  } finally {
    if (number === navigation) main.removeAttribute("aria-busy");
  }
  const sheet = main.querySelector(".episode-sheet");
  const anchor = document.getElementById(targetID(state));
  if (options.y != null) {
    sheet?.scrollTo(...(options.sheetPosition || [0,0]));
    window.scrollTo(0,options.y);
  } else if (anchor && sheet) {
    sheet.scrollTop = anchor.offsetTop;
    main.querySelector(".browse-tools").scrollIntoView({block:"start"});
  } else if (anchor) anchor.scrollIntoView({block:"start"});
  else window.scrollTo(0,0);
  if (options.focus) main.querySelector(options.focus)?.focus({preventScroll:true});
  else if (!options.initial) (anchor?.querySelector(".seed-name") || main).focus({preventScroll:true});
}

document.querySelector(".skip").addEventListener("click",event => { event.preventDefault(); main.focus(); });
document.addEventListener("click",event => {
  if (menu.open && !menu.contains(event.target)) menu.open = false;
  const link = event.target.closest("a[href^='#']");
  if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  navigate(link.hash);
});
document.addEventListener("keydown",event => {
  if (event.key === "Escape" && menu.open) { menu.open = false; menu.querySelector("summary").focus(); }
});
history.scrollRestoration = "manual";
addEventListener("hashchange",() => render({y:history.state?.y,sheetPosition:history.state?.sheetPosition}));
render({initial:true,y:history.state?.y,sheetPosition:history.state?.sheetPosition});
