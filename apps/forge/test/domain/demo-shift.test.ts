import { describe, expect, it } from 'vitest';
import { DEMO_PROPERTY_KEY, readDemoMark } from '../../src/domain/demo-shift';
import { mapSnapshot } from '../../src/domain/jsm-map';
import { comment, fixture, issue } from '../fakes';

const BEFORE = '2026-12-09T10:00:00.000Z';

function snapshotWith(property: unknown) {
  const base = issue('FERN-1', {
    created: '2026-12-09T09:00:00.000+0000',
    resolutiondate: '2026-12-09T09:30:00.000+0000',
  });
  return mapSnapshot({
    ...fixture({
      issue:
        property === undefined ? base : { ...base, properties: { [DEMO_PROPERTY_KEY]: property } },
      comments: [
        comment('1', 'Looking into it.', { created: '2026-12-09T09:10:00.000+0000' }),
        comment('2', 'Hi Maria, posted live by a judge.', {
          created: '2026-12-09T11:00:00.000+0000',
        }),
      ],
    }),
    madePublic: new Set(),
  });
}

describe('demo ages', () => {
  it('moves events from before the demo was loaded back by the shift', () => {
    const s = snapshotWith({ shiftDays: 8, before: BEFORE });
    expect(s.demo).toEqual({ shiftDays: 8, before: BEFORE });
    expect(s.events.find((e) => e.type === 'created')?.at).toBe('2026-12-01T09:00:00.000Z');
    expect(s.comments[0]?.created).toBe('2026-12-01T09:10:00.000Z');
    expect(s.resolvedAt).toBe('2026-12-01T09:30:00.000Z');
  });

  it('keeps the real time of anything posted after the demo was loaded', () => {
    const s = snapshotWith({ shiftDays: 8, before: BEFORE });
    expect(s.comments[1]?.created).toBe('2026-12-09T11:00:00.000Z');
    expect(s.events.find((e) => e.id === 'c:2')?.at).toBe('2026-12-09T11:00:00.000Z');
  });

  it('never moves a request without a valid demo mark', () => {
    for (const property of [undefined, { shiftDays: 'eight' }, { shiftDays: 99, before: BEFORE }]) {
      const s = snapshotWith(property);
      expect(s.demo).toBeNull();
      expect(s.comments[0]?.created).toBe('2026-12-09T09:10:00.000Z');
    }
  });

  it('reads only whole shifts from 0 to 30 days with an ISO time', () => {
    expect(readDemoMark({ shiftDays: 30, before: BEFORE })).toEqual({
      shiftDays: 30,
      before: BEFORE,
    });
    expect(readDemoMark({ shiftDays: 1.5, before: BEFORE })).toBeNull();
    expect(readDemoMark({ shiftDays: 3, before: 'yesterday' })).toBeNull();
    expect(readDemoMark(null)).toBeNull();
  });
});
