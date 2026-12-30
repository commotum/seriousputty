"""Export the other three active PE datasets for the Serious Putty world index."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import subprocess

import numpy as np

from patterns import describe_pattern
from export_episodes import ANKOS, first_manifest_rows, reference_sources


def spatial_name(spec, rank):
    p = spec.params
    if spec.family == "transform" and p["invert"]:
        return spatial_name(p["seed_spec"], rank) + ", inverted"
    if spec.family == "subspace":
        fixed = p["fixed"]
        if not fixed:
            return "Full line" if rank == 1 else "Full volume"
        shape = ["Point", "Line", "Plane"][len(p["free_axes"])]
        return shape + " at " + ", ".join(f"{a} = {v}" for a, v in fixed.items())
    if spec.family == "body":
        shape = "Interval" if rank == 1 else {"linf": "Cube", "l1": "Octahedron", "l2": "Sphere"}[p["metric"]]
        return f"{shape} {p['stratum']}, radius {p['radius']}"
    if spec.family == "compound":
        shape = {"plus": "Cross", "x": "Diagonal cross"}[p["kind"]]
        return f"{shape} on {', '.join(p['axes'])}, extent {p['extent']}"
    if spec.family == "region":
        if p["kind"] == "half-space":
            return "Half-line at x ≥ 0" if rank == 1 else "Half-space at x ≥ 0"
        if p["kind"] == "orthant":
            return "Octant at x, y, z ≥ 0"
    if spec.family == "periodic":
        return f"{p['kind'].capitalize()} on {', '.join(p['axes'])}"
    raise ValueError(f"Unknown recipe {spec}")


def prefix_rows(ca, batch, stream, length):
    """Find an actual training row for each distinct ten-bit starting history."""
    rows = {}
    for row in range(stream["target_episodes"]):
        rng = batch.derive_episode_rng(ca, stream["seed_stream"], row)
        recipe = batch.derive_seed_recipe(stream, rng)
        state = batch.render_seed_state(ca, recipe, shape=(), rng_seed=rng)
        name = "".join(str(int(bit)) for bit in state)
        rows.setdefault(int(name, 2), row)
        if len(rows) == 2**length:
            break
    return rows


def export_stream(ca, batch, branch, stream, vocab):
    shape = tuple(stream["shape"])
    length = stream["prompt_prefix_states"]
    width = shape[0] if shape else length
    if shape:
        catalog = ca.seeds.structured(shape)
        rows = first_manifest_rows(ca, batch, stream, len(catalog))
    else:
        catalog = [format(i, f"0{length}b") for i in range(2**length)]
        rows = prefix_rows(ca, batch, stream, length)

    specs, states = [], []
    for index, spec in enumerate(catalog):
        if shape:
            initial = batch.render_seed_object(ca, spec, shape=shape, rng_seed=0,
                                               seed_recipe={"factory": "seeds.structured"})
            name = spatial_name(spec, len(shape))
        else:
            name = spec
            initial = np.array(list(name), dtype=np.uint8)
        seed = dict(id=f"{width}-{index}", name=name, catalogIndex=index, sourceWidth=width, originalRule=105)
        seed.update(describe_pattern(spec, len(shape)) if shape else {"pattern": "Binary history", "patternFamily": "temporal", "parameters": {}})
        if index in rows:
            plan = batch.plan_episode(stream, branch, episode_index=rows[index], split=stream["split"])
            np.testing.assert_array_equal(initial, batch.render_planned_seed_state(ca, plan))
            seed.update(originalRule=plan.rule_id, episode=plan.id)
        states.append(np.asarray(initial, dtype=np.uint8))
        specs.append(seed)
    assert len({s.tobytes() for s in states}) == len(states)
    steps = stream["raw_states_per_episode"]
    recipe = batch.dynamics_recipe_for_stream(stream, branch.manifest["dynamics"], shape=shape)
    dynamics = batch.build_dynamics(ca, recipe)
    digest = hashlib.sha256()
    # Cross-check one full native episode per layout through PE's normal entry point.
    witness = next(iter(rows))
    plan = batch.plan_episode(stream, branch, episode_index=rows[witness], split=stream["split"])
    reference = batch.realize_episode(plan, branch, vocab).generated.states
    for start in range(0, len(states), 128):
        chunk = specs[start:start + 128]
        result = ca.rollout_batch(dynamics=dynamics, rule_ids=np.array([s["originalRule"] for s in chunk]),
                                  seed_states=np.stack(states[start:start + len(chunk)]),
                                  steps=steps, return_coords=False)
        assert result.states.shape == (len(chunk), steps, *shape)
        for index, (seed, track) in enumerate(zip(chunk, result.states), start):
            if index == witness:
                np.testing.assert_array_equal(track, reference)
            np.testing.assert_array_equal(track[0] if shape else track[:length], states[index])
            assert np.isin(track, [0, 1]).all()
            bits = track.astype(np.uint8).ravel()
            digest.update(bits.tobytes())
            seed["track"] = base64.b64encode(np.packbits(bits, bitorder="little")).decode("ascii")
    layout = dict(shape=list(shape), frameCount=steps, prefix=length, stream=stream["id"],
                  count=len(specs), rolloutSha256=digest.hexdigest())
    return width, layout, specs


def write_json(path, value):
    path.write_text(json.dumps(value, separators=(",", ":"), ensure_ascii=False) + "\n")


def export(ankos, pe, out):
    pe_revision = subprocess.check_output(["git", "-C", pe, "rev-parse", "HEAD"], text=True).strip()
    directory = {}
    with reference_sources(ankos, pe) as ca:
        from components import batch
        from data import datasets
        for dataset in ("0d-lagcounts", "1d-dyadrads", "3d-dyadaxes"):
            branch = datasets.load_branch(dataset)
            vocab = datasets.build_experiment_vocab([branch.manifest["dataset"]])
            streams = [branch.train_streams[0], *(s for s in branch.eval_streams if s["eval"] == "ood-scale")]
            shapes, specimens = {}, []
            for stream in streams:
                width, layout, seeds = export_stream(ca, batch, branch, stream, vocab)
                shapes[width] = layout
                specimens.extend(seeds)
            world = dict(dataset=dataset, ankos=ANKOS, pe=pe_revision, shapes=shapes, specimens=specimens,
                         manifests={p.name: hashlib.sha256(p.read_bytes()).hexdigest()
                                    for p in sorted((branch.root / "manifest").glob("*.json"))})
            write_json(out / f"{dataset}.json", world)
            example_name = {"0d-lagcounts": "1011001010", "1d-dyadrads": "Interval volume, radius 5",
                            "3d-dyadaxes": "Cube shell, radius 1"}[dataset]
            example = next(s for s in specimens if s["name"] == example_name)
            directory[dataset] = dict(seed=example, layout=shapes[example["sourceWidth"]])
            print(dataset, {w: s["count"] for w, s in shapes.items()}, flush=True)
    # The original 2D collection has a different packing format. Keep its URLs and data intact.
    original = json.loads((out / "dyadaxes.json").read_text())
    seed = next(s for s in original["specimens"] if s["id"] == "diamond")
    directory[original["dataset"]] = dict(name=seed["name"], frames=seed["grids"]["11"][str(seed["originalRule"])][:3])
    write_json(out / "worlds.json", directory)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pe", type=Path, required=True)
    parser.add_argument("--ankos", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, default=Path(__file__).resolve().parents[1] / "web/data")
    args = parser.parse_args()
    export(args.ankos, args.pe, args.output_dir)
