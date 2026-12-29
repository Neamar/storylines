import fs from 'node:fs';
import type {Resource, StoryConfig} from '../types.ts';
import * as helpers from './helpers.ts';

const SUPPORTED_VERSIONS = [1];

/**
 * Retrieve the YML config for a given story from disk
 * @return raw file content
 */
export function readStoryConfig(storyPath: string, storyConfigFile: string): string {
  return fs.readFileSync(`${storyPath}/${storyConfigFile}`).toString();
}

/**
 * Build story config from YML file
 * @param configContent raw file content
 * @return config object, not validated yet
 */
export function buildStoryConfig(configContent: string): Record<string, unknown> {
  if (!helpers.frontMatter.test(configContent)) {
    throw new Error('Config must be a valid FrontMatter file.');
  }

  const fm = helpers.frontMatter<Record<string, unknown>>(configContent);
  const config = fm.attributes;
  config.story_description = fm.body.trim();
  return config;
}

/**
 * Validate that the resource completes the requirements
 * for a resource object:
 * - have description that is a string
 * - have a format that is a string containing '%s'
 * - have a display name that is a string
 * - have a default value
 * - optionally have numeric min and max, with min <= default <= max
 * @throws on invalid resource
 */
function validateResource(resource: Record<string, unknown>): void {
  helpers.validateKeyType(resource, 'description', 'string', 'Missing resource description');
  helpers.validateKeyType(resource, 'format', 'string', 'Missing resource format');
  if ((resource.format as string).indexOf('%s') === -1) {
    throw new Error('Invalid resource format; must contain a %s');
  }
  helpers.validateKeyType(resource, 'display_name', 'string', 'Missing resource display_name');
  helpers.validateKeyType(resource, 'default', null, 'Missing resource default value');

  for (const key of ['min', 'max']) {
    if (resource[key] !== undefined && typeof resource[key] !== 'number') {
      throw new Error(`Resource ${key} must be a number, not ${JSON.stringify(resource[key])}`);
    }
  }
  const {min = -Infinity, max = Infinity} = resource as {min?: number; max?: number};
  if (min > max) {
    throw new Error(`Resource min (${min}) is greater than max (${max})`);
  }
  if ((min > -Infinity || max < Infinity) && typeof resource.default !== 'number') {
    throw new Error('A resource with min or max must have a numeric default');
  }
  if ((resource.default as number) < min || (resource.default as number) > max) {
    throw new Error(`Resource default (${resource.default}) is outside its min and max`);
  }
}

/**
 * Ensure content is correct
 * @throws on invalid config
 */
export function validateConfig(config: Record<string, unknown>): StoryConfig {
  helpers.validateKeyType(config, 'version', 'number', 'Missing version number');

  if (!SUPPORTED_VERSIONS.includes(config.version as number)) {
    throw new Error(
      `Unsupported version. Version should be one of ${SUPPORTED_VERSIONS.join()}, not ${config.version}`,
    );
  }

  helpers.validateKeyType(config, 'locale', 'string', 'Missing story locale.');
  helpers.validateKeyType(config, 'story_title', 'string', 'Missing story title.');
  helpers.validateKeyType(config, 'story_description', 'string', 'Missing story description.');
  helpers.validateKeyType(config, 'resources', 'object', 'Missing resources definition.');

  const resources = config.resources as Record<string, Record<string, unknown>>;
  const badSlugs = Object.keys(resources).filter((resource) => !helpers.isSlug(resource));
  if (badSlugs.length > 0) {
    throw new Error(`Invalid resource slug: '${badSlugs.join()}'`);
  }
  Object.values(resources).forEach(validateResource);

  return config as unknown as StoryConfig & {resources: Record<string, Resource>};
}

/**
 * Retrieve the config for a given story
 * @return a complete config
 */
export function getConfig(storyPath: string, storyConfigFile: string): StoryConfig {
  return validateConfig(buildStoryConfig(readStoryConfig(storyPath, storyConfigFile)));
}
