# Scripts

Tools that generate, capture and verify the library. Run them from the
repository root through `npm run`, not from this folder.

## Everyday commands

| Command | What it does |
| --- | --- |
| `npm run check` | Every guard, lint, TypeScript, all tests, the production build, route checks and the dependency audit |
| `npm run verify:responsive` | Opens every page in a browser at phone, tablet, desktop and short landscape sizes |
| `npm run generate:readmes` | Rewrites each component README, its `index.ts` and the featured covers in the root README |
| `npm run capture:readme-covers` | Captures the featured covers from the running gallery into `docs/images/covers/` |
| `npm run capture:home-previews <id>` | Captures a component's gallery poster into `public/previews/<id>.png` |
| `npm run capture:preview-loop <id>` | Records the looping gallery video for a heavy WebGL component |

## What lives here

| Files | Purpose |
| --- | --- |
| `generate-*.mjs` | Write generated docs and the public library's dependency lock |
| `capture-*.mjs` | Record gallery posters and loops from the running site |
| `export-free-library.mjs` | Builds the public `atomicmotion-free` release in `.artifacts/` |
| `export-swiftui-*.mjs` | Bake artwork from the React demos into the Swift package resources |
| `verify-*.mjs` | Repository guards and per-component regression checks, run by `npm test` and CI |
| `run-tests.mjs`, `verify-all.sh` | Run every `test:*` script, or the whole `check` suite, in one go |
| `trace-halftone.mjs` | Traces a source image into the dot grid that Halftone Bloom prints |
| `lib/`, `component-data.mjs` | Shared registry and source parsers used by the tools above |
| `public-library/` | The CI workflow, lock file and checks shipped inside the public library |

## Releasing the public library

```bash
npm run export:free
node scripts/export-free-library.mjs --verify .artifacts/atomicmotion-free
```

The export excludes application code, secrets and Git history. After updating
dependencies, run `npm run generate:free-lock` first so the public repository
gets a tested lock file.

`npm run verify:links` checks the anonymous GitHub downloads against the local
publication. Add `-- --site` after a deploy to check the live preview routes too.

For a running development server, set `RESPONSIVE_BASE_URL` to its URL. Set
`RESPONSIVE_EVIDENCE_DIR` to save browser screenshots and a JSON report.
