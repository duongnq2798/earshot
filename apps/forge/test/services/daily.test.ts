import { beforeEach, describe, expect, it } from 'vitest';
import { dailySweep } from '../../src/services/daily';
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

describe('dailySweep', () => {
  it('deletes findings past retention and re-checks open requests', async () => {
    quietRequest();
    f.openKeys = ['HR-1', 'HR-404'];
    const old = await f.deps.requests.load('HR-1', 'app');
    const row = old && (await refreshSilent(old, f.deps));
    if (!row) throw new Error('expected a silent finding');
    f.findings.rows.clear();
    await f.findings.save({ ...row, id: 'u:old', createdAt: '2026-05-01T00:00:00.000Z' });
    expect(await dailySweep(f.deps)).toMatchObject({ deleted: 1, scanned: 2, flagged: 1 });
  });

  it('deletes cached model answers past retention, as PRIVACY.md promises', async () => {
    // The cache holds a verdict and a short quote from the note: personal data, kept 180 days.
    await f.deps.cache.set(
      'old',
      { verdict: 'customer', quote: 'Hi Maria' },
      '2026-05-01T00:00:00.000Z',
    );
    await f.deps.cache.set(
      'new',
      { verdict: 'colleague', quote: 'Hi Sam' },
      '2026-12-01T00:00:00.000Z',
    );
    expect(await dailySweep(f.deps)).toMatchObject({ cacheDeleted: 1 });
    expect(await f.deps.cache.get('old')).toBeUndefined();
    expect(await f.deps.cache.get('new')).toEqual({ verdict: 'colleague', quote: 'Hi Sam' });
  });

  it('keeps going when one request fails to load', async () => {
    quietRequest();
    const load = f.deps.requests.load;
    let calls = 0;
    f.deps.requests.load = async (key, identity) => {
      calls += 1;
      if (calls === 1) throw new Error('HTTP 500');
      return load(key, identity);
    };
    f.openKeys = ['HR-1', 'HR-1'];
    expect(await dailySweep(f.deps)).toMatchObject({ scanned: 2, flagged: 1 });
    expect(f.logs.some((l) => l.message === 'daily sweep skipped a request')).toBe(true);
  });
});
