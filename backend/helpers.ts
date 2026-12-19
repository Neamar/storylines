import frontMatterModule from 'front-matter';
import {CONDITION_OPERATORS, OPERATION_OPERATORS} from '../types.ts';
import type {StateAccess, Value} from '../types.ts';

export interface ParseContext {
  storyline?: string;
}

export interface ParsedCode {
  lhs: Value;
  operator: string;
  rhs: Value;
}

const YML_ALL_OPERATORS: readonly string[] = [...CONDITION_OPERATORS, ...OPERATION_OPERATORS];

const ARG_TYPE_NULL = 0;
const ARG_TYPE_BOOLEAN = 1;
const ARG_TYPE_NUMERAL = 2;
const ARG_TYPE_STRING = 3;
const ARG_TYPE_ARRAY = 4;
const ARG_TYPE_STATE_ACCESS = 5;

const ARG_NULL_VALS = ['NULL', 'null', 'Null', 'NONE', 'none', 'None'];
const ARG_VALS_FALSE = ['FALSE', 'false', 'False'];
const ARG_VALS_TRUE = ['TRUE', 'true', 'True'];
const ARG_BOOLEAN_VALS = ARG_VALS_TRUE.concat(ARG_VALS_FALSE);

// In the next 3 arrays, the first element is the name that will be used to replace all the others
const ARG_STATE_LEVEL_GLOBAL = ['global', 'g'];
const ARG_STATE_LEVEL_RESOURCES = ['resources', 'r'];
const ARG_STATE_LEVEL_STORYLINES = ['storylines', 's'];
const ARG_STATE_LEVEL_CURRENT_STORYLINE = ['sl']; // This is replaced in the handling code
const ARG_STATE_FIRST_LEVEL = ARG_STATE_LEVEL_GLOBAL.concat(ARG_STATE_LEVEL_RESOURCES).concat(ARG_STATE_LEVEL_STORYLINES).concat(ARG_STATE_LEVEL_CURRENT_STORYLINE);

const SLUG_REGEX = /^[a-z][a-z0-9_]*$/;

function strip(stripList: string[], string: string): string {
  let beginIndex = 0;
  let endIndex = string.length - 1;

  while (stripList.includes(string[beginIndex])) {
    beginIndex += 1;
  }
  if (beginIndex >= endIndex) {
    return '';
  }
  while (stripList.includes(string[endIndex])) {
    endIndex -= 1;
  }
  return string.substring(beginIndex, endIndex + 1);
}


export function isSlug(potentialSlug: unknown): boolean {
  return typeof potentialSlug === 'string' && SLUG_REGEX.test(potentialSlug);
}


function isStr(arg: string): boolean {
  return ((arg.startsWith("'") && arg.endsWith("'")) || (arg.startsWith('"') && arg.endsWith('"')));
}


function isArray(arg: string): boolean {
  return ((arg.startsWith('[') && arg.endsWith(']')));
}


function isStateAccess(arg: string): boolean {
  const keys = arg.trim().split('.');
  if (keys.length < 2) {
    return false;
  }
  for (let i = 1; i < keys.length; i += 1) {
    if (!isSlug(keys[i]) && isNaN(Number(keys[i]))) {
      return false;
    }
  }
  return true;
}


function findOperator(codeString: string): string {
  // For now, at least, we suppose there is at least one space before and after the operator
  // 'IN' is included in 'NOT IN' so we need to look for the longer match (if one contains the other)
  const candidates = YML_ALL_OPERATORS.filter(op => codeString.includes(' ' + op + ' ')).sort((op1, op2) => op1.length - op2.length);

  if (candidates.length === 0) {
    throw new Error('Could not find the operator. Please make sure to delimit it with spaces. Valid operators are: ' + YML_ALL_OPERATORS.join(', '));
  }
  else if (candidates.length === 1) {
    return candidates[0];
  }

  const candidate = candidates[candidates.length - 1];
  const candidateBegin = codeString.indexOf(' ' + candidate + ' ');
  const candidateEnd = candidateBegin + candidate.length - 1;
  const currentBegin = codeString.indexOf(' ' + candidates[0] + ' ');
  const currentStart = currentBegin + candidates[0].length - 1;

  if (!((candidateBegin <= currentBegin) && (candidateEnd >= currentStart))) {
    throw new Error('Too many operator candidates: ' + candidates);
  }

  // All other candidates were contained in this one, this is the one we want
  return candidate;
}


export function getArgType(arg: string): number | null {
  if (ARG_NULL_VALS.includes(arg)) {
    return ARG_TYPE_NULL;
  }
  if (ARG_BOOLEAN_VALS.includes(arg)) {
    return ARG_TYPE_BOOLEAN;
  }
  if (!isNaN(Number(arg) - parseFloat(arg))) {
    return ARG_TYPE_NUMERAL;
  }
  if (isStr(arg)) {
    return ARG_TYPE_STRING;
  }
  if (isArray(arg)) {
    return ARG_TYPE_ARRAY;
  }
  if (isStateAccess(arg)) {
    return ARG_TYPE_STATE_ACCESS;
  }
  return null;
}


