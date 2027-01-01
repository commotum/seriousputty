In `types-3`, a `SimpleProgram` has exactly four fields, `space`, `alphabet`, `neighborhood`, and `rule`. A seed builder produces an initial `State`. Calling `rollout(program, initial, limit)` produces an `Episode` containing the program and a single `State` representing the complete evolution.

Here’s the field tree from the implementation at `667bcd4`.

```text
rollout(program, initial, limit)
├── program                 SimpleProgram
│   ├── space               Space
│   │   ├── axes            Ordered axis names, starting with "t"
│   │   ├── boundary        How an out-of-bounds spatial read resolves
│   │   └── coordinates     Function mapping State → spatial addresses
│   ├── alphabet            Allowed values, or a membership function
│   ├── neighborhood        Ordered spacetime offsets, or an address function
│   └── rule                Function mapping observed values → one next value
│       └── When using the named Rule record
│           ├── name        Human-readable rule name
│           ├── function    The underlying update function
│           ├── parameters  Extra arguments passed to that function, default ()
│           ├── index       Optional rule identifier, default None
│           └── vectorized  Optional NumPy update function, default None
├── initial                 State
│   ├── start_time          Earliest absolute time
│   ├── values              NumPy array or mapping from Coordinate → value
│   ├── support             Ordered spatial addresses, default None
│   └── relations           Named relation data, such as adjacency, default {}
└── limit                   Number of successor timesteps to compute

Episode
├── program                 SimpleProgram that produced the evolution
└── data                    State containing the complete evolution
    ├── start_time          Earliest absolute time
    ├── values              NumPy array or mapping from Coordinate → value
    │   └── each Coordinate (time, *spatial_address)
    ├── support             Ordered spatial addresses, default None
    └── relations           Named relation data, such as adjacency, default {}
```

A few details matter when reading that tree.

- **Space.** For a Cartesian grid, `axes` might be `("t", "x", "y")`. The `coordinates` function reads the spatial dimensions of `state.shape`, such as `(11, 15)` from `(1, 11, 15)`, and enumerates the 165 spatial addresses. For a relational space, it returns the ordered addresses in `state.support`. `boundary` can be `Constant(0)`, `Wrap()`, `Edge()`, `Reflect()`, `Symmetric()`, or `None` if an exterior read should raise an error. Space implementation (`/home/jake/Developer/ankos/src/ca/core/spaces.py`)

- **Alphabet.** A binary alphabet can literally be `(0, 1)`. A more general alphabet can supply a membership function `alphabet(value)`. ANKoS checks initial state values, constant boundary values, and rule outputs against it. Alphabet implementation (`/home/jake/Developer/ankos/src/ca/core/alphabets.py`)

- **Neighborhood.** A 1D left–center–right neighborhood can literally be `((0, -1), (0, 0), (0, 1))`. The first component of each offset is relative time. A `0` reads the current timestep and a `-1` reads the preceding timestep. For a graph, the neighborhood can instead be a function that takes a spacetime address and the current state, follows `state.relations`, and returns the ordered addresses to read. Neighborhood implementation (`/home/jake/Developer/ankos/src/ca/core/neighborhoods.py`)

- **Rule.** A plain callable is sufficient. The named `Rule` record is useful for catalog entries. For Rule 90, for example, `name` is `"eca_rule_90"`, `index` is `90`, and `parameters` contains the eight-entry lookup table. Calling the rule runs `function(observed, *parameters)`. The optional `vectorized` function computes an entire spatial slice using NumPy. Rule implementation (`/home/jake/Developer/ankos/src/ca/core/rules.py`) · Rule 90 construction (`/home/jake/Developer/ankos/src/ca/catalog/automata/elementary_ca.py`)

- **Seed and State.** Both `seeds.dense()` and `seeds.relational()` construct a `State`. A State is an immutable block of consecutive timesteps. Its `shape` is derived from its values and spatial support. In 2D, an entry like `(0, 3, 4) → 1` means the cell at `x=3, y=4` has value `1` at time `0`. A dense State with shape `(2, 11, 15)` contains two consecutive timesteps of an 11 × 15 grid. `state.time` is the newest absolute time, calculated as `state.start_time + len(state) - 1`. Seed implementation (`/home/jake/Developer/ankos/src/ca/core/seeds.py`) · State implementation (`/home/jake/Developer/ankos/src/ca/core/states.py`)

- **History.** `program.history` is a derived property determined by the neighborhood. A neighborhood that reads only the current timestep requires one history slice. A neighborhood that also reads the preceding timestep requires two. The initial State must contain exactly this many slices. SimpleProgram implementation (`/home/jake/Developer/ankos/src/ca/simpleprograms.py`)

**The horizon belongs to the call.** `step(program, state)` advances the history window by one timestep. `evolve(program, initial)` yields the initial window and successive windows on demand. `rollout(program, initial, limit=2)` returns an episode containing the initial history and two successor timesteps. For the five-cell Rule 90 seed I ran, those three timesteps were `00100 → 01010 → 10001`. The complete episode has shape `(3, 5)`, and in general its length equals `program.history + limit`. Episode and execution (`/home/jake/Developer/ankos/src/ca/rollout.py`)
