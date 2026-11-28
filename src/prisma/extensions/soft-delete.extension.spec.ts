import { withSoftDeleteFilter } from './soft-delete.extension.js';

describe('withSoftDeleteFilter', () => {
  it.each([
    ['no where clause', undefined, { deletedAt: null }],
    [
      'an existing filter',
      { email: 'a@b.c' },
      { email: 'a@b.c', deletedAt: null },
    ],
    [
      'explicit "only deleted"',
      { deletedAt: { not: null } },
      { deletedAt: { not: null } },
    ],
    [
      'explicit "include all"',
      { deletedAt: undefined },
      { deletedAt: undefined },
    ],
  ])('handles %s', (_label, input, expected) => {
    expect(withSoftDeleteFilter(input)).toEqual(expected);
  });
});
