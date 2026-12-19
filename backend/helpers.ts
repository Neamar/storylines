import frontMatterModule from 'front-matter';

const SLUG_REGEX = /^[a-z][a-z0-9_]*$/;

export function isSlug(potentialSlug: unknown): boolean {
  return typeof potentialSlug === 'string' && SLUG_REGEX.test(potentialSlug);
}

/**
 * Validate that a key exists and is of the right type
 * @param object the object containing the key/value
 * @param keyName the name of the object's key to validate
 * @param keyType the type expected for the key, null if no expectations
 * @param msgNotFound error message if the key does not exist; null to accept a missing key
 * @throws on key does not exist or the type is wrong
 */
export function validateKeyType(
  object: Record<string, unknown>,
  keyName: string,
  keyType: string | string[] | null,
  msgNotFound?: string | null,
): void {
  let objectKeyType: string = typeof object[keyName];
  if (objectKeyType === 'undefined') {
    if (msgNotFound === null) {
      // User has instructed not to warn when not found
      return;
    }
    throw new Error(msgNotFound || `'${keyName}' doesn't exist`);
  }

  if (isSlug(object[keyName])) {
    objectKeyType = 'slug';
  } else if (Array.isArray(object[keyName])) {
    objectKeyType = 'array';
  }

  const expected = keyType === null ? null : ([] as string[]).concat(keyType);
  // A slug is also a string
  if (expected && !expected.includes(objectKeyType) && !(objectKeyType === 'slug' && expected.includes('string'))) {
    throw new Error(`${keyName} should be of type '${keyType}', not '${objectKeyType}'`);
  }
}

// front-matter's types declare an ES default export, but the package is CommonJS
export const frontMatter = frontMatterModule as unknown as typeof frontMatterModule.default;
