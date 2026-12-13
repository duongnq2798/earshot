import { createHash } from 'node:crypto';
import { RULES_VERSION } from '@earshot/engine';

/** Cache and change key for a note: the same text under the same rules gives the same hash. */
export function contentHash(text: string): string {
  return createHash('sha256').update(`${RULES_VERSION}\n${text}`).digest('hex');
}
