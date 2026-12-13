import { beforeEach, describe, expect, it } from 'vitest';
import { DEMO_PROPERTY_KEY } from '../../src/domain/demo-shift';
import {
  customerView,
  explainNotification,
  repostAsReply,
  silentRequests,
  unseenReplies,
  whatWasCustomerTold,
} from '../../src/services/actions';
import { NOT_VISIBLE, UserError } from '../../src/services/errors';
import { onComment } from '../../src/services/notes';
import { addRequest, COLLEAGUE, CUSTOMER, comment, type Fakes, issue, makeFakes } from '../fakes';

const NOTE =
  'Hi Maria, I have reset your password. Could you please try again and let me know if it works for you? Thanks for your patience.\nInternal: ticket in https://example.atlassian.net/jira/servicedesk/projects/HR';
const KESTREL = [{ id: '101', name: 'Kestrel Logistics' }];
const caller = { accountId: 'acc-agent' };

let f: Fakes;
beforeEach(async () => {
  f = makeFakes();
  addRequest(f, {
    issue: issue('HR-1', { customfield_10002: KESTREL }),
    comments: [
      comment('201', 'We are looking into the export now.', { isPublic: true }),
      comment('202', NOTE),
      comment('203', 'Still broken for me.', { author: CUSTOMER, isPublic: true }),
    ],
  });
  addRequest(f, {
    issue: issue('HR-2', { summary: 'Invoice address', customfield_10002: KESTREL }),
    comments: [
      comment('211', 'Checked billing, waiting for finance.', { author: COLLEAGUE }),
      comment('212', 'Finance will answer on Monday.', { author: COLLEAGUE }),
    ],
  });
  await onComment({ issueKey: 'HR-1', commentId: '202' }, f.deps);
  await onComment({ issueKey: 'HR-2', commentId: '212' }, f.deps);
});

describe('get-customer-view', () => {
  it('returns what the customer saw, with the expected email for each event', async () => {
    const view = await customerView({ issueKey: 'HR-1' }, f.deps);
    expect(view.issueKey).toBe('HR-1');
    expect(view.footer).toBe("Earshot can't see unsubscribes or delivery.");
    const note = view.events.find((e) => e.quote?.startsWith('Hi Maria'));
    expect(note).toMatchObject({ seenByCustomer: false, email: 'no_email' });
    expect(view.demo).toBe(false);
  });

  it('keeps the latest 40 events and counts the rest', async () => {
    const raw = f.requests.get('HR-1');
    for (let i = 0; i < 50; i += 1)
      raw?.comments.push(comment(`9${i}`, `Update ${i}`, { isPublic: true }));
    const view = await customerView({ issueKey: 'HR-1' }, f.deps);
    expect(view.events).toHaveLength(40);
    expect(view.omitted).toBe(14);
  });

  it('refuses a malformed key and shows nothing of a request the caller cannot see', async () => {
    await expect(customerView({ issueKey: 'hr-1 OR 1=1' }, f.deps)).rejects.toThrow(
      'Give a request key such as FERN-12.',
    );
    f.hidden.add('HR-1');
    await expect(customerView({ issueKey: 'HR-1' }, f.deps)).rejects.toThrow(NOT_VISIBLE);
  });
});

describe('explain-notification', () => {
  it('says an internal note sent no email', async () => {
    const answer = await explainNotification({ issueKey: 'HR-1', commentId: '202' }, f.deps);
    expect(answer).toMatchObject({ email: 'no_email', recipients: [] });
  });

  it('names the people a public reply was expected to reach', async () => {
    const answer = await explainNotification({ issueKey: 'HR-1', commentId: '201' }, f.deps);
    expect(answer.email).toBe('expected');
    expect(answer.recipients).toContainEqual({ name: 'Maria Lopez', role: 'reporter' });
  });

  it('says so when the comment is not on the request', async () => {
    await expect(
      explainNotification({ issueKey: 'HR-1', commentId: '999' }, f.deps),
    ).rejects.toThrow('Earshot cannot find comment 999 on HR-1.');
  });
});

describe('list-unseen-replies and list-silent-requests', () => {
  it('lists the open unseen replies of a project, newest window that covers the days', async () => {
    const answer = await unseenReplies({ projectKey: 'HR', days: 14 }, f.deps);
    expect(answer.days).toBe(30);
    expect(answer.replies.map((r) => r.issueKey)).toEqual(['HR-1']);
    expect(answer.replies[0]?.quote).toContain('Hi Maria');
  });

  it('gives each unseen reply its comment ID, so Repost as reply can be called with it', async () => {
    const answer = await unseenReplies({ projectKey: 'HR' }, f.deps);
    const row = answer.replies[0];
    expect(row?.commentId).toBe('202');
    const posted = await repostAsReply(
      caller,
      { issueKey: row?.issueKey, commentId: row?.commentId },
      f.deps,
    );
    expect(posted.already).toBe(false);
  });

  it('lists requests that went silent, with how long the customer has waited', async () => {
    const answer = await silentRequests({ projectKey: 'HR' }, f.deps);
    expect(answer.requests.map((r) => r.issueKey)).toEqual(['HR-2']);
    expect(answer.requests[0]?.waitingDays).toBeGreaterThanOrEqual(3);
  });

  it('refuses a malformed project key and hides requests the caller cannot see', async () => {
    await expect(unseenReplies({ projectKey: 'hr; drop' }, f.deps)).rejects.toThrow(
      'Give a project key such as FERN.',
    );
    f.hidden.add('HR-1');
    expect((await unseenReplies({ projectKey: 'HR' }, f.deps)).replies).toEqual([]);
  });
});

