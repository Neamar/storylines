import type {StoryBundle, StoryEvent} from '../types.ts';
import * as configTools from './config.ts';
import * as eventTools from './event.ts';
import * as stateTools from './state.ts';
import * as storylineTools from './storyline.ts';

export function storyBundle(storyPath: string, storyConfigFile: string, storylinesFolder: string): StoryBundle {
  const storyConfig = configTools.getConfig(storyPath, storyConfigFile);

  const storylines = storylineTools.getStorylines(storyPath, storylinesFolder);
  const events: StoryEvent[] = storylines.flatMap((storyline) =>
    storylineTools
      .getEvents(storyline.path)
      .map((event) => eventTools.getEvent(event.path, storyline.slug, event.slug)),
  );

  return {
    ...storyConfig,
    events,
    default_state: stateTools.generateDefaultState(
      storyConfig.resources,
      storylines.map((s) => s.slug),
    ),
    // 'Stamp' the story (makes searching within Github easier)
    _source: 'https://github.com/Neamar/storylines',
  };
}
