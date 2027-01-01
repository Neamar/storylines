import {beforeEach, describe, expect, it, vi} from 'vitest';
import Storylines from '../../frontend/storylines.ts';

describe('Storylines', () => {
  function buildState(state) {
    return {
      _type: 'state',
      data: state,
    };
  }

  var stubDisplayEvent = () => {};
  var stubDisplayResources = () => {};

  function getFooEqualBarState(value) {
    return {
      foo: value || 'bar',
    };
  }

  let stubStoryline: Storylines;

  beforeEach(() => {
    var stubStory = {
      events: [],
      resources: {
        r: {},
      },
      story_title: 'title',
      story_description: 'description',
      default_state: {
        global: {},
        resources: {},
      },
    };

    var stubCallbacks = {
      displayEvent: stubDisplayEvent,
      displayResources: stubDisplayResources,
    };

    stubStoryline = new Storylines(stubStory, stubCallbacks);
  });

  describe('Constructor', () => {
    it('should require a story parameter', () => {
      expect(() => new Storylines()).toThrow(/Story is required/i);
    });

    it('should require a callbacks parameter', () => {
      expect(() => new Storylines({})).toThrow(/Callbacks object is required/i);
    });

    it('should require a callbacks.displayEvent property', () => {
      expect(() => new Storylines({}, {})).toThrow(/Missing required callback: displayEvent/i);
    });

    it('should require a callbacks.displayResources property', () => {
      expect(() => new Storylines({}, {displayEvent: () => {}})).toThrow(
        /Missing required callback: displayResources/i,
      );
    });
  });

  describe('Conditions and operations', () => {
    describe('resolveStatePath()', () => {
      it('should return parent object and key when statePath exists', () => {
        stubStoryline.state.global = getFooEqualBarState();

        var r = stubStoryline.resolveStatePath(buildState(['global', 'foo']));

        expect(r).toHaveProperty('parent', stubStoryline.state.global);
        expect(r).toHaveProperty('key', 'foo');
        expect(r).toHaveProperty('missing', false);
        expect(r).toHaveProperty('missingOnLastLevel', false);
      });

      it('should return parent object and key when statePath exists in nested access', () => {
        stubStoryline.state = {
          global: {
            foo: {
              bar: {
                fizz: 'buzz',
              },
            },
          },
        };

        var r = stubStoryline.resolveStatePath(buildState(['global', 'foo', 'bar', 'fizz']));

        expect(r).toHaveProperty('parent', stubStoryline.state.global.foo.bar);
        expect(r).toHaveProperty('key', 'fizz');
        expect(r).toHaveProperty('missing', false);
        expect(r).toHaveProperty('missingOnLastLevel', false);
      });

      it('should throw when throwOnMissing is true', () => {
        stubStoryline.state.global = getFooEqualBarState();

        expect(() => stubStoryline.resolveStatePath(buildState(['missing', 'foo']), true)).toThrow(
          /Trying to access non-existing path/i,
        );
      });

      it('should stop with current situation when throwOnMissing is false', () => {
        stubStoryline.state.global = getFooEqualBarState();

        var r = stubStoryline.resolveStatePath(buildState(['missing', 'foo']));

        expect(r).toHaveProperty('parent', stubStoryline.state);
        expect(r).toHaveProperty('key', 'missing');
        expect(r).toHaveProperty('missing', true);
        expect(r).toHaveProperty('missingOnLastLevel', false);
      });

      it('should indicate that value is missing on last level', () => {
        stubStoryline.state = {
          global: {
            foo: 'bar',
          },
        };

        var r = stubStoryline.resolveStatePath(buildState(['global', 'fizz']));

        expect(r).toHaveProperty('parent', stubStoryline.state.global);
        expect(r).toHaveProperty('key', 'fizz');
        expect(r).toHaveProperty('missing', true);
        expect(r).toHaveProperty('missingOnLastLevel', true);
      });

      it("should throw when trying to access something that isn't a state path", () => {
        stubStoryline.state.global = getFooEqualBarState();

        expect(() => stubStoryline.resolveStatePath('something different')).toThrow(/Must be a state access/i);
      });
    });

    describe('resolveValue()', () => {
      it('should resolve standard types', () => {
        expect(stubStoryline.resolveValue(true)).toEqual(true);
        expect(stubStoryline.resolveValue(123)).toEqual(123);
        expect(stubStoryline.resolveValue('ABC')).toEqual('ABC');
        expect(stubStoryline.resolveValue([1, 'A'])).toEqual([1, 'A']);
      });

      it('should resolve state access', () => {
        stubStoryline.state.global = getFooEqualBarState();

        expect(stubStoryline.resolveValue(buildState(['global', 'foo']))).toEqual('bar');
      });

      it('should resolve invalid state access (last level) to null', () => {
        stubStoryline.state.global = getFooEqualBarState();

        expect(stubStoryline.resolveValue(buildState(['global', 'fizz']))).toBeNull();
      });

      it('should resolve invalid state access (before last level) to null', () => {
        stubStoryline.state.global = getFooEqualBarState();

        expect(stubStoryline.resolveValue(buildState(['buzz', 'fizz']))).toBeNull();
      });
    });

    describe('isStateAccess()', () => {
      it('should return false for non state access', () => {
        expect(stubStoryline.isStateAccess('fake value')).toBeFalsy();
      });

      it('should return false for complex structures that are not state access', () => {
        expect(stubStoryline.isStateAccess({_type: 'or_condition', data: []})).toBeFalsy();
      });

      it('should return true for state access', () => {
        expect(stubStoryline.isStateAccess({_type: 'state', data: []})).toBeTruthy();
      });
    });

    describe('applyOperation()', () => {
      it('should apply a conditional operation only when its condition holds', () => {
        stubStoryline.state.global = {foo: 'bar', flag: false};
        const operation = {
          lhs: buildState(['global', 'foo']),
          operator: '=',
          rhs: 'baz',
          condition: {_type: 'atomic_condition', lhs: buildState(['global', 'flag']), operator: '==', rhs: true},
        };
        stubStoryline.applyOperation(operation);
        expect(stubStoryline.state.global.foo).toBe('bar');
        stubStoryline.state.global.flag = true;
        stubStoryline.applyOperation(operation);
        expect(stubStoryline.state.global.foo).toBe('baz');
        expect(
          stubStoryline.applyOperation({
            _type: 'note',
            text: 'n',
            condition: {_type: 'negated_condition', condition: operation.condition},
          }),
        ).toBeUndefined();
      });

      it('should fail on any operator when missing a value before the last one', () => {
        stubStoryline.state.global = getFooEqualBarState();

        function deferred() {
          stubStoryline.applyOperation({
            lhs: buildState(['g', 'fizz']),
            operator: '=',
            rhs: 'buzz',
          });
        }
        expect(deferred).toThrow(/Trying to access non-existing path in state/i);
      });

      it('should work on = operator', () => {
        stubStoryline.state.global = getFooEqualBarState();

        stubStoryline.applyOperation({
          lhs: buildState(['global', 'foo']),
          operator: '=',
          rhs: 'baz',
        });

        expect(stubStoryline.state).toHaveProperty('global.foo', 'baz');
      });

      it('should work on = operator when rhs is a state access', () => {
        stubStoryline.state = {
          global: {
            foo: 1,
            bar: 2,
          },
        };

        stubStoryline.applyOperation({
          lhs: buildState(['global', 'foo']),
          operator: '=',
          rhs: buildState(['global', 'bar']),
        });

        expect(stubStoryline.state).toHaveProperty('global.foo', 2);
      });

      it('should work on = operator when creating a new value', () => {
        stubStoryline.state.global = getFooEqualBarState();

        stubStoryline.applyOperation({
          lhs: buildState(['global', 'fizz']),
          operator: '=',
          rhs: 'buzz',
        });

        expect(stubStoryline.state).toHaveProperty('global.fizz', 'buzz');
      });

      it('should work on += operator', () => {
        stubStoryline.state.global = getFooEqualBarState();

        stubStoryline.applyOperation({
          lhs: buildState(['global', 'foo']),
          operator: '+=',
          rhs: 'baz',
        });

        expect(stubStoryline.state).toHaveProperty('global.foo', 'barbaz');
      });

      it('should fail on += operator when accessing non existing final value', () => {
        stubStoryline.state.global = getFooEqualBarState();

        function deferred() {
          stubStoryline.applyOperation({
            lhs: buildState(['global', 'fizz']),
            operator: '+=',
            rhs: 'buzz',
          });
        }

        expect(deferred).toThrow(/Can't apply compound operator on a missing value/i);
      });

      it('should work on += operator when rhs is a state access', () => {
        stubStoryline.state = {
          global: {
            foo: 1,
            bar: 2,
          },
        };

        stubStoryline.applyOperation({
          lhs: buildState(['global', 'foo']),
          operator: '+=',
          rhs: buildState(['global', 'bar']),
        });

        expect(stubStoryline.state).toHaveProperty('global.foo', 3);
      });

      it('should work on -= operator', () => {
        stubStoryline.state.global = getFooEqualBarState(10);

        stubStoryline.applyOperation({
          lhs: buildState(['global', 'foo']),
          operator: '-=',
          rhs: 2,
        });

        expect(stubStoryline.state).toHaveProperty('global.foo', 8);
      });

      it('should fail on -= operator when accessing non existing final value', () => {
        stubStoryline.state.global = getFooEqualBarState();

        function deferred() {
          stubStoryline.applyOperation({
            lhs: buildState(['global', 'fizz']),
            operator: '-=',
            rhs: 3,
          });
        }

        expect(deferred).toThrow(/Can't apply compound operator on a missing value/i);
      });

      it('should work on *= operator', () => {
        stubStoryline.state.global = getFooEqualBarState(10);

        stubStoryline.applyOperation({
          lhs: buildState(['global', 'foo']),
          operator: '*=',
          rhs: 2,
        });

        expect(stubStoryline.state).toHaveProperty('global.foo', 20);
      });

      it('should work on /= operator', () => {
        stubStoryline.state.global = getFooEqualBarState(10);

        stubStoryline.applyOperation({
          lhs: buildState(['global', 'foo']),
          operator: '/=',
          rhs: 2,
        });

        expect(stubStoryline.state).toHaveProperty('global.foo', 5);
      });

      it('should work on %= operator', () => {
        stubStoryline.state.global = getFooEqualBarState(10);

        stubStoryline.applyOperation({
          lhs: buildState(['global', 'foo']),
          operator: '%=',
          rhs: 7,
        });

        expect(stubStoryline.state).toHaveProperty('global.foo', 3);
      });

      it('should work on ||= operator', () => {
        stubStoryline.state.global = getFooEqualBarState(10);

        stubStoryline.applyOperation({
          lhs: buildState(['global', 'foo']),
          operator: '||=',
          rhs: 2,
        });

        stubStoryline.applyOperation({
          lhs: buildState(['global', 'bar']),
          operator: '||=',
          rhs: 2,
        });

        expect(stubStoryline.state).toHaveProperty('global.foo', 10);
        expect(stubStoryline.state).toHaveProperty('global.bar', 2);
      });

      it('should fail on unknown operator', () => {
        stubStoryline.state.global = getFooEqualBarState();

        function deferred() {
          stubStoryline.applyOperation({
            lhs: buildState(['global', 'foo']),
            operator: '&=',
            rhs: 3,
          });
        }

        expect(deferred).toThrow(/Invalid operator &=/i);
      });
    });

    describe('applyOperations()', () => {
      it('should apply all operations', () => {
        stubStoryline.state.global = getFooEqualBarState();
        var operations = [
          {
            lhs: buildState(['global', 'foo']),
            operator: '+=',
            rhs: 'baz',
          },
          {
            lhs: buildState(['global', 'bar']),
            operator: '=',
            rhs: 'foo',
          },
        ];

        stubStoryline.applyOperations(operations);

        expect(stubStoryline.state).toHaveProperty('global.foo', 'barbaz');
        expect(stubStoryline.state).toHaveProperty('global.bar', 'foo');
      });

      it('should notify displayResources', () => {
        stubStoryline.callbacks.displayResources = vi.fn();
        var operations = [];

        stubStoryline.applyOperations(operations);

        expect(stubStoryline.callbacks.displayResources.mock.calls.length).toBe(1);
      });

      it('should return the resources changed, with their previous and new values', () => {
        stubStoryline.state.resources = {r: 10, other: 1};
        const changes = stubStoryline.applyOperations([
          {lhs: buildState(['resources', 'r']), operator: '+=', rhs: 5},
          {lhs: buildState(['resources', 'other']), operator: '=', rhs: 1},
          {lhs: buildState(['global', 'foo']), operator: '=', rhs: 2},
        ]);

        expect(changes).toEqual([{type: 'resource', resource: 'r', before: 10, after: 15}]);
      });

      it('should keep resources within their min and max after every operation', () => {
        stubStoryline.resources = {r: {min: 0, max: 100}, free: {}};
        stubStoryline.state.resources = {r: 90, free: 90};
        const changes = stubStoryline.applyOperations([
          {lhs: buildState(['resources', 'r']), operator: '+=', rhs: 50},
          {lhs: buildState(['resources', 'r']), operator: '-=', rhs: 30},
          {lhs: buildState(['resources', 'free']), operator: '+=', rhs: 50},
        ]);

        expect(stubStoryline.state.resources).toEqual({r: 70, free: 140});
        expect(changes[0]).toEqual({type: 'resource', resource: 'r', before: 90, after: 70});

        stubStoryline.applyOperations([{lhs: buildState(['resources', 'r']), operator: '=', rhs: -5}]);
        expect(stubStoryline.state.resources.r).toBe(0);
      });

      it('should return notes and characters after the resources, in their order', () => {
        stubStoryline.state.resources = {r: 10};
        stubStoryline.state.global = {bio: 'A mercenary'};
        const changes = stubStoryline.applyOperations([
          {_type: 'note', text: 'You hired a bodyguard'},
          {_type: 'character', name: 'Olrik', description: buildState(['global', 'bio'])},
          {_type: 'character', name: 'Olrik', description: 'Your bodyguard'},
          {lhs: buildState(['resources', 'r']), operator: '-=', rhs: 5},
        ]);

        expect(changes).toEqual([
          {type: 'resource', resource: 'r', before: 10, after: 5},
          {type: 'note', text: 'You hired a bodyguard'},
          {type: 'character', name: 'Olrik', before: undefined, after: 'A mercenary'},
          {type: 'character', name: 'Olrik', before: 'A mercenary', after: 'Your bodyguard'},
        ]);
        expect(stubStoryline.state.characters).toEqual({Olrik: 'Your bodyguard'});
      });

      it('should not return a character whose description is unchanged', () => {
        stubStoryline.state.characters = {Olrik: 'Your bodyguard'};
        const changes = stubStoryline.applyOperations([
          {_type: 'character', name: 'Olrik', description: 'Your bodyguard'},
        ]);

        expect(changes).toEqual([]);
      });
    });

    describe('testAtomicCondition()', () => {
      it('should return false on any operator when missing a value', () => {
        stubStoryline.state.global = getFooEqualBarState();

        function deferred() {
          stubStoryline.testAtomicCondition({
            _type: 'atomic_condition',
            lhs: buildState(['g', 'fizz']),
            operator: '==',
            rhs: 'bar',
          });
        }
        expect(deferred()).toBeFalsy();
      });

      it('should treat a missing value as null', () => {
        stubStoryline.state.global = {foo: 'bar', empty: null};
        const test = (path: string, operator: '==' | '!=') =>
          stubStoryline.testAtomicCondition({
            _type: 'atomic_condition',
            lhs: buildState(['global', path]),
            operator,
            rhs: null,
          });

        expect(test('fizz', '==')).toBe(true);
        expect(test('empty', '==')).toBe(true);
        expect(test('foo', '==')).toBe(false);
        expect(test('fizz', '!=')).toBe(false);
        expect(test('foo', '!=')).toBe(true);
        expect(
          stubStoryline.testAtomicCondition({
            _type: 'atomic_condition',
            lhs: buildState(['buzz', 'fizz']),
            operator: '==',
            rhs: null,
          }),
        ).toBe(true);
      });

      it('should apply == operator', () => {
        expect(
          stubStoryline.testAtomicCondition({
            _type: 'atomic_condition',
            lhs: true,
            operator: '==',
            rhs: true,
          }),
        ).toBeTruthy();

        expect(
          stubStoryline.testAtomicCondition({
            _type: 'atomic_condition',
            lhs: true,
            operator: '==',
            rhs: false,
          }),
        ).toBeFalsy();
      });

      it('should apply strict equality rules', () => {
        expect(
          stubStoryline.testAtomicCondition({
            _type: 'atomic_condition',
            lhs: 1,
            operator: '==',
            rhs: '1',
          }),
        ).toBeFalsy();
      });

      it('should apply > operator', () => {
        expect(
          stubStoryline.testAtomicCondition({
            _type: 'atomic_condition',
            lhs: 1,
            operator: '>',
            rhs: 0,
          }),
        ).toBeTruthy();

        expect(
          stubStoryline.testAtomicCondition({
            _type: 'atomic_condition',
            lhs: 0,
            operator: '>',
            rhs: 1,
          }),
        ).toBeFalsy();

        expect(
          stubStoryline.testAtomicCondition({
            _type: 'atomic_condition',
            lhs: 0,
            operator: '>',
            rhs: 0,
          }),
        ).toBeFalsy();
      });

      it('should apply >= operator', () => {
        expect(
          stubStoryline.testAtomicCondition({
            _type: 'atomic_condition',
            lhs: 1,
            operator: '>=',
            rhs: 0,
          }),
        ).toBeTruthy();

        expect(
          stubStoryline.testAtomicCondition({
            _type: 'atomic_condition',
            lhs: 0,
            operator: '>=',
            rhs: 1,
          }),
        ).toBeFalsy();

        expect(
          stubStoryline.testAtomicCondition({
            _type: 'atomic_condition',
            lhs: 0,
            operator: '>=',
            rhs: 0,
          }),
        ).toBeTruthy();
      });

      it('should apply < operator', () => {
        expect(
          stubStoryline.testAtomicCondition({
            _type: 'atomic_condition',
            lhs: 0,
            operator: '<',
            rhs: 1,
          }),
        ).toBeTruthy();

        expect(
          stubStoryline.testAtomicCondition({
            _type: 'atomic_condition',
            lhs: 1,
            operator: '<',
            rhs: 0,
          }),
        ).toBeFalsy();

        expect(
          stubStoryline.testAtomicCondition({
            _type: 'atomic_condition',
            lhs: 0,
            operator: '<',
            rhs: 0,
          }),
        ).toBeFalsy();
      });

      it('should apply <= operator', () => {
        expect(
          stubStoryline.testAtomicCondition({
            _type: 'atomic_condition',
            lhs: 0,
            operator: '<=',
            rhs: 1,
          }),
        ).toBeTruthy();

        expect(
          stubStoryline.testAtomicCondition({
            _type: 'atomic_condition',
            lhs: 1,
            operator: '<=',
            rhs: 0,
          }),
        ).toBeFalsy();

        expect(
          stubStoryline.testAtomicCondition({
            _type: 'atomic_condition',
            lhs: 0,
            operator: '<=',
            rhs: 0,
          }),
        ).toBeTruthy();
      });

      it('should apply != operator', () => {
        expect(
          stubStoryline.testAtomicCondition({
            _type: 'atomic_condition',
            lhs: true,
            operator: '!=',
            rhs: false,
          }),
        ).toBeTruthy();

        expect(
          stubStoryline.testAtomicCondition({
            _type: 'atomic_condition',
            lhs: true,
            operator: '!=',
            rhs: true,
          }),
        ).toBeFalsy();
      });

      it('should apply strict difference rules', () => {
        expect(
          stubStoryline.testAtomicCondition({
            _type: 'atomic_condition',
            lhs: 1,
            operator: '!=',
            rhs: '1',
          }),
        ).toBeTruthy();
      });

      it('should work with state access', () => {
        stubStoryline.state.global = getFooEqualBarState();
        expect(
          stubStoryline.testAtomicCondition({
            _type: 'atomic_condition',
            lhs: buildState(['global', 'foo']),
            operator: '==',
            rhs: 'bar',
          }),
        ).toBeTruthy();
      });

      it('should fail on unknown operator', () => {
        function deferred() {
          stubStoryline.testAtomicCondition({
            _type: 'atomic_condition',
            lhs: true,
            operator: '===',
            rhs: true,
          });
        }

        expect(deferred).toThrow(/Invalid operator ===/i);
      });
    });

    describe('testPropositionalCondition()', () => {
      it('should return true when using AND and all conditions pass', () => {
        stubStoryline.state.global = getFooEqualBarState();
        expect(
          stubStoryline.testPropositionalCondition({
            _type: 'propositional_condition',
            boolean_operator: 'AND',
            conditions: [
              {
                _type: 'atomic_condition',
                lhs: buildState(['global', 'foo']),
                operator: '==',
                rhs: 'bar',
              },
              {
                _type: 'atomic_condition',
                lhs: true,
                operator: '==',
                rhs: true,
              },
            ],
          }),
        ).toBeTruthy();
      });

      it('should return false when using AND and one condition fails', () => {
        stubStoryline.state.global = getFooEqualBarState();
        expect(
          stubStoryline.testPropositionalCondition({
            _type: 'propositional_condition',
            boolean_operator: 'AND',
            conditions: [
              {
                _type: 'atomic_condition',
                lhs: buildState(['global', 'foo']),
                operator: '==',
                rhs: 'bar',
              },
              {
                _type: 'atomic_condition',
                lhs: true,
                operator: '==',
                rhs: false,
              },
            ],
          }),
        ).toBeFalsy();
      });

      it('should return true when using OR and at least one condition passes', () => {
        stubStoryline.state.global = getFooEqualBarState();
        expect(
          stubStoryline.testPropositionalCondition({
            _type: 'propositional_condition',
            boolean_operator: 'OR',
            conditions: [
              {
                _type: 'atomic_condition',
                lhs: buildState(['global', 'foo']),
                operator: '==',
                rhs: 'nope',
              },
              {
                _type: 'atomic_condition',
                lhs: true,
                operator: '==',
                rhs: true,
              },
            ],
          }),
        ).toBeTruthy();
      });

      it('should return true when using OR and all conditions pass', () => {
        stubStoryline.state.global = getFooEqualBarState();
        expect(
          stubStoryline.testPropositionalCondition({
            _type: 'propositional_condition',
            boolean_operator: 'OR',
            conditions: [
              {
                _type: 'atomic_condition',
                lhs: buildState(['global', 'foo']),
                operator: '==',
                rhs: 'bar',
              },
              {
                _type: 'atomic_condition',
                lhs: true,
                operator: '==',
                rhs: true,
              },
            ],
          }),
        ).toBeTruthy();
      });

      it('should evaluate more than two matching conditions', () => {
        stubStoryline.state.global = getFooEqualBarState();
        expect(
          stubStoryline.testPropositionalCondition({
            _type: 'propositional_condition',
            boolean_operator: 'AND',
            conditions: [
              {
                _type: 'atomic_condition',
                lhs: true,
                operator: '==',
                rhs: true,
              },
              {
                _type: 'atomic_condition',
                lhs: true,
                operator: '==',
                rhs: true,
              },
              {
                _type: 'atomic_condition',
                lhs: true,
                operator: '==',
                rhs: false,
              },
            ],
          }),
        ).toBeFalsy();
      });

      it('should evaluate even when there is only one condition', () => {
        stubStoryline.state.global = getFooEqualBarState();
        expect(
          stubStoryline.testPropositionalCondition({
            _type: 'propositional_condition',
            boolean_operator: 'OR',
            conditions: [
              {
                _type: 'atomic_condition',
                lhs: true,
                operator: '==',
                rhs: true,
              },
            ],
          }),
        ).toBeTruthy();
      });

      it('should return false when using OR and all conditions fail', () => {
        stubStoryline.state.global = getFooEqualBarState();
        expect(
          stubStoryline.testPropositionalCondition({
            _type: 'propositional_condition',
            boolean_operator: 'OR',
            conditions: [
              {
                _type: 'atomic_condition',
                lhs: buildState(['global', 'foo']),
                operator: '==',
                rhs: 'nope',
              },
              {
                _type: 'atomic_condition',
                lhs: true,
                operator: '==',
                rhs: false,
              },
            ],
          }),
        ).toBeFalsy();
      });

      it('should fail on invalid boolean operator', () => {
        stubStoryline.state.global = getFooEqualBarState();
        expect(() =>
          stubStoryline.testPropositionalCondition({
            _type: 'propositional_condition',
            boolean_operator: 'XOR',
            conditions: [],
          }),
        ).toThrow(/Invalid boolean operator/i);
      });
    });

    describe('testCondition()', () => {
      it('should recursively evaluate conditions (to true)', () => {
        stubStoryline.state.global = getFooEqualBarState();
        expect(
          stubStoryline.testCondition({
            _type: 'propositional_condition',
            boolean_operator: 'AND',
            conditions: [
              {
                _type: 'atomic_condition',
                lhs: buildState(['global', 'foo']),
                operator: '==',
                rhs: 'bar',
              },
              {
                _type: 'propositional_condition',
                boolean_operator: 'OR',
                conditions: [
                  {
                    _type: 'atomic_condition',
                    lhs: true,
                    operator: '==',
                    rhs: true,
                  },
                ],
              },
            ],
          }),
        ).toBeTruthy();
      });

      it('should recursively evaluate conditions (to false)', () => {
        stubStoryline.state.global = getFooEqualBarState();
        expect(
          stubStoryline.testCondition({
            _type: 'propositional_condition',
            boolean_operator: 'AND',
            conditions: [
              {
                _type: 'atomic_condition',
                lhs: buildState(['global', 'foo']),
                operator: '==',
                rhs: 'bar',
              },
              {
                _type: 'propositional_condition',
                boolean_operator: 'OR',
                conditions: [
                  {
                    _type: 'atomic_condition',
                    lhs: true,
                    operator: '==',
                    rhs: false,
                  },
                ],
              },
            ],
          }),
        ).toBeFalsy();
      });

      it('should throw on invalid condition type', () => {
        stubStoryline.state.global = getFooEqualBarState();
        expect(() => stubStoryline.testCondition({_type: 'invalid'})).toThrow(/Invalid condition type/i);
      });
    });
  });

  describe('Event listing', () => {
    describe('listAvailableEvents()', () => {
      it('should return all matching events', () => {
        stubStoryline.state.global = getFooEqualBarState();

        stubStoryline.events = [
          {
            id: 1,
            trigger: {
              condition: {
                _type: 'atomic_condition',
                lhs: true,
                operator: '==',
                rhs: true,
              },
              weight: 1,
            },
          },
          {
            id: 2,
            trigger: {
              condition: {
                _type: 'atomic_condition',
                lhs: 'bar',
                operator: '==',
                rhs: buildState(['global', 'foo']),
              },
              weight: 1,
            },
          },
          {
            id: 3,
            trigger: {
              condition: {
                _type: 'atomic_condition',
                lhs: true,
                operator: '==',
                rhs: false,
              },
              weight: 1,
            },
          },
          {
            id: 4,
            trigger: {
              condition: null,
              weight: 1,
            },
          },
        ];
        expect(stubStoryline.listAvailableEvents()).toEqual([
          stubStoryline.events[0],
          stubStoryline.events[1],
          stubStoryline.events[3],
        ]);
      });
    });
  });

  describe('nextEvent()', () => {
    var simpleMatchingEvent = (id, weight = 1) => {
      var event = {
        id: id,
        repeatable: false,
        story: 'fake',
        event: `event-${id}`,
        trigger: {
          condition: {
            _type: 'atomic_condition',
            lhs: true,
            operator: '==',
            rhs: true,
          },
          weight,
        },
        description: [],
        on_display: [],
        operations: [],
      };

      return event;
    };

    it('should throw when no events are available', () => {
      stubStoryline.events = [];

      expect(() => stubStoryline.nextEvent()).toThrow(/No more events available/i);
    });

    it('should pick a weight 0 event without condition only when nothing else matches', () => {
      const end = {id: 0, trigger: {weight: 0}};
      stubStoryline.events = [end, simpleMatchingEvent(1)];
      stubStoryline.moveToEvent = vi.fn();

      stubStoryline.nextEvent();
      expect(stubStoryline.moveToEvent.mock.calls[0][0]).toBe(stubStoryline.events[1]);

      stubStoryline.events = [end];
      stubStoryline.nextEvent();
      expect(stubStoryline.moveToEvent.mock.calls[1][0]).toBe(end);
    });

    it('should return the event with the highest weight', () => {
      stubStoryline.events = [simpleMatchingEvent(1, 1), simpleMatchingEvent(2, 10)];

      stubStoryline.moveToEvent = vi.fn();

      stubStoryline.nextEvent();
      expect(stubStoryline.moveToEvent.mock.calls.length).toBe(1);
      expect(stubStoryline.moveToEvent.mock.calls[0][0]).toBe(stubStoryline.events[1]);
    });

    it('should skip events already displayed', () => {
      stubStoryline.events = [simpleMatchingEvent(1), simpleMatchingEvent(2)];
      stubStoryline.state.viewed_events[stubStoryline.getEventSlug(stubStoryline.events[0])] = true;

      stubStoryline.moveToEvent = vi.fn();

      stubStoryline.nextEvent();
      expect(stubStoryline.moveToEvent.mock.calls.length).toBe(1);
      expect(stubStoryline.moveToEvent.mock.calls[0][0]).toBe(stubStoryline.events[1]);
    });

    it('should store the displayed event in viewed_events if repeatable is false', () => {
      stubStoryline.events = [simpleMatchingEvent(1)];
      var expectedSlug = stubStoryline.getEventSlug(stubStoryline.events[0]);

      stubStoryline.nextEvent();
      expect(stubStoryline.state.viewed_events[expectedSlug]).toBeTruthy();
    });

    it('should not store event if repeatable is true', () => {
      stubStoryline.events = [simpleMatchingEvent(1)];
      stubStoryline.events[0].repeatable = true;
      var expectedSlug = stubStoryline.getEventSlug(stubStoryline.events[0]);

      stubStoryline.nextEvent();
      expect(stubStoryline.state.viewed_events[expectedSlug]).toBeFalsy();
    });

    it('should pass the resources changed by on_display to displayEvent', () => {
      stubStoryline.state.resources = {r: 1};
      const event = simpleMatchingEvent(1);
      event.on_display = [{lhs: buildState(['resources', 'r']), operator: '=', rhs: 2}];
      stubStoryline.events = [event];
      stubStoryline.callbacks.displayEvent = vi.fn();

      stubStoryline.nextEvent();
      expect(stubStoryline.callbacks.displayEvent.mock.calls[0][3]).toEqual([
        {type: 'resource', resource: 'r', before: 1, after: 2},
      ]);
    });

    it('should hide actions whose condition fails, and disable those whose enabled condition fails', () => {
      const event = simpleMatchingEvent(1);
      const no = {_type: 'atomic_condition', lhs: true, operator: '==', rhs: false};
      event.actions = {
        shown: {operations: []},
        hidden: {operations: [], condition: no},
        greyed: {operations: [], enabled: no},
      };
      stubStoryline.events = [event];
      stubStoryline.callbacks.displayEvent = vi.fn();

      stubStoryline.nextEvent();
      expect(stubStoryline.callbacks.displayEvent.mock.calls[0][1]).toEqual([
        {name: 'shown', enabled: true},
        {name: 'greyed', enabled: false},
      ]);
      expect(() => stubStoryline.respondToEvent('greyed')).toThrow(/Action greyed is not available/);
      expect(() => stubStoryline.respondToEvent('hidden')).toThrow(/Action hidden is not available/);
    });

    it('should throw when every visible action is disabled', () => {
      const event = simpleMatchingEvent(1);
      event.actions = {
        greyed: {operations: [], enabled: {_type: 'atomic_condition', lhs: true, operator: '==', rhs: false}},
      };
      stubStoryline.events = [event];

      expect(() => stubStoryline.nextEvent()).toThrow(/Every action of event .* is disabled/);
    });

    it('should pass the resources changed by an action to displayActionText, even without text', () => {
      stubStoryline.state.resources = {r: 1};
      const event = simpleMatchingEvent(1);
      event.actions = {go: {operations: [{lhs: buildState(['resources', 'r']), operator: '-=', rhs: 1}]}};
      stubStoryline.events = [event];
      stubStoryline.callbacks.displayActionText = vi.fn();

      stubStoryline.nextEvent();
      stubStoryline.respondToEvent('go');
      const [text, , changes] = stubStoryline.callbacks.displayActionText.mock.calls[0];
      expect(text).toBe('');
      expect(changes).toEqual([{type: 'resource', resource: 'r', before: 1, after: 0}]);
    });
  });

  describe('pickEvent()', () => {
    function generateEventWithWeight(weight) {
      return {trigger: {weight}};
    }

    it('should pick the highest weight', () => {
      var events = [generateEventWithWeight(1), generateEventWithWeight(10), generateEventWithWeight(2)];
      expect(stubStoryline.pickEvent(events)).toBe(events[1]);
    });

    it('should pick the first event on ties', () => {
      var events = [generateEventWithWeight(1), generateEventWithWeight(5), generateEventWithWeight(5)];
      expect(stubStoryline.pickEvent(events)).toBe(events[1]);
    });
  });

  describe('List operators', () => {
    function atomic(lhs, operator, rhs) {
      return {_type: 'atomic_condition', lhs, operator, rhs};
    }

    it('should test IN and NOT IN on arrays', () => {
      stubStoryline.state.global = {officers: ['Olrik']};
      expect(stubStoryline.testAtomicCondition(atomic('Olrik', 'IN', buildState(['global', 'officers'])))).toBe(true);
      expect(stubStoryline.testAtomicCondition(atomic('Vikar', 'IN', buildState(['global', 'officers'])))).toBe(false);
      expect(stubStoryline.testAtomicCondition(atomic('Vikar', 'NOT IN', buildState(['global', 'officers'])))).toBe(
        true,
      );
    });

    it('should test IN on object keys', () => {
      stubStoryline.state.global = {crew: {olrik: 1}};
      expect(stubStoryline.testAtomicCondition(atomic('olrik', 'IN', buildState(['global', 'crew'])))).toBe(true);
      expect(stubStoryline.testAtomicCondition(atomic('vikar', 'IN', buildState(['global', 'crew'])))).toBe(false);
    });

    it('should treat IN on a missing value as false', () => {
      expect(stubStoryline.testAtomicCondition(atomic('Olrik', 'IN', buildState(['global', 'missing'])))).toBe(false);
    });

    it('should APPEND TO and REMOVE FROM lists', () => {
      stubStoryline.state.global = {officers: ['Olrik']};
      stubStoryline.applyOperation({lhs: buildState(['global', 'officers']), operator: 'APPEND TO', rhs: 'Vikar'});
      expect(stubStoryline.state.global.officers).toEqual(['Olrik', 'Vikar']);
      stubStoryline.applyOperation({lhs: buildState(['global', 'officers']), operator: 'REMOVE FROM', rhs: 'Olrik'});
      expect(stubStoryline.state.global.officers).toEqual(['Vikar']);
      stubStoryline.applyOperation({lhs: buildState(['global', 'officers']), operator: 'REMOVE FROM', rhs: 'Nobody'});
      expect(stubStoryline.state.global.officers).toEqual(['Vikar']);
    });

    it('should not change a list assigned from the bundle', () => {
      const empty: string[] = [];
      stubStoryline.state.global = {};
      stubStoryline.applyOperation({lhs: buildState(['global', 'officers']), operator: '=', rhs: empty});
      stubStoryline.applyOperation({lhs: buildState(['global', 'officers']), operator: 'APPEND TO', rhs: 'Vikar'});
      expect(stubStoryline.state.global.officers).toEqual(['Vikar']);
      expect(empty).toEqual([]);
    });

    it('should refuse APPEND TO on something that is not a list', () => {
      stubStoryline.state.global = {officers: 'Olrik'};
      expect(() =>
        stubStoryline.applyOperation({lhs: buildState(['global', 'officers']), operator: 'APPEND TO', rhs: 'Vikar'}),
      ).toThrow(/requires a list/);
    });
  });

  describe('Negated conditions', () => {
    it('should negate the inner condition', () => {
      const isOne = {_type: 'atomic_condition', lhs: buildState(['global', 'x']), operator: '==', rhs: 1};
      stubStoryline.state.global = {x: 1};
      expect(stubStoryline.testCondition({_type: 'negated_condition', condition: isOne})).toBe(false);
      stubStoryline.state.global = {};
      expect(stubStoryline.testCondition({_type: 'negated_condition', condition: isOne})).toBe(true);
    });
  });

  describe('resolveText()', () => {
    it('should display a list as an enumeration in the story language', () => {
      stubStoryline.state.global.a = ['pregnant', 'rich', 'stubborn'];
      const text = [buildState(['global', 'a'])];
      stubStoryline.story.locale = 'en_GB';
      expect(stubStoryline.resolveText(text)).toBe('pregnant, rich and stubborn');
      stubStoryline.state.global.a = ['protégé la veuve', "sauvé l'orphelin", 'maintenu la justice'];
      stubStoryline.story.locale = 'fr_FR';
      expect(stubStoryline.resolveText(text)).toBe("protégé la veuve, sauvé l'orphelin et maintenu la justice");
    });
  });

  describe('Regressions', () => {
    it('should assign null', () => {
      stubStoryline.applyOperation({lhs: buildState(['global', 'foo']), operator: '=', rhs: null});
      expect(stubStoryline.state.global).toHaveProperty('foo', null);
    });

    it('should pick the event with the highest weight, the first one on ties', () => {
      const matching = (event, weight) => ({
        event,
        storyline: 's',
        repeatable: true,
        on_display: [],
        trigger: {weight, condition: {_type: 'atomic_condition', lhs: 1, operator: '==', rhs: 1}},
      });
      stubStoryline.moveToEvent = vi.fn();

      stubStoryline.events = [matching('a', 1), matching('b', 5), matching('c', 5)];
      stubStoryline.nextEvent();
      expect(stubStoryline.moveToEvent.mock.calls[0][0].event).toBe('b');
    });
  });
});
