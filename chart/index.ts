// Play random stories, and draw how events follow each other within each storyline.
import Storyline from '../frontend/storylines.ts';
import type {StoryBundle} from '../types.ts';

interface Node {
  isEntryPoint: boolean;
  isExitPoint: boolean;
  isFinal: boolean;
  direct: Set<string>;
  indirect: Set<string>;
}

export interface ChartOptions {
  // Stop after this many stories in a row that drew nothing new
  patience?: number;
  maxRuns?: number;
  // A story longer than this is given up (a repeatable event looping forever)
  maxEvents?: number;
}

export interface ChartResult {
  runs: number;
  unfinished: number;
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

// Small seeded generator (mulberry32), so the same story always gives the same chart
function seededRandom(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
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

export function chart(story: StoryBundle, options: ChartOptions = {}): ChartResult {
  const {patience = 2000, maxRuns = 100_000, maxEvents = 10_000} = options;
  const startDate = Date.now();
  const random = seededRandom(1);

  const visited = new Set<string>();
  const endings = new Map<string, number>();
  // storyline -> event -> node
  const relations = new Map<string, Map<string, Node>>();
  let currentActions: string[] = [];
  const newStoryline = () =>
    new Storyline(story, {
      displayEvent: (_event, actions) => {
        // A disabled action leads nowhere
        currentActions = actions.filter((a) => a.enabled).map((a) => a.name);
      },
      displayResources: () => {},
    });
  let storyline = newStoryline();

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
    context.lastInStoryline[storylineSlug] = slug;
    context.previousStoryline = storylineSlug;
    return context;
  }

  function recordEnding(slug: string, storylineSlug: string, context: PathContext): void {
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

  // Play one story, picking every action at random. False when it didn't end within maxEvents
  function playOnce(): boolean {
    storyline = newStoryline();
    storyline.start();
    const context: PathContext = {lastInStoryline: {}, previousStoryline: null};
    for (let i = 0; i < maxEvents; i++) {
      const currentEvent = storyline.currentEvent!;
      const slug = storyline.getEventSlug(currentEvent);
      visited.add(slug);
      recordEvent(slug, currentEvent.storyline, context);
      if (currentActions.length === 0) {
        recordEnding(slug, currentEvent.storyline, context);
        return true;
      }
      // Synchronously moves to the next event
      storyline.respondToEvent(currentActions[Math.floor(random() * currentActions.length)]);
    }
    return false;
  }

  // Exploring every choice is exponential, but the graph is small: random stories find all of it quickly.
  // Stop once `patience` stories in a row drew nothing new.
  let runs = 0;
  let unfinished = 0;
  let lastGraph = '';
  let lastChange = 0;
  while (runs < maxRuns && runs - lastChange < patience) {
    runs += 1;
    if (!playOnce()) {
      unfinished += 1;
    }
    const graph = toDot(relations);
    if (graph !== lastGraph) {
      lastGraph = graph;
      lastChange = runs;
    }
  }

  return {
    runs,
    unfinished,
    seconds: Math.round((Date.now() - startDate) / 1000),
    endings: Object.fromEntries([...endings].sort((a, b) => b[1] - a[1])),
    unreached: storyline.events.map((e) => storyline.getEventSlug(e)).filter((e) => !visited.has(e)),
    graph: lastGraph,
  };
}
