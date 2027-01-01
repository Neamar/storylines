// Parser for conditions and operations written in events, e.g.
//   condition: sl.has_church AND (r.gold > 100 OR NOT "Olrik" IN g.officers)
//   operations: - r.gold -= 10 IF sl.has_church

import type {
  AtomicCondition,
  Condition,
  ConditionOperator,
  Operation,
  OperationOperator,
  StateAccess,
  Value,
} from '../types.ts';
import {CONDITION_OPERATORS, OPERATION_OPERATORS} from '../types.ts';

export interface ParseContext {
  storyline?: string;
}

type Token =
  | {type: 'value'; value: Value}
  | {type: 'op'; value: string}
  | {type: 'keyword'; value: string}
  | {type: 'punct'; value: string};

const FIRST_LEVELS: Record<string, string> = {
  global: 'global',
  g: 'global',
  resources: 'resources',
  r: 'resources',
  storylines: 'storylines',
  s: 'storylines',
};
const KEYWORDS = ['AND', 'OR', 'NOT', 'IN', 'APPEND', 'TO', 'REMOVE', 'FROM', 'NOTE', 'CHARACTER', 'IF'];
const TRUE_WORDS = ['true', 'True', 'TRUE'];
const FALSE_WORDS = ['false', 'False', 'FALSE'];
const NULL_WORDS = ['null', 'Null', 'NULL', 'none', 'None', 'NONE'];
const SEGMENT_REGEX = /^([a-z][a-z0-9_]*|[0-9]+)$/;

const TOKEN_REGEX = new RegExp(
  [
    /(?<space>\s+)/,
    /(?<string>'[^']*'|"[^"]*")/,
    /(?<number>-?\d+(?:\.\d+)?)(?![\w.])/,
    /(?<op>\|\|=|==|!=|>=|<=|\+=|-=|\*=|\/=|%=|=|>|<)/,
    /(?<punct>[()[\],])/,
    /(?<word>[A-Za-z_][\w.]*)/,
  ]
    .map((r) => r.source)
    .join('|'),
  'y',
);

export function parseStateAccess(word: string, context: ParseContext): StateAccess {
  const segments = word.split('.');
  const first = segments.shift()!;
  if (segments.length === 0 || !segments.every((s) => SEGMENT_REGEX.test(s))) {
    throw new Error(`'${word}' is not a valid state access (expected something like g.my_variable)`);
  }
  if (first === 'sl') {
    if (!context.storyline) {
      throw new Error('sl shorthand used outside of a storyline');
    }
    return {_type: 'state', data: ['storylines', context.storyline, ...segments]};
  }
  if (!(first in FIRST_LEVELS)) {
    throw new Error(`'${word}' must start with one of ${[...Object.keys(FIRST_LEVELS), 'sl'].join(', ')}`);
  }
  return {_type: 'state', data: [FIRST_LEVELS[first], ...segments]};
}

function tokenize(input: string, context: ParseContext): Token[] {
  const tokens: Token[] = [];
  TOKEN_REGEX.lastIndex = 0;
  while (TOKEN_REGEX.lastIndex < input.length) {
    const position = TOKEN_REGEX.lastIndex;
    const match = TOKEN_REGEX.exec(input);
    if (!match) {
      throw new Error(`Unexpected '${input.slice(position, position + 10)}'`);
    }
    const g = match.groups!;
    if (g.string !== undefined) {
      tokens.push({type: 'value', value: g.string.slice(1, -1)});
    } else if (g.number !== undefined) {
      tokens.push({type: 'value', value: parseFloat(g.number)});
    } else if (g.op !== undefined) {
      tokens.push({type: 'op', value: g.op});
    } else if (g.punct !== undefined) {
      tokens.push({type: 'punct', value: g.punct});
    } else if (g.word !== undefined) {
      const word = g.word;
      if (KEYWORDS.includes(word)) {
        tokens.push({type: 'keyword', value: word});
      } else if (TRUE_WORDS.includes(word) || FALSE_WORDS.includes(word)) {
        tokens.push({type: 'value', value: TRUE_WORDS.includes(word)});
      } else if (NULL_WORDS.includes(word)) {
        tokens.push({type: 'value', value: null});
      } else {
        tokens.push({type: 'value', value: parseStateAccess(word, context)});
      }
    }
  }
  return tokens;
}

function describe(token: Token | undefined): string {
  if (!token) {
    return 'end of expression';
  }
  return token.type === 'value' ? JSON.stringify(token.value) : `'${token.value}'`;
}

class Parser {
  tokens: Token[];
  position = 0;

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  peek(offset = 0): Token | undefined {
    return this.tokens[this.position + offset];
  }

  isAt(type: Token['type'], value: string, offset = 0): boolean {
    const token = this.peek(offset);
    return token !== undefined && token.type === type && token.value === value;
  }

  expect(type: Token['type'], value: string): void {
    if (!this.isAt(type, value)) {
      throw new Error(`Expected '${value}', found ${describe(this.peek())}`);
    }
    this.position++;
  }

  end(): void {
    if (this.peek()) {
      throw new Error(`Unexpected ${describe(this.peek())}`);
    }
  }

  // value := literal | state access | '[' (value (',' value)*)? ']'
  value(): Value {
    if (this.isAt('punct', '[')) {
      this.position++;
      const items: Value[] = [];
      while (!this.isAt('punct', ']')) {
        if (items.length > 0) {
          this.expect('punct', ',');
        }
        items.push(this.value());
      }
      this.position++;
      return items;
    }
    const token = this.peek();
    if (token?.type !== 'value') {
      throw new Error(`Expected a value, found ${describe(token)}`);
    }
    this.position++;
    return token.value;
  }

