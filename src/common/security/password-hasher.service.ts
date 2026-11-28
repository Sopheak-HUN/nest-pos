import { Injectable } from '@nestjs/common';
import argon2 from 'argon2';

/**
 * argon2id password hashing (OWASP recommended parameters:
 * m = 19 MiB, t = 2, p = 1 as the minimum; we use 64 MiB / t = 3).
 * Hashes embed their own parameters, so raising the cost later keeps old
 * hashes verifiable and `needsRehash` tells when to upgrade one at sign-in.
 */
@Injectable()
export class PasswordHasher {
  private readonly options = {
    type: argon2.argon2id,
    memoryCost: 65_536,
    timeCost: 3,
    parallelism: 1,
  } as const;

  /**
   * A valid argon2id hash of a random value. Verifying against it when no
   * user exists makes "unknown email" cost the same time as "wrong password",
   * so response timing does not reveal which emails are registered.
   */
  private readonly dummyHash: Promise<string>;

  constructor() {
    this.dummyHash = argon2.hash(crypto.randomUUID(), this.options);
  }

  hash(plain: string): Promise<string> {
    return argon2.hash(plain, this.options);
  }

  /** Always runs one full verification, even when `hash` is undefined. */
  async verify(plain: string, hash: string | undefined): Promise<boolean> {
    const target = hash ?? (await this.dummyHash);
    const matches = await argon2.verify(target, plain).catch(() => false);
    return hash !== undefined && matches;
  }

  needsRehash(hash: string): boolean {
    return argon2.needsRehash(hash, this.options);
  }
}
