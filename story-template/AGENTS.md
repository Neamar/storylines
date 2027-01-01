# Writing this story

This is a choose-your-own-adventure story for the [storylines](https://github.com/Neamar/storylines) engine. You help write it: new events, new storylines, edits.

The complete reference is `node_modules/storylines/specs/backend.md` (how a story is written) and `node_modules/storylines/specs/frontend.md` (how the engine picks events). Read them before your first change; this file is the short version, plus what is specific to this story.

## Workflow
After every change:

1. `npx storylines check .`: compiles the story and reports mistakes the compiler can't see: variables read but never set (usually a typo), variables set but never read, unknown resources or storylines, `+=` on a variable never initialised, repeatable events that may loop. Fix every error. Warnings can be legitimate (a flag for content not written yet); say so when you leave one.
2. `npx storylines play . 0 1 0`: plays the story in the terminal, choosing the first action, then the second, then the first. It prints each event's text and, at the end, the choices available. Use it to walk through what you wrote. The same choices always replay the same path. After each choice, it prints what changed in the state (`r.vivres: 190 → 130`, `g.cook: (unset) → "fox"`), and under an event's title what its `on_display` changed. `--state` prints the whole final state.
   - `--only-last` prints only the last event and the choices available; `--from storyline/event` starts printing at the first display of that event. No need to cut the output by hand.
   - `--set` changes the initial state before playing, to try a variant of an event without replaying the whole path: `npx storylines play . --set g.cook=fox --set r.vivres=100 --set s.boarding.step=5 0 1`. Any operation works (`--set 'r.gold += 10'`); a value that isn't a number, `true`, `false` or `null` is read as text. The variable's storyline must exist.
3. `npx storylines chart . summary.json chart.html` plays thousands of random stories, draws the storylines in `chart.html`, and lists the endings reached and the events not reached (an event behind a very rare combination of choices can be missed).

The author reads the story with `npx storylines local .` (http://localhost:3000/). Every push to the main branch publishes it on GitHub Pages, provided `storylines check .` reports no errors. Every push and pull request also uploads the chart (`chart.html`), linked from the summary page of the "Check and chart" run.

## Files
- `storyline.config.yml`: title, locale, description and resources (the values always shown to the reader; `min` and `max` keep a number within bounds, e.g. health between 0 and 100).
- `storylines/<storyline>/<event>.md`: one file per event, grouped by storyline (a narrative arc). Names are lowercase slugs: `olafur_missing/introduction_2.md`. A prefix like `01-` orders files and folders without being part of the slug: `01-olafur_missing/02-introduction.md` is still `olafur_missing/introduction`.
- `storylines/<storyline>/README.md`: notes about a storyline, ignored by the compiler. Any other `.md` file whose name isn't a slug fails the compilation.

## Event format
```markdown
---
trigger:
    condition: sl.scouts_sent AND NOT sl.scouts_back
    weight: 10
on_display:
    - sl.scouts_back = true
    - r.population -= 1
actions:
    "[Listen to their story]":
        operations:
            - sl.listened = true
    "We have no time for this.":
        condition: r.happiness > 5
        operations:
            - r.happiness -= 2
        text: The scouts lower their eyes and walk away.
    "[Continue]":
---

The scouts come back at dusk. One of them is missing.

« Captain, there are others in this forest. »
```

- **Trigger**: every event has one. Among the events whose condition is true, the highest `weight` wins (default 1); ties go to the first event in alphabetical storyline/event order.
- **Events are shown only once**, unless `repeatable: true`.
- **`on_display`** operations run when the event is shown; action **`operations`** run when the action is picked. An action with nothing under it (`"[Continue]":`) just moves on.
- To show what a choice does ("The whip cracks. The men look away."), give the action a **`text`**: it is displayed after the click, before the next event. No need for a follow-up event and a flag, unless the consequence offers new choices.
- **An event without actions ends the story.**
- An action's `condition` hides it; its `enabled` condition shows it greyed out, a choice the reader sees but can't make (`enabled: r.gold >= 10`). Keep at least one visible action enabled, or the story stops with an error.
- A trigger without `condition` always matches. The final event is usually `storylines/end/end.md` with `weight: 0` and no condition: it is picked once nothing else matches. If nothing matches at all, the engine stops with "No more events available".
- The text is Markdown. `--` becomes –, `...` becomes …, and for French (`fr_FR`) non-breaking spaces are added before `!?:;»` and after `«`: write plain spaces, never `&nbsp;`.
- To show a value from the state, write `{{ r.gold }}` or `{{ sl.captain_name }}` in the text (only state accesses). To show text under a condition: `{% if sl.met AND r.gold > 10 %}`…`{% elif sl.met %}`…`{% else %}`…`{% endif %}`, with the same conditions as triggers. Prefer this to a near-duplicate event when only a sentence changes.

## Conditions and operations
- Variables: `g.x` (global, shared by all storylines), `sl.x` (the current storyline), `s.other.x` (another storyline), `r.x` (resources, declared in the config).
- Conditions: `sl.a AND (r.gold > 10 OR NOT g.b)`, `"Olrik" IN g.officers`. Comparisons: `== != > < >= <=`, `IN`, `NOT IN`. A variable on its own means `== true`.
- Operations: `sl.a = true`, `r.gold -= 10`, `g.count ||= 0` (set only if missing), `APPEND "Olrik" TO g.officers`, `REMOVE "Olrik" FROM g.officers`.
- Conditional operations: add `IF condition` after any operation to apply it only when the condition holds at that moment: `g.humanite -= 1 IF sl.revele`, `NOTE "Olrik remembers" IF "olrik" IN g.allies`.
- Shown to the reader with the resource changes: `NOTE "You hired a bodyguard"` emphasizes a big decision; `CHARACTER "Olrik" "One-eyed mercenary"` adds Olrik to the character index, or updates the description. Keep NOTE for decisions that matter, not for every action. Conditions can't read the index: set `sl.olrik_met` too if an event needs it.
- A variable never set is `null`: `sl.a` is false, `NOT sl.a` is true and `sl.a == null` is true. Use `g.chapter == null` to test that a text variable was never set (`NOT g.chapter` stays true once it holds text). `+=` on a never-set variable crashes: initialise it with `=` or `||=` first.
- YAML reads the line first: a condition or operation **starting with a quote** must be quoted as a whole: `condition: '"Olrik" IN g.officers'`.

## Conventions
- **A storyline starts with a low-weight event** (the default, 1), usually `introduction.md`, whose condition says when the arc can begin (often a global fact such as `g.tutorial_finished`). **It continues with events of weight 10 or more**, chained by `sl.` flags (`sl.listened`) or a step counter (`sl.step == 3`), so the arc unfolds without other storylines' introductions interrupting.
- Use `sl.` for what only matters to the storyline, and `g.` for facts other storylines react to (`g.has_church`). Document the `g.` flags a storyline sets or reads in its `README.md`.
- Name flags after what happened, as booleans: `sl.scouts_sent`, `g.has_fortifications`.
- Actions: **speech is plain text**, written as the character's words (`"We have no time for this."`); **physical actions go between brackets** (`"[Listen to their story]"`).
- Dialogue is a plain paragraph between « », not a blockquote: keep `>` for quoted documents (letters, inscriptions).
- Keep conditions on one line.

## This story
<!-- Fill this in: it is what keeps the writing consistent between sessions. -->

### Premise and tone

### Characters

### Resources
What each resource represents, and what makes it go up or down.

### Storylines
One line per storyline: what it is about, when it starts, which `g.` flags it sets.
