# Serious Putty

[site/](site/) contains the current website, component gallery and sections viewer.
The [site guide](site/README.md) covers the design system, source inventory and tests.

[bench/](bench/README.md) contains the Space editor for the ANKOS dataset builder.

## Run the site

Use Node.js 22.13 or newer.

```sh
cd site
npm ci
npm run dev
```

Open the [home page](http://localhost:3000/), [Bench](http://localhost:3000/bench/), [component gallery](http://localhost:3000/library/)
or [sections viewer](http://localhost:3000/library/sections/). Press Escape on the home page to open the gallery.

## Archived dataset browser

[archive/](archive/README.md) contains the original PE seed and trajectory browser,
its data exports, tests and gliders. To explore it separately, run
`python3 archive/main.py` from the repository root and open [the browser](http://127.0.0.1:8080/).
