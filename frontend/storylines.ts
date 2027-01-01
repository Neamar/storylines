import {marked} from 'marked';
import type {
  Assignment,
  AtomicCondition,
  Condition,
  Operation,
  PropositionalCondition,
  Resource,
  State,
  StateAccess,
  StoryBundle,
  StoryEvent,
  TextPart,
  Value,
} from '../types.ts';

export type RespondToEvent = (action: string) => void;

// What an action or an on_display did: a resource whose value changed, a NOTE, or a CHARACTER met or updated
export type Change =
  | {type: 'resource'; resource: string; before: unknown; after: unknown}
  | {type: 'note'; text: string}
  | {type: 'character'; name: string; before: string | undefined; after: string};

// An action whose condition is met: it can be picked only when enabled
export interface DisplayedAction {
  name: string;
  enabled: boolean;
}

export interface Callbacks {
  // changes: what the event's on_display did
  displayEvent: (
    description: string,
    actions: DisplayedAction[],
    respondToEvent: RespondToEvent,
    changes: Change[],
  ) => void;
  displayResources: (resources: Record<string, Resource>, values: Record<string, unknown>) => void;
  // Called once an action is picked, with its text ('' if none) and what it did: call next() to move on.
  // Without it, the engine moves on at once.
  displayActionText?: (text: string, next: () => void, changes: Change[]) => void;
}

interface ResolvedPath {
  parent: Record<string, unknown>;
  key: string;
  missing: boolean;
  missingOnLastLevel: boolean;
}

type Container = Record<string, unknown>;

function assertNever(value: never, message: string): never {
  throw new Error(`${message} ${String(value)}`);
}

export default class Storylines {
  story: StoryBundle;
  events: StoryEvent[];
  resources: Record<string, Resource>;
  title: string;
  description: string;
  state: State;
  callbacks: Callbacks;
  currentEvent: StoryEvent | null = null;
  verbose = false;

  /**
   * story: a valid JSON story, as specified in https://github.com/Neamar/storylines/blob/master/specs/backend.md
   * callbacks: an object with the callbacks that will be used to communicate with the UI.
   */
  constructor(story: StoryBundle, callbacks: Callbacks) {
    if (!story) {
      throw new Error('Story is required');
    }
    if (!callbacks) {
      throw new Error('Callbacks object is required');
    }

    (['displayEvent', 'displayResources'] as const).forEach((k) => {
      if (!callbacks[k]) {
        throw new Error(`Missing required callback: ${k}`);
      }
    });

    this.story = story;
    this.events = story.events;
    this.resources = story.resources;
    this.title = story.story_title;
    this.description = story.story_description;

    this.state = structuredClone(story.default_state);
    this.state.viewed_events = {};

    this.callbacks = callbacks;

    this.updateResourcesUI();
  }

  /**
   * Initiate first event on the story
   */
  start(): void {
    if (this.currentEvent) {
      throw new Error('Storyline already started!');
    }
    this.nextEvent();
  }

  updateResourcesUI(): void {
    this.callbacks.displayResources(this.resources, this.state.resources);
  }

  /**
   * Return all events whose trigger matches the Reader's state
   */
  listAvailableEvents(): StoryEvent[] {
    return this.events.filter((e) => {
      // Discard if event has repeatable=false and is already in viewed_events
      if (!e.repeatable && this.state.viewed_events?.[this.getEventSlug(e)]) {
        return false;
      }

      // Triggers without conditions are always followed
      if (!e.trigger.condition) {
        return true;
      }

      return this.testCondition(e.trigger.condition);
    });
  }

  /**
   * Highest weight wins; on ties, the first event in alphabetical storyline/event order
   */
  pickEvent(events: StoryEvent[]): StoryEvent {
    return events.reduce((best, e) => (e.trigger.weight > best.trigger.weight ? e : best));
  }

  /**
   * Displays the matching event with the highest trigger weight.
   */
  nextEvent(): void {
    const events = this.listAvailableEvents();
    this.log('Matching events: ', events);
    if (events.length > 0) {
      this.moveToEvent(this.pickEvent(events));
      return;
    }

    throw new Error('No more events available: end the story with an event without actions.');
  }