export function getBooleanArg(arg: string): boolean {
  if (ARG_VALS_TRUE.includes(arg)) {
    return true;
  }
  else if (ARG_VALS_FALSE.includes(arg)) {
    return false;
  }
  throw new Error(`Invalid boolean expression: '${arg}'`);
}


function isValidStr(arg: string): boolean {
  const strDelimiter = arg.charAt(0);
  return !strip([strDelimiter], arg).includes(strDelimiter);
}


function getStrArg(arg: string): string {
  if (!isValidStr(arg)) {
    throw new Error(`${arg} is an invalid string expression`);
  }
  return strip(['\'', '"'], arg);
}


function getArrayArg(arg: string, context: ParseContext): Value[] {
  arg = strip(['[', ']'], arg.trim()).trim();
  if (arg === '') {
    // This has to be here, because ''.split(',') returns '['']', not '[]'...
    return [];
  }
  return arg.split(',').map(x => getArg(x.trim(), context));
}


function getStateAccess(arg: string, context: ParseContext): StateAccess {
  const keys = arg.trim().split('.');

  if (ARG_STATE_LEVEL_GLOBAL.includes(keys[0])) {
    keys[0] = ARG_STATE_LEVEL_GLOBAL[0];
  }
  else if (ARG_STATE_LEVEL_RESOURCES.includes(keys[0])) {
    keys[0] = ARG_STATE_LEVEL_RESOURCES[0];
  }
  else if (ARG_STATE_LEVEL_STORYLINES.includes(keys[0])) {
    keys[0] = ARG_STATE_LEVEL_STORYLINES[0];
  }
  else if (ARG_STATE_LEVEL_CURRENT_STORYLINE.includes(keys[0])) {
    if (!context.storyline) {
      throw new Error('sl shorthand used outside of a storyline');
    }
    keys[0] = 'storylines';
    keys.splice(1, 0, context.storyline);
  }
  else {
    throw new Error(`First-Level must be one of ${ARG_STATE_FIRST_LEVEL}, not ${keys[0]}`);
  }
  return {'_type': 'state', 'data': keys};
}


function getArg(arg: string, context: ParseContext): Value {
  switch (getArgType(arg)) {
    case ARG_TYPE_NULL:
      return null;
    case ARG_TYPE_BOOLEAN:
      return getBooleanArg(arg);
    case ARG_TYPE_NUMERAL:
      return parseFloat(arg);
    case ARG_TYPE_STRING:
      return getStrArg(arg);
    case ARG_TYPE_ARRAY:
      return getArrayArg(arg, context);
    case ARG_TYPE_STATE_ACCESS:
      return getStateAccess(arg, context);
    default:
      throw new Error(`Invalid expression '${arg}'`);
  }
}


export function parseYmlCode(codeString: string, context: ParseContext = {}): ParsedCode {
  // For now, at least, we suppose there is at least one whitespace before and after the operators
  const operator = findOperator(codeString);
  const [lhs, rhs] = codeString.split(operator).map(x => x.trim());
  if (lhs === '') {
    throw new Error('Missing left-hand side');
  }
  if (rhs === '') {
    throw new Error('Missing right-hand side');
  }

  return {
    lhs: getArg(lhs, context),
    operator: operator,
    rhs: getArg(rhs, context),
  };
}


/**
 * Validate that a key exists and is of the right type
 * @param object the object containing the key/value
 * @param keyName the name of the object's key to validate
 * @param keyType the type expected for the key, null if no expectations
 * @param msgNotFound error message if the key does not exist; null to accept a missing key
 * @throws on key does not exist or the type is wrong
 */
export function validateKeyType(object: Record<string, unknown>, keyName: string, keyType: string | string[] | null, msgNotFound?: string | null): void {
  let objectKeyType: string = typeof object[keyName];
  if (objectKeyType === 'undefined') {
    if (msgNotFound === null) {
      // User has instructed not to warn when not found
      return;
    }
    throw new Error(msgNotFound || `'${keyName}' doesn't exist`);
  }

  if (isSlug(object[keyName])) {
    objectKeyType = 'slug';
  }
  else if (Array.isArray(object[keyName])) {
    objectKeyType = 'array';
  }

  if ((keyType !== null) && !((objectKeyType === keyType) || (Array.isArray(keyType) && keyType.includes(objectKeyType)))) {
    throw new Error(`${keyName} should be of type '${keyType}', not '${objectKeyType}'`);
  }
}

// front-matter's types declare an ES default export, but the package is CommonJS
export const frontMatter = frontMatterModule as unknown as typeof frontMatterModule.default;
