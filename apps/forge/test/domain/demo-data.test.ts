import { type NoteInput, sanitizeForCustomer, scoreNote } from '@earshot/engine';
import { describe, expect, it } from 'vitest';
import {
  customerOf,
  DEMO_CUSTOMERS,
  DEMO_ORGANIZATIONS,
  DEMO_REQUESTS,
  type DemoRequest,
} from '../../src/domain/demo-data';

const person = (email: string) => {
  const customer = customerOf(email);
  if (!customer) throw new Error(`unknown demo customer ${email}`);
  return { accountId: `demo-${email}`, displayName: customer.name };
};

/** Each internal note as the trigger would score it on the demo site (one agent writes them all). */
function routes(r: DemoRequest) {
  return r.comments
    .map((c, i) => ({ c, last: i === r.comments.length - 1 }))
    .filter(({ c }) => c.kind !== 'public')
    .map(({ c, last }) => {
      const input: NoteInput = {
        text: c.text,
        authorKind: c.kind === 'app-internal' ? 'app' : 'human',
        reporter: person(r.reporter),
        participants: r.participants.map(person),
        colleagues: [],
        projectKey: 'FERN',
        resolvedAfterMinutes: r.resolve && last ? 0 : null,
      };
      return scoreNote(input).route;
    });
}

const byRole = (role: DemoRequest['role']) => DEMO_REQUESTS.filter((r) => r.role === role);

describe('demo data', () => {
  it('has 40 requests: 5 misdirected replies, 3 silent, 10 hard negatives, 22 ordinary', () => {
    expect(DEMO_REQUESTS).toHaveLength(40);
    expect(byRole('misdirected')).toHaveLength(5);
    expect(byRole('silent')).toHaveLength(3);
    expect(byRole('hard-negative')).toHaveLength(10);
    expect(new Set(DEMO_REQUESTS.map((r) => r.seed)).size).toBe(40);
  });

  it('uses fictional customers at example.com, each in a demo organization', () => {
    for (const c of DEMO_CUSTOMERS) {
      expect(c.email).toMatch(/^[a-z.]+@example\.com$/);
      expect(DEMO_ORGANIZATIONS).toContain(c.organization);
    }
    for (const r of DEMO_REQUESTS) {
      expect(customerOf(r.reporter), r.seed).toBeDefined();
      for (const p of r.participants) expect(customerOf(p), r.seed).toBeDefined();
    }
  });

  it('covers a bot author, a Portuguese note and a request resolved right after the note', () => {
    const misdirected = byRole('misdirected');
    expect(
      misdirected.flatMap((r) => r.comments).filter((c) => c.kind === 'app-internal'),
    ).toHaveLength(1);
    expect(misdirected.filter((r) => r.resolve)).toHaveLength(1);
    expect(misdirected.flatMap(routes)).toEqual([
      'finding',
      'finding',
      'finding',
      'llm',
      'finding',
    ]);
  });

  it('gives the judge path a team-only line that the reply preview removes (spec §14 step 3)', () => {
    const note = DEMO_REQUESTS[0]?.comments[0]?.text ?? '';
    expect(note).toContain('FYI team:');
    const draft = sanitizeForCustomer(note, []).text;
    expect(draft).not.toContain('FYI team');
    expect(draft).toContain('Hi Dana, the CSV export is fixed now.');
  });

  it('keeps every other internal note below the language model threshold', () => {
    const others = DEMO_REQUESTS.filter((r) => r.role !== 'misdirected');
    const loud = others.flatMap((r) => routes(r).map((route) => ({ seed: r.seed, route })));
    expect(loud.filter((x) => x.route !== 'drop')).toEqual([]);
  });

  it('moves silent requests back far enough to be silent and the rest by at most a day', () => {
    for (const r of byRole('silent')) {
      expect(r.shiftDays, r.seed).toBeGreaterThanOrEqual(6);
      expect(r.comments.filter((c) => c.kind === 'internal').length).toBeGreaterThanOrEqual(2);
      expect(
        r.comments.some((c) => c.kind === 'public'),
        r.seed,
      ).toBe(false);
    }
    for (const r of DEMO_REQUESTS.filter((x) => x.role !== 'silent')) {
      expect(r.shiftDays, r.seed).toBeLessThanOrEqual(1);
    }
  });
});
