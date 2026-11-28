/**
 * Pure helpers that turn raw `process.env` strings into typed values.
 * `env.validation.ts` has already guaranteed the shape by the time these run.
 */

export const parseList = (raw: string | undefined): string[] =>
  (raw ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);

export const parseBoolean = (
  raw: string | boolean | undefined,
  fallback = false,
): boolean => {
  if (typeof raw === 'boolean') return raw;
  if (raw === undefined || raw.trim() === '') return fallback;
  return ['true', '1', 'yes'].includes(raw.trim().toLowerCase());
};

export const parseInteger = (
  raw: string | number | undefined,
  fallback: number,
): number => {
  const value = typeof raw === 'number' ? raw : Number.parseInt(raw ?? '', 10);
  return Number.isFinite(value) ? value : fallback;
};
