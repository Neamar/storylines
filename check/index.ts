// Static checks on a compiled story: mistakes the compiler can't see because each event is valid on its own.

import type {
  Assignment,
  Condition,
  Operation,
  StateAccess,
  StoryBundle,
  StoryEvent,
  TextPart,
  Value,
} from '../types.ts';

export interface Issue {
  level: 'error' | 'warning';
  event: string;
  message: string;
}

interface Access {
  path: string;
  event: string;
}

function pathOf(access: StateAccess): string {
  return access.data.join('.');
}

function displayPath(path: string, event: StoryEvent): string {
  const current = `storylines.${event.storyline}.`;
  return path.startsWith(current) ? `sl.${path.slice(current.length)}` : path;
}

export function stateAccesses(value: Value): StateAccess[] {
  if (Array.isArray(value)) {
    return value.flatMap(stateAccesses);
  }
  if (value !== null && typeof value === 'object') {
    return [value];
  }
  return [];
}

export function conditionReads(condition: Condition): StateAccess[] {
  switch (condition._type) {
    case 'atomic_condition':
      return [...stateAccesses(condition.lhs), ...stateAccesses(condition.rhs)];
    case 'propositional_condition':
      return condition.conditions.flatMap(conditionReads);
    case 'negated_condition':
      return conditionReads(condition.condition);
  }
}

// Values displayed and conditions of {% if %} blocks
export function textReads(parts: TextPart[]): StateAccess[] {
  return parts.flatMap((part) => {
    if (typeof part === 'string') {
      return [];
    }
    if (part._type === 'state') {
      return [part];
    }
    return [
      ...part.branches.flatMap((b) => [...conditionReads(b.condition), ...textReads(b.parts)]),
      ...textReads(part.else || []),
    ];
  });
}

function eventSlug(event: StoryEvent): string {
  return `${event.storyline}/${event.event}`;
}

export function eventConditions(event: StoryEvent): Condition[] {
  return [
    event.trigger?.condition,
    ...Object.values(event.actions || {}).flatMap((a) => [a.condition, a.enabled]),
  ].filter((c): c is Condition => c !== undefined);
}

export function eventOperations(event: StoryEvent): Operation[] {
  return [...event.on_display, ...Object.values(event.actions || {}).flatMap((a) => a.operations)];
}

// The operations that write to the state: NOTE and CHARACTER only read it
export function eventAssignments(event: StoryEvent): Assignment[] {
  return eventOperations(event).filter((o): o is Assignment => 'lhs' in o);
}

// The state an operation reads to compute its value
function operationReads(operation: Operation): StateAccess[] {
  if ('lhs' in operation) {
    return stateAccesses(operation.rhs);
  }
  const values = operation._type === 'note' ? [operation.text] : [operation.name, operation.description];
  return values.flatMap(stateAccesses);
}

// A read of `a.b` is satisfied by a write to `a`, `a.b` or `a.b.c`
function related(a: string, b: string): boolean {
  return a === b || a.startsWith(`${b}.`) || b.startsWith(`${a}.`);
}

/**
 * Every state path whose value can change what happens: read by a condition, or used to compute another value
 */
export function readPaths(story: StoryBundle): StateAccess[] {
  const paths = new Map<string, StateAccess>();
  for (const event of story.events) {
    const accesses = [
      ...eventConditions(event).flatMap(conditionReads),
      ...eventAssignments(event).flatMap((o) => stateAccesses(o.rhs)),
    ];
    for (const access of accesses) {
      paths.set(pathOf(access), access);
    }
  }
  return [...paths.keys()].sort().map((p) => paths.get(p)!);
}

export function checkStory(story: StoryBundle): Issue[] {
  const issues: Issue[] = [];
  const reads: Access[] = [];
  const writes: Access[] = [];
  const initialisations: Access[] = [];
  const compounds: Access[] = [];

  for (const event of story.events) {
    const slug = eventSlug(event);
    for (const condition of eventConditions(event)) {
      reads.push(...conditionReads(condition).map((a) => ({path: pathOf(a), event: slug})));
    }
    const texts = [event.description, ...Object.values(event.actions || {}).map((a) => a.text ?? [])];
    reads.push(...textReads(texts.flat()).map((a) => ({path: pathOf(a), event: slug})));
    for (const operation of eventOperations(event)) {
      reads.push(...operationReads(operation).map((a) => ({path: pathOf(a), event: slug})));
    }
    for (const operation of eventAssignments(event)) {
      const path = pathOf(operation.lhs);
      writes.push({path, event: slug});
      (['=', '||='].includes(operation.operator) ? initialisations : compounds).push({path, event: slug});
    }
  }

  const resources = Object.keys(story.resources);
  const storylines = Object.keys(story.default_state.storylines);
  const defaults = resources.map((r) => `resources.${r}`);
  const events = new Map(story.events.map((e) => [eventSlug(e), e]));
  const report = (level: Issue['level'], access: Access, message: (path: string) => string) =>
    issues.push({level, event: access.event, message: message(displayPath(access.path, events.get(access.event)!))});
  const reported = new Set<string>();
  // Report each problem on its first occurrence only
  const once = (key: string) => {
    if (reported.has(key)) {
      return false;
    }
    reported.add(key);
    return true;
  };

  for (const access of [...reads, ...writes]) {
    const [level1, level2] = access.path.split('.');
    if (level1 === 'resources' && level2 && !resources.includes(level2) && once(`resource:${access.path}`)) {
      report('error', access, (p) => `${p}: '${level2}' is not a resource declared in storyline.config.yml`);
    }
    if (level1 === 'storylines' && level2 && !storylines.includes(level2) && once(`storyline:${access.path}`)) {
      report('error', access, (p) => `${p}: there is no '${level2}' storyline`);
    }
  }

  for (const read of reads) {
    const isSet = [...writes.map((w) => w.path), ...defaults].some((w) => related(read.path, w));
    if (!isSet && once(`read:${read.path}`)) {
      report('error', read, (p) => `${p} is read but never set anywhere (typo?)`);
    }
  }

  for (const compound of compounds) {
    const isInitialised = [...initialisations.map((w) => w.path), ...defaults].some(
      (w) => compound.path === w || compound.path.startsWith(`${w}.`),
    );
    if (!isInitialised && once(`compound:${compound.path}`)) {
      report('error', compound, (p) => `${p} is modified but never initialised with '=', this will crash at runtime`);
    }
  }

  for (const write of writes) {
    const isRead = reads.some((r) => related(r.path, write.path));
    if (!isRead && !write.path.startsWith('resources.') && once(`write:${write.path}`)) {
      report('warning', write, (p) => `${p} is set but never read`);
    }
  }

  for (const event of story.events) {
    if (!event.repeatable || !event.trigger) {
      continue;
    }
    const conditionPaths = event.trigger.condition ? conditionReads(event.trigger.condition).map(pathOf) : [];
    const changesCondition = eventAssignments(event).some((o) => conditionPaths.some((p) => related(p, pathOf(o.lhs))));
    if (!changesCondition) {
      issues.push({
        level: 'warning',
        event: eventSlug(event),
        message: 'repeatable event with no operation changing its trigger condition: it may loop forever',
      });
    }
  }

  return issues;
}

/**
 * Events without any action: the possible endings of the story
 */
export function listEndings(story: StoryBundle): string[] {
  return story.events.filter((e) => Object.keys(e.actions || {}).length === 0).map(eventSlug);
}