  /**
   * Switch the display to the specified event
   */
  moveToEvent(event: StoryEvent): void {
    this.currentEvent = event;
    // Recorded as soon as displayed, so the state alone says which events are left
    if (!event.repeatable) {
      this.state.viewed_events![this.getEventSlug(event)] = true;
    }

    const changes = this.applyOperations(event.on_display);

    const actions = this.listActions(event);
    if (actions.length > 0 && !actions.some((a) => a.enabled)) {
      throw new Error(`Every action of event ${this.getEventSlug(event)} is disabled: the story is stuck.`);
    }

    this.callbacks.displayEvent(
      this.formatText(this.resolveText(event.description)),
      actions,
      this.respondToEvent.bind(this),
      changes,
    );
  }

  /**
   * Actions of the event whose condition is met, and whether each can be picked
   */
  listActions(event: StoryEvent): DisplayedAction[] {
    return Object.entries(event.actions || {})
      .filter(([, a]) => !a.condition || this.testCondition(a.condition))
      .map(([name, a]) => ({name, enabled: !a.enabled || this.testCondition(a.enabled)}));
  }

  /**
   * Turn event text into Markdown: values from the state, and the first branch of each {% if %} whose condition is met
   */
  resolveText(parts: TextPart[]): string {
    return parts
      .map((part) => {
        if (typeof part === 'string') {
          return part;
        }
        if (this.isStateAccess(part)) {
          return this.displayValue(this.resolveValue(part));
        }
        const branch = part.branches.find((b) => this.testCondition(b.condition));
        return this.resolveText(branch ? branch.parts : part.else || []);
      })
      .join('');
  }

  /**
   * A state value as text: nothing for null, an enumeration in the story language for a list
   */
  displayValue(value: unknown): string {
    if (Array.isArray(value)) {
      return new Intl.ListFormat(this.story.locale?.replace('_', '-'), {type: 'conjunction'}).format(value.map(String));
    }
    return String(value ?? '');
  }

  /**
   * Render Markdown to HTML, with some automatic improvements depending on the story locale
   */
  formatText(markdown: string): string {
    let html = marked.parse(markdown, {async: false}).trim();
    html = html.replace(/---/g, '&mdash;');
    html = html.replace(/--/g, '&ndash;');
    html = html.replace(/\.\.\./g, '&hellip;');

    if (this.story.locale === 'fr_FR') {
      html = html.replace(/ !/g, '&nbsp;!');
      html = html.replace(/ \?/g, '&nbsp;?');
      html = html.replace(/ :/g, '&nbsp;:');
      html = html.replace(/ ;/g, '&nbsp;;');
      html = html.replace(/ »/g, '&nbsp;»');
      html = html.replace(/« /g, '«&nbsp;');
    }
    return html;
  }

  /**
   * Pick an action on the current event
   */
  respondToEvent(action: string): void {
    const event = this.currentEvent;
    if (!event || !this.listActions(event).some((a) => a.name === action && a.enabled)) {
      throw new Error(`Action ${action} is not available in event ${event?.event}`);
    }

    const {operations, text} = event.actions![action];
    const changes = this.applyOperations(operations);

    this.log(`Event ${event.event}: selected ${action}`, this.state);
    if (this.callbacks.displayActionText) {
      const html = text ? this.formatText(this.resolveText(text)) : '';
      this.callbacks.displayActionText(html, () => this.nextEvent(), changes);
    } else {
      this.nextEvent();
    }
  }

  /**
   * Evaluate specified condition
   */
  testCondition(condition: Condition): boolean {
    switch (condition._type) {
      case 'atomic_condition':
        return this.testAtomicCondition(condition);
      case 'propositional_condition':
        return this.testPropositionalCondition(condition);
      case 'negated_condition':
        return !this.testCondition(condition.condition);
      default:
        return assertNever(condition, 'Invalid condition type');
    }
  }

