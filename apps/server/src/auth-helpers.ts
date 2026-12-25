import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { hash as argonHash, verify as argonVerify } from '@node-rs/argon2';

export function sha256(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

export function newOpaqueToken(prefix: string): string {
  return `${prefix}_${randomBytes(32).toString('base64url')}`;
}

export async function hashPassword(password: string): Promise<string> {
  // algorithm 2 = Argon2id (see @node-rs/argon2 index.d.ts, Algorithm enum)
  return argonHash(password, { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 });
}

export async function verifyPassword(hashValue: string, password: string): Promise<boolean> {
  try {
    return await argonVerify(hashValue, password);
  } catch {
    return false;
  }
}

export function newUserId(): string {
  return randomUUID();
}

export function passwordHashPlaceholder(): string {
  return `!unloginable!${randomBytes(16).toString('hex')}`;
}
