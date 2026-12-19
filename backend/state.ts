import type {Resource, State} from '../types.ts';

export function generateDefaultState(resources: Record<string, Resource> | undefined, storylineSlugs: string[]): State {
  const defaultResources: Record<string, unknown> = {};
  Object.keys(resources || {}).forEach(key => defaultResources[key] = resources![key].default);
  const defaultStorylines: Record<string, Record<string, unknown>> = {};
  storylineSlugs.forEach(key => defaultStorylines[key] = {});
  return {
    global: {},
    resources: defaultResources,
    storylines: defaultStorylines,
  };
}
