"""Export the complete structured Dyadaxes catalogs using PE and a pinned Ankos source archive."""

import argparse
from contextlib import contextmanager
import hashlib
import io
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile

import numpy as np

from patterns import describe_pattern

ANKOS = "9bac01234de8834ae4d6fb36400a0da2ea299eef"
DATASET = "2d-dyadaxes"
# Preserve the original sample URLs and their exact PE source rows.
SPECIMENS = [
    ("diamond", "Diamond", 11, 38),
    ("parity", "Checkerboard", 15, 41),
    ("cross", "Cross", 11, 37),
    ("field", "Bernoulli field", 11, 25),
    ("frame", "Square frame, inverted", 15, 28),
    ("disc", "Disc", 11, 52),
    ("diagonals", "Diagonal cross", 15, 26),
    ("half", "Half-plane", 11, 53),
    ("block", "Square block", 11, 12),
    ("corners", "Four vertices, inverted", 15, 48),
    ("point", "Single point", 11, 11),
    ("noise", "Bernoulli sample II", 15, 30),
]


@contextmanager
def reference_sources(ankos, pe):
    archive = subprocess.check_output(["git", "-C", ankos, "archive", "--format=zip", ANKOS, "src/ca"])
    with TemporaryDirectory() as tmp:
        with ZipFile(io.BytesIO(archive)) as files:
            files.extractall(tmp)
        sys.path[:0] = [str(Path(tmp) / "src"), str(pe.resolve())]
        import ca
        assert Path(ca.__file__).is_relative_to(tmp)
        yield ca


def pack_frames(frames):
    width = frames.shape[-1]
    return (frames.astype(np.int64) @ (1 << np.arange(width))).tolist()


def verify_transitions(frames, rule_id):
    old = frames[:-1].astype(int)
    _, height, width = old.shape
    padded = np.pad(old, ((0, 0), (1, 1), (1, 1)))
    def values(dr, dc):
        return padded[:, 1 + dr:1 + dr + height, 1 + dc:1 + dc + width]
    cardinal = values(-1, 0) + values(1, 0) + values(0, -1) + values(0, 1)
    diagonal = values(-1, -1) + values(-1, 1) + values(1, -1) + values(1, 1)
    index = old + 2 * (cardinal >= 3) + 4 * (diagonal >= 3)
    np.testing.assert_array_equal((rule_id >> index) & 1, frames[1:])


def catalog_name(spec):
    """Describe the exact Ankos recipe, including positions and inversion."""
    params = spec.params
    if spec.family == "transform" and params["invert"]:
        return catalog_name(params["seed_spec"]) + ", inverted"
    if spec.family == "subspace":
        fixed = params["fixed"]
        if len(fixed) == 2:
            return f"Point ({fixed['x']}, {fixed['y']})"
        if fixed:
            axis, position = next(iter(fixed.items()))
            return f"Line at {axis} = {position}"
        return "Full plane"
    if spec.family == "body":
        shape = {"linf": "Square", "l1": "Diamond", "l2": "Disc"}[params["metric"]]
        return f"{shape} {params['stratum']}, radius {params['radius']}"
    if spec.family == "compound":
        shape = {"plus": "Cross", "x": "Diagonal cross"}[params["kind"]]
        return f"{shape}, extent {params['extent']}"
    if spec.family == "region":
        return {"half-space": "Half-plane at x ≥ 0", "orthant": "Quadrant at x, y ≥ 0"}[params["kind"]]
    if spec.family == "periodic":
        return f"{params['kind'].capitalize()} on {', '.join(params['axes'])}"
    raise ValueError(f"Unknown structured recipe: {spec.family}")


