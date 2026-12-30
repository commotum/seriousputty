import { catalogURL, groupPatterns, preferredSeed } from "./catalog.js";
import { voxelPreview } from "./voxels.js";
import { trackBits } from "./tracks.js";

// Compare native, same-size tracks. Start with alternating occupancy and a
// perforated solid; the catalog controls supply the exact seed in column one.
export function volumeTable(world, seed, state, choose) {
  const layout = world.shapes[seed.sourceWidth];
  const groups = groupPatterns(world,String(seed.sourceWidth));
  const options = groups.map(g => preferredSeed(g.seeds));
  const samples = world.specimens.filter(s => s.sourceWidth === seed.sourceWidth);
  const alternating = samples.find(s => s.pattern === "Parity" && s.parameters.axes === "xyz" && s.parameters.polarity === "Normal");
  const perforated = samples.find(s => s.pattern === "Grid lattice" && s.parameters.axes === "xyz" && s.parameters.polarity === "Normal");
  const cavities = samples.find(s => s.pattern === "Product lattice" && s.parameters.polarity === "Inverted");
  const openCube = samples.find(s => s.pattern === "Cube" && s.parameters.form === "outline" && s.parameters.radius === 2 && s.parameters.polarity === "Normal");
  const choices = [...new Set([alternating,perforated,openCube,cavities,...options].filter(Boolean))];
  const requested = (state.compare || "").split(",");
  const columns = [seed];
  for (const id of [requested[0],requested[1]]) {
    const available = choices.filter(s => !columns.includes(s));
    columns.push(available.find(s => s.id === id) || available[0]);
  }

  const table = document.createElement("table");
  table.className = "volume-table";
  table.setAttribute("aria-label","Voxel evolutions by generation and seed");
  const head = table.createTHead().insertRow();
  function header(text) {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = text;
    head.append(th);
    return th;
  }
  header("t");
  columns.forEach((s,i) => {
    const cell = header(i === 0 ? s.name : "");
    if (i > 0) {
      const select = document.createElement("select");
      select.id = "volume-column-" + i;
      select.setAttribute("aria-label","Comparison seed, column " + (i+1));
      for (const option of choices) {
        if (option === s || !columns.includes(option)) select.add(new Option(option.name,option.id));
      }
      select.value = s.id;
      select.onchange = () => {
        const ids = columns.slice(1).map(seed => seed.id);
        ids[i-1] = select.value;
        choose(ids.join(","),select.id);
      };
      cell.append(select);
    }
    const link = document.createElement("a");
    link.className = "mono";
    link.href = catalogURL({...state,page:"player",seed:s.id,view:"solid"});
    link.textContent = "Rule " + s.originalRule + " ↗";
    link.setAttribute("aria-label","Play " + s.name + ", rule " + s.originalRule);
    cell.append(link);
  });
  const body = table.createTBody();
  for (let t = 0; t < layout.frameCount; t++) {
    const row = body.insertRow();
    const time = document.createElement("th");
    time.scope = "row";
    time.className = "mono";
    time.textContent = t;
    row.append(time);
    for (const s of columns) {
      row.insertCell().append(voxelPreview(trackBits(s),layout.shape,s.name,t));
    }
  }
  return table;
}
