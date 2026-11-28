import { ApiKeyMatcher } from './api-key-matcher.js';

describe('ApiKeyMatcher', () => {
  const matcher = new ApiKeyMatcher([
    'key-one-aaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    'key-two-bbbbbbbbbbbbbbbbbbbbbbbbbbbb',
  ]);

  it.each([
    ['first active key', 'key-one-aaaaaaaaaaaaaaaaaaaaaaaaaaaa', true],
    [
      'second active key (rotation)',
      'key-two-bbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      true,
    ],
    ['unknown key', 'key-three-cccccccccccccccccccccccccc', false],
    ['different length', 'short', false],
    ['empty string', '', false],
    ['undefined', undefined, false],
  ])('%s → %s', (_label, candidate, expected) => {
    expect(matcher.matches(candidate)).toBe(expected);
  });

  it('rejects everything when no keys are configured', () => {
    expect(new ApiKeyMatcher([]).matches('anything')).toBe(false);
  });
});
