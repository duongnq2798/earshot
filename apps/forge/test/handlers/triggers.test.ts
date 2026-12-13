import { beforeEach, describe, expect, it } from 'vitest';
import {
  handleCommentDeleted,
  handleCommented,
  handleConfirm,
  handleDaily,
  handleIssueUpdated,
} from '../../src/handlers/triggers';
import { addRequest, comment, type Fakes, makeFakes } from '../fakes';

const NOTE =
  'Hi Maria, I have reset your password. Could you please try again and let me know if it works for you? Thanks for your patience.';

let f: Fakes;
beforeEach(() => {
  f = makeFakes();
  addRequest(f, { comments: [comment('101', NOTE)] });
});

describe('trigger handlers', () => {
  it('turns a comment event into a finding', async () => {
    await handleCommented(
      { issue: { id: '10001', key: 'HR-1' }, comment: { id: '101', jsdPublic: false } },
      f.deps,
    );
    expect(f.findings.rows.get('u:101')?.status).toBe('open');
  });

  it('logs and skips an event of an unexpected shape', async () => {
    await handleCommented({ issue: { key: 'not a key' } }, f.deps);
    expect(f.logs).toContainEqual({
      level: 'warn',
      message: 'comment: unexpected event shape',
      data: undefined,
    });
  });

  it('never throws back to Forge, so the event is not retried', async () => {
    f.deps.requests.load = async () => {
      throw new Error('HTTP 500 for Maria Lopez');
    };
    await expect(
      handleCommented({ issue: { key: 'HR-1' }, comment: { id: '101' } }, f.deps),
    ).resolves.toBeUndefined();
    expect(JSON.stringify(f.logs)).not.toContain('Maria');
  });

  it('handles a deleted comment without an issue in the event', async () => {
    await handleCommented({ issue: { key: 'HR-1' }, comment: { id: '101' } }, f.deps);
    f.requests.get('HR-1')?.comments.splice(0);
    await handleCommentDeleted({ comment: { id: '101' } }, f.deps);
    expect(f.findings.rows.get('u:101')?.clearReason).toBe('deleted');
  });

  it('reacts to status and resolution changes only', async () => {
    await handleIssueUpdated(
      { issue: { key: 'HR-1' }, changelog: { items: [{ field: 'summary' }] } },
      f.deps,
    );
    expect(f.logs.at(-1)).toMatchObject({ message: 'issue updated', data: { result: 'ignored' } });
    await handleIssueUpdated(
      { issue: { key: 'HR-1' }, changelog: { items: [{ field: 'resolution' }] } },
      f.deps,
    );
    expect(f.logs.at(-1)).toMatchObject({ message: 'issue updated', data: { result: 0 } });
  });

  it('reads the queue job from the event body', async () => {
    await handleConfirm({ body: { issueKey: 'HR-1', commentId: '101' } }, f.deps);
    expect(f.findings.rows.get('u:101')?.status).toBe('open');
  });

  it('logs the daily sweep counts', async () => {
    await handleDaily(f.deps);
    expect(f.logs.at(-1)).toMatchObject({ message: 'daily sweep', data: { scanned: 0 } });
  });
});
