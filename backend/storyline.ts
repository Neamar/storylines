import fs from 'node:fs';
import path from 'node:path';
import * as helpers from './helpers.ts';

export interface Entry {
  slug: string;
  path: string;
}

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
 * Turn the names into slugs, dropping an ordering prefix such as `01-`
 * @throws on a name that isn't a slug, or two names giving the same slug
 */
function toEntries(dir: string, names: string[], kind: string): Entry[] {
  const entries = new Map<string, string>();
  for (const name of names) {
    const slug = name.replace(/^\d+-/, '');
    if (!helpers.isSlug(slug)) {
      throw new Error(`'${path.join(dir, name)}': ${kind} name must be a slug, optionally prefixed by digits and '-'`);
    }
    const other = entries.get(slug);
    if (other) {
      throw new Error(`'${other}' and '${name}' in '${dir}' both give the slug '${slug}'`);
    }
    entries.set(slug, name);
  }
  return [...entries]
    .map(([slug, name]) => ({slug, path: path.join(dir, name)}))
    .sort((a, b) => a.slug.localeCompare(b.slug));
}

/**
 * Retrieve all the storylines available within `storyPath`
 * @return every storyline, with its slug and folder
 */
export function getStorylines(storyPath: string, storylinesFolder: string): Entry[] {
  const dir = path.join(storyPath, storylinesFolder);
  if (!isValidDir(dir)) {
    throw new Error(`'${dir}' is not a valid directory`);
  }
  const names = fs
    .readdirSync(dir)
    .filter((name) => !name.startsWith('.') && fs.lstatSync(path.join(dir, name)).isDirectory());
  return toEntries(dir, names, 'storyline folder');
}

/**
 * Retrieve all the events available within a storyline folder
 * @return every event, with its slug and file
 */
export function getEvents(storylineDir: string): Entry[] {
  if (!isValidDir(storylineDir)) {
    throw new Error(`'${storylineDir}' is not a valid directory`);
  }
  const names = fs
    .readdirSync(storylineDir)
    .filter((name) => name.endsWith('.md') && name !== 'README.md')
    .map((name) => name.slice(0, -'.md'.length));
  return toEntries(storylineDir, names, 'event file').map((e) => ({...e, path: `${e.path}.md`}));
}
