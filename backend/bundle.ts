import path from 'node:path';
import type {StoryBundle, StoryEvent} from '../types.ts';
import * as configTools from './config.ts';
import * as eventTools from './event.ts';
import * as stateTools from './state.ts';
import * as storylineTools from './storyline.ts';

export function storyBundle(storyPath: string, storyConfigFile: string, storylinesFolder: string): StoryBundle {
  const storyConfig = configTools.getConfig(storyPath, storyConfigFile);

  const storylinesSlugs = storylineTools.getStorylinesSlugs(storyPath, storylinesFolder);
  const events: StoryEvent[] = storylinesSlugs.flatMap((storylineSlug) =>
    storylineTools
      .getEventsSlugs(storyPath, storylinesFolder, storylineSlug)
      .map((eventSlug) =>
        eventTools.getEvent(path.join(storyPath, storylinesFolder), storylineSlug, eventSlug, storyConfig),
      ),
  );

  return {
    ...storyConfig,
    events,
    default_state: stateTools.generateDefaultState(storyConfig.resources, storylinesSlugs),
    // 'Stamp' the story (makes searching within Github easier)
    _source: 'https://github.com/Neamar/storylines',
  };
}
