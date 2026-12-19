import crypto from 'node:crypto';
import fs from 'node:fs';
import Storyline from '../frontend/storylines.ts';
import type {State, StoryBundle} from '../types.ts';

interface Node {
  isEntryPoint: boolean;
  isExitPoint: boolean;
  isFinal: boolean;
  direct: Set<string>;
  indirect: Set<string>;
}

export default function chart(storyPath: string, rawPath?: string, dotPath?: string, verbose = false): void {
  const startDate = new Date();
  let totalStories = 0;
  let lastPercentage = 0;

  const stories = new Set<string>();
  const visited = new Set<string>();
  const endings = new Map<string, number>();
  const states = new Set<string>();
  const story: StoryBundle = JSON.parse(fs.readFileSync(storyPath).toString());
  let currentActions: string[] = [];
  const callbacks = {
    displayEvent: (_event: string, actions: string[]) => {
      currentActions = actions;
    },
    displayResources: () => {},
  };
  const storyline = new Storyline(story, callbacks);
  storyline.start();

  function serializeState(state: State): string {
    return JSON.stringify(state);
  }

  function deserializeState(serializedState: string): State {
    return JSON.parse(serializedState);
  }

  console.log('Exploring storylines...');
  function walkTree(
    serializedState: string,
    chainOfEvents: string[],
    depth: number,
    leftProgress: number,
    rightProgress: number,
  ): void {
    const actionsAtThisPoint = currentActions;

    const currentEvent = storyline.currentEvent!;
    const currentEventSlug = storyline.getEventSlug(currentEvent);

    chainOfEvents = chainOfEvents.slice(0);
    chainOfEvents.push(currentEventSlug);
    visited.add(currentEventSlug);

    // If the current event doesn't have any available action,
    // Backtrack
    if (actionsAtThisPoint.length === 0) {
      totalStories += 1;
      endings.set(currentEventSlug, (endings.get(currentEventSlug) || 0) + 1);
      stories.add(chainOfEvents.join(','));
      return;
    }

    const stateHash = crypto.createHash('md5').update(serializedState).digest('hex');
    if (states.has(stateHash)) {
      // We've already seen this state before,
      // We don't need to do anything as it's been covered in another iteration
      // console.log('⤦');
      return;
    }
    // Add the current state to known states
    states.add(stateHash);

    actionsAtThisPoint.forEach((action, index) => {
      // Reset state
      storyline.state = deserializeState(serializedState);
      storyline.currentEvent = currentEvent;

      const progressPercentage = leftProgress + ((rightProgress - leftProgress) / actionsAtThisPoint.length) * index;
      const nextProgressPercentage =
        leftProgress + ((rightProgress - leftProgress) / actionsAtThisPoint.length) * (index + 1);
      if (verbose) {
        console.log(`${' '.repeat(depth * 2)}"${action}" on ${currentEventSlug} (${progressPercentage}%)`);
      }
      if (Math.floor(progressPercentage) !== lastPercentage) {
        lastPercentage = Math.floor(progressPercentage);
        console.log(`Progress: ${lastPercentage}%`);
      }

      // This will synchronously move to the next event
      storyline.respondToEvent(action);

      // Serialize our new state and recursively keep going
      const newSerializedState = serializeState(storyline.state);
      walkTree(newSerializedState, chainOfEvents, depth + 1, progressPercentage, nextProgressPercentage);
    });
  }

  const chainOfEvents: string[] = [];
  const originalSerializedState = serializeState(storyline.state);

  // Walk all the paths!
  walkTree(originalSerializedState, chainOfEvents, 0, 0, 100);

  console.log('Went through all stories, now organizing data.');

  // Free up state memory, we won't need this anymore
  states.clear();

  // Transform the stories (currently, stringified) to a structure that can be dealt with easily
  const allStories = Array.from(stories).map((s) => s.split(','));

  // Free up stories set, we won't need it anymore
  stories.clear();

  const allStorylines = new Set(storyline.events.map((event) => event.storyline));
  if (rawPath) {
    if (totalStories < 1000000) {
      console.log('Writing raw stories');
      fs.writeFileSync(rawPath, JSON.stringify(allStories, null, 2));
    } else {
      console.log('Storyline is too big, not writing raw stories');
    }
  }

  function getDefaultNode(): Node {
    return {
      isEntryPoint: false,
      isExitPoint: false,
      isFinal: false,
      direct: new Set(),
      indirect: new Set(),
    };
  }

  function buildRelationsWithinStoryline(storyline: string): Record<string, Node> {
    const relations: Record<string, Node> = {};
    const storylinePrefix = `${storyline}/`;
    allStories.forEach((story) => {
      let lastKnownEventInStoryline: string | null = null;
      let lastEventWasInStoryline = false;
      story.forEach((event) => {
        if (event.startsWith(storylinePrefix)) {
          if (!lastKnownEventInStoryline) {
            // Initial event
            lastKnownEventInStoryline = event;
            lastEventWasInStoryline = true;

            if (!relations[event]) {
              relations[event] = getDefaultNode();
            }
            relations[event].isEntryPoint = true;
            return;
          }

          if (!relations[lastKnownEventInStoryline]) {
            relations[lastKnownEventInStoryline] = getDefaultNode();
          }

          if (lastEventWasInStoryline) {
            relations[lastKnownEventInStoryline].direct.add(event);
          } else {
            relations[lastKnownEventInStoryline].indirect.add(event);
          }
          lastKnownEventInStoryline = event;
          lastEventWasInStoryline = true;
        } else {
          lastEventWasInStoryline = false;
        }
      });

      // By convention, only detect "exit points" for stories that ended with end/end
      // Other end-states might exist (character death) but we don't want to use them to define exit point
      // as the character might just be halfway through the story when he died.
      if (lastKnownEventInStoryline && story[story.length - 1] === 'end/end') {
        if (!relations[lastKnownEventInStoryline]) {
          relations[lastKnownEventInStoryline] = getDefaultNode();
        }

        relations[lastKnownEventInStoryline].isExitPoint = true;
      }

      // Identify final events too
      const lastEvent = story[story.length - 1];
      if (!relations[lastEvent]) {
        relations[lastEvent] = getDefaultNode();
      }
      if (lastEvent === lastKnownEventInStoryline) {
        relations[lastEvent].isFinal = true;
        relations[lastEvent].isExitPoint = true;
      }
    });
    return relations;
  }

  console.log('And building graph.');

  let graph = 'digraph G {';
  allStorylines.forEach((storyline) => {
    graph += `\nsubgraph cluster_${storyline} {\n
    style=filled;
    color=lightgrey;
    node [style=filled,color=black,shape=box,fillcolor=white];
    label = "${storyline}";\n`;
    const relations = buildRelationsWithinStoryline(storyline);
    Object.keys(relations).forEach((from) => {
      if (relations[from].isEntryPoint || relations[from].isExitPoint || relations[from].isFinal) {
        const attributes = ['filled'];
        let color = 'black';
        if (relations[from].isEntryPoint) {
          attributes.push('bold');
        }
        if (relations[from].isExitPoint) {
          attributes.push('rounded');
          attributes.push('dotted');
        }
        if (relations[from].isFinal) {
          color = 'red';
        }
        graph += `    "${from}" [style="${attributes.join(',')}",color=${color}]\n`;
      }

      Array.from(relations[from].direct).forEach((to) => {
        // Skip direct edges that are sometimes indirect
        if (!relations[from].indirect.has(to)) {
          graph += `    "${from}" -> "${to}"\n`;
        }
      });

      Array.from(relations[from].indirect).forEach((to) => {
        graph += `    "${from}" -> "${to}" [style="dashed"];\n`;
      });
    });
    graph += '}';
  });

  graph += '}';

  if (dotPath) {
    fs.writeFileSync(dotPath, graph);
  } else {
    console.log(graph);
  }

  console.log('\nEndings reached:');
  for (const [ending, count] of [...endings].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${ending}: ${count} stories`);
  }
  const unreached = storyline.events.map((e) => storyline.getEventSlug(e)).filter((e) => !visited.has(e));
  console.log(`\nEvents never reached (${unreached.length}):${unreached.map((e) => `\n  ${e}`).join('')}`);
  console.log('Soft events are picked at random: run the chart a few times before concluding an event is unreachable.');

  const endDate = new Date();
  console.log(`Generated ${totalStories} stories in ${Math.round((endDate.getTime() - startDate.getTime()) / 1000)}s`);
}
