import {describe, expect, it} from 'vitest';
import {decodeState, encodeState} from '../../frontend/state-url.ts';

describe('State in URL', () => {
  const state = {
    global: {name: 'Élise « la Brûlée »', list: [1, null]},
    resources: {gold: 10},
    storylines: {s: {}},
    viewed_events: {'s/start': true},
  };

  it('should round-trip a state, accents included, with URL-safe characters only', () => {
    const encoded = encodeState(state);
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeState(encoded)).toEqual(state);
  });

  it('should refuse anything that is not an encoded state', () => {
    expect(() => decodeState('not base64!')).toThrow();
    expect(() => decodeState(encodeState({global: {}}))).toThrow(/missing resources/);
  });
});
