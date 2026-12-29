import {describe, expect, it} from 'vitest';
import * as config from '../config.ts';

describe('config file', () => {
  describe('readStoryConfig()', () => {
    it('should read config from disk', () => {
      var r = config.readStoryConfig(`${import.meta.dirname}/mocks`, 'storyline.config.yml');

      expect(r).toContain('version');
      expect(r).toContain('multiline');
      expect(r).toContain('---');
    });
  });

  describe('buildStoryConfig()', () => {
    it('should fail on invalid config', () => {
      expect(() => config.buildStoryConfig('FAKE')).toThrow(/valid FrontMatter/);
    });

    it('should transform front matter content to a JavaScript object', () => {
      var c = config.buildStoryConfig(`---
version: 1
---
TEST
`);

      expect(c.version).toBe(1);
      expect(c.story_description).toBe('TEST');
    });
  });

  describe('validateConfig()', () => {
    function getBasicConfig() {
      return {version: 1, locale: 'en_GB', story_title: 'TEST', story_description: 'TEST', resources: {}};
    }

    it('should ensure version is present', () => {
      expect(() => config.validateConfig({})).toThrow(/Missing version number/i);
    });

    it('should ensure version is a number', () => {
      expect(() => config.validateConfig({version: 'this should throw an error'})).toThrow(
        /version should be of type 'number', not/i,
      );
    });

    it('should ensure version is supported', () => {
      // For now, version 2 is unsupported
      expect(() => config.validateConfig({version: 2})).toThrow(/Unsupported version. Version should be one of/i);
    });

    it('should ensure locale is present', () => {
      expect(() => config.validateConfig({version: 1})).toThrow(/Missing story locale/i);
    });

    it('should ensure story_title is present', () => {
      expect(() => config.validateConfig({version: 1, locale: 'en_GB'})).toThrow(/Missing story title/i);
    });

    it('should ensure story_title is a string', () => {
      expect(() => config.validateConfig({version: 1, locale: 'en_GB', story_title: 1})).toThrow(
        /story_title should be of type 'string', not/i,
      );
    });

    it('should ensure story_description is present', () => {
      expect(() => config.validateConfig({version: 1, locale: 'en_GB', story_title: 'TEST'})).toThrow(
        /Missing story description/i,
      );
    });

    it('should ensure story_description is a string', () => {
      expect(() =>
        config.validateConfig({version: 1, locale: 'en_GB', story_title: 'TEST', story_description: 1}),
      ).toThrow(/story_description should be of type 'string', not/i);
    });

    it('should ensure resources is present (can be empty)', () => {
      expect(() =>
        config.validateConfig({version: 1, locale: 'en_GB', story_title: 'TEST', story_description: 'TEST'}),
      ).toThrow(/Missing resources definition/i);
    });

    it('should ensure resources is an object', () => {
      expect(() =>
        config.validateConfig({
          version: 1,
          locale: 'en_GB',
          story_title: 'TEST',
          story_description: 'TEST',
          resources: 'this should throw an error',
        }),
      ).toThrow(/resources should be of type 'object', not/i);
    });

    it('should work with the most basic config', () => {
      expect(config.validateConfig(getBasicConfig())).toEqual(getBasicConfig());
    });

    it('should ensure resources keys are correct slugs', () => {
      var c = getBasicConfig();
      c.resources['My resource'] = {};
      expect(() => config.validateConfig(c)).toThrow(/Invalid resource slug/i);

      c = getBasicConfig();
      c.resources.àcôté = {};
      expect(() => config.validateConfig(c)).toThrow(/Invalid resource slug/i);
    });

    it('should ensure resources have a description', () => {
      var c = getBasicConfig();
      c.resources.resource1 = {};
      expect(() => config.validateConfig(c)).toThrow(/Missing resource description/i);
    });

    it('should ensure resources have a format', () => {
      var c = getBasicConfig();
      c.resources.resource1 = {
        description: 'TEST',
      };
      expect(() => config.validateConfig(c)).toThrow(/Missing resource format/i);
    });

    it('should ensure resources have a format containing a %s', () => {
      var c = getBasicConfig();
      c.resources.resource1 = {
        description: 'TEST',
        format: 'INVALID',
      };
      expect(() => config.validateConfig(c)).toThrow(/Invalid resource format; must contain a %s/i);
    });

    it('should ensure resources have a display_name', () => {
      var c = getBasicConfig();
      c.resources.resource1 = {
        description: 'TEST',
        format: '%s',
      };
      expect(() => config.validateConfig(c)).toThrow(/Missing resource display_name/i);
    });

    it('should ensure resources have a default value', () => {
      var c = getBasicConfig();
      c.resources.resource1 = {
        description: 'TEST',
        format: '%s',
        display_name: 'TEST',
      };
      expect(() => config.validateConfig(c)).toThrow(/Missing resource default value/i);
    });

    it('should work with a valid resource', () => {
      var c = getBasicConfig();
      c.resources.resource1 = {
        description: 'TEST',
        format: '%s',
        display_name: 'TEST',
        default: 2,
      };
      expect(config.validateConfig(c)).toEqual(c);
    });

    it('should validate resource min and max', () => {
      const withBounds = (bounds) => {
        const c = getBasicConfig();
        c.resources.resource1 = {description: 'TEST', format: '%s', display_name: 'TEST', default: 50, ...bounds};
        return c;
      };
      expect(config.validateConfig(withBounds({min: 0, max: 100}))).toEqual(withBounds({min: 0, max: 100}));
      expect(() => config.validateConfig(withBounds({min: '0'}))).toThrow(/min must be a number/);
      expect(() => config.validateConfig(withBounds({min: 10, max: 0}))).toThrow(/greater than max/);
      expect(() => config.validateConfig(withBounds({max: 10}))).toThrow(/outside its min and max/);
      expect(() => config.validateConfig(withBounds({min: 0, default: 'a'}))).toThrow(/numeric default/);
    });
  });

  describe('getConfig()', () => {
    it('should read and parse config from disk', () => {
      expect(config.getConfig(`${import.meta.dirname}/mocks`, 'storyline.config.yml')).toEqual({
        version: 1,
        locale: 'en_GB',
        story_title: 'Title for your story',
        story_description: 'Potentially multiline, markdown description of your story',
        resources: {
          resource1: {
            description: 'Resource description',
            format: '%s',
            display_name: 'Resource 1',
            default: 100,
          },
          resource2: {
            description: 'Resource description',
            format: '%s¥',
            display_name: 'Resource 2',
            default: 'ABC',
          },
        },
      });
    });
  });
});
