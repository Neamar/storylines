import {describe, expect, it} from 'vitest';
import {parseCondition, parseOperation} from '../../backend/expressions.ts';
import type {StoryBundle, StoryEvent} from '../../types.ts';
import {chart, serializeState} from '../index.ts';

function event(storyline: string, name: string, condition: string, actions: Record<string, string[]> = {}): StoryEvent {
  return {
    storyline,
    event: name,
    description: [],
    repeatable: false,
    on_display: [],
    trigger: {weight: 1, condition: parseCondition(condition, {storyline})},
    actions: Object.fromEntries(
      Object.entries(actions).map(([n, ops]) => [n, {operations: ops.map((o) => parseOperation(o, {storyline}))}]),
    ),
  };
}

function story(events: StoryEvent[]): StoryBundle {
  const storylines = [...new Set(events.map((e) => e.storyline))];
  return {
    version: 1,
    story_title: 't',
    locale: 'en_GB',
    story_description: '',
    resources: {gold: {description: '', format: '%s', display_name: 'Gold', default: 0}},
    events,
    default_state: {global: {}, resources: {gold: 0}, storylines: Object.fromEntries(storylines.map((s) => [s, {}]))},
    _source: '',
  };
}

// a/start, then either a/left or b/detour followed by a/after_detour, then end/end
const branching = story([
  event('a', 'start', 'NOT g.started', {Left: ['g.started = true', 'g.left = true'], Detour: ['g.started = true']}),
  event('a', 'left', 'g.left', {Next: ['g.done = true']}),
  event('b', 'detour', 'g.started AND NOT g.left', {Next: ['g.detoured = true']}),
  event('a', 'after_detour', 'g.detoured', {Next: ['g.done = true']}),
  event('end', 'end', 'g.done'),
]);

describe('chart()', () => {
  it('should draw direct and indirect edges, entry, exit and final events', () => {
    const {graph} = chart(branching);
    expect(graph).toContain('"a/start" -> "a/left"\n');
    expect(graph).toContain('"a/start" -> "a/after_detour" [style="dashed"]');
    expect(graph).toContain('"a/start" [style="filled,bold",color=black]');
    expect(graph).toContain('"a/left" [style="filled,rounded,dotted",color=black]');
    expect(graph).toContain('"end/end" [style="filled,bold,rounded,dotted",color=red]');
  });

  it('should list endings and unreached events', () => {
    const result = chart(story([...branching.events, event('a', 'never', 'g.nope')]));
    expect(result.endings).toEqual({'end/end': 2});
    expect(result.unreached).toEqual(['a/never']);
  });

  it('should not follow disabled actions', () => {
    const disabled = structuredClone(branching);
    disabled.events[0].actions!.Detour.enabled = parseCondition('g.never');
    expect(chart(disabled).unreached).toEqual(['b/detour', 'a/after_detour']);
  });

  it('should explore a state once, whatever the order its values were set in', () => {
    const result = chart(
      story([
        event('a', 'start', 'NOT g.x', {XY: ['g.x = true', 'g.y = true'], YX: ['g.y = true', 'g.x = true']}),
        event('a', 'next', 'g.x AND g.y', {Continue: ['g.done = true']}),
        event('end', 'end', 'g.done'),
      ]),
      {},
    );
    expect(result.stories).toBe(1);
  });

  it('should ignore values no condition reads', () => {
    const result = chart(
      story([
        event('a', 'start', 'NOT g.started', {Rich: ['g.started = true', 'r.gold = 10'], Poor: ['g.started = true']}),
        event('a', 'next', 'g.started', {Continue: ['g.done = true']}),
        event('end', 'end', 'g.done'),
      ]),
      {},
    );
    expect(result.stories).toBe(1);
  });

  it('should not merge states that differ in a value a condition reads', () => {
    const result = chart(
      story([
        event('a', 'start', 'NOT g.started', {Rich: ['g.started = true', 'r.gold = 10'], Poor: ['g.started = true']}),
        event('a', 'next', 'g.started', {Continue: ['g.done = true']}),
        event('a', 'rich_ending', 'g.done AND r.gold > 5'),
        event('end', 'end', 'g.done'),
      ]),
      {},
    );
    expect(result.endings).toEqual({'a/rich_ending': 1, 'end/end': 1});
  });
});

describe('serializeState()', () => {
  it('should not depend on key order', () => {
    expect(serializeState({b: 1, a: {d: [1, {f: 2, e: 3}], c: null}})).toBe(
      '{"a":{"c":null,"d":[1,{"e":3,"f":2}]},"b":1}',
    );
    expect(serializeState({foo: 'bar', bar: 1})).toBe(serializeState({bar: 1, foo: 'bar'}));
  });
});
