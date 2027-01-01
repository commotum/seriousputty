# Ordered, unnamed spatial axes in ANKoS `types-3`

**Design proposal.** I’d favor ordered, unnamed spatial axes by default, with optional names when they’re semantically meaningful.

This proposal builds on the [current types-3 API](./types-3-atlas.md) and the [RoPE as RAM and axis orientation experiments](./pe-axis-orientation-report.md). The API examples marked as proposals describe a possible revision to `types-3`.

## 1. What does X actually mean to a 1D cellular automaton?

A 1D cellular automaton needs to know that it has one spatial dimension, how to move along that dimension, and what happens at its boundaries.

Whether we represent that dimension along X, Y or Z is a decision we make when presenting it to a viewer or a model.

I tested this against ANKoS `types-3` at [`667bcd4`](https://github.com/commotum/ankos/tree/667bcd4). I constructed three Rule 90 programs with the same wrapping boundary and centered five-cell seed, then ran each for three steps.

| Axes | Equal to the baseline program in ANKoS? | Identical evolution? |
| --- | --- | --- |
| `("t", "x")` | Baseline | Yes |
| `("t", "y")` | No | Yes |
| `("t", "z")` | No | Yes |

The axis names participate in program equality even though the dynamics in this example are identical. For an experiment that presents the same line in three orientations, we should be able to reuse one program.

## 2. What I’d consider changing in types-3

The [current Cartesian constructor](https://github.com/commotum/ankos/blob/667bcd4/src/ca/core/spaces.py#L198-L205) takes an ordered tuple of axis names.

```python
space = spaces.cartesian(
    axes=("t", "x", "y"),
    boundary=Wrap(),
)
```

I’d consider making this the ordinary construction instead.

```python
space = spaces.cartesian(
    spatial_ndim=2,
    boundary=Wrap(),
)
```

Time remains explicit in the coordinate convention. Spatial dimensions are ordered and addressable by index.

```text
Space
├── spatial_ndim     Number of spatial dimensions
├── boundary         Exterior-read behavior
└── coordinates      State → spatial addresses
```

Optional names would still be useful when axes carry meaning, such as latitude and longitude, or when constructing [named selectors](https://github.com/commotum/ankos/blob/667bcd4/src/ca/utils/selector.py#L87-L135).

**Order remains critical.** A neighborhood offset of `(0, 1, 0)` has a different meaning from `(0, 0, 1)`. In a row-major 9 × 15 grid, the first advances 15 flat positions and the second advances one.

The current API already exposes `space.spatial_ndim` as a derived property. A compatible first step would let callers supply rank directly while preserving the existing named construction. Whether optional labels should affect equality is a separate API decision.

## 3. Strong defaults for different consumers

Each consumer can have its own conventional interpretation of the ordered dimensions.

| Spatial rank | Native spatial address | Visualization | Default PE assignment |
| --- | --- | --- | --- |
| 0D | `()` | Scalar | T |
| 1D | `(i,)` | Horizontal line | TX |
| 2D | `(i, j)` | Grid | TXY |
| 3D | `(i, j, k)` | Volume | TXYZ |

**Flattening** would default to C-order, with the last spatial index varying fastest.

**Visualization** would have a default camera orientation, independently configurable. The [current ANKoS viewer](https://github.com/commotum/ankos/blob/667bcd4/src/ca/utils/viz/static/render2d.js#L247-L262) already draws the first spatial dimension horizontally even though the second dimension varies fastest in memory.

**Positional encoding** would determine how the native addresses are embedded into the model’s coordinate system. A single native line `(i,)` could be presented as TX, TY or TZ. Choose one assignment for the entire episode.

## 4. An additional implication for the PE experiment

The original orientation proposal distributed 2D planes evenly across XY, XZ and YZ. That balances which planes appear, but it leaves a bias in the roles each axis plays.

| Assignment | First local axis | Second local axis, fastest varying |
| --- | --- | --- |
| XY | X | Y |
| XZ | X | Z |
| YZ | Y | Z |

X is never the fastest-varying dimension. Z is never the slowest.

A cyclic assignment balances both roles with the same number of placements.

| Assignment | First local axis | Second local axis, fastest varying |
| --- | --- | --- |
| XY | X | Y |
| YZ | Y | Z |
| ZX | Z | X |

With equal sampling, each model axis receives each local role one-third of the time. We could also use all six ordered pairs to test both axis orders within every plane.

## 5. How this affects RoPE as RAM

For a native shape of `(9, 15)`, we have three independently controllable decisions.

```text
Physical structure
└── Shape             (9, 15)

Serialization
└── Strides           (15, 1)

Model representation
├── Axis assignment   XY, YZ, ZX, ...
└── Metadata          Whatever we choose to disclose
```

We can change the assignment from XY to ZX while keeping every cell in its original sequence slot. We can also keep the world and its serialization fixed while deliberately supplying incorrect shape metadata to test the [RoPE as RAM hypothesis](https://github.com/commotum/pe/blob/f179965b/rope-as-ram.md).

For a clean orientation comparison, describe lengths in local array order. A line of length 123 then has the same shape metadata in all three orientations. If we want the model to know which axis received the line, we can disclose that assignment as a separate experimental variable.

## 6. What this would mean for Bench

I’d simplify the Space editor.

```text
Space
├── Dimensions
│   ├── t + 0D
│   ├── t + 1D
│   ├── t + 2D
│   ├── t + 3D
│   ├── t + V
│   └── Custom
└── Boundary
```

Custom could support arbitrary spatial rank, with optional naming. The vertex preset would select relational enumeration. A Cartesian line and a collection of vertices both have one spatial component, so rank alone cannot distinguish them.

Elsewhere in the experiment builder, the remaining controls would be grouped by purpose.

```text
Initial State
└── Shape

Encoding
├── Serialization order
├── Coordinate assignment
└── Metadata
```

**ANKoS should own the intrinsic dimensional structure of a world, while the experiment builder owns how that world is represented to a model.**

I’d reconsider making axis names mandatory in `types-3` on those grounds, independently of whether we ever run the balanced-orientation experiment.
