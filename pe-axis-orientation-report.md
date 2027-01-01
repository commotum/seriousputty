# RoPE as a runtime address space and the role of axis orientation

**Can a transformer use runtime metadata to interpret the same sequence of RoPE positions as different physical grids?** This is the next experiment in [RoPE as Runtime Address Space](https://github.com/commotum/pe/blob/f179965b/rope-as-ram.md). A particularly revealing case is a sequence of 135 cells. Does the model know which neighbor to read when the prefix says `9 × 15` versus `15 × 9`?

**Run the scale and metadata experiment first.** Keep the assignment of X, Y and Z fixed while varying grid sizes. Then test balanced axis orientation separately. Changing a grid’s dimensions can change which flat address contains a neighbor. Moving a line from X to Y can leave every address unchanged.

## 1. Why scale matters

In PE’s spatial multi-domain benchmark, scalar RoPE performed well on new seeds at familiar sizes. Its loss rose sharply when the grid sizes changed. The [original evaluation](https://github.com/commotum/pe/blob/2294b651/reports/eval-overview.md#L239-L281) reports these teacher-forced token negative log-likelihoods, averaged over five final checkpoints. Lower is better.

| Positional encoding | Held-out seed | Out-of-distribution scale |
| --- | ---: | ---: |
| Scalar RoPE | 0.143 | 1.080 |
| 4D Axial RoPE | 0.159 | 0.185 |

The RAM analogy treats each scalar position as an address. A model trained at one size could learn a fixed offset for each neighbor. With runtime metadata, it could instead use the supplied dimensions to work out the offset for each episode.

For a row-major array ordered `(t, x, y)`, a cell at `(x, y)` has flat index `x * Y + y` within its frame. Away from boundaries, advancing one step along Y costs one position, advancing along X costs `Y`, and advancing in time costs `X * Y`.

| Grid | Cells per frame | Step along X | Step along Y | Step in time |
| --- | ---: | ---: | ---: | ---: |
| 11 × 11 | 121 | 11 | 1 | 121 |
| 15 × 15 | 225 | 15 | 1 | 225 |
| 9 × 15 | 135 | 15 | 1 | 135 |
| 15 × 9 | 135 | 9 | 1 | 135 |

The first two grids change both the row stride and the frame size. The last two isolate the row stride. That distinction gives us a way to test the explanation.

## 2. A direct test with the same 135 bits

Use one fixed rule that copies the value at `(x + 1, y)`, with a constant-zero exterior. Present the same flat binary seed twice. Reshape it in row-major order for each world, keeping every input bit in its original sequence slot. Score the first successor, before prior transitions can reveal the geometry.

| Flat input slot | Correct read for 9 × 15 | Correct read for 15 × 9 |
| ---: | ---: | ---: |
| 0 | 15 | 9 |
| 20 | 35 | 29 |
| 119 | 134 | 128 |

**Verified in ANKoS.** I ran 128 paired seeds through [`types-3` at `667bcd4`](https://github.com/commotum/ankos/tree/667bcd4). Both grids have valid neighbors at flat slots 0–119. Across those 15,360 paired comparisons, **7,587 required different answers**. The check used `np.random.default_rng(0)`, one draw of 135 binary integers per pair, offset `(0, 1, 0)` and one rollout step. These are ground-truth targets. No model was trained.

On those disagreements, a deterministic binary predictor given identical inputs for both members of each pair gets exactly one of the two answers right. That gives a 50% reference point. Keep the flat positions, cell tokens, attention mask, padding, rule and horizon identical. Only the shape fields should distinguish the two scalar RoPE inputs.

At evaluation, swap the X and Y fields while keeping the true targets fixed. On the 7,587 disagreements, measure how often the model switches from the correct answer to the answer implied by the other grid. On the remaining 7,773 comparisons, both reads give the same answer, so the prediction should stay stable. Repeat with **unseen row strides** to test whether the model can generalize beyond the two training layouts.

## 3. The broader RoPE as RAM experiment

The [experiment overview](https://github.com/commotum/pe/blob/f179965b/rope-as-ram.md#L69-L136) proposes a structured prefix for each episode.

```text
<DOMAIN=t+2d> <X=15> <Y=15> <Z=1> <HORIZON=8> <BOUNDARY=fixed_zero>
```

Train across 0D recurrences, lines, grids, volumes and mixtures of those domains. Vary sizes, prediction horizons, boundary conditions and local rules. Keep the same sampled episodes across model comparisons. For the first scale comparison, hold the other factors fixed or balance them across sizes so a boundary or horizon cannot identify a particular shape.

| Comparison | What it tests |
| --- | --- |
| Fixed sizes, domain only, versus varied sizes, domain only | How much improvement comes from size diversity alone? |
| Varied sizes, no metadata versus domain only | How much does knowing the domain help? |
| Domain only versus domain plus ordered dimensions | Can the model use the supplied sizes to predict at new strides? |
| Dimensions plus horizon and boundary | What do the remaining fields add? |
| Correct versus deliberately wrong dimensions on the same checkpoint | Do predictions follow the supplied geometry? |
| Rank-matched Axial on individual domains and 4D Axial on mixed domains | How does scalar addressing compare with explicit coordinates? |

Evaluate familiar sizes with new seeds, unseen sizes within the training range, and larger sizes beyond that range. Include unseen combinations of familiar dimensions separately from unseen individual dimensions. Report token loss by rank and shape, the paired prediction switch rate, and the change in performance at familiar sizes. The hypothesis predicts that correct metadata helps scalar RoPE recover performance at new scales while retaining its familiar-size accuracy.

### Controls that matter in PE

- **Keep the scalar address sequence fixed across metadata variants.** Reserve equal prefix space, fill omitted fields with neutral tokens, and keep state positions and loss masks aligned. Budget training by scored state tokens. Report how many full frames fit after the prefix.
- **Make X and Y distinguishable.** PE’s original [two special tokens share position zero](https://github.com/commotum/pe/blob/2294b651/components/batch.py#L825-L852). Give metadata fields distinct identities and encode numbers compositionally, for example with fixed-width digits and explicit place values. A separate vocabulary token for every width would leave unseen widths with untrained embeddings.
- **Control other clues.** PE’s [attention mask](https://github.com/commotum/pe/blob/2294b651/components/batch.py#L1425-L1443) exposes frame boundaries. Equal-volume pairs keep that information constant. Keep the mask, cache lookup and targets tied to the actual episode when corrupting the prefix. The axial baselines receive explicit geometry, so use them as a reference for performance.

## 4. What the original axis assignments favored

PE embedded every spatial dataset into the same `[t, x, y, z]` coordinate system.

| Dataset | X | Y | Z |
| --- | ---: | ---: | ---: |
| t+0D | 0 | 0 | 0 |
| t+1D | −61…61 | 0 | 0 |
| t+2D | −5…5 | −5…5 | 0 |
| t+3D | −2…2 | −2…2 | −2…2 |

For a shared model trained across all three spatial domains, X varies in every domain and spans the longest distances. Y varies in two domains. Z varies only in 3D volumes, where it spans five positions.

With 4D Axial RoPE, each axis has its own portion of the embedding. Those portions see very different distributions of distances during training.

A balanced assignment would give each spatial axis equal exposure within each rank.

| Dataset | Possible orientations | Distribution |
| --- | --- | --- |
| t+0D | T | 100% |
| t+1D | TX, TY, TZ | ⅓ each |
| t+2D | TXY, TXZ, TYZ | ⅓ each |
| t+3D | TXYZ | 100% |

A separate experiment could also permute the order of the active axes. For example, TXY and TYX use the same plane but assign the two local array dimensions to different model coordinates.

### What happens to row-major indexing?

**The underlying array can stay exactly the same.** Consider a five-cell line at the first model-facing timestep.

| Array index | Value | TX coordinates | TY coordinates | TZ coordinates |
| ---: | ---: | --- | --- | --- |
| 0 | 0 | `[1,-2,0,0]` | `[1,0,-2,0]` | `[1,0,0,-2]` |
| 1 | 0 | `[1,-1,0,0]` | `[1,0,-1,0]` | `[1,0,0,-1]` |
| 2 | 1 | `[1,0,0,0]` | `[1,0,0,0]` | `[1,0,0,0]` |
| 3 | 0 | `[1,1,0,0]` | `[1,0,1,0]` | `[1,0,0,1]` |
| 4 | 0 | `[1,2,0,0]` | `[1,0,2,0]` | `[1,0,0,2]` |

PE uses NumPy’s row-major flattening. The last array dimension varies fastest. Each stride below gives the change in flat index when advancing one step along that dimension.

| Raw array shape | Strides in cells |
| --- | --- |
| `(17, 123)` | `(123, 1)` |
| `(17, 11, 11)` | `(121, 11, 1)` |
| `(17, 5, 5, 5)` | `(125, 25, 5, 1)` |

For the 123-cell line, PE uses the first 16 states as inputs and the last 16 as next-state targets. With zero-based timestep `t` and cell index `i`, the token slot is `2 + 123*t + i`. The first two slots hold the beginning-of-sequence and domain tokens. At that slot, the input comes from `states[t, i]` and the target comes from `states[t+1, i]`.

I ran the same generated episode through PE’s batching pipeline in all three orientations. The input IDs, targets, loss masks, attention masks and position IDs were identical. The explicit coordinates and the layout used to look up positional encodings changed. Each row still contained 1,968 state tokens, two special tokens and 78 padding slots.

[PE batch serialization](https://github.com/commotum/pe/blob/2294b651/components/batch.py#L726-L890) · [Coordinate transforms](https://github.com/commotum/pe/blob/2294b651/components/tokenizer.py#L294-L347)

### A problem when reorienting the old RoPE baseline

PE also converts explicit coordinates into scalar positions for standard RoPE. This is a separate calculation from flattening the array. For a line of length 123, the old tokenizer assigns X, Y and Z scalar strides of `(1, 123, 15129)`. The time stride is 123.

I counted distinct positional encoding factor rows across the 1,968 state tokens after applying each orientation through the existing coordinate transformation system.

| Positional encoding | TX | TY | TZ |
| --- | ---: | ---: | ---: |
| Standard RoPE | 1,968 | **138** | 1,968 |
| 2D Axial | 1,968 | **16** | **16** |
| 4D Axial | 1,968 | 1,968 | 1,968 |
| MonSTER | 1,968 | 1,968 | 1,968 |

- **Standard RoPE.** On Y, advancing one cell and advancing one timestep both add 123. Many distinct cells therefore share a position. On Z, adjacent cells are 15,129 scalar positions apart, even though all 1,968 positions remain distinct.
- **2D Axial.** PE’s implementation reads only T and X. On Y or Z, it can distinguish the 16 timesteps but loses all within-line spatial distinctions. This matters for the single-domain baseline. The mixed-rank configs use 4D Axial.
- **4D Axial and MonSTER.** Both retained distinct positional factors for every state token in all three orientations. These counts measure distinguishability, not predictive accuracy.

**Recommended control.** Give standard RoPE the original flat sequence positions regardless of orientation. I tested this in memory and recovered identical RoPE factors across all three line orientations and all three plane placements. The collisions above arose when reorienting the old tokenizer. The original X-only training layout had all 1,968 distinct positions.

[Scalar positions](https://github.com/commotum/pe/blob/2294b651/components/tokenizer.py#L350-L370) · [Stride calculation](https://github.com/commotum/pe/blob/2294b651/components/tokenizer.py#L666-L675) · [Positional encoding selection](https://github.com/commotum/pe/blob/2294b651/components/posenc.py#L1420-L1536)

## 5. Follow-up experiment on axis orientation

**Can a model trained on 1D dynamics along X and Y generalize those dynamics to Z after encountering Z only in higher-dimensional domains?**

Vary only the orientation of 1D episodes. Choose one orientation for an entire episode. Keep the 2D and 3D distributions fixed, along with the total number of training tokens, rule pools and seed schedules.

For scalar RoPE, keep the dimensions in local array order and leave orientation out of the prefix. All three views should then produce identical predictions in deterministic evaluation. For 4D Axial and MonSTER, moving the line changes the explicit coordinates. If we also want to test whether a model uses an orientation label, introduce that field in a separate comparison.

| Condition | 1D training orientations | 1D evaluation orientations |
| --- | --- | --- |
| Original | X | X, Y, Z |
| Balanced | X, Y, Z equally | X, Y, Z |
| Held-out orientation | X and Y equally | X, Y, Z |

Evaluate each held-out episode in all three orientations using the same rule and seed. Report performance by axis as well as the average. The held-out condition tests transfer to Z. The balanced condition tests whether spreading training across axes improves robustness and whether it costs performance on X.

### Balance orientations within each rule

PE cycles through 204 training rules. A simultaneous X → Y → Z cycle looks balanced in aggregate, but 204 is divisible by three. Each rule would always appear on the same axis.

I checked both schedules across 612 episodes, or three complete passes through the rule pool.

| Schedule | Episodes per axis | Axes seen by each rule |
| --- | ---: | ---: |
| Cycle X, Y, Z by episode index | 204 | 1 |
| Rotate each rule’s assignment on every pass | 204 | 3 |

For the second schedule, add the pass number to the rule’s position in the pool before taking the result modulo three. That gives every rule one turn on each axis over three passes without tripling the training budget.

[Rule and variant selection](https://github.com/commotum/pe/blob/2294b651/components/batch.py#L1255-L1291) · [1D rule pool](https://github.com/commotum/pe/blob/2294b651/data/1d-dyadrads/manifest/rule_pools.json)

## 6. Implications for Bench

The proposed Space editor has two subsections.

```text
Space
├── Axes
└── Boundary
```

| Axes preset | Default ordered names |
| --- | --- |
| t + 0D | `t` |
| t + 1D | `t, x` |
| t + 2D | `t, x, y` |
| t + 3D | `t, x, y, z` |
| t + V | `t, v` |
| Custom | User-defined ordered names with `t` first |

The t + V preset would select relational enumeration internally. The spatial rank presets would select Cartesian enumeration. ANKoS allows a Cartesian axis named `v`, so the preset should carry that choice explicitly.

The runtime experiment needs Bench to distinguish the world that generates a target from what the model is told about that world.

| Where | Decision |
| --- | --- |
| **Space → Axes and Boundary** | Choose the ordered axes and the actual exterior-read behavior. |
| **Initial State → Shape** | Reuse [ShapeCards](https://github.com/commotum/seriousputty/blob/5136ee5/bench/Lengths.tsx#L154) for lists and ranges. Allow exact ordered rectangles so the pair `9 × 15`, `15 × 9` can be selected without adding the two squares. |
| **Execution → Horizon** | Choose how many successors to generate. |
| **Sampling and splits** | Assign training sizes, interpolation sizes and larger held-out sizes. Keep paired examples together in the same split. |
| **Encoding** | Choose the visible prefix fields, any deliberate metadata substitutions and the placement of local axes into model coordinates. |
| **Review** | Show the true grid, the prefix the model receives and the flat neighbor offsets side by side. |

For example, a wrong-metadata evaluation should let a researcher generate a `9 × 15` world, display `X=15, Y=9` to the model, and verify that the true X-neighbor stride is still 15. Renaming an ANKoS axis alone would have no effect on the old PE tokenizer, which constructs model coordinates from the shape and the selected transform.

---

The historical results come from PE’s evaluation report. The orientation checks used PE `2294b651` and the PE-era ANKoS implementation at `9bac012` on CPU. The paired-grid check used ANKoS `types-3` at `667bcd4`. The [types-3 atlas](./types-3-atlas.md) describes that API. The metadata and orientation training comparisons are proposed experiments.
