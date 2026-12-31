import {describe, expect, it} from 'vitest';
import {parseCondition, parseOperation} from '../../backend/expressions.ts';
import type {StoryBundle, StoryEvent} from '../../types.ts';
import {toHtml} from '../html.ts';
import {chart} from '../index.ts';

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
    expect(Object.keys(result.endings)).toEqual(['end/end']);
    expect(result.endings['end/end']).toBe(result.runs);
    expect(result.unreached).toEqual(['a/never']);
  });

  it('should not follow disabled actions', () => {
    const disabled = structuredClone(branching);
    disabled.events[0].actions!.Detour.enabled = parseCondition('g.never');
    expect(chart(disabled).unreached).toEqual(['b/detour', 'a/after_detour']);
  });

  it('should stop once nothing new shows up, and always give the same result', () => {
    const result = chart(branching, {patience: 50});
    expect(result.runs).toBeLessThan(200);
    expect(result.unfinished).toBe(0);
    expect(chart(branching, {patience: 50})).toMatchObject({runs: result.runs, endings: result.endings});
  });

  it('should find an event hidden behind several choices', () => {
    // 1 story in 32 reaches a/secret
    const steps = [0, 1, 2, 3, 4].map((i) =>
      event('a', `step${i}`, `g.step == ${i}`, {
        Good: [`g.step = ${i + 1}`, 'g.good += 1'],
        Bad: [`g.step = ${i + 1}`],
      }),
    );
    steps[0].trigger.condition = parseCondition('g.step == null');
    steps[0].actions!.Good.operations = ['g.step = 1', 'g.good = 1'].map((o) => parseOperation(o, {storyline: 'a'}));
    steps[0].actions!.Bad.operations = ['g.step = 1', 'g.good = 0'].map((o) => parseOperation(o, {storyline: 'a'}));
    const result = chart(
      story([...steps, event('a', 'secret', 'g.step == 5 AND g.good == 5'), event('end', 'end', 'g.step == 5')]),
    );
    expect(result.unreached).toEqual([]);
  });

  it('should give up on a story that never ends', () => {
    const loop = event('a', 'loop', 'NOT g.never', {Again: []});
    loop.repeatable = true;
    const result = chart(story([loop]), {patience: 3, maxEvents: 20});
    expect(result).toMatchObject({runs: 4, unfinished: 4, endings: {}});
  });
});

describe('detailed chart', () => {
  it('should count the stories seeing each event, and label events with their global and resource changes', () => {
    const {visits, runs, detailedGraph} = chart(branching);
    expect(visits['a/start']).toBe(runs);
    expect(visits['a/left'] + visits['b/detour']).toBe(runs);
    expect(detailedGraph).toContain('<b>a/start</b>');
    expect(detailedGraph).toContain('100% of stories');
    expect(detailedGraph).toContain('<i>started = true, left = true</i>');
  });

  it('should escape action names and leave storyline variables out', () => {
    const {detailedGraph} = chart(
      story([
        event('a', 'start', 'NOT g.done', {'Fish & <chips>': ['s.a.x = 1', 'r.gold += 2', 'g.done = true']}),
        event('end', 'end', 'g.done'),
      ]),
    );
    expect(detailedGraph).toContain('Fish &amp; &lt;chips&gt;');
    expect(detailedGraph).toContain('<i>gold += 2, done = true</i>');
  });

  it('should write list operations as typed, and not grow lists across stories', () => {
    const {detailedGraph} = chart(
      story([
        event('a', 'start', 'NOT g.done', {Go: ['g.list = []', 'APPEND "x" TO g.list', 'g.done = true']}),
        event('end', 'end', 'g.done'),
      ]),
    );
    expect(detailedGraph).toContain('<i>list = [], APPEND "x" TO list, done = true</i>');
  });

  it('should render both views in a web page', async () => {
    const html = await toHtml('My <story>', chart(branching));
    expect(html.match(/<svg/g)).toHaveLength(2);
    expect(html).toContain('My &lt;story&gt;');
    expect(html).not.toContain('<?xml');
  });
});
