/** An error whose message is safe and useful to show the person who caused it. */
export class UserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UserError';
  }
}

export const NOT_VISIBLE = 'Earshot shows nothing here: you cannot see this request.';
export const NOT_OPEN = 'This warning is no longer open. Refresh the panel.';
export const ALREADY_POSTED = 'This reply was already posted to the customer.';

const CODE_RE = /^[A-Za-z0-9_.-]{1,64}$/;

/** A safe identifier from an error field, or null. */
function token(value: unknown): string | null {
  return typeof value === 'string' && CODE_RE.test(value) ? value : null;
}

/**
 * The error's name, plus a failed migration's name and a platform error code: never the message,
 * which can carry request text that logs must not.
 */
/**
 * Forge's request that the user allow the app to act for them (`asUser()` before consent, or
 * after new scopes). It must reach the Forge front end or Rovo, which show the "Allow access"
 * prompt; turning it into a safe message would hide that prompt.
 */
export function isConsentRequest(error: unknown): boolean {
  return error instanceof Error && error.name === 'NEEDS_AUTHENTICATION_ERR';
}

export function errorName(error: unknown): string {
  if (!(error instanceof Error)) return typeof error;
  const e = error as Error & { code?: unknown; migrationName?: unknown; cause?: unknown };
  const parts = [error.name];
  const migration = token(e.migrationName);
  if (migration) parts.push(`migration=${migration}`);
  const code = token(e.code);
  if (code) parts.push(`code=${code}`);
  const cause = e.cause as { code?: unknown; name?: unknown } | undefined;
  const causeCode = token(cause?.code) ?? token(cause?.name);
  if (causeCode) parts.push(`cause=${causeCode}`);
  return parts.join(' ');
}
