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
    const start = {...story.events[0], actions: {OK: {...story.events[0].actions!.OK, text: '<p>Done.</p>'}}};
    const result = play({...story, events: [start, story.events[1]]}, {choices: [0]});
    expect(result.transcript).toContain('> [0] OK\n\nDone.\n\n## main/end');
  });

  it('should report invalid choices without losing the transcript', () => {
    const result = play(story, {choices: [3]});
    expect(result.error).toMatch(/Choice 3 doesn't exist here, valid choices are 0 to 0/);
    expect(result.transcript).toMatch(/^## main\/start/);
  });
});
