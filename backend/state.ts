import type {Resource, State} from '../types.ts';

export function generateDefaultState(resources: Record<string, Resource> | undefined, storylineSlugs: string[]): State {
  return {
    global: {},
    resources: Object.fromEntries(Object.entries(resources || {}).map(([key, resource]) => [key, resource.default])),
    storylines: Object.fromEntries(storylineSlugs.map((key) => [key, {}])),
  };
}
