# Bench

Run the site following the [root guide](../README.md) and open [Bench](http://localhost:3000/bench/).
The editor plans Cartesian environments for ANKOS. New spaces start with Boundary expanded and a single dashed **+**. **Shape** starts folded. No values are selected. Each edit saves the current space in this browser.
To continue the last saved space, choose **Resume last space** in the menu. If you start editing a new space, the previous one stays available in that tab until you resume it or reload.
The menu has Undo, Redo, Reset space and Download space JSON. Reset can be undone.

## Space

- The editor starts at the width of the menu. It grows with the widest row, including the dashed **+**. Each input takes one square. Cards wrap when they reach the site margins. Folded rows show saved selections. Click a heading to open a row or click a preview to go directly to that card. The tags beside Space isolate one row.
- Click the dashed **+** to create a card. The page scrolls behind the floating Build and Review controls. When a row wraps, Bench keeps the active card in view and shows the next **+** and following headings when they fit. Fill cards in any order. They keep their places in the row, including after a paste. **×** or Escape dismisses a picker. Clicking outside the row, tabbing to a different row, or collapsing the row clears empty cards. Scrolling and moving between cards leave them in place.
- For **Constant**, type a number and press Enter or leave the input. Pasting a list such as `0, 1, 2` inserts three independent entries in that position. Click the diagram to change the boundary type. Invalid input remains available for correction. Only valid entries enter the saved space and undo history.
- In **Shape**, click **+** and pick a dimension. **0D** creates a scalar immediately. It has no spatial boundary or size. Time is always present.
- For **1D**, **2D** or **3D**, enter lengths in the same square. **Values** accepts positive integers separated by commas or spaces. Choose **Range** below the underline for From, To and Step. Step defaults to one once both endpoints are valid. Each card supports up to 256 distinct lengths. Escape cancels the current edit. Review and Download return to an invalid input, even inside a folded row.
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

Each included spatial shape pairs with every boundary choice. A selected scalar contributes one environment regardless of lengths or boundaries. **Review** shows the resulting combinations in batches and can filter by rank. Sampling weights and training budgets are separate decisions.

### Boundary

For example, enter `0, 1, 2` in Constant, then choose Wrap. Each spatial shape now produces four environments. Repeated values count once. Constant accepts signed numbers, including decimals. The selected alphabet must eventually admit each value.

Review and JSON preserve boundary order.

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

[space.ts](space.ts) resolves the same combinations for Build, Review and the download. It computes shapes by index so the browser only draws a batch at a time. [Bench.tsx](Bench.tsx) owns the selections. [Disclosure.tsx](Disclosure.tsx) moves the following headings before revealing the inputs and keeps the active card in view. [Shapes.tsx](Shapes.tsx) renders the generated counts and shape inspector. [Cards.ts](Cards.ts) keeps unfinished slots separate from saved selections. [Choices.tsx](Choices.tsx) handles rank and boundary choices. [Lengths.tsx](Lengths.tsx) edits each shape group. [Gallery.tsx](Gallery.tsx) wraps input cards and uses [Work index scrolling](../site/src/replica-kit/project-scroll.ts) for the generated shapes. [Review.tsx](Review.tsx) displays the product. [Figures.tsx](Figures.tsx) draws the spatial and boundary diagrams. The [site route](../site/app/bench/page.tsx) supplies the site’s styles and runtime.

`space.json` is a compact Bench plan with schema `seriousputty.space.v2`. The policy names are `constant`, `wrap`, `edge`, `reflect` and `symmetric`. Each `constant` entry carries its own numeric `value`. Each entry in `spaces` contains the ordered axes, Cartesian coordinates, boundary options, per-axis sizes and excluded spatial tuples. A rank can have several entries. Overlapping groups are split into disjoint products so a shape appears once. For each entry, combine the given sizes independently across axes. Skip the excluded tuples before pairing the rest with each boundary. Only 0D exports a null boundary.

Browser drafts use `seriousputty.bench.space.v3`. If there is no v3 draft, **Resume last space** can read a v2 draft on the same site origin. It pools the previous lengths into one shared group so combinations from the former editor stay intact. A selected scalar gets its own card.

This plan stops before alphabet, neighborhood, rule, seed and episode generation. The time window comes from ANKOS `program.history`. A PE training manifest also needs sampling, splits and budgets.

Run `node tests/bench.test.mjs` from `site/` for the model tests, or `npm test` for the site build and suite.
With the site running, `npm run qa:bench` tests motion, layout, editing, shape navigation and the JSON download at laptop widths in Chrome. Set `LOCAL_BASE_URL` to the site origin if it differs from `http://localhost:3000` and `CHROME_PATH` if Chrome is installed outside `/usr/bin/google-chrome`.

The [V1 archive](../archive/bench/v1/README.md) preserves the first interactive cards and editor.

## Reference experiments

These are the training spaces and boundary shifts in PE’s four active datasets.

| Domain | ANKOS axes | No spatial edge | Constant 0 | Wrap | Reflect |
| --- | --- | --- | --- | --- | --- |
| t+0D | t | Train | — | — | — |
| t+1D | t, x | — | Train | Evaluate | Evaluate |
| t+2D | t, x, y | — | Train | Evaluate | Evaluate |
| t+3D | t, x, y, z | — | Train | Evaluate | Evaluate |

This counts four baseline spaces and six boundary shifts. It leaves shape, seeds, rules and other evaluations out of the count. The same ten spaces could all be assigned to training in another experiment.

The PE manifests use the older names Fixed, Periodic and Reflective for Constant, Wrap and Reflect respectively. The constant value must belong to the alphabet.

## From choices to episodes

1. **Program.** ANKOS `types-3` combines Space, Alphabet, Neighborhood and Rule into a `SimpleProgram`. Each spatial offset must match the rank. A rule consumes the ordered observations supplied by its neighborhood.
2. **Initial state.** A dense seed supplies a time window with shape `(T, *spatial)` and values ordered oldest first. One 2D program can run on both 11×11 and 15×15 seeds. Keep size visible next to the axes and store it once with the state specification.
3. **Episode.** `rollout(program, initial, limit)` records the initial state and `limit` successors. Three rules × two boundaries × two compatible initial states at one horizon produce six programs and twelve episode specifications.
4. **Dataset.** Define which combinations to include, how to sample them, and what to hold out. For a paired boundary comparison, replay each rule and initial state under every selected boundary. Sampling frequency is a separate choice. PE divides the training loss-token budget across branches, then across their streams.
5. **Model input.** Derive tokens, coordinates and targets from a realized episode. For a metadata ablation, change the prefix while preserving the underlying episode. Show when a token budget would shorten the usable window.

PE’s checked-in spatial boundary evaluations cycle rule IDs and boundaries using the same row index. Even rule IDs run with Wrap and odd IDs with Reflect. A paired comparison would run both for each rule and seed. Report how many pairs are covered separately from the number of episodes requested.

## Implementation references

- ANKOS `types-3` documents Space in `api.md` and `API/SPACES.md`. The API also accepts `None`, which raises `KeyError` for exterior reads. Bench omits this option.
- PE `ablations` declares each dataset in `data/<dataset>/prepare.py`. The five files under `manifest/` describe the dataset and budget, vocabulary, rule pools, training streams and evaluation streams. `components/experiment.py` allocates the budget, `components/batch.py` plans each row and runs it, and `components/tokenizer.py` serializes it.
- PE's runtime expects an older ANKOS `Dynamics` API. The separate PE builder pins `9bac0123` in `builder/legacy.py`. Use those manifests as examples. The current `types-3` neighborhood can read lagged slices using time offsets.
