# Storylines
Choose-your-own-adventure style storytelling, with compelling characters and difficult choices.

*Storylines* is an engine to create your own adventures. Whether it's fantasy, science fiction, post-apocalyptic, steampunk, superhero or horror.

Roleplaying for adults.

Before you go any further...

* If you're interested in playing, this is not the right place. Sorry.
* If you're interested in creating your own adventure, read [the backend specs](specs/backend.md): they describe how a story is written. [Que mon règne vienne](https://github.com/Neamar/story-que-mon-regne-vienne) is a complete example.
* If you want to extend the engine, then jump over [to the backend specs](specs/backend.md) or [the frontend specs](specs/frontend.md).

## Writing a story
Add the engine to your story folder (`npm install --save-dev storylines`), then:

* `npx storylines local .` serves the story on http://localhost:3000/, and recompiles it whenever a file changes. The *Debug* tab shows the current state, and lets you save and restore states.
* `npx storylines compile . story.json` compiles the story to a single JSON file, and fails with an explanation if the story is invalid.
* `npx storylines chart story.json raw.json chart.dot` plays every possible choice and draws the storylines as a [graphviz](https://graphviz.org/) graph (`dot -Tsvg -o chart.svg chart.dot`). Soft events are still picked at random, so a run only explores one of their possible orders. By convention, the chart expects the final event to be `storylines/end/end.md`.

## Developing the engine
Requires Node 20 or later.

* `npm test` runs the tests
* `npm run typecheck` and `npm run lint` check the code, `npm run format` fixes formatting and simple lint issues
* `npm run build` compiles the TypeScript to `dist/`, which is what gets published
* `npm run local -- path/to/story` runs a story with the engine from this folder

[`types.ts`](types.ts) describes the compiled story bundle, shared by the compiler (`backend/`) and the player (`frontend/`).
