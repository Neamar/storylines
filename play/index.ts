// Play a story in the terminal, following a list of choices. The same choices always give the same story.
import {parseOperation} from '../backend/expressions.ts';
import Storylines, {type Change, type DisplayedAction} from '../frontend/storylines.ts';
import type {State, StoryBundle} from '../types.ts';

export interface PlayOptions {
  choices: number[];
  // Operations applied to the initial state before playing, e.g. 'g.cook = "fox"'
  set?: string[];
  // Only print from the first display of this storyline/event, or 'last' for the last event
  from?: string;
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

// NOTE and CHARACTER lines, under the state changes; resources are already in the state changes
function textChanges(changes: Change[]): string[] {
  return changes.flatMap((c) => {
    if (c.type === 'note') {
      return [`  NOTE ${c.text}`];
    }
    return c.type === 'character' ? [`  CHARACTER ${c.name}: ${c.after}`] : [];
  });
}

const SHORT: Record<string, string> = {global: 'g', resources: 'r', storylines: 's'};

// Every leaf of the state as 'r.gold' => 10, leaving out viewed_events
function flatten(value: unknown, path: string, out: Map<string, string>): Map<string, string> {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    for (const [k, v] of Object.entries(value)) {
      if (path || k in SHORT) {
        flatten(v, path ? `${path}.${k}` : SHORT[k], out);
      }
    }
  } else {
    out.set(path, JSON.stringify(value));
  }
  return out;
}

// 'g.cook="fox"' loses its quotes in the shell: read an unparsable value after = as a string
function parseSet(set: string) {
  try {
    return parseOperation(set);
  } catch (e) {
    const match = set.match(/^\s*([\w.]+)\s*=\s*(.*)$/);
    if (!match) {
      throw new Error(`Invalid --set '${set}': ${(e as Error).message}`);
    }
    return parseOperation(`${match[1]} = ${JSON.stringify(match[2])}`);
  }
}

export function play(story: StoryBundle, options: PlayOptions): PlayResult {
  const lines: string[] = [];
  let description = '';
  let actions: DisplayedAction[] = [];
  // Start of each event in lines, to print from a given event
  const eventStarts: {slug: string; line: number}[] = [];
  // Changes made by on_display, printed under the event title
  let displayChanges: string[] = [];
  let picking = false;
  // The constructor already calls displayResources, before the initial state is final
  let ready = false;
  let snapshot = new Map<string, string>();
  const storyline: Storylines = new Storylines(story, {
    displayEvent: (d, a, _respond, changes) => {
      description = d;
      actions = a;
      displayChanges.push(...textChanges(changes));
    },
    // Called after every batch of operations: the action's, then the next event's on_display
    displayResources: () => {
      if (!ready) {
        return;
      }
      const current = flatten(storyline.state, '', new Map());
      const changes = [...new Set([...snapshot.keys(), ...current.keys()])]
        .sort()
        .filter((k) => snapshot.get(k) !== current.get(k))
        .map((k) => `  ${k}: ${snapshot.get(k) ?? '(unset)'} → ${current.get(k) ?? '(unset)'}`);
      snapshot = current;
      if (picking) {
        lines.push(...changes, ...(changes.length ? [''] : []));
        picking = false;
      } else {
        displayChanges = changes;
      }
    },
    displayActionText: (text, next, changes) => {
      const notes = textChanges(changes);
      lines.push(...notes, ...(notes.length ? [''] : []));
      if (text) {
        lines.push(htmlToText(text), '');
      }
      next();
    },
  });

  const showEvent = () => {
    const slug = storyline.getEventSlug(storyline.currentEvent!);
    eventStarts.push({slug, line: lines.length});
    lines.push(
      `## ${slug}`,
      '',
      ...displayChanges,
      ...(displayChanges.length ? [''] : []),
      htmlToText(description),
      '',
    );
    displayChanges = [];
  };

  const transcript = () => {
    const start = options.from === 'last' ? eventStarts.at(-1) : eventStarts.find((e) => e.slug === options.from);
    return lines.slice(options.from ? (start?.line ?? 0) : 0).join('\n');
  };

  try {
    for (const set of options.set ?? []) {
      storyline.applyOperation(parseSet(set));
    }
    snapshot = flatten(storyline.state, '', new Map());
    ready = true;
    storyline.start();
    showEvent();
    for (const choice of options.choices) {
      if (actions.length === 0) {
        throw new Error(`Choice ${choice} given, but the story has ended`);
      }
      if (!Number.isInteger(choice) || choice < 0 || choice >= actions.length) {
        throw new Error(`Choice ${choice} doesn't exist here, valid choices are 0 to ${actions.length - 1}`);
      }
      if (!actions[choice].enabled) {
        throw new Error(`Choice ${choice} is disabled here`);
      }
      lines.push(`> [${choice}] ${actions[choice].name}`, '');
      picking = true;
      storyline.respondToEvent(actions[choice].name);
      showEvent();
    }
  } catch (e) {
    const error = (e as Error).message;
    lines.push(`ERROR: ${error}`);
    return {transcript: transcript(), state: storyline.state, ended: true, error};
  }

  if (actions.length === 0) {
    lines.push('(end of the story)');
  } else {
    lines.push('Available choices:', ...actions.map((a, i) => `  [${i}] ${a.enabled ? '' : '(disabled) '}${a.name}`));
  }

  if (options.from && options.from !== 'last' && !eventStarts.some((e) => e.slug === options.from)) {
    const error = `Event ${options.from} was never displayed`;
    lines.push(`ERROR: ${error}`);
    return {transcript: lines.join('\n'), state: storyline.state, ended: actions.length === 0, error};
  }

  return {transcript: transcript(), state: storyline.state, ended: actions.length === 0};
}
