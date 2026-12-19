import {OPERATION_OPERATORS} from '../types.ts';
import type {Operation, OperationOperator} from '../types.ts';
import * as helpers from './helpers.ts';
import type {ParseContext} from './helpers.ts';

export function parseOperation(stringOperation: string, context: ParseContext = {}): Operation {
  const operation = helpers.parseYmlCode(stringOperation, context);

  if (!(OPERATION_OPERATORS as readonly string[]).includes(operation.operator)) {
    throw new Error('Invalid operator: ' + operation.operator);
  }

  const lhs = operation.lhs;
  if (lhs === null || typeof lhs !== 'object' || Array.isArray(lhs) || lhs._type !== 'state') {
    throw new Error('Left-hand side in operations must be a state access.');
  }

  return {lhs, operator: operation.operator as OperationOperator, rhs: operation.rhs};
}
