import {describe, expect, it} from 'vitest';
import {parseText} from '../text.ts';

const ctx = {storyline: 'main'};
const cond = (path: string) => ({
  _type: 'atomic_condition',
  lhs: {_type: 'state', data: path.split('.')},
  operator: '==',
  rhs: true,
});

describe('parseText()', () => {
  it('should keep plain Markdown as is', () => {
    expect(parseText('*Hello*, "captain" -- 3 > 2', ctx)).toEqual(['*Hello*, "captain" -- 3 > 2']);
    expect(parseText('', ctx)).toEqual([]);
  });

  it('should parse values with their full path', () => {
    expect(parseText('Hi {{ g.name }}{{sl.title}}!', ctx)).toEqual([
      'Hi ',
      {_type: 'state', data: ['global', 'name']},
      {_type: 'state', data: ['storylines', 'main', 'title']},
      '!',
    ]);
  });

  it('should parse if, elif and else, with conditions untouched by Markdown', () => {
    expect(parseText('A {% if "Olrik" IN g.crew %}B{% elif g.x %}C{% else %}D{% endif %} E', ctx)).toEqual([
      'A ',
      {
        _type: 'if',
        branches: [
          {
            condition: {
              _type: 'atomic_condition',
              lhs: 'Olrik',
              operator: 'IN',
              rhs: {_type: 'state', data: ['global', 'crew']},
            },
            parts: ['B'],
          },
          {condition: cond('global.x'), parts: ['C']},
        ],
        else: ['D'],
      },
      ' E',
    ]);
  });

  it('should nest blocks', () => {
    expect(parseText('{% if g.a %}{% if g.b %}AB{% endif %}A{% endif %}', ctx)).toEqual([
      {
        _type: 'if',
        branches: [
          {
            condition: cond('global.a'),
            parts: [{_type: 'if', branches: [{condition: cond('global.b'), parts: ['AB']}]}, 'A'],
          },
        ],
      },
    ]);
  });

  it('should remove the line of a tag alone on its line', () => {
    expect(parseText('Start\n  {% if g.a %}\nA\n{% endif %}\nEnd', ctx)).toEqual([
      'Start\n',
      {_type: 'if', branches: [{condition: cond('global.a'), parts: ['A\n']}]},
      'End',
    ]);
  });

  it.each([
    ['{{ name }}', /Invalid template '\{\{ name \}\}'/],
    ['{% if %}x{% endif %}', /Invalid tag '\{% if %\}'/],
    ['{% if g.a = 1 %}x{% endif %}', /Invalid tag .*Use '==' to compare/],
    ['{% if g.a %}x', /Missing '\{% endif %\}'/],
    ['x{% endif %}', /'endif' without 'if'/],
    ['{% else %}', /'else' without 'if'/],
    ['{% elif g.a %}', /'elif' without 'if'/],
    ['{% if g.a %}{% else %}{% elif g.b %}{% endif %}', /'elif' can't come after 'else'/],
    ['{% if g.a %}{% else %}{% else %}{% endif %}', /only have one 'else'/],
    ['{% if g.a %}{% else g.b %}{% endif %}', /'else' takes no condition/],
    ['{% for x in g.list %}', /expected if, elif, else or endif/],
  ])('should reject %s', (text, error) => {
    expect(() => parseText(text, ctx)).toThrow(error);
  });
});
