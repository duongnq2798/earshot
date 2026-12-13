import { beforeEach, describe, expect, it } from 'vitest';
import { contentHash } from '../../src/domain/hash';
import { confirmNote } from '../../src/services/confirm';
import { addRequest, comment, type Fakes, makeFakes } from '../fakes';

const BORDERLINE = 'Hi Maria, your laptop is ready.';
const job = { issueKey: 'HR-1', commentId: '102' };

let f: Fakes;
beforeEach(() => {
  f = makeFakes();
  addRequest(f, { comments: [comment('102', BORDERLINE)] });
});

describe('confirmNote', () => {
  it('saves a finding when the model reads the note as written to the customer', async () => {
    f.llmReply.value = '{"verdict":"customer","quote":"your laptop is ready"}';
    expect(await confirmNote(job, f.deps)).toBe('finding');
    expect(f.findings.rows.get('u:102')).toMatchObject({
      mode: 'hybrid',
      evidence: 'your laptop is ready',
    });
    expect(f.usage.get('2026-12-10')).toBe(1);
  });

  it('drops the note when the model reads it as written to a colleague', async () => {
    f.llmReply.value = '{"verdict":"colleague","quote":"your laptop is ready"}';
    expect(await confirmNote(job, f.deps)).toBe('dropped');
  });

  it('asks the model once per note text: the second time comes from the cache', async () => {
    await confirmNote(job, f.deps);
    await confirmNote(job, f.deps);
    expect(f.llmCalls).toHaveLength(1);
    expect(f.cache.has(contentHash(BORDERLINE))).toBe(true);
  });

  it('stops calling the model at the daily cap and works on rules alone', async () => {
    f.settings.global = { llmEnabled: true, dailyCap: 1 };
    f.usage.set('2026-12-10', 1);
    expect(await confirmNote(job, f.deps)).toBe('dropped');
    expect(f.llmCalls).toHaveLength(0);
    expect(f.settings.health.lastRulesOnly?.why).toBe('cap');
  });

  it('survives a model error without a finding and logs no note text', async () => {
    f.llmReply.value = new Error('Hi Maria, your laptop is ready (echoed by a broken model)');
    expect(await confirmNote(job, f.deps)).toBe('dropped');
    expect(f.settings.health.lastRulesOnly?.why).toBe('error');
    expect(JSON.stringify(f.logs)).not.toContain('laptop');
  });

  it('caches an unusable reply so the same note is not retried every time', async () => {
    f.llmReply.value = 'I think it is for the customer';
    expect(await confirmNote(job, f.deps)).toBe('dropped');
    expect(f.settings.health.lastRulesOnly?.why).toBe('invalid');
    await confirmNote(job, f.deps);
    expect(f.llmCalls).toHaveLength(1);
  });

  it('re-reads the note: one made public while queued is not sent to the model', async () => {
    const raw = f.requests.get('HR-1');
    if (raw?.comments[0]) raw.comments[0].jsdPublic = true;
    expect(await confirmNote(job, f.deps)).toBe('public');
    expect(f.llmCalls).toHaveLength(0);
  });
});
