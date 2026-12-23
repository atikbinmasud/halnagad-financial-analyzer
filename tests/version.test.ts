import { expect, it } from 'vitest';
// @ts-expect-error plain JS build script
import { nextVersion } from '../scripts/version.mjs';

it('uses package.json when it is newer than every release', () => {
  expect(nextVersion('1.3.0', ['v1.0', 'v1.1', 'v1.2.9'])).toBe('1.3.0');
  expect(nextVersion('1.0.0', [])).toBe('1.0.0');
});
it('otherwise raises the last number of the newest release', () => {
  expect(nextVersion('1.3.0', ['v1.3.0'])).toBe('1.3.1');
  expect(nextVersion('1.3.0', ['v1.3.10', 'v1.3.9', 'other'])).toBe('1.3.11');
  expect(nextVersion('1.1.0', ['v1.1'])).toBe('1.1.1');
});
it('rejects a malformed version', () => { expect(() => nextVersion('next', [])).toThrow(); });
