import type {Resource, StoryBundle} from '../types.ts';
import {decodeState, encodeState} from './state-url.ts';
import type {Callbacks, ResourceChange} from './storylines.ts';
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

// "Gold: 10 → 12 coins", the unit only on the new value
function createChanges(changes: ResourceChange[]): HTMLUListElement {
  const list = document.createElement('ul');
  list.className = 'resource-changes';
  for (const {resource, before, after} of changes) {
    const definition = window.storyline.resources[resource];
    const item = document.createElement('li');
    item.textContent = `${definition.display_name}: ${before} → ${formatResource(definition, after)}`;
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
  const label = window.storyline.story.locale === 'fr_FR' ? 'Continuer' : 'Next';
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
  if (story.locale === 'fr_FR') {
    for (const [id, label] of [
      ['restart', 'Recommencer'],
      ['past', "L'histoire jusqu'ici"],
    ]) {
      // The svg title is both the tooltip and the accessible name
      document.querySelector(`#${id} title`)!.textContent = label;
    }
    document.getElementById('past-close')!.ariaLabel = 'Fermer';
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
