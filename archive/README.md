# Serious Putty

A local world browser for PE’s four active next-state datasets. Run all commands in this guide from `archive/`. Start the browser with `python3 main.py` and open <http://127.0.0.1:8080/>. Use `--port` to choose a different port. Playback requires only the checked-in files and a browser.

**Index** opens a grid of all 5,222 structured seeds. Every catalog instance has its own tile. The all-worlds grid interleaves the four datasets in their native order. Use the header menu to choose a single world, the size rail to choose a native shape, or the pattern filter to find all instances of a pattern.

Click a seed image to play or pause in place. Reset returns to its initial state. Drag a 3D image to rotate it. Click a seed name to open its row in **Scroll**, which shows the same filtered collection through time. Click the name again to return to that seed in the grid. The name column stays visible during horizontal scrolling. Earlier player and comparison URLs still open the corresponding seed or timeline.

| World | Native starting states | Time in Scroll |
| --- | --- | --- |
| 0D Lagcounts | 1,024 ten-bit histories | One horizontal sequence of 2,047 bits per episode, with the seed marked |
| 1D Dyadrads | 492 lines of length 123 and 988 of length 247 | One block per episode with position across and time down |
| 2D Dyadaxes | 402 grids of size 11×11 and 678 of size 15×15 | One row per episode, whole grids from left to right |
| 3D Dyadaxes | 502 volumes of size 5×5×5 and 1,136 of size 7×7×7 | One row per episode, whole volumes from left to right at a fixed angle and scale |

The 1D and 3D indexes include every structured seed from Ankos at both PE sizes. The new exports record native rollouts as a contiguous stream of bits ordered by time, then x, y, z. Each file records the source manifest hashes, the pinned Ankos revision, and a hash of the unpacked reference states per layout. The Scroll view shows whether it was selected by the corresponding PE stream or uses a catalog preview rule.

## 2D grid inspector

The original 2D seed index is still available at `/#seeds`. Its individual tiles cover 402 distinct 11 × 11 grids and 678 distinct 15 × 15 grids. Filter by catalog size and switch to Scroll to see all generations. The ten original structured examples keep their names and links. Choose **Inspect cells** on a grid tile or timeline row to open the grid inspector. Click a cell or focus the grid and use the arrow keys to inspect its neighborhood. Step, play, or scrub through the exported states. The sequence strip and cell inspector share a selection.

When PE selects a catalog entry in the declared training or OOD-scale stream, the player records a matching episode ID, rule, and RNG. Other entries use rule 105 for a catalog preview. Changing the rule or scale replays the same seed recipe. Bernoulli samples remain accessible through their existing player URLs.

The export stores compact row bits for the initial states at both scales. The browser computes previews on demand. Run `node --test tests/*.test.mjs` to compare the complete default trajectories against hashes from independent Ankos batch rollouts in catalog order. Each 16-bit little-endian word represents one row, with the first column in bit zero.

The lookup index is `self + 2 × cardinal_majority + 4 × diagonal_majority`. Each majority requires at least three of four active neighbors. Out-of-bounds neighbors contribute zero. The lookup index selects a bit of the rule ID. Raw frame zero has PE time coordinate one. PE serializes x down the rows and y across columns, and the final raw frame is target-only.

## Refresh the export

Run with the PE environment, giving the exporter both repository paths. It reads Ankos commit `9bac01234de8834ae4d6fb36400a0da2ea299eef` from local Git history into a temporary directory. It checks native grid uniqueness, matches available PE seed states, validates serialized coordinates and positions, and records Ankos trajectory hashes for both catalogs.

```sh
/home/jake/Developer/pe/.venv/bin/python scripts/export_episodes.py \
  --pe /home/jake/Developer/pe --ankos /home/jake/Developer/ankos
/home/jake/Developer/pe/.venv/bin/python scripts/export_worlds.py \
  --pe /home/jake/Developer/pe --ankos /home/jake/Developer/ankos
```

The collection records the PE revision and manifest file hashes in `web/data/dyadaxes.json`. Browser assets use the local Lama Lama copies of Suisse BP Int’l and Sometype Mono.
