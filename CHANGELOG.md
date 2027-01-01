# Changelog

## Unreleased

### Breaking

- Lists: write `APPEND "x" TO g.list` and `REMOVE "x" FROM g.list` instead of `"x" APPEND TO g.list`. The old form gives an error explaining the new one. Starting with a keyword, the operation no longer needs quoting in YAML.
- `chart` no longer plays every choice, which took too long on stories with many resources: it plays random stories until 2000 in a row draw nothing new. The time now grows with the length of the story. The summary has `runs` and `unfinished` (stories that never ended) instead of `stories` and `states`, `endings` counts random stories, and an event behind a very rare combination of choices can be listed as not reached. `--verbose` is gone.

### Fixed

- `APPEND TO` and `REMOVE FROM` changed the list in place: a list set with `g.list = []` was shared by every story played in the same page, and by every random story in `chart`, which showed it growing endlessly.

### Added

- Conditional operations: `g.humanite -= 1 IF sl.revele` applies the operation only if the condition is true when it is applied. Works for every operation (NOTE, CHARACTER, APPEND TO...), in `on_display`, action `operations` and `play --set`; `check` counts the condition's variables as read.
- `chart` writes a web page when its output ends with `.html`, without graphviz installed. Its detailed view shows, for each event, the share of random stories that see it and what each action changes in the resources and global variables. The summary has `visits`, the number of stories showing each event. The story template's workflow now uploads `chart.html` instead of `chart.svg`.

## 12.0.0 (2026-12-29)

### Breaking

- Engine: `displayEvent` now receives its actions as `{name, enabled}` objects instead of strings. A custom player must read `action.name`, and show the action as disabled when `enabled` is false.
- Engine: `respondToEvent` refuses hidden and disabled actions; it accepted hidden ones before.
- Engine: the changes given to `displayEvent` and `displayActionText` now have a `type`: `resource`, `note` or `character`. `ResourceChange` is renamed `Change`. Characters are kept in the state, under `characters`.

### Added

- An action can have an `enabled` condition. Its `condition` still hides it; when `enabled` is not met, the action is shown greyed out: a choice the reader can't make (yet). An event whose visible actions are all disabled stops the story with an error. `storylines play` marks these choices `(disabled)` and refuses to pick them.
- New operations `NOTE "text"`, shown with the changes to emphasize an important decision, and `CHARACTER "name" "description"`, which adds a character to the reader's character index or updates it.
- The player shows notes and characters with the resource changes, and a new button opens the character index, for stories that use `CHARACTER`.
- `storylines play` prints notes and characters.
- The story template has a GitHub workflow that runs `storylines chart`.

### 12.1.0

- A resource can have a `min` and a `max`: the engine keeps its value between them (inclusive) after every operation, so `r.gold -= 50` with 30 gold and `min: 0` leaves 0. The `default` must be a number within them.

### 12.1.1

- `CHARACTER` with a description that didn't change shows nothing, instead of "Character updated".

## 11.0.0 (2026-12-23)

### Breaking

- A variable that was never set now equals `null` in conditions. `sl.x == null` is true until `sl.x` gets a value, and `sl.x != null` is true afterwards. Ordering comparisons (`<`, `>`, …) treat it as `null`, and assigning a missing variable assigns `null`. Before this, a missing value was equal to nothing, not even `null`, so `sl.x == null` was false. Check any condition that compares a variable with `null`.

### 11.1.0

- The player was rewritten without Bootstrap, jQuery or the debug tab. Its look is set by CSS variables, so a story can restyle it. The story is always read from `./story.json`.
- The player shows the resources changed by each event and by each choice. The changes made by `on_display` come after the event text, next to the actions.
- The state is kept in the URL hash: reloading resumes the story, and the back button offers the previous choice again.
- The picked action stays visible above its text, and the text read before it is dimmed.
- Engine: `displayEvent` and `displayActionText` get the resources that changed. `displayActionText` is now called after every action, with an empty text when the action has none. An event goes into `viewed_events` as soon as it is displayed, so a story can resume from a saved state.
- The story template writes dialogue as plain paragraphs and keeps blockquotes for quoted documents.

### 11.2.0

- The player's resource bar has two icons: one to start over, one to read the story so far, every event and choice since the beginning.
- `storylines local` no longer returns a 404 for `marked.esm.js` when the package is installed under a hidden folder, as with `npx`.

## 10.0.0 (2026-12-23)

### Breaking

- A numeric prefix such as `01-` is removed from file and folder names, so files can be ordered in a file explorer without the prefix becoming part of the slug.
- A `.md` file (other than `README.md`) or a storyline folder whose name is not a valid slug now stops compilation. Before, it was silently ignored. Two names that give the same slug also stop it.

### 10.1.0

