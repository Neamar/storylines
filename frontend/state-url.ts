import type {State} from '../types.ts';

// base64url of the JSON state: short enough for the URL, and not tempting to edit by hand
export function encodeState(state: State): string {
  const bytes = new TextEncoder().encode(JSON.stringify(state));
  const binary = Array.from(bytes, (b) => String.fromCharCode(b)).join('');
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// Throws on anything that is not an encoded state: the URL can be anything
export function decodeState(encoded: string): State {
  const binary = atob(encoded.replace(/-/g, '+').replace(/_/g, '/'));
  const state = JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0))));
  for (const key of ['global', 'resources', 'storylines', 'viewed_events']) {
    if (typeof state?.[key] !== 'object' || state[key] === null) {
      throw new Error(`Invalid state in URL: missing ${key}`);
    }
  }
  return state;
}
