import { decide, type RuleResult } from '@earshot/engine';
import { describe, expect, it } from 'vitest';

const rule = (
  score: number,
  route: RuleResult['route'],
  language: RuleResult['language'] = 'en',
): RuleResult => ({
  score,
  route,
  language,
  reasons: [
    { code: 'greeting-customer', points: 40, text: 'Starts with a greeting to Dana (reporter)' },
  ],
  evidence: 'Hi Dana, it is fixed.',
});
const ok = (verdict: 'customer' | 'colleague' | 'unsure') =>
  ({ status: 'ok', answer: { verdict, quote: 'it is fixed' } }) as const;

describe('decide', () => {
  it('keeps a rules finding, hybrid when the model was not needed', () => {
    expect(decide(rule(70, 'finding'), { status: 'not-needed' })).toMatchObject({
      finding: true,
      verdict: 'likely',
      mode: 'hybrid',
      evidence: 'Hi Dana, it is fixed.',
    });
  });

  it('marks a rules finding rules-only when the model is unavailable', () => {
    expect(decide(rule(70, 'finding'), { status: 'unavailable', why: 'cap' }).mode).toBe(
      'rules-only',
    );
  });

  it('turns a confirmed borderline note into a finding with the model quote', () => {
    const d = decide(rule(55, 'llm'), ok('customer'));
    expect(d).toMatchObject({
      finding: true,
      verdict: 'likely',
      mode: 'hybrid',
      evidence: 'it is fixed',
    });
    expect(d.reasons.at(-1)).toEqual({
      code: 'llm',
      points: 0,
      text: 'The language model read it as written to the customer',
    });
  });

  it('calls a low-score confirmation possible, unless the note is not English', () => {
    expect(decide(rule(30, 'llm'), ok('customer')).verdict).toBe('possible');
    expect(decide(rule(0, 'llm', 'other'), ok('customer')).verdict).toBe('likely');
  });

  it('drops colleague verdicts and low-score unsure verdicts', () => {
    expect(decide(rule(55, 'llm'), ok('colleague')).finding).toBe(false);
    expect(decide(rule(35, 'llm'), ok('unsure')).finding).toBe(false);
    expect(decide(rule(50, 'llm'), ok('unsure'))).toMatchObject({
      finding: true,
      verdict: 'possible',
    });
  });

  it('lets the rules stand alone only at 60 when the model is unavailable', () => {
    expect(decide(rule(55, 'llm'), { status: 'unavailable', why: 'error' })).toMatchObject({
      finding: false,
      mode: 'rules-only',
    });
    expect(decide(rule(65, 'llm', 'other'), { status: 'unavailable', why: 'off' })).toMatchObject({
      finding: true,
      verdict: 'likely',
      mode: 'rules-only',
    });
  });

  it('never makes a finding from a dropped note', () => {
    expect(decide(rule(10, 'drop'), { status: 'not-needed' }).finding).toBe(false);
  });
});

describe('decide evidence (final review fix)', () => {
  it('caps a model quote at 240 characters so the whole note is never stored', () => {
    const long = 'word '.repeat(120).trim();
    const out = decide(rule(40, 'llm'), {
      status: 'ok',
      answer: { verdict: 'customer', quote: long },
    });
    expect(out.evidence.length).toBeLessThanOrEqual(240);
  });
});