def first_manifest_rows(ca, batch, stream, catalog_size):
    """Look for actual benchmark occurrences only within the manifest's row count."""
    rows = {}
    count = stream["target_episodes"] if stream["split"] == "train" else stream["count"]
    for row in range(count):
        rng = batch.derive_episode_rng(ca, stream["seed_stream"], row)
        recipe = batch.derive_seed_recipe(stream, rng)
        if recipe["factory"] == "seeds.structured":
            rows.setdefault(rng % catalog_size, row)
    return rows


def reference_rollout_hash(ca, dynamics, states, rule_ids, steps):
    """Hash packed native-size Ankos trajectories in catalog order for browser parity tests."""
    digest = hashlib.sha256()
    row_weights = 1 << np.arange(states[0].shape[-1])
    for start in range(0, len(states), 32):
        part = slice(start, start + 32)
        result = ca.rollout_batch(dynamics=dynamics, rule_ids=np.array(rule_ids[part]),
                                  seed_states=np.stack(states[part]), steps=steps, return_coords=False)
        packed = (result.states @ row_weights).astype("<u2")
        digest.update(packed.tobytes())
    return digest.hexdigest()


def complete_catalog(ca, batch, branch, streams, specimens):
    existing = {(s["sourceWidth"], s["catalogIndex"]): s for s in specimens if s["family"] == "structured"}
    checks = {}
    for width, stream in streams.items():
        catalog = ca.seeds.structured((width, width))
        rows = first_manifest_rows(ca, batch, stream, len(catalog))
        native_states, rule_ids, distinct = [], [], set()
        for index, spec in enumerate(catalog):
            seed = existing.get((width, index))
            plan = None
            if index in rows:
                row = seed["row"] if seed else rows[index]
                plan = batch.plan_episode(stream, branch, episode_index=row, split=stream["split"])
                assert plan.seed_family == "structured" and plan.episode_rng % len(catalog) == index
            default_rule = plan.rule_id if plan else 105
            initials = {}
            for size in streams:
                initial = np.asarray(batch.render_seed_object(
                    ca, spec, shape=(size, size), rng_seed=0, seed_recipe={"factory": "seeds.structured"}))
                assert initial.shape == (size, size) and np.isin(initial, [0, 1]).all()
                initials[size] = pack_frames(initial)
                if size == width:
                    native_states.append(initial)
                    distinct.add(tuple(initials[size]))
                    if plan:
                        np.testing.assert_array_equal(initial, batch.render_planned_seed_state(ca, plan))
            rule_ids.append(default_rule)
            pattern = describe_pattern(spec, 2)
            if seed is not None:
                seed.update(pattern)
                for size in streams:
                    assert initials[size] == seed["grids"][size][default_rule][0]
                continue
            record = dict(id=f"catalog-{width}-{index}", name=catalog_name(spec),
                          family="structured", sourceWidth=width, catalogIndex=index,
                          originalRule=default_rule, rules=list(dict.fromkeys([default_rule, 90, 105, 150])),
                          initialStates=initials, **pattern)
            if plan:
                record.update(episode=plan.id, stream=plan.stream_id, row=plan.episode_index, rng=str(plan.episode_rng))
            specimens.append(record)
        assert len(distinct) == len(catalog)
        dynamics = batch.build_dynamics(ca, batch.dynamics_recipe_for_stream(
            stream, branch.manifest["dynamics"], shape=(width, width), variant={}))
        checks[width] = dict(count=len(catalog), rolloutSha256=reference_rollout_hash(
            ca, dynamics, native_states, rule_ids, stream["raw_states_per_episode"]))
    return checks


