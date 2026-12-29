import type {Resource, StoryBundle} from '../types.ts';
import {decodeState, encodeState} from './state-url.ts';
import type {Callbacks, Change} from './storylines.ts';
import Storylines from './storylines.ts';

declare global {
  interface Window {
    storyline: Storylines;
  }
}

function createButton(label: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', onClick);
  return button;
}

function createDiv(className: string, html = ''): HTMLDivElement {
  const div = document.createElement('div');
  div.className = className;
  div.innerHTML = html;
  return div;
}

function formatResource(definition: Resource, value: unknown): string {
  return definition.format.replace('%s', String(value));
}

function isFrench(): boolean {
  return window.storyline.story.locale === 'fr_FR';
}

function describeChange(change: Change): string {
  switch (change.type) {
    case 'resource': {
      // "Gold: 10 → 12 coins", the unit only on the new value
      const definition = window.storyline.resources[change.resource];
      return `${definition.display_name}: ${change.before} → ${formatResource(definition, change.after)}`;
    }
    case 'note':
      return change.text;
    case 'character':
      if (change.before === undefined) {
        return `${isFrench() ? 'Nouveau personnage :' : 'New character:'} ${change.name}`;
      }
      return `${isFrench() ? 'Personnage mis à jour :' : 'Character updated:'} ${change.name}`;
  }
}

function createChanges(changes: Change[]): HTMLUListElement {
  const list = document.createElement('ul');
  list.className = 'resource-changes';
  for (const change of changes) {
    const item = document.createElement('li');
    item.className = change.type;
    item.textContent = describeChange(change);
    list.append(item);
  }
  return list;
}

const displayEvent: Callbacks['displayEvent'] = (description, actions, respondToEvent, changes) => {
  const event = createDiv('event-text', description);
  const changesList = changes.length ? [createChanges(changes)] : [];
  const buttons = createDiv('actions');
  buttons.append(
    ...actions.map(({name: action, enabled}) => {
      // Keep only the picked action, disabled, so the choice stays visible above its text
      const button = createButton(action, () => {
        button.disabled = true;
        buttons.replaceChildren(button);
        // Dim what was read, to draw the eye to what follows
        for (const read of [event, ...changesList]) {
          read.classList.add('read');
        }
        respondToEvent(action);
      });
      button.disabled = !enabled;
      return button;
    }),
  );

  document.getElementById('event')!.replaceChildren(event, ...changesList, buttons);
  window.scrollTo(0, 0);
};

// Show the text of the picked action and what it changed under its button, unless there is nothing to show
const displayActionText: Callbacks['displayActionText'] = (actionText, next, changes) => {
  const event = document.getElementById('event')!;
  event
    .querySelector('.actions')!
    .after(createDiv('action-text', actionText), ...(changes.length ? [createChanges(changes)] : []));
  // The whole step joins the story so far, kept in the history entry: it survives reloads and follows back and forward
  const past: string[] = [...(history.state?.past ?? []), event.innerHTML];
  // The state after the choice, before the next event: going back to the previous entry offers the choice again
  history.pushState({past}, '', `#${encodeState(window.storyline.state)}`);
  if (!actionText && !changes.length) {
    next();
    return;
  }
  const label = isFrench() ? 'Continuer' : 'Next';
  const nextButtons = createDiv('actions');
  const nextButton = createButton(label, next);
  nextButtons.append(nextButton);
  event.append(nextButtons);
  nextButton.focus();
};

function showPastStory(): void {
  const past: string[] = history.state?.past ?? [];
  document.getElementById('past-text')!.innerHTML = past.map((step) => `<section>${step}</section>`).join('');
  (document.getElementById('past-story') as HTMLDialogElement).showModal();
}

function showCharacters(): void {
  const characters = Object.entries(window.storyline.state.characters ?? {});
  const list = document.getElementById('character-list')!;
  if (!characters.length) {
    list.textContent = isFrench() ? 'Aucun personnage rencontré.' : 'No characters met yet.';
  } else {
    list.replaceChildren(
      ...characters.flatMap(([name, description]) => {
        const term = document.createElement('dt');
        term.textContent = name;
        const definition = document.createElement('dd');
        definition.textContent = description;
        return [term, definition];
      }),
    );
  }
  (document.getElementById('character-index') as HTMLDialogElement).showModal();
}

const displayResources: Callbacks['displayResources'] = (resourcesDefinition, resourcesValues) => {
  const holders = Object.keys(resourcesDefinition).map((r) => {
    const definition = resourcesDefinition[r];
    const holder = document.createElement('span');
    holder.className = 'resource-holder';
    const name = document.createElement('span');
    name.className = 'resource-name';
    name.textContent = definition.display_name;
    holder.append(name, `: ${formatResource(definition, resourcesValues[r])}`);
    return holder;
  });

  document.getElementById('resource-values')!.replaceChildren(...holders);
};

// Show the event for the state in the URL, or the start of the story
function showStateFromUrl(): void {
  const storyline = window.storyline;
  storyline.state = {...structuredClone(storyline.story.default_state), viewed_events: {}};
  if (location.hash.length > 1) {
    try {
      storyline.state = decodeState(location.hash.substring(1));
    } catch (e) {
      console.warn('Unreadable state in the URL, starting over', e);
      history.replaceState(null, '', location.pathname);
    }
  }
  storyline.currentEvent = null;
  storyline.nextEvent();
}

function startStory(story: StoryBundle): void {
  document.documentElement.lang = story.locale.split('_')[0];
  window.storyline = new Storylines(story, {displayEvent, displayResources, displayActionText});
  showStateFromUrl();
  window.addEventListener('popstate', showStateFromUrl);
  document.getElementById('past')!.addEventListener('click', showPastStory);
  const charactersButton = document.getElementById('characters')!;
  charactersButton.addEventListener('click', showCharacters);
  // Only stories with characters get the button
  charactersButton.hidden = !story.events.some((e) =>
    [...e.on_display, ...Object.values(e.actions || {}).flatMap((a) => a.operations)].some(
      (o) => '_type' in o && o._type === 'character',
    ),
  );
  if (story.locale === 'fr_FR') {
    for (const [id, label] of [
      ['restart', 'Recommencer'],
      ['past', "L'histoire jusqu'ici"],
      ['characters', 'Personnages'],
    ]) {
      // The svg title is both the tooltip and the accessible name
      document.querySelector(`#${id} title`)!.textContent = label;
    }
    document.getElementById('past-close')!.ariaLabel = 'Fermer';
    document.getElementById('characters-close')!.ariaLabel = 'Fermer';
  }

  for (const e of document.getElementsByClassName('story-title')) {
    e.textContent = window.storyline.title;
  }
}

fetch('./story.json')
  .then((r) => r.json())
  .then(startStory)
  .catch((e) => {
    console.log(e);
    document.getElementById('event')!.textContent = 'Unable to load story. Look in the console for details.';
  });
