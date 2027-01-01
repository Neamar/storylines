import {describe, expect, it} from 'vitest';
import {parseCondition, parseOperation} from '../../backend/expressions.ts';
import {parseText} from '../../backend/text.ts';
import type {StoryBundle, StoryEvent} from '../../types.ts';
import {checkStory, listEndings} from '../index.ts';

const ctx = {storyline: 'main'};

function event(
  name: string,
  options: {
    condition?: string;
    on_display?: string[];
    actions?: Record<string, string[]>;
    repeatable?: boolean;
  },
): StoryEvent {
  const trigger = {condition: parseCondition(options.condition ?? 'NOT sl.never_set_ok', ctx), weight: 1};
  return {
    storyline: 'main',
    event: name,
    description: [],
    repeatable: options.repeatable ?? false,
    on_display: (options.on_display || []).map((o) => parseOperation(o, ctx)),
    trigger,
    actions: Object.fromEntries(
      Object.entries(options.actions || {}).map(([name, ops]) => [
        name,
        {operations: ops.map((o) => parseOperation(o, ctx))},
      ]),
    ),
  };
}

function story(...events: StoryEvent[]): StoryBundle {
  return {
    version: 1,
    story_title: 't',
    locale: 'en_GB',
    story_description: '',
    resources: {gold: {description: '', format: '%s', display_name: 'Gold', default: 0}},
    events,
    default_state: {global: {}, resources: {gold: 0}, storylines: {main: {}}},
    _source: '',
  };
}

// Sets the flag used by default conditions, so it doesn't show up in every test
const base = event('base', {actions: {ok: ['sl.never_set_ok = true']}});

function messages(s: StoryBundle) {
  return checkStory(s).map((i) => `${i.level} ${i.event}: ${i.message}`);
}

describe('checkStory()', () => {
  it('should accept a consistent story', () => {
    expect(
      messages(story(base, event('a', {condition: 'sl.started AND r.gold > 1', on_display: ['sl.started = true']}))),
    ).toEqual([]);
  });

  it('should report variables read but never set', () => {
    expect(messages(story(base, event('a', {condition: 'sl.strated'})))).toEqual([
      'error main/a: sl.strated is read but never set anywhere (typo?)',
    ]);
  });

  it('should report text reading variables never set', () => {
    const a = event('a', {});
    a.description = parseText('{{ sl.nmae }}{% if sl.flga %}{% elif sl.ok %}{% else %}{{ sl.lsat }}{% endif %}', ctx);
    expect(messages(story(base, a))).toEqual([
      'error main/a: sl.nmae is read but never set anywhere (typo?)',
      'error main/a: sl.flga is read but never set anywhere (typo?)',
      'error main/a: sl.ok is read but never set anywhere (typo?)',
      'error main/a: sl.lsat is read but never set anywhere (typo?)',
    ]);
  });

  it('should report action text templates reading variables never set', () => {
    const a = event('a', {});
    a.actions = {OK: {operations: [], text: parseText('{{ sl.nmae }}', ctx)}};
    expect(messages(story(base, a))).toEqual(['error main/a: sl.nmae is read but never set anywhere (typo?)']);
  });

  it('should report action enabled conditions reading variables never set', () => {
    const a = event('a', {});
    a.actions = {OK: {operations: [], enabled: parseCondition('sl.redy', ctx)}};
    expect(messages(story(base, a))).toEqual(['error main/a: sl.redy is read but never set anywhere (typo?)']);
  });

  it('should consider a write to a parent or child path as setting the variable', () => {
    expect(
      messages(
        story(
          base,
          event('a', {
            condition: '"x" IN g.list AND g.crew.olrik == 1',
            on_display: ['g.list = []', 'g.crew.olrik = 1'],
          }),
        ),
      ),
    ).toEqual([]);
  });

  it('should report compound operations on variables never initialised', () => {
    expect(messages(story(base, event('a', {condition: 'g.count > 1', on_display: ['g.count += 1']})))).toEqual([
      "error main/a: global.count is modified but never initialised with '=', this will crash at runtime",
    ]);
    expect(
      messages(
        story(
          base,
          event('a', {condition: 'g.count > 1', on_display: ['g.count ||= 0', 'g.count += 1', 'r.gold += 1']}),
        ),
      ),
    ).toEqual([]);
  });

  it('should report unknown resources and storylines', () => {
    expect(messages(story(base, event('a', {on_display: ['r.silver = 1', 's.other.x = 1']})))).toEqual([
      "error main/a: resources.silver: 'silver' is not a resource declared in storyline.config.yml",
      "error main/a: storylines.other.x: there is no 'other' storyline",
      'warning main/a: storylines.other.x is set but never read',
    ]);
  });

  it('should warn about variables set but never read, except resources', () => {
    expect(messages(story(base, event('a', {on_display: ['sl.dead = true', 'r.gold = 3']})))).toEqual([
      'warning main/a: sl.dead is set but never read',
    ]);
  });

  it('should count NOTE and CHARACTER values as reads', () => {
    expect(
      messages(story(base, event('a', {on_display: ['sl.bio = "x"', 'NOTE sl.bio', 'CHARACTER "Olrik" sl.typo']}))),
    ).toEqual(['error main/a: sl.typo is read but never set anywhere (typo?)']);
  });

  it('should count the variables of an operation condition as reads', () => {
    expect(
      messages(story(base, event('a', {on_display: ['sl.seen = true', 'r.gold += 1 IF sl.seen AND sl.typo']}))),
    ).toEqual(['error main/a: sl.typo is read but never set anywhere (typo?)']);
  });

  it('should warn about repeatable events without trigger condition', () => {
    const loop = event('loop', {repeatable: true});
    delete loop.trigger.condition;
    expect(messages(story(base, loop))).toEqual([
      'warning main/loop: repeatable event with no operation changing its trigger condition: it may loop forever',
    ]);
  });

  it('should warn about repeatable events that never change their condition', () => {
    expect(messages(story(base, event('loop', {repeatable: true, condition: 'r.gold >= 0'})))).toEqual([
      'warning main/loop: repeatable event with no operation changing its trigger condition: it may loop forever',
    ]);
    expect(
      messages(
        story(base, event('loop', {repeatable: true, condition: 'r.gold >= 0', actions: {spend: ['r.gold -= 1']}})),
      ),
    ).toEqual([]);
  });
});

describe('listEndings()', () => {
  it('should list events without actions', () => {
    expect(listEndings(story(base, event('end', {})))).toEqual(['main/end']);
  });
});
