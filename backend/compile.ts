import fs from 'node:fs';
import path from 'node:path';
import type {StoryBundle} from '../types.ts';
import {storyBundle} from './bundle.ts';

export const STORY_CONFIG_FILE = 'storyline.config.yml';
export const STORYLINES_FOLDER = 'storylines';

export function compileStory(storyPath: string): StoryBundle {
  return storyBundle(path.resolve(storyPath), STORY_CONFIG_FILE, STORYLINES_FOLDER);
}

export function compileStoryToFile(storyPath: string, outputPath?: string): void {
  const bundle = compileStory(storyPath);
  if (!outputPath) {
    console.log(JSON.stringify(bundle));
  }
  else {
    fs.writeFileSync(outputPath, JSON.stringify(bundle, null, 2));
  }
}
