import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { type EvalCase, evaluate } from '@earshot/engine';
import { describe, expect, it } from 'vitest';

/**
 * Locked by sha256 and never tuned on (spec §12): this test checks the lock and reports the
 * numbers; it does not gate on them.
 */
// Hashed with LF line endings, so a Windows checkout and CI agree.
const raw = readFileSync(
  new URL('../../../eval/blind/cases.json', import.meta.url),
  'utf8',
).replace(/\r\n/g, '\n');
const locked = readFileSync(
  new URL('../../../eval/blind/cases.json.sha256', import.meta.url),
  'utf8',
)
  .trim()
  .split(/\s+/)[0];
const cases = JSON.parse(raw) as EvalCase[];

describe('eval/blind report', () => {
  it('is the locked set', () => {
    expect(createHash('sha256').update(raw).digest('hex')).toBe(locked);
  });

  it('reports recall and false alarms', () => {
    const summary = evaluate(cases);
    console.log(
      `eval/blind (reported, not gated): recall ${summary.recall.toFixed(3)}, rules-only recall ${summary.rulesOnlyRecall.toFixed(3)}, false alarms ${summary.falseAlarmRate.toFixed(3)}, routes ${JSON.stringify(summary.routes)}, misses ${summary.misses.join(' ') || 'none'}, false alarms ${summary.falseAlarms.join(' ') || 'none'}`,
    );
    expect(summary.total).toBe(cases.length);
  });
});
