import type { Logger } from '../ports';
import { errorName, isConsentRequest, UserError } from '../services/errors';

export type Reply<T> = { ok: true; data: T } | { ok: false; error: string };

export const GENERIC_ERROR = 'Earshot could not finish this. Nothing was changed. Try again.';

/** Every resolver call answers with data or a safe message; other errors are logged by name. */
export async function respond<T>(
  log: Logger,
  what: string,
  run: () => Promise<T>,
): Promise<Reply<T>> {
  try {
    return { ok: true, data: await run() };
  } catch (error) {
    if (error instanceof UserError) return { ok: false, error: error.message };
    if (isConsentRequest(error)) throw error;
    log.warn(`${what} failed`, { error: errorName(error) });
    return { ok: false, error: GENERIC_ERROR };
  }
}