  /**
   * Test the specified condition, which can use the state,
   * and returns a boolean.
   */
  testAtomicCondition(condition: AtomicCondition): boolean {
    // Comparisons on mixed types are intentionally loose, as in plain JavaScript
    const lhs = this.resolveValue(condition.lhs) as number;
    const rhs = this.resolveValue(condition.rhs) as number;

    switch (condition.operator) {
      case '==':
        return lhs === rhs;
      case '>':
        return lhs > rhs;
      case '>=':
        return lhs >= rhs;
      case '<':
        return lhs < rhs;
      case '<=':
        return lhs <= rhs;
      case '!=':
        return lhs !== rhs;
      case 'IN':
        return this.contains(rhs, lhs);
      case 'NOT IN':
        return !this.contains(rhs, lhs);
      default:
        return assertNever(condition.operator, 'Invalid operator');
    }
  }

  /**
   * For arrays, test if needle is an item; for objects, test if needle is a key.
   */
  contains(haystack: unknown, needle: unknown): boolean {
    if (Array.isArray(haystack)) {
      return haystack.includes(needle);
    }
    if (haystack !== null && typeof haystack === 'object') {
      return String(needle) in haystack;
    }
    return false;
  }

  /**
   * Test the specified proposition (atomic conditions with logical connectors such as AND or OR)
   */
  testPropositionalCondition(condition: PropositionalCondition): boolean {
    switch (condition.boolean_operator) {
      case 'AND':
        return condition.conditions.every((c) => this.testCondition(c));
      case 'OR':
        return condition.conditions.some((c) => this.testCondition(c));
      default:
        return assertNever(condition.boolean_operator, 'Invalid boolean operator');
    }
  }

  /**
   * Apply an array of operations to update the Reader's state, and return what they changed:
   * the resources first, then notes and characters in their order
   */
  applyOperations(operations: Operation[]): Change[] {
    const before = structuredClone(this.state.resources);
    const changes = operations.flatMap((o) => this.applyOperation(o) ?? []);
    this.updateResourcesUI();
    const resourceChanges: Change[] = Object.keys(this.resources)
      .filter((r) => JSON.stringify(before[r]) !== JSON.stringify(this.state.resources[r]))
      .map((resource) => ({
        type: 'resource',
        resource,
        before: before[resource],
        after: this.state.resources[resource],
      }));
    return [...resourceChanges, ...changes];
  }

  /**
   * Apply a single operation to update the Reader's state; a note or a character returns its change
   */
  applyOperation(operation: Operation): Change | undefined {
    if (operation.condition && !this.testCondition(operation.condition)) {
      return;
    }
    if (!('lhs' in operation)) {
      return this.applyTextOperation(operation);
    }
    this.applyAssignment(operation);
  }

  applyTextOperation(operation: Exclude<Operation, Assignment>): Change | undefined {
    switch (operation._type) {
      case 'note':
        return {type: 'note', text: String(this.resolveValue(operation.text) ?? '')};
      case 'character': {
        const name = String(this.resolveValue(operation.name) ?? '');
        const after = String(this.resolveValue(operation.description) ?? '');
        // Saves from before characters existed have none
        this.state.characters ??= {};
        const characters = this.state.characters;
        const before = characters[name];
        characters[name] = after;
        // An unchanged description is not shown
        return before === after ? undefined : {type: 'character', name, before, after};
      }
      default:
        return assertNever(operation, 'Invalid operation type');
    }
  }

