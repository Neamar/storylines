# "Storylines" backend specification

> This page specifies how to build a storyline from scratch, or update an existing one. You should not use it as documentation, but more as a demonstration  of what can be achieved using the engine.

## Glossary
* **Reader**: a user somewhere reading and interatcing with the *story*
* **Character**: an avatar of the *Reader* inside the *story*
* **Story writer**: a user writing the story for consumption by *Readers*.
* **Story**: a self-contained narrative, organized in multiple *Storylines*. A *Story* has a title, a description and a list of *Resources* used in the story.
    - Example: "Starship adventures"
* **Storyline**: a potentially non-contiguous part of a *Story*, containing multiple *Events* linked together by their contents and forming a complete narrative arc.
    - Example: "alien_onboard"
* **Event**: a *Storyline* component contributing to the narrative arc for its *Storyline*. An *Event* is always part of one and only one *Storyline*.
    - Example: "Noise in the cargo room"
* **Resource**: a name and value visible to the user during the Story, representing where he is in his current Story. *Resources* can be impacted by *Events*. *Resources* are defined within a *Story*, and can't change (their associated values, however, can).
    - Example: "Nuclear fuel: 250 units"
* **State**, a JSON mapping (where keys are strings and values can be strings, integers, float, arrays or JSON) completely describing a *Character*  in a *Story* (and therefore, in the corrseponding *Storylines*). A *State* always contains at least three keys: `global` for global variables useful to the *Story*, `resources` with the resource defined by the *Story*, and `storylines` with all data relative to past *Storylines*.
    - Example: `{"global": {}, "resources": {"Nuclear fuel": 250}, storylines: {}}`
* **Condition**: a boolean expression tested against the *State*, referencing *State* elements or constant values.
    - Example: `r.fuel > 500`, `g.test >= 1 AND (g.test1 OR r.fuel > 500)`
* **Operations**: an array of operations updating a given *State* by applying various transformations to it.
    - Example: `r.fuel = 650`
* **Story bundle**: a single JSON file containing the whole story. This file isn't intended to be read by humans, it is instead generated automatically from the various *Story* components.

## Components
A *storyline* is composed of three different resources:

* A `storyline.config.yml` file;
* An `assets` folder, which can be empty;
* A `storylines` folder, which can be empty.

