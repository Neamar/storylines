import {CONDITION_OPERATORS} from '../types.ts';
import type {Condition, ConditionOperator} from '../types.ts';
import * as helpers from './helpers.ts';
import type {ParseContext} from './helpers.ts';

const BOOLEAN_OPERATORS = ['AND', 'OR'] as const;

export function parseCondition(input: unknown, context: ParseContext = {}): Condition {
  if (typeof input === 'string') {
    const condition = helpers.parseYmlCode(input, context);
    if (!(CONDITION_OPERATORS as readonly string[]).includes(condition.operator)) {
      throw new Error('Invalid operator: ' + condition.operator);
    }
    return {_type: 'atomic_condition', lhs: condition.lhs, operator: condition.operator as ConditionOperator, rhs: condition.rhs};
  }
  else if (typeof input !== 'object' || input === null) {
    throw new Error('Conditions must be either a string or an object.');
  }

  const keys = Object.keys(input);
  const op = keys[0] as typeof BOOLEAN_OPERATORS[number];
  if (!(keys.length === 1 && BOOLEAN_OPERATORS.includes(op))) {
    throw new Error('Condition objects must be one and only one of ' + BOOLEAN_OPERATORS.join(', ') + ' not ' + keys[0]);
  }
  const children = (input as Record<string, unknown[]>)[op];
  return {_type: 'propositional_condition', boolean_operator: op, conditions: children.map(x => parseCondition(x, context))};
}
