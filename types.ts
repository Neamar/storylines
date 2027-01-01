// Shape of a compiled story bundle: produced by backend/, consumed by frontend/.

export const CONDITION_OPERATORS = ['==', '!=', '>', '<', '>=', '<=', 'IN', 'NOT IN'] as const;
export type ConditionOperator = (typeof CONDITION_OPERATORS)[number];

export const OPERATION_OPERATORS = ['=', '+=', '-=', '*=', '/=', '%=', '||=', 'APPEND TO', 'REMOVE FROM'] as const;
export type OperationOperator = (typeof OPERATION_OPERATORS)[number];

export interface StateAccess {
  _type: 'state';
  data: string[];
}

export type Value = null | boolean | number | string | Value[] | StateAccess;

export interface AtomicCondition {
  _type: 'atomic_condition';
  lhs: Value;
  operator: ConditionOperator;
  rhs: Value;
}

export interface PropositionalCondition {
  _type: 'propositional_condition';
  boolean_operator: 'AND' | 'OR';
  conditions: Condition[];
}

export interface NegatedCondition {
  _type: 'negated_condition';
  condition: Condition;
}

export type Condition = AtomicCondition | PropositionalCondition | NegatedCondition;

export interface Assignment {
  lhs: StateAccess;
  operator: OperationOperator;
  rhs: Value;
}

// NOTE "text": a line shown with the changes, to emphasize a decision
export interface NoteOperation {
  _type: 'note';
  text: Value;
}

// CHARACTER "name" "description": add or update a character in the reader's character index
export interface CharacterOperation {
  _type: 'character';
  name: Value;
  description: Value;
}

// `operation IF condition`: applied only when the condition holds at that moment
export type Operation = (Assignment | NoteOperation | CharacterOperation) & {condition?: Condition};

export interface Trigger {
  condition?: Condition;
  weight: number;
}

export interface Action {
  // Shown only when met
  condition?: Condition;
  // Shown greyed out unless met
  enabled?: Condition;
  operations: Operation[];
  // Shown once the action is picked, before the next event
  text?: TextPart[];
}

// Event text: Markdown pieces, values from the state, and conditional blocks, resolved when the event is displayed
export type TextPart = string | StateAccess | ConditionalText;

export interface ConditionalText {
  _type: 'if';
  branches: {condition: Condition; parts: TextPart[]}[];
  else?: TextPart[];
}

export interface StoryEvent {
  storyline: string;
  event: string;
  description: TextPart[];
  repeatable: boolean;
  on_display: Operation[];
  trigger: Trigger;
  actions?: Record<string, Action>;
}

export interface Resource {
  description: string;
  format: string;
  display_name: string;
  default: unknown;
  // Inclusive bounds the engine keeps the value within; unbounded when absent
  min?: number;
  max?: number;
}

export interface State {
  global: Record<string, unknown>;
  resources: Record<string, unknown>;
  storylines: Record<string, Record<string, unknown>>;
  viewed_events?: Record<string, boolean>;
  // Character name to description, in order of first meeting
  characters?: Record<string, string>;
}

export interface StoryConfig {
  version: number;
  story_title: string;
  locale: string;
  story_description: string;
  resources: Record<string, Resource>;
}

export interface StoryBundle extends StoryConfig {
  events: StoryEvent[];
  default_state: State;
  _source: string;
}
