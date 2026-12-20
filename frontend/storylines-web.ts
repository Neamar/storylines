import type {StoryBundle} from '../types.ts';
import type {Callbacks} from './storylines.ts';
import Storylines from './storylines.ts';

declare global {
  interface Window {
    storyline: Storylines;
  }
}

function createButton(label: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.className = 'btn btn-primary btn-lg btn-block btn-outline-primary';
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', (e) => {
    e.preventDefault();
    onClick();
  });
  return button;
}

// Display an event in the Jumbotron
const displayEvent: Callbacks['displayEvent'] = (description, actions, respondToEvent) => {
  const jumbotron = document.createElement('div');
  jumbotron.className = 'jumbotron';
  const text = document.createElement('div');
  text.innerHTML = description;
  const buttons = document.createElement('div');
  buttons.className = 'btn-group-vertical container';
  buttons.append(...actions.map((action) => createButton(action, () => respondToEvent(action))));
  jumbotron.append(text, buttons);

  document.getElementById('event')!.replaceChildren(jumbotron);
};

// Replace the buttons of the current event with the text of the picked action
const displayActionText: Callbacks['displayActionText'] = (actionText, next) => {
  const buttons = document.querySelector('#event .btn-group-vertical')!;
  const text = document.createElement('div');
  text.className = 'action-text';
  text.innerHTML = actionText;
  const label = window.storyline.story.locale === 'fr_FR' ? 'Continuer' : 'Next';
  const nextButtons = document.createElement('div');
  nextButtons.className = 'btn-group-vertical container';
  nextButtons.append(createButton(label, next));
  buttons.replaceWith(document.createElement('hr'), text, nextButtons);
};

// Update the resources values
const displayResources: Callbacks['displayResources'] = (resourcesDefinition, resourcesValues) => {
  const holders = Object.keys(resourcesDefinition).map((r) => {
    const definition = resourcesDefinition[r];
    const holder = document.createElement('span');
    holder.className = 'resource-holder';
    const name = document.createElement('span');
    name.className = 'resource-name';
    name.textContent = definition.display_name;
    holder.append(name, `: ${definition.format.replace('%s', String(resourcesValues[r]))} `);
    return holder;
  });

  document.getElementById('resources')!.replaceChildren(...holders);
};

function startStory(story: StoryBundle): void {
  const storyline = new Storylines(story, {displayEvent, displayResources, displayActionText});
  storyline.verbose = true;
  window.storyline = storyline;
  storyline.start();

  for (const e of document.getElementsByClassName('story-title')) {
    e.textContent = storyline.title;
  }
}

// Download the story, and start!
const storyUrl = document.location.hash ? document.location.hash.substring(1) : './story.json';
fetch(storyUrl)
  .then((r) => r.json())
  .then(startStory)
  .catch((e) => {
    console.log(e);
    document.getElementById('event')!.textContent = 'Unable to load story. Look in the console for details.';
  });
