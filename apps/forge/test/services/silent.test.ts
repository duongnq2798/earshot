import { beforeEach, describe, expect, it } from 'vitest';
import { silentId } from '../../src/domain/finding';
import { refreshSilent } from '../../src/services/silent';
import { addRequest, COLLEAGUE, CUSTOMER, comment, type Fakes, makeFakes } from '../fakes';

let f: Fakes;
beforeEach(() => {
  f = makeFakes();
});

/** The customer asked on Tuesday 1 December; the team wrote two internal notes since. */
const quietRequest = () =>
  addRequest(f, {
    comments: [
      comment('201', 'Any update on my laptop?', {
        author: CUSTOMER,
        isPublic: true,
        created: '2026-12-01T09:00:00.000+0000',
      }),
      comment('202', 'Waiting on the vendor.', {
        author: COLLEAGUE,
        created: '2026-12-02T09:00:00.000+0000',
      }),
      comment('203', 'Vendor says next week.', { created: '2026-12-03T09:00:00.000+0000' }),
    ],
  });

describe('refreshSilent', () => {
  it('flags a request the team is busy on while the customer hears nothing', async () => {
    quietRequest();
    const snapshot = await f.deps.requests.load('HR-1', 'app');
    const row = snapshot && (await refreshSilent(snapshot, f.deps));
    expect(row).toMatchObject({ id: 's:HR-1', status: 'open' });
    expect(f.properties.get('HR-1')?.silentOutside).toBe('true');
  });

  it('keeps a dismissed flag dismissed until the customer writes again', async () => {
    const raw = quietRequest();
    const snapshot = await f.deps.requests.load('HR-1', 'app');
    if (!snapshot) throw new Error('no snapshot');
    const row = await refreshSilent(snapshot, f.deps);
    if (row) f.findings.rows.set(row.id, { ...row, status: 'dismissed', dismissReason: 'other' });
    await refreshSilent(snapshot, f.deps);
    expect(f.findings.rows.get(silentId('HR-1'))?.status).toBe('dismissed');

    raw.comments.push(
      comment('204', 'Hello? Still nothing.', {
        author: CUSTOMER,
        isPublic: true,
        created: '2026-12-04T09:00:00.000+0000',
      }),
      comment('205', 'Chasing vendor.', { created: '2026-12-07T09:00:00.000+0000' }),
      comment('206', 'Vendor replied.', { created: '2026-12-08T09:00:00.000+0000' }),
    );
    f.clock.now = '2026-12-14T12:00:00.000Z';
    const later = await f.deps.requests.load('HR-1', 'app');
    if (later) await refreshSilent(later, f.deps);
    expect(f.findings.rows.get(silentId('HR-1'))?.status).toBe('open');
  });

  it('clears the flag once someone replies to the customer', async () => {
    const raw = quietRequest();
    let snapshot = await f.deps.requests.load('HR-1', 'app');
    if (snapshot) await refreshSilent(snapshot, f.deps);
    raw.comments.push(
      comment('207', 'Hi Maria, the part arrives Monday.', {
        isPublic: true,
        created: '2026-12-09T09:00:00.000+0000',
      }),
    );
    snapshot = await f.deps.requests.load('HR-1', 'app');
    if (snapshot) await refreshSilent(snapshot, f.deps);
    expect(f.findings.rows.get(silentId('HR-1'))).toMatchObject({
      status: 'cleared',
      clearReason: 'not_silent',
    });
  });
});
