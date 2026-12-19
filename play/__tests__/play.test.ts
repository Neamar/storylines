import {describe, expect, it} from 'vitest';
import {parseCondition, parseOperation} from '../../backend/expressions.ts';
import type {StoryBundle} from '../../types.ts';
import {htmlToText, play, seededRandom} from '../index.ts';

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
      description: '<p>Start</p>',
      repeatable: false,
      on_display: [],
      triggers: {hard: {weight: 1, condition: parseCondition('NOT g.test == false')}},
      actions: {OK: {operations: [parseOperation('g.test = false')]}},
    },
    {
      storyline: 'main',
      event: 'end',
      description: '<p>End</p>',
      repeatable: false,
      on_display: [],
      triggers: {hard: {weight: 1, condition: parseCondition('g.test == false')}},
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

describe('seededRandom()', () => {
  it('should be deterministic', () => {
    const a = seededRandom(42);
    const b = seededRandom(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    expect(a()).toBeLessThan(1);
  });
});

describe('play()', () => {
  it('should follow choices and list the next ones', () => {
    const result = play(story, {choices: [], seed: 1});
    expect(result.transcript).toContain('Available choices:\n  [0] OK');
    expect(result.ended).toBe(false);
  });

  it('should apply the chosen actions', () => {
    const result = play(story, {choices: [0], seed: 1});
    expect(result.transcript).toContain('> [0] OK');
    expect(result.state.global.test).toBe(false);
    expect(result.transcript).toMatch(/## main\/end\n\nEnd\n\n\(end of the story\)$/);
    expect(result.ended).toBe(true);
  });

  it('should report invalid choices without losing the transcript', () => {
    const result = play(story, {choices: [3], seed: 1});
    expect(result.error).toMatch(/Choice 3 doesn't exist here, valid choices are 0 to 0/);
    expect(result.transcript).toMatch(/^## main\/start/);
  });
});
