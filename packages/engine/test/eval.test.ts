import { type EvalCase, evaluate } from '@earshot/engine';
import { describe, expect, it } from 'vitest';

const cases: EvalCase[] = [
  {
    id: 'a',
    style: 'named',
    label: 'customer',
    reporter: 'Dana Whitfield',
    text: 'Hi Dana, the export is fixed. Please try again and let us know.',
  },
  {
    id: 'b',
    style: 'terse',
    label: 'customer',
    reporter: 'Dana Whitfield',
    text: 'Hi Dana, done.',
  },
  {
    id: 'c',
    style: 'mention',
    label: 'colleague',
    reporter: 'Dana Whitfield',
    text: '@Tom Reyes can you check the worker logs for this one?',
  },
  {
    id: 'd',
    style: 'named',
    label: 'colleague',
    reporter: 'Dana Whitfield',
    text: 'Hi Dana, thanks for your patience. Please try again and let us know.',
  },
];

describe('evaluate', () => {
  it('counts recall over customer notes and false alarms over colleague notes', () => {
    const summary = evaluate(cases);
    expect(summary).toMatchObject({
      total: 4,
      customers: 2,
      colleagues: 2,
      recall: 0.5,
      rulesOnlyRecall: 0.5,
      falseAlarmRate: 0.5,
      misses: ['b'],
      falseAlarms: ['d'],
    });
    expect(summary.routes).toEqual({ finding: 2, llm: 0, drop: 2 });
  });
});