describe('what-was-customer-told', () => {
  it('quotes the public replies an organization received, grouped by request', async () => {
    f.recentKeys = ['HR-1', 'HR-2'];
    const answer = await whatWasCustomerTold(
      { organization: 'Kestrel Logistics', days: 7 },
      f.deps,
    );
    expect(answer.requests).toEqual([
      {
        issueKey: 'HR-1',
        summary: 'Laptop will not start',
        demo: false,
        told: [
          {
            at: '2026-12-09T09:00:00.000Z',
            by: 'Sam Agent',
            quote: 'We are looking into the export now.',
          },
        ],
      },
    ]);
    expect(answer.checked).toBe(2);
    expect(answer.demo).toBe(false);
    expect(f.recentJql[0]).toContain('Organizations = "Kestrel Logistics"');
  });

  it('clamps days the model writes out of range to 1 to 90, instead of answering for 7', async () => {
    // Review M3 (Review Focus 3): 120 days used to become 7 without a word.
    f.recentKeys = [];
    const ask = async (days: unknown) =>
      (await whatWasCustomerTold({ organization: 'Kestrel Logistics', days }, f.deps)).days;
    expect(await ask(120)).toBe(90);
    expect(await ask(0)).toBe(1);
    expect(await ask(-5)).toBe(1);
    expect(await ask('30')).toBe(30);
    expect(await ask(undefined)).toBe(7);
    expect(await ask('soon')).toBe(7);
  });

  it('says when the requests are demo data with simulated ages', async () => {
    // Review I2: the Global Constraints want the demo label wherever demo requests appear.
    const raw = f.requests.get('HR-1');
    if (!raw) throw new Error('no HR-1');
    raw.issue = {
      ...raw.issue,
      properties: { [DEMO_PROPERTY_KEY]: { shiftDays: 2, before: '2026-12-30T00:00:00.000Z' } },
    };
    f.recentKeys = ['HR-1'];
    const answer = await whatWasCustomerTold(
      { organization: 'Kestrel Logistics', days: 14 },
      f.deps,
    );
    expect(answer.requests.map((r) => r.demo)).toEqual([true]);
    expect(answer.demo).toBe(true);
  });

  it('matches a reporter by name and needs an organization or a reporter', async () => {
    f.recentKeys = ['HR-1'];
    expect(
      (await whatWasCustomerTold({ reporter: 'maria', days: 7 }, f.deps)).requests,
    ).toHaveLength(1);
    expect((await whatWasCustomerTold({ reporter: 'Dana', days: 7 }, f.deps)).requests).toEqual([]);
    await expect(whatWasCustomerTold({ days: 7 }, f.deps)).rejects.toThrow(
      'Name an organization or a reporter.',
    );
  });

  it('skips requests the caller cannot see', async () => {
    f.recentKeys = ['HR-1'];
    f.hidden.add('HR-1');
    expect(
      (await whatWasCustomerTold({ organization: 'Kestrel Logistics' }, f.deps)).requests,
    ).toEqual([]);
  });
});

describe('repost-as-reply', () => {
  it('posts the cleaned-up note as the asking agent when no text is given', async () => {
    const answer = await repostAsReply(caller, { issueKey: 'HR-1', commentId: '202' }, f.deps);
    expect(answer.already).toBe(false);
    expect(f.posted[0]?.text).toContain('Hi Maria');
    expect(f.posted[0]?.text).not.toContain('atlassian.net');
    expect(f.findings.rows.get('u:202')).toMatchObject({ status: 'resent', actedBy: 'acc-agent' });
  });

  it('posts once when asked twice', async () => {
    await repostAsReply(caller, { issueKey: 'HR-1', commentId: '202', text: 'Hi Maria' }, f.deps);
    const again = await repostAsReply(caller, { issueKey: 'HR-1', commentId: '202' }, f.deps);
    expect(again.already).toBe(true);
    expect(f.posted).toHaveLength(1);
  });

  it('refuses a comment without an open warning on that request', async () => {
    await expect(
      repostAsReply(caller, { issueKey: 'HR-2', commentId: '202' }, f.deps),
    ).rejects.toBeInstanceOf(UserError);
    expect(f.posted).toEqual([]);
  });
});
