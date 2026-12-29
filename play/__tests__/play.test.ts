import {describe, expect, it} from 'vitest';
import {parseCondition, parseOperation} from '../../backend/expressions.ts';
import type {StoryBundle} from '../../types.ts';
import {htmlToText, play} from '../index.ts';

const story: StoryBundle = {
  version: 1,
  story_title: 't',
  locale: 'en_GB',
  story_description: '',
  resources: {},
  default_state: {global: {}, resources: {}, storylines: {main: {}}},
  _source: '',
  events: [
    {
      storyline: 'main',
      event: 'start',
      description: ['Start'],
      repeatable: false,
      on_display: [],
      trigger: {weight: 1, condition: parseCondition('NOT g.test == false')},
      actions: {OK: {operations: [parseOperation('g.test = false')]}},
    },
    {
      storyline: 'main',
      event: 'end',
      description: ['End'],
      repeatable: false,
      on_display: [],
      trigger: {weight: 1, condition: parseCondition('g.test == false')},
    },
  ],
};

describe('htmlToText()', () => {
  it('should turn compiled HTML back into text', () => {
    expect(
      htmlToText(
        '<p>Hello <em>you</em>&hellip;</p>\n<blockquote>\n<p>« Oui&nbsp;! »</p>\n</blockquote>\n<ul>\n<li>a &amp; b</li>\n</ul>',
      ),
    ).toBe('Hello *you*…\n\n> « Oui ! »\n\n- a & b');
  });
});

describe('play()', () => {
  it('should follow choices and list the next ones', () => {
    const result = play(story, {choices: []});
    expect(result.transcript).toContain('Available choices:\n  [0] OK');
    expect(result.ended).toBe(false);
  });

  it('should apply the chosen actions', () => {
    const result = play(story, {choices: [0]});
    expect(result.transcript).toContain('> [0] OK');
    expect(result.state.global.test).toBe(false);
    expect(result.transcript).toMatch(/## main\/end\n\nEnd\n\n\(end of the story\)$/);
    expect(result.ended).toBe(true);
  });

  it('should print the action text before the next event', () => {
    const start = {...story.events[0], actions: {OK: {...story.events[0].actions!.OK, text: ['Done.']}}};
    const result = play({...story, events: [start, story.events[1]]}, {choices: [0]});
    expect(result.transcript).toContain('> [0] OK\n\n  g.test: (unset) → false\n\nDone.\n\n## main/end');
  });

  it('should print what each choice and each on_display changed', () => {
    const start = {...story.events[0], on_display: [parseOperation('r.gold = 5')]};
    const ops = ['r.gold -= 2', '"a" APPEND TO s.main.list', 'g.test = false'].map((o) => parseOperation(o));
    start.actions = {OK: {operations: ops}};
    const withState = {...story, default_state: {...story.default_state, storylines: {main: {list: []}}}};
    const result = play({...withState, events: [start, story.events[1]]}, {choices: [0]});
    expect(result.transcript).toMatch(/^## main\/start\n\n {2}r\.gold: \(unset\) → 5\n\nStart/);
    expect(result.transcript).toContain(
      '> [0] OK\n\n  g.test: (unset) → false\n  r.gold: 5 → 3\n  s.main.list: [] → ["a"]\n\n## main/end',
    );
  });

  it('should print notes and characters', () => {
    const start = {...story.events[0], on_display: [parseOperation('NOTE "Hello"')]};
    start.actions = {
      OK: {operations: ['g.test = false', 'CHARACTER "Olrik" "Bodyguard"'].map((o) => parseOperation(o))},
    };
    const result = play({...story, events: [start, story.events[1]]}, {choices: [0]});
    expect(result.transcript).toMatch(/^## main\/start\n\n {2}NOTE Hello\n\nStart/);
    expect(result.transcript).toContain(
      '> [0] OK\n\n  g.test: (unset) → false\n\n  CHARACTER Olrik: Bodyguard\n\n## main/end',
    );
  });

  it('should only print from the given event', () => {
    expect(play(story, {choices: [0], from: 'last'}).transcript).toBe('## main/end\n\nEnd\n\n(end of the story)');
    expect(play(story, {choices: [0], from: 'main/end'}).transcript).toMatch(/^## main\/end/);
    expect(play(story, {choices: [], from: 'last'}).transcript).toMatch(/^## main\/start[\s\S]*\[0\] OK$/);
  });

  it('should report a --from event never displayed', () => {
    const result = play(story, {choices: [], from: 'main/end'});
    expect(result.error).toBe('Event main/end was never displayed');
  });

  it('should set the initial state before playing, without printing it as a change', () => {
    const result = play(story, {choices: [], set: ['g.test=false', 'r.gold=10', 'g.cook=fox', 'g.name="a b"']});
    expect(result.transcript).toMatch(/^## main\/end\n\nEnd/);
    expect(result.state.global).toEqual({test: false, cook: 'fox', name: 'a b'});
    expect(result.state.resources.gold).toBe(10);
  });

  it('should report an invalid --set', () => {
    expect(play(story, {choices: [], set: ['nope']}).error).toMatch(/Invalid --set 'nope'/);
    expect(play(story, {choices: [], set: ['s.missing.x = 1']}).error).toMatch(/non-existing path/);
  });

  it('should list disabled choices and refuse them', () => {
    const disabled = structuredClone(story);
    disabled.events[0].actions!.Bribe = {operations: [], enabled: parseCondition('g.rich')};
    expect(play(disabled, {choices: []}).transcript).toContain('  [0] OK\n  [1] (disabled) Bribe');
    expect(play(disabled, {choices: [1]}).error).toBe('Choice 1 is disabled here');
  });

  it('should report invalid choices without losing the transcript', () => {
    const result = play(story, {choices: [3]});
    expect(result.error).toMatch(/Choice 3 doesn't exist here, valid choices are 0 to 0/);
    expect(result.transcript).toMatch(/^## main\/start/);
  });
});
