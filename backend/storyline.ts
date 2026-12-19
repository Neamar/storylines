import fs from 'node:fs';
import path from 'node:path';
import * as helpers from './helpers.ts';

function isValidDir(dirpath: string): boolean {
  try {
    return fs.lstatSync(dirpath).isDirectory();
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') {
      return false;
    }
    throw e;
  }
}

/**
 * Retrieve all the storylines available within `storyPath`
 * @return an array of every storyline slug
 */
export function getStorylinesSlugs(storyPath: string, storylinesFolder: string): string[] {
  const dir = path.join(storyPath, storylinesFolder);
  if (!isValidDir(dir)) {
    throw new Error(`'${dir}' is not a valid directory`);
  }
  return fs
    .readdirSync(dir)
    .filter((name) => helpers.isSlug(name) && fs.lstatSync(path.join(dir, name)).isDirectory())
    .sort();
}

/**
 * Retrieve all the events available within the specified storyline
 * @return an array of every event slug
 */
export function getEventsSlugs(storyPath: string, storylinesFolder: string, storylineSlug: string): string[] {
  const dir = path.join(storyPath, storylinesFolder, storylineSlug);

  if (!helpers.isSlug(storylineSlug)) {
    throw new Error(`'${storylineSlug}' is not a slug`);
  }

  if (!isValidDir(dir)) {
    throw new Error(`'${dir}' is not a valid directory`);
  }

  return fs
    .readdirSync(dir)
    .filter((name) => {
      const nameParts = name.split('.');
      return nameParts.length === 2 && helpers.isSlug(nameParts[0]) && nameParts[1] === 'md';
    })
    .map((name) => name.split('.')[0])
    .sort();
}
