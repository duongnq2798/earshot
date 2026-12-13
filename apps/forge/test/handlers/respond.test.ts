import { describe, expect, it } from 'vitest';
import { GENERIC_ERROR, respond } from '../../src/handlers/respond';
import { UserError } from '../../src/services/errors';
import { makeFakes } from '../fakes';

/** What @forge/api throws when the user has not yet allowed the app to act for them. */
const needsConsent = () =>
  Object.assign(new Error('Authentication required'), { name: 'NEEDS_AUTHENTICATION_ERR' });

describe('respond', () => {
  it('answers with the data, a refusal message, or one safe message', async () => {
    const f = makeFakes();
    expect(await respond(f.deps.log, 'x', async () => 1)).toEqual({ ok: true, data: 1 });
    expect(
      await respond(f.deps.log, 'x', async () => {
        throw new UserError('No.');
      }),
    ).toEqual({ ok: false, error: 'No.' });
    expect(
      await respond(f.deps.log, 'x', async () => {
        throw new Error('boom');
      }),
    ).toEqual({ ok: false, error: GENERIC_ERROR });
  });

  it("lets Forge's consent request through, so Jira can ask the user to allow access", async () => {
    // Live: the first demo step after the new scopes failed with NEEDS_AUTHENTICATION_ERR,
    // and the safe message hid the "Allow access" prompt.
    const f = makeFakes();
    await expect(
      respond(f.deps.log, 'demo step', async () => {
        throw needsConsent();
      }),
    ).rejects.toMatchObject({ name: 'NEEDS_AUTHENTICATION_ERR' });
  });
});
