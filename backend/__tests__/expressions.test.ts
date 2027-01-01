import {describe, expect, it} from 'vitest';
import {parseCondition, parseOperation} from '../expressions.ts';

const ctx = {storyline: 'a_storyline'};

function atomic(lhs: unknown, operator: string, rhs: unknown) {
  return {_type: 'atomic_condition', lhs, operator, rhs};
}

function state(...data: string[]) {
  return {_type: 'state', data};
}

describe('parseCondition()', () => {
  describe('values', () => {
    it('should parse strings, with either quote, containing spaces, operators or the other quote', () => {
      expect(parseCondition('g.a == "to be or not to be"')).toEqual(
        atomic(state('global', 'a'), '==', 'to be or not to be'),
      );
      expect(parseCondition("g.a == 'single'")).toEqual(atomic(state('global', 'a'), '==', 'single'));
      expect(parseCondition('g.a == "+= == AND (OR"')).toEqual(atomic(state('global', 'a'), '==', '+= == AND (OR'));
      expect(parseCondition('g.a == "it\'s"')).toEqual(atomic(state('global', 'a'), '==', "it's"));
    });

    it('should not treat strings looking like state access as state access', () => {
      expect(parseCondition('g.a == "sl.something"')).toEqual(atomic(state('global', 'a'), '==', 'sl.something'));
    });

    it('should parse numbers, including negative and floats', () => {
      expect(parseCondition('r.gold > -3.5')).toEqual(atomic(state('resources', 'gold'), '>', -3.5));
      expect(parseCondition('r.gold >= 100')).toEqual(atomic(state('resources', 'gold'), '>=', 100));
    });

    it('should parse booleans and null', () => {
      expect(parseCondition('g.a == True')).toEqual(atomic(state('global', 'a'), '==', true));
      expect(parseCondition('g.a != false')).toEqual(atomic(state('global', 'a'), '!=', false));
      expect(parseCondition('g.a == null')).toEqual(atomic(state('global', 'a'), '==', null));
    });

    it('should parse arrays, including strings with commas', () => {
      expect(parseCondition('g.a == []')).toEqual(atomic(state('global', 'a'), '==', []));
      expect(parseCondition('g.a IN ["a, b", 2, g.b]')).toEqual(
        atomic(state('global', 'a'), 'IN', ['a, b', 2, state('global', 'b')]),
      );
    });

    it('should expand shorthands on the first level only', () => {
      expect(parseCondition('s.g.x == r.y')).toEqual(
        atomic(state('storylines', 'g', 'x'), '==', state('resources', 'y')),
      );
      expect(parseCondition('sl.x == 1', ctx)).toEqual(atomic(state('storylines', 'a_storyline', 'x'), '==', 1));
    });

    it('should allow index notation', () => {
      expect(parseCondition('global.something.0 == true')).toEqual(
        atomic(state('global', 'something', '0'), '==', true),
      );
    });

    it('should reject invalid state access', () => {
      expect(() => parseCondition('invalid.x == 1')).toThrow(
        /'invalid.x' must start with one of global, g, resources, r, storylines, s, sl/,
      );
      expect(() => parseCondition('g.1test == 1')).toThrow(/not a valid state access/);
      expect(() => parseCondition('g.Test == 1')).toThrow(/not a valid state access/);
      expect(() => parseCondition('g.àcôté == 1')).toThrow(/not a valid state access/);
      expect(() => parseCondition('g.x[1] == 1')).toThrow(/Unexpected/);
      expect(() => parseCondition('sl.x == 1')).toThrow(/sl shorthand used outside of a storyline/);
    });

    it('should reject unterminated strings', () => {
      expect(() => parseCondition('g.a == "oops')).toThrow(/Unexpected/);
    });
  });

  describe('comparisons', () => {
    it('should parse every comparison operator', () => {
      for (const op of ['==', '!=', '>', '<', '>=', '<=']) {
        expect(parseCondition(`g.a ${op} 1`)).toEqual(atomic(state('global', 'a'), op, 1));
      }
      expect(parseCondition('"Olrik" IN g.officers')).toEqual(atomic('Olrik', 'IN', state('global', 'officers')));
      expect(parseCondition('"Olrik" NOT IN g.officers')).toEqual(
        atomic('Olrik', 'NOT IN', state('global', 'officers')),
      );
    });

    it('should not need spaces around operators', () => {
      expect(parseCondition('g.a>=1')).toEqual(atomic(state('global', 'a'), '>=', 1));
    });

    it('should read a lone state access as "== true"', () => {
      expect(parseCondition('sl.has_church', ctx)).toEqual(
        atomic(state('storylines', 'a_storyline', 'has_church'), '==', true),
      );
    });

    it('should explain that = is not a comparison', () => {
      expect(() => parseCondition('g.a = 1')).toThrow(/Use '==' to compare/);
    });

    it('should reject operation operators', () => {
      expect(() => parseCondition('g.a += 1')).toThrow(/'\+=' can't be used in a condition/);
    });

    it('should reject a lone constant, or a missing side', () => {
      expect(() => parseCondition('"foo"')).toThrow(/Expected a comparison after "foo"/);
      expect(() => parseCondition('g.a ==')).toThrow(/Expected a value, found end of expression/);
      expect(() => parseCondition('== 1')).toThrow(/Expected a value, found '=='/);
      expect(() => parseCondition('')).toThrow(/Expected a value/);
    });

    it('should reject trailing garbage', () => {
      expect(() => parseCondition('g.a == 1 2')).toThrow(/Unexpected 2/);
      expect(() => parseCondition('g.a == 1 g.b == 2')).toThrow(/Unexpected/);
    });
  });

  describe('boolean logic', () => {
    const a = atomic(state('global', 'a'), '==', 1);
    const b = atomic(state('global', 'b'), '==', 2);
    const c = atomic(state('global', 'c'), '==', 3);

    it('should parse AND and OR, AND binding tighter', () => {
      expect(parseCondition('g.a == 1 OR g.b == 2 AND g.c == 3')).toEqual({
        _type: 'propositional_condition',
        boolean_operator: 'OR',
        conditions: [a, {_type: 'propositional_condition', boolean_operator: 'AND', conditions: [b, c]}],
      });
    });

    it('should flatten chains of the same operator', () => {
      expect(parseCondition('g.a == 1 AND g.b == 2 AND g.c == 3')).toEqual({
        _type: 'propositional_condition',
        boolean_operator: 'AND',
        conditions: [a, b, c],
      });
    });

    it('should honour parentheses', () => {
      expect(parseCondition('(g.a == 1 OR g.b == 2) AND g.c == 3')).toEqual({
        _type: 'propositional_condition',
        boolean_operator: 'AND',
        conditions: [{_type: 'propositional_condition', boolean_operator: 'OR', conditions: [a, b]}, c],
      });
    });

    it('should parse NOT, binding tighter than AND', () => {
      expect(parseCondition('NOT g.a == 1 AND g.b == 2')).toEqual({
        _type: 'propositional_condition',
        boolean_operator: 'AND',
        conditions: [{_type: 'negated_condition', condition: a}, b],
      });
      expect(parseCondition('NOT (g.a == 1 OR g.b == 2)')).toEqual({
        _type: 'negated_condition',
        condition: {_type: 'propositional_condition', boolean_operator: 'OR', conditions: [a, b]},
      });
      expect(parseCondition('NOT g.flag')).toEqual({
        _type: 'negated_condition',
        condition: atomic(state('global', 'flag'), '==', true),
      });
    });

    it('should reject unbalanced parentheses and dangling operators', () => {
      expect(() => parseCondition('(g.a == 1')).toThrow(/Expected '\)', found end of expression/);
      expect(() => parseCondition('g.a == 1)')).toThrow(/Unexpected '\)'/);
      expect(() => parseCondition('g.a == 1 AND')).toThrow(/Expected a value, found end of expression/);
    });

    it('should only accept uppercase keywords', () => {
      expect(() => parseCondition('g.a == 1 and g.b == 2')).toThrow(/'and' is not a valid state access/);
    });
  });

  it('should include the expression in errors', () => {
    expect(() => parseCondition('g.a = 1')).toThrow("Invalid condition 'g.a = 1': ");
  });

  it('should require a string', () => {
    expect(() => parseCondition({OR: ['g.a == 1']})).toThrow(/Condition must be a string/);
  });
});

describe('parseOperation()', () => {
  it('should parse every assignment operator', () => {
    for (const op of ['=', '+=', '-=', '*=', '/=', '%=', '||=']) {
      expect(parseOperation(`g.a ${op} 1`)).toEqual({lhs: state('global', 'a'), operator: op, rhs: 1});
    }
  });

  it('should allow state access on both sides', () => {
    expect(parseOperation('r.gold -= sl.price', ctx)).toEqual({
      lhs: state('resources', 'gold'),
      operator: '-=',
      rhs: state('storylines', 'a_storyline', 'price'),
    });
  });

  it('should handle strings containing operators', () => {
    expect(parseOperation('g.motto = "a = b"')).toEqual({lhs: state('global', 'motto'), operator: '=', rhs: 'a = b'});
  });

  it('should target the list in APPEND TO and REMOVE FROM', () => {
    expect(parseOperation('APPEND "First Lieutenant" TO g.officers')).toEqual({
      lhs: state('global', 'officers'),
      operator: 'APPEND TO',
      rhs: 'First Lieutenant',
    });
    expect(parseOperation('REMOVE g.x FROM g.officers')).toEqual({
      lhs: state('global', 'officers'),
      operator: 'REMOVE FROM',
      rhs: state('global', 'x'),
    });
    expect(() => parseOperation('"a" APPEND TO g.officers')).toThrow(/Write APPEND "item" TO g.list/);
    expect(() => parseOperation('APPEND "a" g.officers')).toThrow(/Expected 'TO'/);
  });

  it('should parse NOTE and CHARACTER', () => {
    expect(parseOperation('NOTE "You hired a bodyguard"')).toEqual({_type: 'note', text: 'You hired a bodyguard'});
    expect(parseOperation('CHARACTER "Olrik" g.bio')).toEqual({
      _type: 'character',
      name: 'Olrik',
      description: state('global', 'bio'),
    });
    expect(() => parseOperation('CHARACTER "Olrik"')).toThrow(/Expected a value/);
    expect(() => parseOperation('NOTE "a" "b"')).toThrow(/Unexpected/);
  });

  it('should require a state access as target', () => {
    expect(() => parseOperation('true += 1')).toThrow(/target of an operation must be a state access/);
    expect(() => parseOperation('APPEND g.a TO "list"')).toThrow(/target of an operation must be a state access/);
  });

  it('should parse a condition after IF', () => {
    expect(parseOperation('g.humanite -= 1 IF sl.revele', ctx)).toEqual({
      lhs: state('global', 'humanite'),
      operator: '-=',
      rhs: 1,
      condition: atomic(state('storylines', 'a_storyline', 'revele'), '==', true),
    });
    expect(parseOperation('APPEND "x" TO g.vus IF "come" IN g.secrets AND NOT g.b').condition).toEqual({
      _type: 'propositional_condition',
      boolean_operator: 'AND',
      conditions: [
        atomic('come', 'IN', state('global', 'secrets')),
        {_type: 'negated_condition', condition: atomic(state('global', 'b'), '==', true)},
      ],
    });
    expect(parseOperation('NOTE "a" IF g.b').condition).toEqual(atomic(state('global', 'b'), '==', true));
    expect(() => parseOperation('g.a = 1 IF')).toThrow(/Expected a value/);
    expect(() => parseOperation('g.a = 1 IF g.b = 2')).toThrow(/Use '==' to compare/);
  });

  it('should explain that == is not an assignment', () => {
    expect(() => parseOperation('g.a == 1')).toThrow(/Use '=' to assign/);
  });

  it('should reject comparison operators', () => {
    expect(() => parseOperation('g.a >= 1')).toThrow(/'>=' can't be used in an operation/);
    expect(() => parseOperation('"x" IN g.a')).toThrow(/Expected an operator, found 'IN'/);
  });

  it('should reject incomplete operations', () => {
    expect(() => parseOperation('g.a')).toThrow(/Expected an operator, found end of expression/);
    expect(() => parseOperation('g.a =')).toThrow(/Expected a value/);
    expect(() => parseOperation('g.a = 1 AND g.b = 2')).toThrow(/Unexpected 'AND'/);
  });
});
