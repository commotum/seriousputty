# Bench

Run the site following the [root guide](../README.md) and open [Bench](http://localhost:3000/bench/).
The editor plans Cartesian environments for ANKOS. New spaces start with Boundary expanded and a single dashed **+**. Rank and Shape start folded. No values are selected. Each edit saves the current space in this browser.
To continue the last saved space, choose **Resume last space** in the menu before making a new edit.
The menu has Undo, Redo, Reset space and Download space JSON. Reset can be undone.

## Space

- The editor stays aligned with the menu through three occupied squares. The fourth starts widening it, and eight fill the site grid. The dashed **+** does not count. Each schedule counts as two squares, independent of how many shapes it generates. The divider spans the screen. Folded squares span one site column and open squares span two. Below 700px they span two and three columns respectively. The gap between squares is the site gutter. Adding selections keeps each card the same size. Folded rows show only saved selections, aligned to the right. Empty folded rows show just the heading and disclosure control. Opening an empty row shows the dashed **+**. A partial card at either edge indicates more to see in that direction. Swipe, scroll horizontally, Shift-scroll or drag to browse a row. Open a row with the heading or disclosure control to edit the larger cards below. The tags beside Space isolate one row.
- Click the dashed **+** to create a card. The next **+** remains visible while more cards can be added. The strip scrolls just far enough to reveal the new card. Fill cards in any order. They keep their places in the row, including after a paste. **×** or Escape dismisses an individual picker. Clicking outside the row, tabbing to a different row, or collapsing the row clears empty cards. Scrolling and moving between cards leave them in place.
- For **Constant**, type a number and press Enter or leave the input. Pasting a list such as `0, 1, 2` inserts three independent entries in that position. Click the diagram to change the boundary type. Invalid input remains available for correction. Only valid entries enter the saved space and undo history.
- Pick spatial ranks from 0D to 3D. Time is always present. The scalar has no spatial boundary or size.
- Each **Shape** card describes one schedule for a spatial rank. You can add several schedules for the same rank. A new schedule joins the saved space when you enter its first axis lengths. If its spatial rank is not yet active, this adds the rank too.
- Enter lengths as a list, or switch an axis to **Range** and specify From, To and Step. Each axis supports 256 distinct positive lengths. Link adjacent axes to share values. Unlinking restores their independent lists.
- Click a schedule’s count to inspect individual shapes and exclude or restore them. Focus the generated strip and press Home or End to jump to either end. Each card counts its own included shapes. Review and the total count each distinct shape once per rank, even if different schedules generate it. Only valid, complete shapes contribute environments.
- **Review** shows the included shapes and boundary options, loading additional rows as you scroll. Each spatial shape contributes one environment per boundary.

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

[space.ts](space.ts) resolves the same combinations for Build, Review and the download. It computes shapes by index so the browser only draws a batch at a time. [Bench.tsx](Bench.tsx) owns the selections. [Disclosure.tsx](Disclosure.tsx) contains the local copy of the Work row motion. [Sizes.tsx](Sizes.tsx) renders schedules and the optional shape previews. [Cards.ts](Cards.ts) keeps unfinished slots separate from saved selections. [Choices.tsx](Choices.tsx) handles the rank and boundary editors and their card galleries. [SizeEditor.tsx](SizeEditor.tsx) edits the axes and links on each schedule. [Gallery.tsx](Gallery.tsx) uses the [Work index scrolling behavior](../site/src/replica-kit/project-scroll.ts) and draws a moving window of generated shapes. [Review.tsx](Review.tsx) displays the product. [Figures.tsx](Figures.tsx) draws the spatial and boundary diagrams. The [site route](../site/app/bench/page.tsx) supplies the site’s styles and runtime.

`space.json` is a compact Bench plan with schema `seriousputty.space.v2`. The policy names are `constant`, `wrap`, `edge`, `reflect` and `symmetric`. Each `constant` entry carries its own numeric `value`. Resuming an older browser draft translates the boundary names and keeps its selections. Each entry in `spaces` specifies ordered axes, Cartesian coordinates, boundary options, grouped sizes and excluded spatial tuples. Entries with the same rank form a set union. Take one length per group, repeat it on every axis in that group, skip excluded tuples and pair the rest with each boundary. Only 0D exports a null boundary because a scalar has no spatial edge. Unselected ranks and hidden lists are omitted.

This plan stops before alphabet, neighborhood, rule, seed and episode generation. The time window comes from ANKOS `program.history`. A PE training manifest also needs sampling, splits and budgets.

Run `node tests/bench.test.mjs` from `site/` for the model tests, or `npm test` for the site build and suite.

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
