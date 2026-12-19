// Play a story in the terminal, following a list of choices. With the same seed, the same choices give the same story.
import Storylines from '../frontend/storylines.ts';
import type {State, StoryBundle} from '../types.ts';

export interface PlayOptions {
  choices: number[];
  seed: number;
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

// Small deterministic random number generator (mulberry32)
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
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
  });
  storyline.random = seededRandom(options.seed);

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
