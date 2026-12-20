import fs from 'node:fs';
import {marked} from 'marked';
import {TEMPLATE_REGEX} from '../frontend/storylines.ts';
import type {Action, Operation, StoryConfig, StoryEvent, Trigger} from '../types.ts';
import type {ParseContext} from './expressions.ts';
import {parseCondition, parseOperation, parseStateAccess} from './expressions.ts';
import * as helpers from './helpers.ts';

const TRIGGER_TYPES = ['hard', 'soft'] as const;

// Event as read from the YAML front matter, before validation and parsing
type RawEvent = Record<string, unknown>;
type RawObject = Record<string, unknown>;

/**
 * Retrieve the YML for a given event from disk
 * @return raw file content
 */
export function readEvent(storyPath: string, storylineSlug: string, eventSlug: string): string {
  return fs.readFileSync(`${storyPath}/${storylineSlug}/${eventSlug}.md`).toString();
}

/**
 * Markdown to HTML, with some automatic improvements on text
 */
function formatText(markdown: string, locale: string): string {
  let text = marked.parse(markdown, {async: false}).trim();
  // Do some automatic improvements on text
  text = text.replace(/---/g, '&mdash;');
  text = text.replace(/--/g, '&ndash;');
  text = text.replace(/\.\.\./g, '&hellip;');

  if (locale === 'fr_FR') {
    text = text.replace(/ !/g, '&nbsp;!');
    text = text.replace(/ \?/g, '&nbsp;?');
    text = text.replace(/ :/g, '&nbsp;:');
    text = text.replace(/ ;/g, '&nbsp;;');
    text = text.replace(/ »/g, '&nbsp;»');
    text = text.replace(/« /g, '«&nbsp;');
  }
  return text;
}

/**
 * Build event from YML file
 * @param eventContent raw file content
 * @return event object, not validated yet
 */
export function buildEvent(
  eventContent: string,
  storylineSlug: string,
  eventSlug: string,
  storyConfig: Pick<StoryConfig, 'locale'>,
): RawEvent {
  if (!helpers.frontMatter.test(eventContent)) {
    throw new Error('Event must be a valid FrontMatter file.');
  }

  const fm = helpers.frontMatter<RawEvent>(eventContent);
  const event = fm.attributes || {};
  // An action's text gets the same treatment as the description
  for (const action of Object.values((event.actions || {}) as Record<string, RawObject | null>)) {
    if (typeof action?.text === 'string') {
      action.text = formatText(action.text, storyConfig.locale);
    }
  }
  event.description = formatText(fm.body, storyConfig.locale);
  event.event = eventSlug;
  event.storyline = storylineSlug;
  event.repeatable = event.repeatable || false;
  event.on_display = event.on_display || [];
  return event;
}

function validateTrigger(trigger: RawObject): void {
  helpers.validateKeyType(trigger, 'condition', 'string', 'Triggers must include condition');
  helpers.validateKeyType(trigger, 'weight', 'number', null);
}

function validateTriggers(triggersObject: RawObject | undefined): void {
  Object.keys(triggersObject || {}).forEach((key) => {
    if (!(TRIGGER_TYPES as readonly string[]).includes(key)) {
      throw new Error(`Triggers cannot be '${key}'. Possible types are: ${TRIGGER_TYPES.join(', ')}`);
    }
    validateTrigger(triggersObject![key] as RawObject);
  });
}

function validateActions(actionsObject: RawObject): void {
  Object.keys(actionsObject).forEach((key) => {
    const action = actionsObject[key] as RawObject | null;
    // An empty action is valid: it has no effect, and lets the engine pick the next event
    if (action === null) {
      return;
    }
    helpers.validateKeyType({action}, 'action', 'object', null);
    helpers.validateKeyType(action, 'operations', 'array', null);
    helpers.validateKeyType(action, 'condition', 'string', null);
    helpers.validateKeyType(action, 'text', 'string', null);
  });
}

/**
 * Ensure content is correct
 * @throws on invalid event
 */
