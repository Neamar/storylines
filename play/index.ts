// Play a story in the terminal, following a list of choices. The same choices always give the same story.
import Storylines from '../frontend/storylines.ts';
import type {State, StoryBundle} from '../types.ts';

export interface PlayOptions {
  choices: number[];
}

export interface PlayResult {
  transcript: string;
  state: State;
  ended: boolean;
  // Set when the engine failed, e.g. no event was available
  error?: string;
}

const ENTITIES: Record<string, string> = {
  '&nbsp;': ' ',
  '&hellip;': '…',
  '&mdash;': '—',
  '&ndash;': '–',
  '&quot;': '"',
  '&#39;': "'",
  '&lt;': '<',
  '&gt;': '>',
  '&amp;': '&',
};

/**
 * Turn the HTML produced by the compiler back into readable text
 */
export function htmlToText(html: string): string {
  return html
    .replace(/<li>/g, '- ')
    .replace(/<blockquote>\s*/g, '> ')
    .replace(/<br\s*\/?>/g, '\n')
    .replace(/<\/(p|li|blockquote|h\d)>/g, '\n')
    .replace(/<\/?(em|i)>/g, '*')
    .replace(/<\/?(strong|b)>/g, '**')
    .replace(/<[^>]+>/g, '')
    .replace(/&[a-z]+;|&#39;/g, (entity) => ENTITIES[entity] ?? entity)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function play(story: StoryBundle, options: PlayOptions): PlayResult {
  const lines: string[] = [];
  let description = '';
  let actions: string[] = [];
  const storyline = new Storylines(story, {
    displayEvent: (d, a) => {
      description = d;
      actions = a;
    },
    displayResources: () => {},
    displayActionText: (text, next) => {
      lines.push(htmlToText(text), '');
      next();
    },
  });

  const showEvent = () => {
    lines.push(`## ${storyline.getEventSlug(storyline.currentEvent!)}`, '', htmlToText(description), '');
  };

  try {
    storyline.start();
    showEvent();
    for (const choice of options.choices) {
      if (actions.length === 0) {
        throw new Error(`Choice ${choice} given, but the story has ended`);
      }
      if (!Number.isInteger(choice) || choice < 0 || choice >= actions.length) {
        throw new Error(`Choice ${choice} doesn't exist here, valid choices are 0 to ${actions.length - 1}`);
      }
      lines.push(`> [${choice}] ${actions[choice]}`, '');
      storyline.respondToEvent(actions[choice]);
      showEvent();
    }
  } catch (e) {
    const error = (e as Error).message;
    lines.push(`ERROR: ${error}`);
    return {transcript: lines.join('\n'), state: storyline.state, ended: true, error};
  }

  if (actions.length === 0) {
    lines.push('(end of the story)');
  } else {
    lines.push('Available choices:', ...actions.map((a, i) => `  [${i}] ${a}`));
  }

  return {transcript: lines.join('\n'), state: storyline.state, ended: actions.length === 0};
}
