import { isVerboseLevel, resolveLogLevel } from './log-level.js';

describe('resolveLogLevel', () => {
  it.each([
    ['development, unset', 'development', undefined, 'debug'],
    ['no NODE_ENV, unset', undefined, undefined, 'debug'],
    ['test, unset', 'test', undefined, 'debug'],
    ['staging, unset', 'staging', undefined, 'info'],
    ['production, unset', 'production', undefined, 'info'],
    ['explicit value wins', 'development', 'warn', 'warn'],
    ['explicit silent', 'test', 'silent', 'silent'],
    ['unknown value falls back', 'production', 'loud', 'info'],
  ])('%s -> %s', (_label, nodeEnv, raw, expected) => {
    expect(resolveLogLevel(nodeEnv, raw)).toBe(expected);
  });
});

describe('isVerboseLevel', () => {
  it.each([
    ['debug', true],
    ['trace', true],
    ['info', false],
    ['silent', false],
  ] as const)('%s -> %s', (level, expected) => {
    expect(isVerboseLevel(level)).toBe(expected);
  });
});
