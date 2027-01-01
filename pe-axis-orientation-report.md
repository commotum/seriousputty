# Axis orientation in PE’s multi-domain experiments

**Recommendation.** Test an even split of 1D episodes across X, Y and Z. Keep the same underlying program, seed, token order and training budget. Choose one orientation for the whole episode and change which coordinate column carries the line.

I verified the effects on PE’s training arrays and positional encodings. Whether balanced training improves generalization is an open experimental question.

## 1. The original experiment privileged certain axes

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

## 2. What happens to row-major indexing?

**The underlying array can stay exactly the same.** Consider a five-cell line at the first model-facing timestep.

| Array index | Value | TX coordinates | TY coordinates | TZ coordinates |
| ---: | ---: | --- | --- | --- |
| 0 | 0 | `[1,-2,0,0]` | `[1,0,-2,0]` | `[1,0,0,-2]` |
| 1 | 0 | `[1,-1,0,0]` | `[1,0,-1,0]` | `[1,0,0,-1]` |
| 2 | 1 | `[1,0,0,0]` | `[1,0,0,0]` | `[1,0,0,0]` |
| 3 | 0 | `[1,1,0,0]` | `[1,0,1,0]` | `[1,0,0,1]` |
| 4 | 0 | `[1,2,0,0]` | `[1,0,2,0]` | `[1,0,0,2]` |

PE uses NumPy’s row-major flattening. The last array dimension varies fastest. Each stride below gives the number of cells skipped when advancing one step along that dimension.

| Raw array shape | Strides in cells |
| --- | --- |
| `(17, 123)` | `(123, 1)` |
| `(17, 11, 11)` | `(121, 11, 1)` |
| `(17, 5, 5, 5)` | `(125, 25, 5, 1)` |

For the 123-cell line, PE uses the first 16 states as inputs and the last 16 as next-state targets. With zero-based timestep `t` and cell index `i`, the token slot is `2 + 123*t + i`. The first two slots hold the beginning-of-sequence and domain tokens. At that slot, the input comes from `states[t, i]` and the target comes from `states[t+1, i]`.

I ran the same generated episode through PE’s batching pipeline in all three orientations. The input IDs, targets, loss masks, attention masks and position IDs were identical. The explicit coordinates and the layout used to look up positional encodings changed. Each row still contained 1,968 state tokens, two special tokens and 78 padding slots.

[PE batch serialization](https://github.com/commotum/pe/blob/2294b651/components/batch.py#L726-L890) · [Coordinate transforms](https://github.com/commotum/pe/blob/2294b651/components/tokenizer.py#L294-L347)

## 3. A problem with the old RoPE baseline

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

**Recommended control.** Give standard RoPE the original flat sequence positions regardless of orientation. I tested this in memory and recovered identical RoPE factors across all three line orientations and all three plane placements. The PE source was left unchanged.

[Scalar positions](https://github.com/commotum/pe/blob/2294b651/components/tokenizer.py#L350-L370) · [Stride calculation](https://github.com/commotum/pe/blob/2294b651/components/tokenizer.py#L666-L675) · [Positional encoding selection](https://github.com/commotum/pe/blob/2294b651/components/posenc.py#L1420-L1536)

## 4. Proposed experiment

**Can a model trained on 1D dynamics along X and Y generalize those dynamics to Z after encountering Z only in higher-dimensional domains?**

Start by varying only the orientation of 1D episodes. Keep the 2D and 3D distributions fixed, along with the total number of training tokens, rule pools and seed schedules.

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

## 5. Implications for Bench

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

Two decisions are worth keeping separate.

- **Space axes** define the ordered dimensions of the program.
- **Coordinate assignment** determines how those dimensions are presented to the model.

The same 1D program can be presented along X, Y or Z without changing its dynamics. Renaming an ANKoS axis alone would have no effect on the old PE tokenizer, which constructs model coordinates from the array shape and the selected transform.

I’d put orientation distributions under **Encoding** so training and evaluation can use different assignments. The existing [ShapeCards component](https://github.com/commotum/seriousputty/blob/5136ee5/bench/Lengths.tsx#L154) can be reused under **Initial State → Shape**.

---

The checks used PE’s `ablations` checkout at `2294b651` and the PE-era ANKoS implementation at `9bac012`. They exercised rollout, batching and positional encoding on CPU. No model training was performed. The [types-3 atlas](./types-3-atlas.md) describes the current ANKoS API.
