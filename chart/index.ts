// Explore every choice of a story, and draw how events follow each other within each storyline.
import crypto from 'node:crypto';
import {readPaths} from '../check/index.ts';
import Storyline from '../frontend/storylines.ts';
import {seededRandom} from '../play/index.ts';
import type {StoryBundle} from '../types.ts';

interface Node {
  isEntryPoint: boolean;
  isExitPoint: boolean;
  isFinal: boolean;
  direct: Set<string>;
  indirect: Set<string>;
}

export interface ChartOptions {
  seed: number;
  verbose?: boolean;
}

export interface ChartResult {
  seed: number;
  stories: number;
  states: number;
  seconds: number;
  endings: Record<string, number>;
  unreached: string[];
  graph: string;
}

// Where we are in a path: the last event shown in each storyline, and the storyline of the previous event
interface PathContext {
  lastInStoryline: Record<string, string>;
  previousStoryline: string | null;
}

// Like JSON.stringify, but with keys sorted, so the same state always gives the same string,
// whatever order its values were set in
export function serializeState(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(serializeState).join(',')}]`;
  }
  const object = value as Record<string, unknown>;
  const keys = Object.keys(object)
    .filter((k) => object[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${serializeState(object[k])}`).join(',')}}`;
}

function toDot(relations: Map<string, Map<string, Node>>): string {
  let graph = 'digraph G {';
  for (const [storyline, nodes] of relations) {
    graph += `\nsubgraph cluster_${storyline} {\n
    style=filled;
    color=lightgrey;
    node [style=filled,color=black,shape=box,fillcolor=white];
    label = "${storyline}";\n`;
    for (const [from, node] of nodes) {
      if (node.isEntryPoint || node.isExitPoint || node.isFinal) {
        const attributes = ['filled'];
        if (node.isEntryPoint) {
          attributes.push('bold');
        }
        if (node.isExitPoint) {
          attributes.push('rounded', 'dotted');
        }
        graph += `    "${from}" [style="${attributes.join(',')}",color=${node.isFinal ? 'red' : 'black'}]\n`;
      }
      for (const to of node.direct) {
        // Skip direct edges that are sometimes indirect
        if (!node.indirect.has(to)) {
          graph += `    "${from}" -> "${to}"\n`;
        }
      }
      for (const to of node.indirect) {
        graph += `    "${from}" -> "${to}" [style="dashed"];\n`;
      }
    }
    graph += '}';
  }
  return `${graph}}`;
}

export function chart(story: StoryBundle, options: ChartOptions): ChartResult {
  const startDate = Date.now();
  let totalStories = 0;
  let lastPercentage = 0;

  const visited = new Set<string>();
  const endings = new Map<string, number>();
  const states = new Set<string>();
  // storyline -> event -> node
  const relations = new Map<string, Map<string, Node>>();
  let currentActions: string[] = [];
  const storyline = new Storyline(story, {
    displayEvent: (_event: string, actions: string[]) => {
      currentActions = actions;
    },
    displayResources: () => {},
  });
  storyline.random = seededRandom(options.seed);
  storyline.start();

  // Two states are the same for the rest of the story when they agree on the events already seen,
  // and on every value a condition can read: values never read (often resources) can't change what happens next
  const relevantPaths = readPaths(story);
  function stateKey(): string {
    const values = relevantPaths.map((p) => storyline.resolveValue(p));
    const viewed = Object.keys(storyline.state.viewed_events || {}).sort();
    return serializeState([viewed, values]);
  }

  function node(storylineSlug: string, event: string): Node {
    let nodes = relations.get(storylineSlug);
    if (!nodes) {
      nodes = new Map();
      relations.set(storylineSlug, nodes);
    }
    let result = nodes.get(event);
    if (!result) {
      result = {isEntryPoint: false, isExitPoint: false, isFinal: false, direct: new Set(), indirect: new Set()};
      nodes.set(event, result);
    }
    return result;
  }

  // Record the current event in the graph, and return the context for the next event
  function recordEvent(slug: string, storylineSlug: string, context: PathContext): PathContext {
    const current = node(storylineSlug, slug);
    const last = context.lastInStoryline[storylineSlug];
    if (last === undefined) {
      current.isEntryPoint = true;
    } else {
      const edges = node(storylineSlug, last);
      (context.previousStoryline === storylineSlug ? edges.direct : edges.indirect).add(slug);
    }
    return {lastInStoryline: {...context.lastInStoryline, [storylineSlug]: slug}, previousStoryline: storylineSlug};
  }

  function recordEnding(slug: string, storylineSlug: string, context: PathContext): void {
    totalStories += 1;
    endings.set(slug, (endings.get(slug) || 0) + 1);
    const final = node(storylineSlug, slug);
    final.isFinal = true;
    final.isExitPoint = true;
    // By convention, only stories ending with end/end define exit points:
    // other endings (character death) can happen halfway through a storyline
    if (slug === 'end/end') {
      for (const [s, last] of Object.entries(context.lastInStoryline)) {
        node(s, last).isExitPoint = true;
      }
    }
  }

  // savedState restores the full state to explore each action, stateKey tells if it was explored already
  function walkTree(
    savedState: string,
    key: string,
    parentContext: PathContext,
    depth: number,
    left: number,
    right: number,
  ) {
    const actionsAtThisPoint = currentActions;
    const currentEvent = storyline.currentEvent!;
    const slug = storyline.getEventSlug(currentEvent);
    visited.add(slug);
    const context = recordEvent(slug, currentEvent.storyline, parentContext);

    if (actionsAtThisPoint.length === 0) {
      recordEnding(slug, currentEvent.storyline, context);
      return;
    }

    const stateHash = crypto.createHash('md5').update(key).digest('hex');
    if (states.has(stateHash)) {
      // Already explored from this state
      return;
    }
    states.add(stateHash);

    actionsAtThisPoint.forEach((action, index) => {
      storyline.state = JSON.parse(savedState);
      storyline.currentEvent = currentEvent;

      const progress = left + ((right - left) / actionsAtThisPoint.length) * index;
      const nextProgress = left + ((right - left) / actionsAtThisPoint.length) * (index + 1);
      if (options.verbose) {
        console.log(`${' '.repeat(depth * 2)}"${action}" on ${slug} (${progress}%)`);
      }
      if (Math.floor(progress) !== lastPercentage) {
        lastPercentage = Math.floor(progress);
        console.log(`Progress: ${lastPercentage}%`);
      }

      // Synchronously moves to the next event
      storyline.respondToEvent(action);
      walkTree(JSON.stringify(storyline.state), stateKey(), context, depth + 1, progress, nextProgress);
    });
  }

  walkTree(JSON.stringify(storyline.state), stateKey(), {lastInStoryline: {}, previousStoryline: null}, 0, 0, 100);

  return {
    seed: options.seed,
    stories: totalStories,
    states: states.size,
    seconds: Math.round((Date.now() - startDate) / 1000),
    endings: Object.fromEntries([...endings].sort((a, b) => b[1] - a[1])),
    unreached: storyline.events.map((e) => storyline.getEventSlug(e)).filter((e) => !visited.has(e)),
    graph: toDot(relations),
  };
}
