"""Describe the Ankos recipe independently of catalog order and display aliases."""


def describe_pattern(spec, rank):
    p = spec.params
    if spec.family == "transform" and p["invert"]:
        record = describe_pattern(p["seed_spec"], rank)
        record["parameters"]["polarity"] = "Inverted"
        return record

    parameters = {"polarity": "Normal"}
    if spec.family == "subspace":
        free = p["free_axes"]
        names = ["Point", "Line", "Plane", "Volume"]
        name = names[len(free)]
        if free:
            parameters["axes"] = "".join(free)
        parameters.update(p["fixed"])
    elif spec.family == "body":
        shapes = {"linf": ["Interval", "Square", "Cube"], "l1": ["Interval", "Diamond", "Octahedron"],
                  "l2": ["Interval", "Disc", "Sphere"]}
        name = shapes[p["metric"]][rank - 1]
        parameters.update(form=p["stratum"], radius=p["radius"])
    elif spec.family == "compound":
        name = {"plus": "Cross", "x": "Diagonal cross"}[p["kind"]]
        parameters.update(axes="".join(p["axes"]), extent=p["extent"])
    elif spec.family == "region":
        name = {"half-space": ["Half-line", "Half-plane", "Half-space"][rank - 1],
                "orthant": "Quadrant" if rank == 2 else "Octant"}[p["kind"]]
    elif spec.family == "periodic":
        name = {"grid-lattice": "Grid lattice", "parity": "Parity", "product-lattice": "Product lattice"}[p["kind"]]
        parameters["axes"] = "".join(p["axes"])
    else:
        raise ValueError(f"Unknown pattern {spec}")
    return {"pattern": name, "patternFamily": spec.family, "parameters": parameters}
