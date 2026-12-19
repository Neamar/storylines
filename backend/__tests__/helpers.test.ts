import {describe, it, expect} from 'vitest';
import * as helpers from '../helpers.ts';


describe('helpers', () => {
  describe('isSlug()', () => {
    it('should return true on a valid slug', () => {
      expect(helpers.isSlug('valid_slug')).toBeTruthy();
    });

    it('should return false on a slug with spaces', () => {
      expect(helpers.isSlug('invalid slug')).toBeFalsy();
    });

    it('should return true on a single lowercase letter', () => {
      expect(helpers.isSlug('x')).toBeTruthy();
    });

    it('should return false on a slug starting with a number', () => {
      expect(helpers.isSlug('1slug')).toBeFalsy();
    });
  });

  describe('validateKeyType', () => {
    it('should work for a simple string case', () => {
      expect(helpers.validateKeyType({'test': ''}, 'test', 'string'));
    });

    it('should work for a simple number case', () => {
      expect(helpers.validateKeyType({'test': 42}, 'test', 'number'));
    });

    it('should work for a simple array case', () => {
      expect(helpers.validateKeyType({'test': []}, 'test', 'array'));
    });

    it('should work for a simple object case', () => {
      expect(helpers.validateKeyType({'test': {}}, 'test', 'object'));
    });

    it('should not work for wrong type', () => {
      expect(() => helpers.validateKeyType({'test': ''}, 'test', 'object')).toThrow(/test should be of type 'object', not 'string'/i);
    });

    it('should throw if the key does not exist', () => {
      expect(() => helpers.validateKeyType({'test': ''}, 'oops', 'object')).toThrow(/'oops' doesn't exist/i);
    });

    it('should throw the error message if specified', () => {
      expect(() => helpers.validateKeyType({'test': ''}, 'oops', 'object', '404 Not Found')).toThrow('404 Not Found');
    });

    it('should accept string if type is null', () => {
      expect(helpers.validateKeyType({'test': ''}, 'test', null, '404 Not Found'));
    });
  });
});
