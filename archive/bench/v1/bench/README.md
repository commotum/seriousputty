# Bench

Run the site following the [root guide](../README.md) and open [Bench](http://localhost:3000/bench/).
The editor plans Cartesian environments for ANKOS. It saves the latest selections in this browser.
The menu has Undo, Redo, Reset space and Download space JSON. Reset can be undone.

## Space

- Click Space to collapse the row. Its tags isolate Rank, Boundary or Shape. Click the active tag to show all three. Each field also folds independently.
- Select spatial ranks and boundary policies. Time is always present. The fixed value is binary for now. Strict means an exterior read would raise an error.
- Each rank has its own sizes. **Edit** replaces an axis list. **( + )** adds values. Enter comma-separated lengths or a range with a positive step. A range includes the end if the step lands on it. Duplicates are removed. Each axis accepts up to 256 distinct lengths.
- Click a length to remove it. The last length opens the editor. Link adjacent axes to repeat the first axis’s value across the group. Unlinking restores each separate list.
- Scroll through the generated shapes and click any to exclude or restore it. Exclusions apply across the selected boundaries. Use **Include all** to clear them for that rank.
- **Review** shows each included shape and its boundary options. Click the count to switch views.

The example has one scalar, three line lengths, six rectangles and three cubes. A scalar has no spatial boundary. With three policies this gives 1 + (3 + 6 + 3) × 3 = 37 environments.

## Export and implementation

[space.ts](space.ts) resolves the same combinations for Build, Review and the download. It computes shapes by index so the browser only draws a batch at a time. [Bench.tsx](Bench.tsx) owns the selections. [Sizes.tsx](Sizes.tsx) manages axes and galleries. [Review.tsx](Review.tsx) displays the product. [Figures.tsx](Figures.tsx) draws the spatial and boundary diagrams. The [site route](../site/app/bench/page.tsx) supplies the site’s styles and runtime.

`space.json` is a compact Bench plan with schema `seriousputty.space.v1`. Each entry in `spaces` specifies ordered axes, Cartesian coordinates, boundary options, grouped sizes and excluded spatial tuples. Take one length per group, repeat it on every axis in that group, skip excluded tuples and pair the rest with each boundary. A null boundary means no spatial edge for 0D or strict reads for a spatial rank. Unselected ranks and hidden lists are omitted.

This plan stops before alphabet, neighborhood, rule, seed and episode generation. The time window comes from ANKOS `program.history`. A PE training manifest also needs sampling, splits and budgets.

Run `node tests/bench.test.mjs` from `site/` for the model tests, or `npm test` for the site build and suite.

## Reference experiments

These are the training spaces and boundary shifts in PE’s four active datasets.

| Domain | ANKOS axes | No spatial edge | Fixed 0 | Periodic | Reflective |
| --- | --- | --- | --- | --- | --- |
| t+0D | t | Train | — | — | — |
| t+1D | t, x | — | Train | Evaluate | Evaluate |
| t+2D | t, x, y | — | Train | Evaluate | Evaluate |
| t+3D | t, x, y, z | — | Train | Evaluate | Evaluate |

This counts four baseline spaces and six boundary shifts. It leaves shape, seeds, rules and other evaluations out of the count. The same ten spaces could all be assigned to training in another experiment.

Keep the fixed value tied to the alphabet. On a line of width 11, a read at x = −1 returns the exterior value for Fixed, reads x = 10 for Periodic and reads x = 1 for PE reflection. Show the mapped address as well as the symbol because two different addresses can contain the same value.

## From choices to episodes

1. **Program.** ANKOS `types-3` combines Space, Alphabet, Neighborhood and Rule into a `SimpleProgram`. Each spatial offset must match the rank. A rule consumes the ordered observations supplied by its neighborhood.
2. **Initial state.** A dense seed supplies a time window with shape `(T, *spatial)` and values ordered oldest first. One 2D program can run on both 11×11 and 15×15 seeds. Keep size visible next to the axes and store it once with the state specification.
3. **Episode.** `rollout(program, initial, limit)` records the initial state and `limit` successors. Three rules × two boundaries × two compatible initial states at one horizon produce six programs and twelve episode specifications.
4. **Dataset.** Define which combinations to include, how to sample them, and what to hold out. For a paired boundary comparison, replay each rule and initial state under every selected boundary. Sampling frequency is a separate choice. PE divides the training loss-token budget across branches, then across their streams.
5. **Model input.** Derive tokens, coordinates and targets from a realized episode. For a metadata ablation, change the prefix while preserving the underlying episode. Show when a token budget would shorten the usable window.

PE’s checked-in spatial boundary evaluations cycle rule IDs and boundaries using the same row index. Even rule IDs run with Periodic and odd IDs with Reflective. A paired comparison would run both for each rule and seed. Report how many pairs are covered separately from the number of episodes requested.

## Implementation references

- ANKOS `types-3` documents Space in `api.md` and `API/SPACES.md`. Its policies are Fixed, Periodic, Reflective, Clamp and strict reads (`None`).
- PE `ablations` declares each dataset in `data/<dataset>/prepare.py`. The five files under `manifest/` describe the dataset and budget, vocabulary, rule pools, training streams and evaluation streams. `components/experiment.py` allocates the budget, `components/batch.py` plans each row and runs it, and `components/tokenizer.py` serializes it.
- PE's runtime expects an older ANKOS `Dynamics` API. The separate PE builder pins `9bac0123` in `builder/legacy.py`. Use those manifests as examples. The current `types-3` neighborhood can read lagged slices using time offsets.
