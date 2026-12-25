# Development

```sh
npx wrangler dev                 # http://localhost:8787/api/card?repo=owner/name
node scripts/render.mjs          # ./stack.yaml -> stack.svg
node scripts/render.mjs examples/yaml/komet.yaml komet.svg
sh scripts/examples.sh           # examples/yaml/*.yaml -> examples/png/*.png (needs Chrome)
```

## How it works

```
README image ──▶ Worker ──▶ fetch stack.yaml from GitHub
                   │
                   ├─▶ fetch icons from skillicons.dev / Iconify
                   │
                   └─▶ build and return the SVG (cached 5 min)
```

| File                  | Role                                        |
| --------------------- | ------------------------------------------- |
| `src/index.js`        | Request handling: params, fetching, errors  |
| `src/yaml.js`         | Minimal YAML parser                         |
| `src/render.js`       | SVG rendering (layout constants at the top) |
| `src/icons.js`        | Icon fetching and guessing                  |
| `scripts/render.mjs`  | Render a local file to SVG                  |
| `scripts/examples.sh` | Regenerate example PNGs                     |
| `examples/yaml/`      | Larger example configs                      |
| `examples/png/`       | Their rendered output                       |
