# Working on the storylines engine

Writing a story rather than changing the engine? See [`story-template/AGENTS.md`](story-template/AGENTS.md).

## Layout
- `types.ts`: shape of the compiled story bundle, shared by the compiler and the player. Change it first when the bundle changes.
- `backend/`: compiler, from a story folder to a bundle. `expressions.ts` parses conditions and operations.
- `frontend/`: the player (`storylines.ts`, also used in Node by `chart` and `play`) and its browser page.
- `check/`, `play/`, `chart/`: the writing tools behind `storylines check`, `play` and `chart`.
- `bin/storylines.ts`: the CLI.
- `specs/`: the reference documentation for story writers. Update it with any change of syntax or behaviour.

## Commands
- `npm test` (Vitest), `npm run typecheck`, `npm run lint` (Biome), `npm run format`.
- `npm run build` compiles to `dist/`; the browser loads `dist/frontend/*.js` as ES modules, without bundler.
- `npm run local -- path/to/story` runs a story with this checkout. In a story folder, `npm link storylines` uses it too.

## Rules
- Every bug fix comes with a test.
- Imports use `.ts` extensions; `tsc` rewrites them to `.js`.
- Tests are not type-checked (they use deliberately partial fixtures).
- Biome must not format Markdown or YAML: it breaks event front matter.
- npm only installs packages published at least 15 days ago on the maintainer's machine; don't work around it.
