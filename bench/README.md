# Bench

Run the site following the [root guide](../README.md) and open [Bench](http://localhost:3000/bench/).
The Space editor plans the combinations of spatial axes and boundary policies for ANKoS `types-3`.
**Axes** opens first, followed by **Boundary**. No values are preselected.

## Space

- Click **+** to open a picker. Use the arrow keys and Enter or select a row with the pointer. Click an existing diagram to change the selection. **×** removes the card or dismisses a picker. Escape cancels an edit.
- The editor stays centered on an even number of site columns. An open card or **+** gets two columns and a folded preview gets one. Previews align right, leaving any spare column after the toggle. Space subdivides the grid for its smaller icons. The tags beside Space isolate a row.
- Below 500 px, open cards use three of the six columns and folded previews use two. Short screens keep each square centered in its columns when height limits its size. Cards wrap at the site margins. Reduced motion skips the slide and disclosure animations.
- **Review** groups spaces by axes and shows the applicable boundaries in selection order. Review and Download return to an invalid input, even inside a folded row.
- The menu offers **Undo**, **Redo**, **Reset space**, **Resume last space** and **Download space JSON**. Changes save in this browser. Starting a new space preserves the option to resume the previous one until you reload or resume it.

### Axes

Time always comes first. Spatial dimensions are ordered. A Cartesian space specifies how many spatial components an address has. The initial state supplies their lengths.

| Picker | Constructor | Example state key |
| --- | --- | --- |
| T + 0D | `spaces.cartesian(0)` | `(t,)` |
| T + 1D | `spaces.cartesian(1)` | `(t, i)` |
| T + 2D | `spaces.cartesian(2)` | `(t, i, j)` |
| T + 3D | `spaces.cartesian(3)` | `(t, i, j, k)` |
| T + ND | `spaces.cartesian(n)` | `(t, *indices)` |
| T + V | `spaces.relational()` | `(t, vertex)` |

**T + ND** accepts a nonnegative whole number within JavaScript’s safe integer range. Confirm with Enter or leave the field. Entering a preset rank selects that same preset. Each rank can appear once. The vertex option uses one spatial component and enumerates the state’s vertex IDs in support order, so a line and a graph can both be selected. Display names and model coordinate assignments are independent of these choices.

### Boundary

- For a Cartesian rank of one or more, each selected policy produces one space. For example, paste `0, 1, 2` into Constant, press Enter, and select Wrap. Each rank yields four spaces. Repeated numbers count once. The program alphabet must admit the constant values.
- A scalar contributes one space with no spatial boundary.
- Vertex addresses can use the selected constants. With no constants, an unknown vertex raises an error. Wrap, Edge, Reflect and Symmetric use Cartesian extents and apply only to grids.

Arrows point from the cell being copied to the dashed exterior cell. For a line of five cells, the two nearest reads on each side are shown below.

```text
Constant 0   0 0 | A B C D E | 0 0
Wrap         D E | A B C D E | A B
Edge         A A | A B C D E | E E
Reflect      C B | A B C D E | D C
Symmetric    B A | A B C D E | E D
```

Thin vertical lines mark the mirror axes. **Reflect** mirrors through the center of each end cell, so the cell is skipped when copying outward. **Symmetric** mirrors at the outer edge of each end cell, so the cell repeats once. **Edge** repeats the end cell for every exterior read. Boundaries apply to spatial axes only.

## Export and implementation

[space.ts](space.ts) supplies the same plan to Build, Review and Download. [Bench.tsx](Bench.tsx) owns the selections, [Axes.tsx](Axes.tsx) renders the axes picker and [Choices.tsx](Choices.tsx) holds the shared controls and boundary editor. [Cards.ts](Cards.ts) keeps unfinished slots separate from saved entries. [Disclosure.tsx](Disclosure.tsx) moves the following headings before revealing the inputs.

`space.json` uses the schema `seriousputty.space.v3`. Each entry in `spaces` contains `spatial_ndim`, a `coordinates` tag of `cartesian` or `relational`, and an ordered list of `boundaries`. Each boundary expands to one ANKoS space. The top-level `count` sums those combinations. Cartesian ranks awaiting a boundary appear in Review and enter the download when a boundary is chosen.

Construct Cartesian entries with `spaces.cartesian(spatial_ndim, boundary=...)` and vertex entries with `spaces.relational(boundary=...)`. The tag selects the constructor, which supplies the coordinate function. The JSON describes a Bench plan. ANKoS takes Python objects. Concrete shapes, exclusions, seed values and episode generation belong to later steps.

New drafts use `seriousputty.bench.space.v4`. The editor leaves v2 and v3 drafts intact. Their length selections and omissions remain readable through `restoreShapes` for the future initial-state editor.

From `site/`, run `node --test tests/bench.test.mjs tests/shape.test.mjs` for the model tests or `npm test` for the site build and suite. With the site running, `npm run qa:bench` checks the motion frame by frame, editing, history and downloads. `npm run qa:bench:responsive` covers touch, keyboard, menus, errors, all Axes and Boundary choices, and both views across portrait, landscape, tablet and desktop sizes in Chrome. Set `LOCAL_BASE_URL` to the site origin if it differs from `http://localhost:3000` and `CHROME_PATH` if Chrome is installed outside `/usr/bin/google-chrome`.

## Preserved initial-state editor

[ShapeCards.tsx](ShapeCards.tsx) contains the two-step generator. Mount it with a `CardRow<LengthForm>`, the selected groups and a change handler. [shape.ts](shape.ts) owns the selection and products. Pass `planShapes(selection)` to `GeneratedShapes` in [Shapes.tsx](Shapes.tsx) for the inspector. Both components import [shape.css](shape.css) alongside the shared Bench styles. They are separate from the active Space editor.

- To begin, click **+** and pick a dimension. **0D** creates a scalar immediately. It has no spatial boundary or size. Time is always present.
- For **1D**, **2D** or **3D**, enter lengths in the same square. **Values** accepts positive integers separated by commas or spaces. Choose **Range** below the underline for From, To and Step. Step defaults to one once both endpoints are valid. Each card supports up to 256 distinct lengths. Escape cancels the current edit. Invalid edits stay available for correction.
- Select additional dimensions at the bottom of a card to share its lengths. To move a group from 1D to 2D, select 2D and deselect 1D.
- Switching to **Values** shows the individual lengths in a range. Switching to **Range** fills the fields when the values form a single increasing, evenly spaced sequence. Otherwise, the range starts blank and the existing values stay selected until you enter a valid replacement.

### Generated shapes

Lengths combine independently within a card. Bench combines the resulting shapes across cards and counts each shape once.

| Experiment | Shape cards | Result |
| --- | --- | --- |
| Compare similar spatial sizes across ranks | 1D with `123`, 2D with `11`, 3D with `5` | 123, 11 × 11 and 5 × 5 × 5 |
| Compare two squares | Two 2D cards, one with `8` and one with `12` | 8 × 8 and 12 × 12 |
| Include the rectangles too | One 2D card with `8, 12` | 8 × 8, 8 × 12, 12 × 8 and 12 × 12 |

For a shared sweep, enter a range from 5 through 30 with step 1 on one card and select all three spatial dimensions. Each axis draws from the same 26 lengths.

| Rank | Included shapes before exclusions |
| --- | ---: |
| 1D | 26 |
| 2D | 676 |
| 3D | 17,576 |

Choose a rank count beside **Preview** to view the results. Use the arrows, scroll or drag to browse. With a shape focused, use Left, Right, Home or End. Escape closes the strip. Click a shape to exclude or restore that exact ordered tuple. **Include all** restores the visible rank's current set. Changing ranks or lengths preserves exclusions for shapes that can reappear.

The [V1 archive](../archive/bench/v1/README.md) preserves the first interactive cards and editor.

## Reference experiments

These are the training spaces and boundary shifts in PE’s four active datasets.

| Domain | Spatial rank | No spatial edge | Constant 0 | Wrap | Reflect |
| --- | --- | --- | --- | --- | --- |
| t+0D | 0 | Train | — | — | — |
| t+1D | 1 | — | Train | Evaluate | Evaluate |
| t+2D | 2 | — | Train | Evaluate | Evaluate |
| t+3D | 3 | — | Train | Evaluate | Evaluate |

This counts four baseline spaces and six boundary shifts. It leaves shape, seeds, rules and other evaluations out of the count. The same ten spaces could all be assigned to training in another experiment.

The PE manifests use the older names Fixed, Periodic and Reflective for Constant, Wrap and Reflect respectively. The constant value must belong to the alphabet.

## From choices to episodes

1. **Program.** ANKoS `types-3` combines Space, Alphabet, Neighborhood and Rule into a `SimpleProgram`. Each spatial offset must match the rank. A rule consumes the ordered observations supplied by its neighborhood.
2. **Initial state.** A dense seed supplies a time window with shape `(T, *spatial)` and values ordered oldest first. One 2D program can run on both 11×11 and 15×15 seeds.
3. **Episode.** `rollout(program, initial, limit)` records the initial state and `limit` successors. Three rules × two boundaries × two compatible initial states at one horizon produce six programs and twelve episode specifications.
4. **Dataset.** Define which combinations to include, how to sample them, and what to hold out. For a paired boundary comparison, replay each rule and initial state under every selected boundary. Sampling frequency is a separate choice. PE divides the training loss-token budget across branches, then across their streams.
5. **Model input.** Derive tokens, coordinates and targets from a realized episode. For a metadata ablation, change the prefix while preserving the underlying episode. Show when a token budget would shorten the usable window.

PE’s checked-in spatial boundary evaluations cycle rule IDs and boundaries using the same row index. Even rule IDs run with Wrap and odd IDs with Reflect. A paired comparison would run both for each rule and seed. Report how many pairs are covered separately from the number of episodes requested.

## Implementation references

- ANKoS `types-3` documents Space in `api.md` and `API/SPACES.md`. The API also accepts `None`, which raises `KeyError` for exterior reads. Bench uses this default for scalars and for vertices without constants.
- PE `ablations` declares each dataset in `data/<dataset>/prepare.py`. The five files under `manifest/` describe the dataset and budget, vocabulary, rule pools, training streams and evaluation streams. `components/experiment.py` allocates the budget, `components/batch.py` plans each row and runs it, and `components/tokenizer.py` serializes it.
- PE's runtime expects an older ANKoS `Dynamics` API. The separate PE builder pins `9bac0123` in `builder/legacy.py`. Use those manifests as examples. The current `types-3` neighborhood can read lagged slices using time offsets.
