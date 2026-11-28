import { ForbiddenException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { requireHttps } from './require-https.middleware.js';

const run = (enabled: boolean, request: Partial<Request>): unknown => {
  const next = vi.fn();
  requireHttps(enabled)(request as Request, {} as Response, next);
  return next.mock.calls[0]?.[0];
};

describe('requireHttps', () => {
  it.each([
    ['disabled (development)', false, { secure: false, path: '/users' }],
    ['a TLS request', true, { secure: true, path: '/users' }],
    ['the liveness probe over HTTP', true, { secure: false, path: '/health' }],
  ])('lets through %s', (_label, enabled, request) => {
    expect(run(enabled, request)).toBeUndefined();
  });

  it.each(['/users', '/docs', '/auth/login'])(
    'rejects plain HTTP on %s when deployed',
    (path) => {
      expect(run(true, { secure: false, path })).toBeInstanceOf(
        ForbiddenException,
      );
    },
  );
});
