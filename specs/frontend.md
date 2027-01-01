# "Storylines" frontend specification
This page explains how the frontend displays a *Storyline* to a *Reader*.

> This page will assume you've read the [backend specification](backend.md), and have a valid *Story Bundle* to use.

## Initialisation
When a user wishes to start a *Story*, a copy of the *Story Bundle* `default_state` is made, and will be used as this *Character* *State*.

All the resources defined within the config are displayed somewhere visible at all time by the *Reader*, and their values are taken from the *State*.

If any event uses `CHARACTER`, a button opens the character index: every character added so far, with its description, kept in the *State* `characters` key.

The *Story* can now begin, it's Story time.

## Progress in the URL
After every choice, the *State* (once the action operations are applied, before the next event is picked) is saved in the URL, after `#`, as base64url-encoded JSON. Opening that URL resumes the *Story* from there, and the browser's back button returns to the previous event, to make another choice. An unreadable *State* starts the *Story* over.

## Story time
### Picking an event
The engine iterates over all the *Events*, and lists those with a matching trigger (non-repeatable events already displayed are left out).

The following logic then applies:

* If the list is not empty, pick the event with the highest trigger `weight` (on ties, the first one in alphabetical storyline/event order), set it as *Current Event*, and move on to "Resolving an event".
* If the list is empty, the engine throws an error "No more events available".

A *Story* typically ends with an event without actions, often a catch-all with no condition and `weight: 0`, picked once nothing else matches.

### Displaying an event
If the *Current Event* is not `repeatable`, the engine records it in the *State* `viewed_events` key, so it is never picked again. Note that this key is not available from the *Events*: use an operation to set a flag if another event needs to know.

The *Current Event* description is displayed to the *Reader*, once `on_display` operations are applied. Each value is replaced with the current value at that path in the *State* (a missing value or `null` displays as nothing, a list as an enumeration in the story language), and each conditional block with the parts of its first branch whose condition is met, or of its `else`. The resulting Markdown is then rendered to HTML, with the typographic improvements of the story locale.

Every resource changed by `on_display` is shown after the description, before the actions, as `Name: old → new`, the new value formatted with the resource `format`. Then come its `NOTE` texts, emphasized, and its `CHARACTER` operations, as "New character: Name" or "Character updated: Name" ("Nouveau personnage : Name" and "Personnage mis à jour : Name" for `fr_FR`), in their order.

For every available action, a button or similar UI component is displayed allowing the *Reader* to make a choice for his character provided all the actions conditions are met.

If no actions are available, see "Special case: actionless events".

### Resolving an event
Upon clicking an action, the selected action operations are applied, updating the user *State*.

If the action has a `text`, or changed a resource, or has a `NOTE` or `CHARACTER`, the description is dimmed, the picked action stays as a disabled button, the others disappear, followed by its text (templates replaced as for a description), what it changed (shown as for `on_display`), and a single button ("Continuer" for `fr_FR`, "Next" otherwise). The engine waits for this button before moving on.

The UI for *Resources* is updated.

The engine then moves back to "Picking an event".

### Special case: actionless events
Some events don't have any actions (or no actions match all the conditions)

Those are "final" events, ending the story.
