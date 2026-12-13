import { beforeEach, describe, expect, it } from 'vitest';
import {
  ACTION_FAILED,
  actionCaller,
  actionHandlers,
  actionInput,
} from '../../src/handlers/actions';
import { onComment } from '../../src/services/notes';
import { addRequest, comment, type Fakes, makeFakes } from '../fakes';

const NOTE =
  'Hi Maria, I have reset your password. Could you please try again and let me know if it works for you? Thanks for your patience.';
const ROVO_CONTEXT = {
  cloudId: 'cloud',
  moduleKey: 'get-customer-view',
  jira: { issueKey: 'HR-9' },
};

let f: Fakes;
beforeEach(async () => {
  f = makeFakes();
  addRequest(f, { comments: [comment('101', NOTE)] });
  await onComment({ issueKey: 'HR-1', commentId: '101' }, f.deps);
});

describe('action handlers', () => {
  it('reads the inputs from the payload and ignores the platform context in it', () => {
    expect(actionInput({ issueKey: 'HR-1', context: ROVO_CONTEXT })).toEqual({ issueKey: 'HR-1' });
    expect(actionInput('nonsense')).toEqual({});
  });

  it('answers with the action result', async () => {
    const view = (await actionHandlers(() => f.deps).getCustomerView({
      issueKey: 'HR-1',
      context: ROVO_CONTEXT,
    })) as { issueKey: string };
    expect(view.issueKey).toBe('HR-1');
    expect(f.logs).toContainEqual(
      expect.objectContaining({
        message: 'action done',
        data: expect.objectContaining({ action: 'get-customer-view' }),
      }),
    );
  });

  it('turns a refusal into its own message and anything else into one safe message', async () => {
    const handlers = actionHandlers(() => f.deps);
    await expect(handlers.getCustomerView({ issueKey: 'nope' })).rejects.toThrow(
      'Give a request key such as FERN-12.',
    );
    f.deps.requests.load = async () => {
      throw new Error('Jira is down, token xyz');
    };
    await expect(handlers.getCustomerView({ issueKey: 'HR-1' })).rejects.toThrow(ACTION_FAILED);
    expect(JSON.stringify(f.logs)).not.toContain('token xyz');
  });

  it("lets Forge's consent request through to Rovo", async () => {
    f.deps.requests.load = async () => {
      throw Object.assign(new Error('Authentication required'), {
        name: 'NEEDS_AUTHENTICATION_ERR',
      });
    };
    await expect(
      actionHandlers(() => f.deps).getCustomerView({ issueKey: 'HR-1' }),
    ).rejects.toMatchObject({ name: 'NEEDS_AUTHENTICATION_ERR' });
  });

  it('finds the caller in the function context or, failing that, in the payload', () => {
    expect(actionCaller({}, { principal: { accountId: 'acc-1' } })).toEqual({ accountId: 'acc-1' });
    expect(actionCaller({}, { accountId: 'acc-2' })).toEqual({ accountId: 'acc-2' });
    expect(actionCaller({ context: { accountId: 'acc-3' } }, {})).toEqual({ accountId: 'acc-3' });
    expect(actionCaller({}, {})).toBeNull();
  });

  it('posts a reply only for a caller it can name', async () => {
    const handlers = actionHandlers(() => f.deps);
    await expect(
      handlers.repostAsReply({ issueKey: 'HR-1', commentId: '101' }, {}),
    ).rejects.toThrow('Earshot could not tell who is asking, so it posted nothing.');
    expect(f.posted).toEqual([]);
    const answer = (await handlers.repostAsReply(
      { issueKey: 'HR-1', commentId: '101' },
      { principal: { accountId: 'acc-agent' } },
    )) as { already: boolean };
    expect(answer.already).toBe(false);
    expect(f.posted).toHaveLength(1);
  });
});
