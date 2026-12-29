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

* `npx storylines local .` serves the story on http://localhost:3000/, and recompiles it whenever a file changes. The player shows what each choice and each event changed in the resources. The URL keeps your progress: reload after editing the story to see your changes from where you are, or go back to try another choice.
* `npx storylines check .` looks for mistakes the compiler can't see: variables read but never set (typos), variables set but never read, unknown resources, `+=` on variables never initialised, repeatable events that may loop forever.
* `npx storylines play . 0 2 1` plays the story in the terminal, picking the first, third then second action, and prints the text of each event and the choices left, with what each choice and each `on_display` changed in the state (`r.gold: 100 → 90`). `--only-last` prints only the last event and its choices, `--from storyline/event` starts printing at that event, `--set 'g.cook="fox"'` (repeatable, any operation) changes the initial state before playing, and `--state` prints the final state.
* `npx storylines build . site` writes a playable static website (HTML, JS and the compiled story) into `site/`, to publish anywhere.
* `npx storylines compile . story.json` compiles the story to a single JSON file, and fails with an explanation if the story is invalid.
* `npx storylines chart . summary.json chart.html` plays random stories until 2000 in a row show nothing new, lists the endings reached (with how often) and the events not reached (also written to `summary.json`), and draws the storylines in a web page. Its detailed view adds, for each event, the share of random stories showing it and what each action changes in the resources and global variables. An output not ending with `.html` gets the [graphviz](https://graphviz.org/) source of the chart instead. The chart is the same at every run, and the time grows with the length of the story, not with its number of paths; an event that only a very rare combination of choices reaches can be missed. By convention, the chart expects the final event to be `storylines/end/end.md`.

### Starting a story
`cp -r node_modules/storylines/story-template/. .` adds three files to your story:

* `AGENTS.md`, a guide for AI agents writing the story: how the engine works, which tools to run after each change, and the writing conventions. Fill in its last section: premise, characters, resources and storylines.
* `.github/workflows/publish.yml`, which checks the story and publishes it on GitHub Pages at every push to the main branch. Enable it once in the repository settings: *Pages* > *Build and deployment* > *Source*: *GitHub Actions*. The story is then playable at `https://<user>.github.io/<repository>/`.
* `.github/workflows/chart.yml`, which checks the story at every push and pull request, and uploads the chart of the story (`chart.html`, linked from the run's summary page).

## Developing the engine
Requires Node 20 or later.

* `npm test` runs the tests
* `npm run typecheck` and `npm run lint` check the code, `npm run format` fixes formatting and simple lint issues
* `npm run build` compiles the TypeScript to `dist/`, which is what gets published
* `npm run local -- path/to/story` runs a story with the engine from this folder

[`types.ts`](types.ts) describes the compiled story bundle, shared by the compiler (`backend/`) and the player (`frontend/`).