def export(ankos, pe):
    with reference_sources(ankos, pe) as ca:
        from components import batch
        from data import datasets

        branch = datasets.load_branch(DATASET)
        vocab = datasets.build_experiment_vocab([branch.manifest["dataset"]])
        train = branch.train_streams[0]
        scale = next(s for s in branch.eval_streams if s["eval"] == "ood-scale")
        streams = {s["shape"][0]: s for s in (train, scale)}
        shapes = {}
        for width, stream in streams.items():
            plan = batch.plan_episode(stream, branch, episode_index=0, split=stream["split"])
            ep = batch.realize_episode(plan, branch, vocab)
            data = ep.serialized
            prefix = int(np.flatnonzero(data["time_index"] >= 0)[0])
            coords = data["coords"][prefix:]
            expected = np.array([[t, x, y, 0] for t in range(1, stream["raw_states_per_episode"])
                                 for x in range(-(width//2), width//2 + 1)
                                 for y in range(-(width//2), width//2 + 1)])
            np.testing.assert_array_equal(coords, expected)
            positions = data["position_ids"][prefix:]
            np.testing.assert_array_equal(positions, np.arange(positions[0], positions[0] + positions.size))
            shapes[width] = dict(stream=stream["id"], frameCount=stream["raw_states_per_episode"],
                                 sourceFrames=stream["source_states_per_episode"], prefix=prefix,
                                 firstPosition=int(positions[0]), boundary=stream["boundary"])
        specimens = []
        for slug, title, source_width, row in SPECIMENS:
            stream = streams[source_width]
            plan = batch.plan_episode(stream, branch, episode_index=row, split=stream["split"])
            ep = batch.realize_episode(plan, branch, vocab)
            catalog_index = None
            if plan.seed_family == "structured":
                catalog = batch.structured_seed_catalog(ca, plan)
                catalog_index = plan.episode_rng % len(catalog)
                spec = catalog[catalog_index]
            else:
                spec = batch.instantiate_ca_recipe(ca, plan.seed_recipe)
            rules = list(dict.fromkeys([plan.rule_id, 90, 105, 150]))
            grids = {}
            for width, selected in streams.items():
                shape = tuple(selected["shape"])
                initial = batch.render_seed_object(ca, spec, shape=shape,
                                                   rng_seed=plan.episode_rng, seed_recipe=plan.seed_recipe)
                dynamics = batch.build_dynamics(ca, batch.dynamics_recipe_for_stream(
                    selected, branch.manifest["dynamics"], shape=shape, variant={}))
                tracks = {}
                for rule_id in rules:
                    result = ca.rollout(dynamics=dynamics, rule_id=rule_id, seed_state=initial,
                                        steps=selected["raw_states_per_episode"], return_coords=False)
                    frames = np.asarray(result.states)
                    assert frames.shape == (selected["raw_states_per_episode"], width, width)
                    verify_transitions(frames, rule_id)
                    if width == source_width and rule_id == plan.rule_id:
                        np.testing.assert_array_equal(frames, ep.generated.states)
                    tracks[rule_id] = pack_frames(frames)
                grids[width] = tracks
            specimens.append(dict(id=slug, name=title, family=plan.seed_family, sourceWidth=source_width,
                                  episode=plan.id, stream=plan.stream_id, row=row, rng=str(plan.episode_rng),
                                  catalogIndex=catalog_index, originalRule=plan.rule_id, rules=rules, grids=grids))
        catalog = complete_catalog(ca, batch, branch, streams, specimens)
        root = branch.root / "manifest"
        return dict(dataset=DATASET, ankos=ANKOS, pe=subprocess.check_output(
            ["git", "-C", pe, "rev-parse", "HEAD"], text=True).strip(),
            manifests={p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(root.glob("*.json"))},
            shapes=shapes, catalog=catalog, specimens=specimens)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ankos", type=Path, required=True)
    parser.add_argument("--pe", type=Path, required=True)
    parser.add_argument("--output", type=Path, default=Path(__file__).resolve().parents[1] / "web/data/dyadaxes.json")
    args = parser.parse_args()
    result = export(args.ankos, args.pe)
    payload = json.dumps(result, separators=(",", ":")) + "\n"
    args.output.write_text(payload)
    print("Structured catalog sizes:", {w: c["count"] for w, c in result["catalog"].items()})
    print(f"Wrote {len(payload.encode()):,} bytes.")
