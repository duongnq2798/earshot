import { readFileSync } from 'node:fs';
import { type EvalCase, evaluate } from '@earshot/engine';
import { describe, expect, it } from 'vitest';

const cases = JSON.parse(
  readFileSync(new URL('../../../eval/dev/cases.json', import.meta.url), 'utf8'),
) as EvalCase[];

describe('eval/dev gate', () => {
  it('has a balanced set of at least 60 notes with unique ids', () => {
    expect(cases.length).toBeGreaterThanOrEqual(60);
    expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
    expect(cases.filter((c) => c.label === 'customer').length).toBeGreaterThanOrEqual(25);
    expect(cases.filter((c) => c.label === 'colleague').length).toBeGreaterThanOrEqual(25);
  });

  it('meets recall >= 0.90 and false alarms <= 0.15', () => {
    const summary = evaluate(cases);
    console.log(
      `eval/dev: recall ${summary.recall.toFixed(3)}, rules-only recall ${summary.rulesOnlyRecall.toFixed(3)}, false alarms ${summary.falseAlarmRate.toFixed(3)}, routes ${JSON.stringify(summary.routes)}, misses ${summary.misses.join(' ') || 'none'}, false alarms ${summary.falseAlarms.join(' ') || 'none'}`,
    );
    expect(summary.recall).toBeGreaterThanOrEqual(0.9);
    expect(summary.falseAlarmRate).toBeLessThanOrEqual(0.15);
  });
});