- `storylines play` prints what each choice changed in the state, and what an event's `on_display` changed.
- `play --only-last` prints only the last event and its choices. `play --from storyline/event` starts printing at the first display of that event.
- `play --set` applies an operation to the initial state before playing. It can be repeated.

## 9.0.0 (2026-12-20)

### Breaking

- `global.no_events_available` is gone. When no event matches, the engine throws "No more events available". To end a story, add an event without actions, often a catch-all with no condition and `weight: 0`.
- A trigger's `condition` is now optional: without one, the trigger always matches. `weight: 0` stays 0 instead of becoming 1.

## 6.0.0 (2026-12-20)

### Breaking

- `triggers.hard` and `triggers.soft` are replaced by a single `trigger` with a `weight` and a `condition`. The event with the highest weight is picked; ties go to the first in alphabetical storyline/event order. The compiler rejects the old `triggers` key.
  ```yaml
  # before
  triggers:
    soft:
      weight: 2
      condition: sl.met_olrik
  # after
  trigger:
    weight: 2
    condition: sl.met_olrik
  ```
  A hard trigger used to beat any soft one. To keep that behaviour, give the former hard events a higher weight than every former soft event.

## 5.0.0 (2026-12-20)

### Breaking

- Event text is stored in the bundle as a list of parts (Markdown, values to display, conditional blocks), and the player renders the Markdown. Values are no longer HTML-escaped: they can contain Markdown or HTML. A bundle compiled with 4.x does not work with the 5.x player, so recompile.

### Added

- Conditional text in events: `{% if %}`, `{% elif %}`, `{% else %}`, `{% endif %}`. These blocks can be nested. A broken block fails compilation.
- An action can have a `text`, shown after it is chosen, followed by a Continue button.

## 4.0.0 (2026-12-19)

### Breaking

- Soft events are no longer drawn at random. The highest weight wins, then alphabetical storyline/event order, as for hard events. Without randomness, `--seed` and `seededRandom` are gone from `play` and `chart`.

### Changed

- `chart` builds its graph while it explores, and identifies a state by the events already seen and the values that conditions read. On a large story this cut the time from 107 s to 16 s and the memory from 2.8 GB to 390 MB, with the same graph. The raw stories file is now a JSON summary.

### 4.1.0

- `{{ path }}` templates display state values in event text.

## 3.0.0 (2026-12-19)

A rewrite in TypeScript with ES modules, after eight years without releases.

### Breaking

- Conditions are a single expression: `sl.has_church AND (r.gold > 100 OR NOT "Olrik" IN g.officers)`. `AND` binds tighter than `OR`, and a state access on its own means `== true`. The YAML `AND:` / `OR:` form is gone.
- The key is `condition`, not `conditions`.
- Events are now validated: each one needs a trigger, and an action condition must be a string or an object.
- `current_turn` is no longer incremented by the engine. Keep your own counter in the state if you need one.
- `"x" APPEND TO g.list` now works as documented: the list is the target.
- The CLI is a single `storylines` command. `local` recompiles when a `.md` or `.yml` file changes.

### Added

- The player supports `IN`, `NOT IN`, `APPEND TO` and `REMOVE FROM`.
- `storylines check` finds variables that are read but never set (or set but never read), unknown resources or storylines, `+=` on a variable that was never initialised, and repeatable events that may loop.
- `storylines play` gives a reproducible text playthrough from a list of choices.
- `chart` lists the endings reached and the events never reached.
- `storylines build <story> <folder>` writes a static, playable website. The story template includes a GitHub Pages workflow that checks the story and deploys it.
- `AGENTS.md` guides for agents writing a story or working on the engine.

### Fixed

- Empty actions (`"Continue":`) no longer crash the player.
- Assigning `null` no longer crashes.
- `&` or `<` in an action name display correctly.

### 3.1.0

- `storylines build` and the GitHub Pages workflow template.

## 2.0.0 (2018-05-26)

### Breaking

- The CLI moved to `bin/storylines.js` and uses subcommands (with commander). `storylines-chart` became `storylines chart`, and `storylines local` serves a story locally.

### 2.1.x

- The fuzzer was rewritten and renamed `chart`. It finds entry points, exit points and final events by itself, tells direct links from indirect ones, and shows progress and statistics.
- New `||=` operator.
- Clearer errors for invalid compound operators and empty stories.

## 1.0.0 (2018-02-10)

First release: a compiler from a story folder to a bundle, and a browser player.

### 1.x

- 1.2.0: Markdown in event text, implicit trigger weight, the CLI can write to a file.
- 1.3.0: stylesheet, story title in the player, required `locale` with typographic rules (French quotation marks).
- 1.3.1: the fuzzer (`storylines-chart`).
- 1.3.3: saved states. An event goes into `viewed_events` only once an action is taken.
