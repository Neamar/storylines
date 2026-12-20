import {marked} from 'marked';
import type {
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

export interface Callbacks {
  displayEvent: (description: string, actions: string[], respondToEvent: RespondToEvent) => void;
  displayResources: (resources: Record<string, Resource>, values: Record<string, unknown>) => void;
  // Show the text of the picked action, then call next() to move on. Without it, the text is skipped.
  displayActionText?: (text: string, next: () => void) => void;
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
   * Return all events currently matching the Reader's state
   * on triggerType ('soft' or 'hard') only.
   */
  listAvailableEvents(triggerType: 'hard' | 'soft'): StoryEvent[] {
    return this.events.filter((e) => {
      const trigger = e.triggers?.[triggerType];
      // Discard if event doesn't have any triggers of this type
      if (!trigger) {
        return false;
      }

      // Discard if event has repeatable=false and is already in viewed_events
      if (!e.repeatable && this.state.viewed_events?.[this.getEventSlug(e)]) {
        return false;
      }

      // Triggers without conditions are always followed
      if (!trigger.condition) {
        return true;
      }

      return this.testCondition(trigger.condition);
    });
  }

  listAvailableHardEvents(): StoryEvent[] {
    return this.listAvailableEvents('hard');
  }

  listAvailableSoftEvents(): StoryEvent[] {
    return this.listAvailableEvents('soft');
  }

  /**
   * Highest weight wins; on ties, the first event in alphabetical storyline/event order
   */
  pickEvent(events: StoryEvent[], type: 'hard' | 'soft'): StoryEvent {
    return events.reduce((best, e) => (e.triggers[type]!.weight > best.triggers[type]!.weight ? e : best));
  }

  /**
   * Displays the next event.
   * If there is at least one hard trigger matching, use it.
   * Otherwise pick the best soft event.
   * If still empty, set a value on the state informing no events are currently available.
   */
  nextEvent(): void {
    if (this.currentEvent && !this.currentEvent.repeatable) {
      // Event isn't repeatable, store it to make sure we don't pick it again.
      this.state.viewed_events![this.getEventSlug(this.currentEvent)] = true;
    }

    const hardEvents = this.listAvailableHardEvents();
    this.log('Matching hard events: ', hardEvents);
    if (hardEvents.length > 0) {
      this.moveToEvent(this.pickEvent(hardEvents, 'hard'));
      return;
    }

    const softEvents = this.listAvailableSoftEvents();
    this.log('Matching soft events: ', softEvents);
    if (softEvents.length > 0) {
      this.moveToEvent(this.pickEvent(softEvents, 'soft'));
      return;
    }

    if (!this.state.global.no_events_available) {
      this.state.global.no_events_available = true;
      this.nextEvent();
      return;
    }

    throw new Error('No more events available, no listeners on no_events_available.');
  }

  /**
   * Switch the display to the specified event
   */
  moveToEvent(event: StoryEvent): void {
    this.currentEvent = event;

    this.applyOperations(event.on_display);

    const actions = Object.keys(event.actions || {}).filter((a) => {
      const actionData = event.actions![a];
      if (!actionData.condition) {
        return true;
      }

      return this.testCondition(actionData.condition);
    });

    this.callbacks.displayEvent(
      this.formatText(this.resolveText(event.description)),
      actions,
      this.respondToEvent.bind(this),
    );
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
          return String(this.resolveValue(part) ?? '');
        }
        const branch = part.branches.find((b) => this.testCondition(b.condition));
        return this.resolveText(branch ? branch.parts : part.else || []);
      })
      .join('');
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
    if (!event?.actions || !(action in event.actions)) {
      throw new Error(`Action ${action} is not available in event ${event?.event}`);
    }

    const {operations, text} = event.actions[action];
    this.applyOperations(operations);

    this.log(`Event ${event.event}: selected ${action}`, this.state);
    if (text && this.callbacks.displayActionText) {
      this.callbacks.displayActionText(this.formatText(this.resolveText(text)), () => this.nextEvent());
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
   * Apply an array of operations to update the Reader's state
   */
  applyOperations(operations: Operation[]): void {
    for (const o of operations) {
      this.applyOperation(o);
    }
    this.updateResourcesUI();
  }

  /**
   * Apply a single operation to update the Reader's state
   */
  applyOperation(operation: Operation): void {
    const lhs = this.resolveStatePath(operation.lhs, true);

    if (lhs.missingOnLastLevel && operation.operator !== '=' && operation.operator !== '||=') {
      throw new Error(`Can't apply compound operator on undefined (${JSON.stringify(operation)})`);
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
        if (operation.operator === 'APPEND TO') {
          list.push(rhs);
        } else if (list.includes(rhs)) {
          list.splice(list.indexOf(rhs), 1);
        }
        break;
      }
      default:
        assertNever(operation.operator, 'Invalid operator');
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
    return r.parent[r.key];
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