export function validateEvent(eventObject: RawEvent): RawEvent {
  helpers.validateKeyType(eventObject, 'storyline', 'slug', 'Missing storyline slug.');
  helpers.validateKeyType(eventObject, 'event', 'slug', 'Missing event slug.');
  helpers.validateKeyType(eventObject, 'description', 'string', 'Missing event description');
  helpers.validateKeyType(eventObject, 'repeatable', 'boolean', null);

  helpers.validateKeyType(
    eventObject,
    'triggers',
    'object',
    'Missing triggers: an event needs a hard or soft trigger to ever be displayed',
  );
  validateTriggers(eventObject.triggers as RawObject);
  if (Object.keys(eventObject.triggers as RawObject).length === 0) {
    throw new Error('Missing triggers: an event needs a hard or soft trigger to ever be displayed');
  }

  helpers.validateKeyType(eventObject, 'actions', 'object', null);
  if (eventObject.actions) {
    validateActions(eventObject.actions as RawObject);
  }

  helpers.validateKeyType(eventObject, 'on_display', 'array', null);
  return eventObject;
}

function parseTrigger(triggerObject: RawObject, context: ParseContext): Trigger {
  validateTrigger(triggerObject);
  return {
    ...triggerObject,
    condition: parseCondition(triggerObject.condition, context),
    weight: (triggerObject.weight as number) || 1,
  };
}

function parseOperations(operations: unknown, context: ParseContext): Operation[] {
  return ((operations || []) as unknown[]).map((o) => parseOperation(o, context));
}

function parseTemplates(description: string, context: ParseContext): string {
  return description.replace(TEMPLATE_REGEX, (template, path: string) => {
    try {
      return `{{${parseStateAccess(path, context).data.join('.')}}}`;
    } catch (e) {
      throw new Error(`Invalid template '${template}': ${(e as Error).message}`, {cause: e});
    }
  });
}

function parseAction(actionObject: RawObject | null, context: ParseContext): Action {
  // actionObject can be null: action has no effect, but this will let the engine choose a new event with a soft condition
  const action: Action = {...actionObject, operations: parseOperations(actionObject?.operations, context)};
  if (actionObject?.condition) {
    action.condition = parseCondition(actionObject.condition, context);
  }
  if (actionObject?.text) {
    action.text = parseTemplates(actionObject.text as string, context);
  }
  return action;
}

/**
 * Parse content (condition and operations)
 * @throws on invalid event
 */
export function parseEvent(eventObject: RawEvent): StoryEvent {
  const context: ParseContext = {storyline: eventObject.storyline as string};

  const rawTriggers = eventObject.triggers as RawObject | undefined;
  validateTriggers(rawTriggers);
  const triggers: StoryEvent['triggers'] = {};
  TRIGGER_TYPES.forEach((type) => {
    if (rawTriggers?.[type]) {
      triggers[type] = parseTrigger(rawTriggers[type] as RawObject, context);
    }
  });

  const event = {
    ...eventObject,
    description: parseTemplates(eventObject.description as string, context),
    on_display: parseOperations(eventObject.on_display, context),
  } as unknown as StoryEvent;
  if (rawTriggers) {
    event.triggers = triggers;
  }
  if (eventObject.actions) {
    const rawActions = eventObject.actions as Record<string, RawObject | null>;
    event.actions = Object.fromEntries(
      Object.keys(rawActions).map((name) => [name, parseAction(rawActions[name], context)]),
    );
  }
  return event;
}

/**
 * Retrieve the event for a given story in a given storyline
 * @return a complete event
 */
export function getEvent(
  storyPath: string,
  storylineSlug: string,
  eventSlug: string,
  storyConfig: Pick<StoryConfig, 'locale'>,
): StoryEvent {
  try {
    const eventContent = readEvent(storyPath, storylineSlug, eventSlug);
    return parseEvent(validateEvent(buildEvent(eventContent, storylineSlug, eventSlug, storyConfig)));
  } catch (e) {
    (e as Error).message = `${storylineSlug}/${eventSlug}: ${(e as Error).message}`;
    throw e;
  }
}