  applyAssignment(operation: Assignment): void {
    const lhs = this.resolveStatePath(operation.lhs, true);

    if (lhs.missingOnLastLevel && operation.operator !== '=' && operation.operator !== '||=') {
      throw new Error(`Can't apply compound operator on a missing value (${JSON.stringify(operation)})`);
    }

    // Arithmetic on mixed types is intentionally loose, as in plain JavaScript
    const parent = lhs.parent as Record<string, number>;
    const rhs = this.resolveValue(operation.rhs) as number;

    switch (operation.operator) {
      case '=':
        parent[lhs.key] = rhs;
        break;
      case '+=':
        parent[lhs.key] += rhs;
        break;
      case '-=':
        parent[lhs.key] -= rhs;
        break;
      case '*=':
        parent[lhs.key] *= rhs;
        break;
      case '/=':
        parent[lhs.key] /= rhs;
        break;
      case '%=':
        parent[lhs.key] %= rhs;
        break;
      case '||=':
        parent[lhs.key] = parent[lhs.key] || rhs;
        break;
      case 'APPEND TO':
      case 'REMOVE FROM': {
        const list = lhs.parent[lhs.key];
        if (!Array.isArray(list)) {
          throw new Error(`${operation.operator} requires a list, ${operation.lhs.data.join('.')} is not one`);
        }
        // A new list: the old one may be shared with the bundle (g.list = []) or another state
        const copy = [...list];
        if (operation.operator === 'APPEND TO') {
          copy.push(rhs);
        } else if (copy.includes(rhs)) {
          copy.splice(copy.indexOf(rhs), 1);
        }
        lhs.parent[lhs.key] = copy;
        break;
      }
      default:
        assertNever(operation.operator, 'Invalid operator');
    }

    if (lhs.parent === this.state.resources) {
      this.clampResource(lhs.key);
    }
  }

  /**
   * Keep a resource within its min and max
   */
  clampResource(key: string): void {
    const {min = -Infinity, max = Infinity} = this.resources[key] ?? {};
    const value = this.state.resources[key];
    if (typeof value === 'number') {
      this.state.resources[key] = Math.min(Math.max(value, min), max);
    }
  }

  /**
   * Return true if the specified value contains an access to the current state (and false for constant values)
   */
  isStateAccess(value: unknown): value is StateAccess {
    return value !== null && typeof value === 'object' && (value as StateAccess)._type === 'state';
  }

  /*
   * Resolve any value (potentially a dotted state access) to its primitive value.
   * 'ABC' => ABC
   * {_type: 'state', data:['global', 'something']} == this.state.global.something
   */
  resolveValue(value: Value): unknown {
    if (!this.isStateAccess(value)) {
      return value;
    }

    const r = this.resolveStatePath(value, false);
    // A missing value is null: writers never see undefined
    return r.parent[r.key] ?? null;
  }

  /**
   * Given a path within the state, find the associated value
   * By default, return {missing: true} for missing values
   * unless `throwOnMissing` is defined, in which case we'll throw when we're missing more than the last element in the state.
   * If the only missing element is the last one, we'll also return {missingOnLastLevel: true}
   * Finally, if the value does exist, we return {parent, key} to allow easy access of the specified state element (and also ease assignment through the parent property)
   */
  resolveStatePath(statePath: StateAccess, throwOnMissing = false): ResolvedPath {
    if (!this.isStateAccess(statePath)) {
      throw new Error(`Must be a state access! ${statePath}`);
    }

    const stateAccess = statePath.data;
    let currentIndex = 0;
    let value = this.state as unknown as Container;
    while (true) {
      const path = stateAccess[currentIndex];
      currentIndex++;

      const isContainer = value !== null && typeof value === 'object';
      if (!isContainer || !(path in value)) {
        if (throwOnMissing) {
          throw new Error(`Trying to access non-existing path in state: ${statePath.data.join('.')}`);
        }
        return {
          parent: isContainer ? value : {},
          key: path,
          missing: true,
          missingOnLastLevel: false,
        };
      }

      value = value[path] as Container;

      // Once we're parsing the last item, we need a special behavior to return missingOnLastLevel (and not throw)
      if (currentIndex === stateAccess.length - 1) {
        const exists = value !== null && typeof value === 'object' && stateAccess[currentIndex] in value;
        return {
          parent: value,
          key: stateAccess[currentIndex],
          missing: !exists,
          missingOnLastLevel: !exists,
        };
      }
    }
  }

  getEventSlug(event: StoryEvent): string {
    return `${event.storyline}/${event.event}`;
  }

  log(...args: unknown[]): void {
    if (this.verbose) {
      console.log(...args);
    }
  }
}
