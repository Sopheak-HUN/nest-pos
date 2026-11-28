import { createHash, timingSafeEqual } from 'node:crypto';

const digest = (value: string): Buffer =>
  createHash('sha256').update(value, 'utf8').digest();

/**
 * Holds the set of currently valid API keys and checks candidates in
 * constant time.
 *
 * Every key is reduced to a fixed-length SHA-256 digest first, so
 * `timingSafeEqual` always compares equal-length buffers and the comparison
 * time reveals neither the key's content nor its length. `.some` stops at the
 * first match, which only reveals *that* a key matched, never which bytes did.
 *
 * Several keys can be active at once: deploy the new key next to the old
 * one, ship the mobile release, then remove the old key (rotation).
 */
export class ApiKeyMatcher {
  private readonly digests: readonly Buffer[];

  constructor(keys: readonly string[]) {
    this.digests = [...new Set(keys)].map(digest);
  }

  matches(candidate: string | undefined): boolean {
    if (candidate === undefined || candidate.length === 0) return false;
    const candidateDigest = digest(candidate);
    return this.digests.some((known) =>
      timingSafeEqual(known, candidateDigest),
    );
  }
}