  // or := and ('OR' and)*
  or(): Condition {
    return this.chain('OR', () => this.and());
  }

  // and := not ('AND' not)*
  and(): Condition {
    return this.chain('AND', () => this.not());
  }

  chain(operator: 'AND' | 'OR', next: () => Condition): Condition {
    const conditions = [next()];
    while (this.isAt('keyword', operator)) {
      this.position++;
      conditions.push(next());
    }
    return conditions.length === 1
      ? conditions[0]
      : {_type: 'propositional_condition', boolean_operator: operator, conditions};
  }

  // not := 'NOT' not | '(' or ')' | comparison
  not(): Condition {
    if (this.isAt('keyword', 'NOT')) {
      this.position++;
      return {_type: 'negated_condition', condition: this.not()};
    }
    if (this.isAt('punct', '(')) {
      this.position++;
      const condition = this.or();
      this.expect('punct', ')');
      return condition;
    }
    return this.comparison();
  }

  // comparison := value (operator value)?    a lone state access means "== true"
  comparison(): AtomicCondition {
    const lhs = this.value();
    let operator: string | undefined;
    if (this.isAt('keyword', 'IN')) {
      operator = 'IN';
      this.position++;
    } else if (this.isAt('keyword', 'NOT') && this.isAt('keyword', 'IN', 1)) {
      operator = 'NOT IN';
      this.position += 2;
    } else if (this.peek()?.type === 'op') {
      operator = this.peek()!.value as string;
      this.position++;
    }

    if (operator === undefined) {
      if (lhs === null || typeof lhs !== 'object' || Array.isArray(lhs)) {
        throw new Error(`Expected a comparison after ${JSON.stringify(lhs)}`);
      }
      return {_type: 'atomic_condition', lhs, operator: '==', rhs: true};
    }
    if (operator === '=') {
      throw new Error("Use '==' to compare ('=' assigns a value, in operations)");
    }
    if (!(CONDITION_OPERATORS as readonly string[]).includes(operator)) {
      throw new Error(
        `'${operator}' can't be used in a condition. Valid operators are: ${CONDITION_OPERATORS.join(', ')}`,
      );
    }
    return {_type: 'atomic_condition', lhs, operator: operator as ConditionOperator, rhs: this.value()};
  }

  // conditional := operation ('IF' or)?
  conditional(): Operation {
    const operation = this.operation();
    if (this.isAt('keyword', 'IF')) {
      this.position++;
      operation.condition = this.or();
    }
    return operation;
  }

  // operation := 'NOTE' value | 'CHARACTER' value value | 'APPEND' value 'TO' value | 'REMOVE' value 'FROM' value | value operator value
  operation(): Operation {
    if (this.isAt('keyword', 'NOTE')) {
      this.position++;
      return {_type: 'note', text: this.value()};
    }
    if (this.isAt('keyword', 'CHARACTER')) {
      this.position++;
      return {_type: 'character', name: this.value(), description: this.value()};
    }
    for (const [verb, preposition] of [
      ['APPEND', 'TO'],
      ['REMOVE', 'FROM'],
    ] as const) {
      if (this.isAt('keyword', verb)) {
        this.position++;
        const rhs = this.value();
        this.expect('keyword', preposition);
        return this.assignment(this.value(), `${verb} ${preposition}`, rhs);
      }
    }

    const lhs = this.value();
    if (this.isAt('keyword', 'APPEND') || this.isAt('keyword', 'REMOVE')) {
      throw new Error('Write APPEND "item" TO g.list, or REMOVE "item" FROM g.list');
    }
    if (this.peek()?.type !== 'op') {
      throw new Error(`Expected an operator, found ${describe(this.peek())}`);
    }
    const operator = this.peek()!.value as string;
    this.position++;

    if (operator === '==') {
      throw new Error("Use '=' to assign a value ('==' compares, in conditions)");
    }
    if (!(OPERATION_OPERATORS as readonly string[]).includes(operator)) {
      throw new Error(
        `'${operator}' can't be used in an operation. Valid operators are: ${OPERATION_OPERATORS.join(', ')}`,
      );
    }
    return this.assignment(lhs, operator, this.value());
  }

  assignment(lhs: Value, operator: string, rhs: Value): Operation {
    if (lhs === null || typeof lhs !== 'object' || Array.isArray(lhs)) {
      throw new Error(
        `The target of an operation must be a state access (like g.my_variable), not ${JSON.stringify(lhs)}`,
      );
    }
    return {lhs, operator: operator as OperationOperator, rhs};
  }
}

function withExpression<T>(kind: string, input: unknown, parse: (parser: Parser) => T, context: ParseContext): T {
  if (typeof input !== 'string') {
    throw new Error(`${kind} must be a string, not ${JSON.stringify(input)}`);
  }
  try {
    const parser = new Parser(tokenize(input, context));
    const result = parse(parser);
    parser.end();
    return result;
  } catch (e) {
    throw new Error(`Invalid ${kind.toLowerCase()} '${input}': ${(e as Error).message}`, {cause: e});
  }
}

export function parseCondition(input: unknown, context: ParseContext = {}): Condition {
  return withExpression('Condition', input, (p) => p.or(), context);
}

export function parseOperation(input: unknown, context: ParseContext = {}): Operation {
  return withExpression('Operation', input, (p) => p.conditional(), context);
}