### `storyline.config.yml`
This file is a [Front-Matter](https://jekyllrb.com/docs/frontmatter/) YML file.

A valid file **must** contain the following keys:

```yaml
---
version: 1
story_title: "Title of your story"
locale: 'en_GB'
resources:
    "resource1":
        description: "Resource description"
        format: "%s"
        display_name: "Resource 1"
        default: 100
        min: 0
        max: 100
    "resource2":
        description: "Resource description"
        format: "%s¥"
        display_name: "Resource 2"
        default: "ABC"
---

Potentially multi-line, markdown description of your story
```

In this document, the term "config" means the values defined in this file.

* `version` integer, constant, **must** always be 1.
* `story_title`, string, your story name
* `locale`, string, a valid locale (`en_GB`, `de_DE`, etc.)
* `resources`, object, a list of all your resources. The keys will be used when generating the state and must be slugified (no spaces, no special characters), the values describe:
    - `description`, string, more information about what this resource is about
    - `format`, string, a placeholder containing a `%s` token. This will be used every time the value is presented to the *Reader*, to format it appropriately. A *format* without a `%s` is invalid.
    - `display_name`, string, the name used when displaying the resource to the user
    - `default`, (integer|string|float|array), the default value when starting a new `Story`
    - `min` and `max`, optional numbers: the engine keeps the resource between them (inclusive) after every operation, so `r.gold -= 50` with 30 gold and `min: 0` leaves 0. Unbounded when absent. The `default` must be a number within them.

### `assets/` folder
This folder should contain all the required assets for your storyline---images, music, etc.

### `storylines/` folder
This folder should contain all the various *Storylines* that make up your story.

## Initialisation
When a new *Reader* starts the story, his *Character*'s *State* is initialised to the following JSON:

```json
{
    "global": {
    },
    "resources": {
        "resource1": 100,
        "resource2": "ABC"
    },
    "storylines": {
        "Storyline1": {}
    }
}
```

* A `global` key containing nothing
* A `resources` object, containing for each resource defined in `storyline.config.yml`:
    - Resource name as a key
    - Initial Resource value as defined by their `default` in the config.
* A `storylines` key, containing an empty object for each *Storyline* defined in *storylines/*

## Compilation
Any valid *Story* can be compiled into a *Story bundle*.

To do so, run `npx storylines compile path/to/story/ [output.json]`.

If there is any error, the script will fail and explain why the story can't be compiled.

Otherwise, a JSON object fully describing the story will be written to `output.json`, or to stdout.

While writing, `npx storylines local path/to/story/` serves the story on http://localhost:3000/ and recompiles it whenever a file changes.

## Storylines and Events
### Storylines
Within the *storylines/* folder, the *Story writer* will put all his *Storylines* and *Events*.

Every *Storyline* is a folder within the *storylines/* main folder.
A storyline name **must** be slugified (no special characters, must start with an alpha character, all lower cased, spaces replaced by the `_` symbol), or the compiler fails.
Folders whose name starts with `.` are ignored, and so are files directly in *storylines/*.

### Events
In a *Storyline* folder (`/storylines/{storyline-slug}/`), the *Story writer* will create as many *Events* files as he wants.

The event file name **must** be a proper slug (no special characters, must start with an alpha character, all lower cased, spaces replaced by the `_` symbol). Extension for event file is `.md`. Any other `.md` file makes the compiler fail, except `README.md`, which is ignored: use it for notes about a storyline. Files with another extension are ignored.

To order files and folders in a file explorer, prefix their name with digits and `-`: the prefix isn't part of the slug. `storylines/01-embarquement/02-introduction.md` is the event `introduction` of the storyline `embarquement`, read as `s.embarquement.x`. Use leading zeros (`01-`), or `10-` sorts before `2-`. The prefix is only for writers: it changes nothing in the story, and renumbering files doesn't break saved games. Two files (or two folders) giving the same slug make the compiler fail.

An event file looks like this:

```yaml
---
trigger:
    weight: 1
    condition: [[CONDITION]]
on_display:
    - [[OPERATION]]
actions:
    "Action name 1":
        condition: [[CONDITION]]
        enabled: [[CONDITION]]
        operations:
            - [[OPERATION]]
    "Action name 2":
        operations:
            - [[OPERATION]]
        text: Markdown consequence of this choice
    "Action name 3":
repeatable: false
---

Potentially multi-line, markdown description of your event
```

`trigger` must be set.

Here are the possible keys:
* `trigger`, an object. Available keys are:
    - `condition`, an optional condition. Without one, the trigger always matches. See "Conditions & operations" below for details.
    - `weight`, an integer, defaults to 1. If more than one event have a matching trigger during event selection, the event with the highest `weight` will be displayed to the user (on ties, the first one in alphabetical storyline/event order).
* `on_display`, a list of operations that will be applied when this event is displayed to the *Reader*. See "Conditions & operations" below for details.
* `actions`, an object of available actions for the *Reader*. The only time when this object can be empty is for end events, to finish the story. Each action key is the name that will be displayed. Within this key:
    - `condition`, an optional condition that has to be met for this action to be visible to the *Reader*. See "Conditions & operations" below for details.
    - `enabled`, an optional condition that has to be met for this visible action to be picked. Otherwise, the *Reader* sees it greyed out: a choice they can't make (yet). An event whose visible actions are all disabled stops the story with an error.
    - `operations`, an optional list of operations that will be applied if this action is chosen. See "Conditions & operations" below for details.
    - `text`, an optional markdown text displayed once this action is chosen, before the next event. It gets the same treatment as the description (text improvements, `{{ }}` and `{% if %}`, see "Dynamic text" below), resolved against the *State* after the action operations.
    - An action can also be left empty (`"Continue":` with nothing after it): choosing it changes nothing, and the next event is picked.
* `repeatable`, a boolean, defaults to `false`. A non-repeatable event is guaranteed to only be displayed once to the user. Beware of repeatable events: if their condition stays true and nothing outweighs them, they will be displayed forever.

The markdown text will be parsed with [marked](https://www.npmjs.com/package/marked). Some text improvements might be done automatically (`--` to `–`, '...' to '…', etc.)
Depending on the selected locale, some automatic improvements can also be made to your text.

### Dynamic text
To display a value from the *State*, write a state access between double braces: `You have {{ r.gold }} gold, captain {{ sl.captain_name }}.` Only state accesses are allowed, not expressions. The value is inserted before the Markdown is rendered, so a value can contain Markdown or HTML. A list is displayed as an enumeration in the story language: `pregnant, rich and stubborn` in British English, `la veuve, l'orphelin et la justice` in French.

To display some text only under a condition, use `{% if %}`, any number of `{% elif %}`, an optional `{% else %}` and `{% endif %}`. Conditions use the same syntax as triggers (see "Conditions & operations" below), and blocks can be nested:

```markdown
{% if sl.olrik_met AND r.gold > 10 %}
Olrik waves at you.
{% elif sl.olrik_met %}
Olrik ignores you.
{% else %}
A one-eyed man stares at you.
{% endif %}
```

A tag alone on its line is removed with its line break. An invalid state access or condition, a missing `{% endif %}`, or an `elif` or `else` out of place fails the compilation.

## Conditions & operations
Both are short expressions referencing the *State* and constant values.

### Values
* **State access**: a dotted path into the *State*, such as `global.alarm_level` or `storylines.alien_onboard.started`.
    - The first level must be `global`, `resources` or `storylines`. Shorthands: `g` for `global`, `r` for `resources`, `s` for `storylines`, and `sl` for the current storyline (`sl.started` in the `alien_onboard` storyline is `storylines.alien_onboard.started`). Anything else is a compilation error.
    - The other levels are slugs (lowercase letters, digits and `_`, starting with a letter) or numeric indexes (`g.officers.0`).
* **Strings**, between single or double quotes: `"First Lieutenant"`, `'Il a dit "non"'`. There are no escape sequences: a string can't contain its own delimiter.
* **Numbers**: `3`, `-2.5`.
* **Booleans**: `true` or `false` (`True`, `TRUE`, ... are accepted too).
* **Null**: `null` (or `none`).
* **Lists**: `["a", "b", g.something]`.

### Conditions
A *Condition* is an expression which is true or false:

```yaml
condition: sl.has_church AND (r.gold > 100 OR NOT "Olrik" IN g.officers)
```

* A comparison is `value operator value`, with one of the following operators:
    - `==`, equal. Using a single `=` throws an error when compiling the *Story*.
    - `!=`, different.
    - `>`, `<`, `>=`, `<=`.
    - `IN`, contains: for lists, tests if the left value is an item of the right list; for objects, tests if the left value is a key of the right object.
    - `NOT IN`, the opposite of `IN`.
* A state access on its own means "is `true`": `sl.has_church` is `sl.has_church == true`.
* Comparisons can be combined with `NOT`, `AND` and `OR` (uppercase), and grouped with parentheses. `NOT` binds tighter than `AND`, which binds tighter than `OR`: `a OR b AND NOT c` is `a OR (b AND (NOT c))`.

Accessing a missing value (a variable never set) is not an error: its value is `null`. So `NOT sl.has_church` is true until `sl.has_church = true` is applied, `g.chapter == null` is true until `g.chapter` holds a value (any value, `false` and `0` included), and `g.chapter != null` is true from then on. Setting a variable to `null` makes it equal to a missing one; using a missing value on the right of an operation assigns `null`.

Comparisons are strict: `1 == "1"` is false.

> Example *Conditions*:
>
> * `storylines.alien_onboard.started`
> * `NOT sl.has_destroyed_starship`
> * `resources.crew >= 150`
> * `g.alarm_level <= 2 AND r.fuel > 500`
> * `"First Lieutenant" IN global.officers`

#### YAML gotcha
The YAML parser reads the line before the compiler does. If a condition starts with a quote, `[` or `{`, or contains `: ` or ` #`, YAML will misread it. Quote the whole condition, doubling single quotes inside:

```yaml
condition: '"Olrik" IN g.officers'
```

or use a folded block:

```yaml
condition: >-
    "Olrik" IN g.officers
```

### Operations
An *Operation* changes the *State*. It is formed of three components in this order: `lhs`, `operator`, `rhs`.

> Example *Operations*:
>
> * `storylines.alien_onboard.started = true`
> * `resources.crew -= 20`
> * `global.alarm_level += 1`
> * `APPEND "First Lieutenant" TO global.officers`

`lhs` must be a state access (except for `APPEND TO` and `REMOVE FROM`, see below), `rhs` can be any value.

* Accessing a value in a non-existing path (e.g. `storylines.nonexisting.something`) throws a runtime error.
* Accessing a non-existing variable (`storylines.existing.nonexisting`) creates it. Only `=` and `||=` are valid in this situation, other operators throw a runtime error.

`operator` must be one of the following values:

* `=`, set `lhs` to `rhs`. Using `==` throws an error when compiling the *Story*.
* `+=`, add `rhs` to `lhs` (numbers), or concatenate (strings).
* `-=`, subtract `rhs` from `lhs`.
* `*=`, multiply `lhs` by `rhs`.
* `/=`, divide `lhs` by `rhs`.
* `%=`, set `lhs` to `lhs` modulo `rhs`.
* `||=`, set `lhs` to `rhs` only if `lhs` is missing or falsy.
* `APPEND value TO list`, append `value` to the `list` state access. `list` must be a list, otherwise a runtime error is thrown.
* `REMOVE value FROM list`, remove `value` from the `list` state access, once, if present. `list` must be a list, otherwise a runtime error is thrown.

Two more operations don't take a target, to show something to the *Reader* along with the resource changes:

* `NOTE "text"`, shows `text` with the changes, to emphasize an important decision: `NOTE "You hired a bodyguard"`.
* `CHARACTER "name" "description"`, adds `name` to the *Reader*'s character index, or updates its description if already there (an unchanged description shows nothing): `CHARACTER "Olrik" "One-eyed mercenary, now your bodyguard"`. The index keeps characters in the order they were first added. It is shown to the *Reader*, but conditions can't read it: set a flag such as `sl.olrik_met` if an event needs to know.

Both take values, so a state access works too: `CHARACTER "Olrik" sl.olrik_bio`. The texts are shown as plain text: no Markdown, no `{{ }}`. Since these operations start with a keyword, YAML reads the quotes fine, but a text containing `: ` or ` #` still needs the whole line quoted (see "YAML gotcha").

#### Conditional operations
Any operation can be followed by `IF` and a *Condition*: it is applied only if the condition is true at the moment the operation is applied, after the operations written before it in the same list. Otherwise it does nothing (a `NOTE` or `CHARACTER` shows nothing). This works in `on_display`, in an action's `operations`, and with `storylines play --set`.

> Example conditional *Operations*:
>
> * `g.humanite -= 1 IF sl.revele`
> * `sl.jury += 2 IF "come" IN g.secrets_decouverts`
> * `APPEND "sauvé Le Guen" TO g.actes_vus IF s.detroit.le_guen_sauve AND NOT g.naufrage`
> * `NOTE "Le jury s'en souviendra" IF sl.jury > 3`

The condition takes the whole rest of the line, with `AND`, `OR`, `NOT` and parentheses. `storylines check` counts its variables as read.

YAML gotcha: the line starts with the operation, so quotes in the condition are read fine (`- sl.jury += 2 IF "come" IN g.secrets_decouverts` needs no quoting). But if the line itself starts with a quote, because the whole operation is quoted for a `: ` or ` #` it contains, YAML stops at the first inner double quote: wrap it in single quotes, doubling the single quotes inside:

```yaml
on_display:
    - 'NOTE "Verdict : coupable" IF "come" IN g.secrets_decouverts'
```

## Story bundle
A *Story bundle* is generated automatically from the story config and storylines.

It is one big JSON containing all the data properly formatted.

All the keys from the *Story Config* are first-level keys in the *Story bundle* (`version`, `story_title`, ...). The config FrontMatter content is stored under `story_description`.

In addition, a key named `events` holds an array of all the storylines. Similarly to the config, every event YML file is converted to JSON (with shorthand modifiers replaced), with an additional `storyline` key containing the current storyline slug, and `event` key containing the current event slug. The event FrontMatter content is stored under `description`, as a list of parts: a string is Markdown, a state access (with its full path) is a value to display, and `{"_type": "if", "branches": [{"condition": ..., "parts": [...]}], "else": [...]}` is a conditional block, `else` being optional. The Markdown is rendered by the player, once the parts are resolved.
Conditions and operations are parsed into the structures described in [`types.ts`](../types.ts):

* an operation is `{lhs, operator, rhs}`, where `lhs` is always the state element being changed (for `APPEND TO` and `REMOVE FROM`, the list), or `{_type: 'note', text}`, or `{_type: 'character', name, description}`;
* a condition is either `{_type: 'atomic_condition', lhs, operator, rhs}`, `{_type: 'propositional_condition', boolean_operator: 'AND'|'OR', conditions: [...]}` or `{_type: 'negated_condition', condition}`;
* items accessing the state are stored as an object: `{_type: 'state', data:['global', 'something']}`.

Finally, a key named `default_state` contains the default state documented above for the current story.
