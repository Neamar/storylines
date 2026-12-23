import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {describe, expect, it} from 'vitest';
import * as storyline from '../storyline.ts';

const mocks = `${import.meta.dirname}/mocks`;

/** Create a temporary folder holding `files` (a trailing `/` makes a folder) */
function tmpDir(files: string[]): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'storylines-'));
  for (const file of files) {
    const full = path.join(dir, file);
    if (file.endsWith('/')) {
      fs.mkdirSync(full, {recursive: true});
    } else {
      fs.mkdirSync(path.dirname(full), {recursive: true});
      fs.writeFileSync(full, '');
    }
  }
  return dir;
}

describe('storyline file', () => {
  describe('getStorylines()', () => {
    it('should read storylines from disk', () => {
      expect(storyline.getStorylines(mocks, 'storylines')).toEqual([
        {slug: 'test_storyline_1', path: `${mocks}/storylines/test_storyline_1`},
        {slug: 'test_storyline_2', path: `${mocks}/storylines/test_storyline_2`},
      ]);
    });

    it('should throw if storylines folder is missing', () => {
      expect(() => storyline.getStorylines(`${mocks}/storylines`, 'invalid_storylines')).toThrow(
        /invalid_storylines' is not a valid directory/i,
      );
    });

    it('should drop a numeric prefix and sort by slug', () => {
      const dir = tmpDir(['10-zeta/', '02-beta/', 'alpha/', 'README.md', '.git/']);
      expect(storyline.getStorylines(dir, '.').map((s) => [s.slug, path.basename(s.path)])).toEqual([
        ['alpha', 'alpha'],
        ['beta', '02-beta'],
        ['zeta', '10-zeta'],
      ]);
    });

    it('should throw on a folder whose name is not a slug', () => {
      expect(() => storyline.getStorylines(tmpDir(['Embarquement/']), '.')).toThrow(/Embarquement'.+must be a slug/);
    });

    it('should throw when two folders give the same slug', () => {
      expect(() => storyline.getStorylines(tmpDir(['1-intro/', 'intro/']), '.')).toThrow(/both give the slug 'intro'/);
    });
  });

  describe('getEvents()', () => {
    it('should read events from disk', () => {
      expect(storyline.getEvents(`${mocks}/storylines/test_storyline_1`)).toEqual([
        {slug: 'event_1_1', path: `${mocks}/storylines/test_storyline_1/event_1_1.md`},
        {slug: 'event_1_2', path: `${mocks}/storylines/test_storyline_1/event_1_2.md`},
      ]);
    });

    it('should throw if storyline folder does not exist', () => {
      expect(() => storyline.getEvents(`${mocks}/storylines/invalid_storyline`)).toThrow(
        /invalid_storyline' is not a valid directory/i,
      );
    });

    it('should drop a numeric prefix, and ignore README.md and other extensions', () => {
      const dir = tmpDir(['1-introduction.md', '01-intro.md', 'end.md', 'README.md', 'notes.txt']);
      expect(storyline.getEvents(dir).map((e) => [e.slug, path.basename(e.path)])).toEqual([
        ['end', 'end.md'],
        ['intro', '01-intro.md'],
        ['introduction', '1-introduction.md'],
      ]);
    });

    it.each(['1-Introduction.md', 'intro-duction.md', '_notes.md', 'a.b.md'])(
      'should throw on %s, which is not a slug',
      (name) => {
        expect(() => storyline.getEvents(tmpDir([name]))).toThrow(/must be a slug/);
      },
    );

    it('should throw when two files give the same slug', () => {
      expect(() => storyline.getEvents(tmpDir(['1-intro.md', '2-intro.md']))).toThrow(/both give the slug 'intro'/);
    });
  });
});
