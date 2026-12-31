# Bench V1 · Space

This snapshot preserves the first working Space editor, its route and the model tests. It shares the Serious Putty site shell, fonts and dependencies. The live site does not import this directory.

- [Rank cards](bench/Bench.tsx) replace large numerals with spatial diagrams on hover.
- [Boundary diagrams](bench/Figures.tsx) show exterior reads, including reflection, wrapping and the binary fixed value.
- [Shape galleries](bench/Sizes.tsx) scale lines, rectangles and isometric solids for each rank.
- [Styles](bench/bench.css) include the original grid, selection states, motion and mobile layout.

## Interactive preview

From the Serious Putty repository root, with dependencies installed in `site/`, use a separate temporary directory and port to keep the working editor and its saved state untouched.

```sh
preview=$(mktemp -d)
cp -R archive/bench/v1/bench "$preview/"
tar --exclude=site/dist --exclude=site/.next --exclude=site/.wrangler --exclude=site/visual-qa --exclude=site/app/bench --exclude=site/tests/bench.test.mjs --exclude='site/.env*' -cf - site | tar -xf - -C "$preview"
cp -R archive/bench/v1/site/. "$preview/site/"
(cd "$preview/site" && npm run dev -- --hostname 127.0.0.1 --port 3041)
```

Open [the V1 editor](http://127.0.0.1:3041/bench/). Use the same directory layout when embedding the archived source in a separate checkout.
