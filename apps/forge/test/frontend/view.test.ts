import { describe, expect, it } from 'vitest';
import { DISMISS_REASONS } from '../../src/domain/finding';
import {
  ageText,
  authorLabel,
  DEMO_NOTE,
  DISMISS_OPTIONS,
  demoProgressText,
  liveEventOf,
  liveStatusText,
  rowsKey,
  sameIssue,
  unwrap,
  warningTitle,
} from '../../src/frontend/view';

describe('view helpers', () => {
  it('unwraps resolver replies and turns refusals into errors', () => {
    expect(unwrap({ ok: true, data: 5 })).toBe(5);
    expect(() => unwrap({ ok: false, error: 'No.' })).toThrow('No.');
    expect(() => unwrap(undefined)).toThrow('did not answer');
  });

  it('reads realtime events sent as objects or JSON strings', () => {
    const event = { issueId: '10001' };
    expect(liveEventOf(event)).toEqual(event);
    expect(liveEventOf(JSON.stringify(event))).toEqual(event);
    // Events published before this version also carried a finding ID; it is ignored.
    expect(liveEventOf({ issueId: '10001', findingId: 'u:1' })).toEqual(event);
    expect(liveEventOf('not json')).toBeNull();
    expect(liveEventOf({ issueId: 10001 })).toBeNull();
  });

  it('describes the demo setup progress', () => {
    const base = {
      projectKey: 'FERN',
      projectName: 'Fernhill Support',
      loaded: 0,
      total: 40,
      customersKept: 0,
    };
    expect(demoProgressText({ ...base, phase: 'none' })).toBeNull();
    expect(demoProgressText({ ...base, phase: 'loading', loaded: 12 })).toBe(
      'Loaded 12 of 40 requests.',
    );
    expect(demoProgressText({ ...base, phase: 'ready', loaded: 40 })).toBe(
      'The demo is ready. Open Fernhill Support (FERN), then Queues, then Customer blind spots.',
    );
    expect(
      demoProgressText({
        ...base,
        phase: 'ready',
        projectKey: 'FERN2',
        projectName: 'Fernhill Support 2',
      }),
    ).toBe(
      'The demo is ready. Open Fernhill Support 2 (FERN2), then Queues, then Customer blind spots.',
    );
    expect(DEMO_NOTE).toBe('Demo data: ages are simulated.');
  });

  it('matches issue IDs given as numbers or strings', () => {
    expect(sameIssue(10001, '10001')).toBe(true);
    expect(sameIssue(undefined, 'undefined')).toBe(false);
  });

  it('offers exactly the dismiss reasons the back end accepts', () => {
    expect(DISMISS_OPTIONS.map((o) => o.value)).toEqual([...DISMISS_REASONS]);
  });

  it('words labels for people', () => {
    expect(warningTitle('Maria')).toBe("Maria won't see this: it's an internal note");
    expect(authorLabel('automation')).toBe('Written by an automation rule');
    expect(authorLabel('human')).toBeNull();
    expect(ageText(0)).toBe('today');
    expect(ageText(1)).toBe('1 day');
    expect(ageText(12)).toBe('12 days');
  });
});

describe('liveStatusText', () => {
  it('says nothing while live updates work or are still connecting', () => {
    expect(liveStatusText('on')).toBeNull();
    expect(liveStatusText('connecting')).toBeNull();
  });

  it('says how often the panel checks when live updates are off', () => {
    expect(liveStatusText('off')).toBe(
      'Live updates are off here. The panel checks every 30 seconds.',
    );
  });
});

describe('rowsKey', () => {
  it('changes when rows are added or reordered, so the table is drawn again in order', () => {
    const before = rowsKey([{ key: 'c:2' }, { key: 'c:1' }]);
    expect(rowsKey([{ key: 'c:3' }, { key: 'c:2' }, { key: 'c:1' }])).not.toBe(before);
    expect(rowsKey([{ key: 'c:1' }, { key: 'c:2' }])).not.toBe(before);
    expect(rowsKey([{ key: 'c:2' }, { key: 'c:1' }])).toBe(before);
  });
});
