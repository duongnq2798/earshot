import type { LlmAnswer } from './llm.js';
import { EVIDENCE_MAX, FINDING_MIN, type RuleResult } from './rules.js';
import type { Reason } from './types.js';

export const LIKELY_MIN = 45;

export type LlmOutcome =
  | { status: 'not-needed' }
  | { status: 'unavailable'; why: 'off' | 'cap' | 'error' | 'invalid' }
  | { status: 'ok'; answer: LlmAnswer };

export interface Decision {
  finding: boolean;
  verdict: 'likely' | 'possible' | null;
  /** rules-only: the model was needed or expected but could not be used. */
  mode: 'hybrid' | 'rules-only';
  score: number;
  reasons: Reason[];
  evidence: string;
}

export function decide(rule: RuleResult, llm: LlmOutcome): Decision {
  const base = { score: rule.score, reasons: rule.reasons, evidence: rule.evidence };
  const mode = llm.status === 'unavailable' ? 'rules-only' : 'hybrid';
  if (rule.route === 'drop') return { ...base, finding: false, verdict: null, mode };
  if (rule.route === 'finding') return { ...base, finding: true, verdict: 'likely', mode };

  if (llm.status === 'ok') {
    const { verdict, quote } = llm.answer;
    if (verdict === 'colleague' || (verdict === 'unsure' && rule.score < LIKELY_MIN)) {
      return { ...base, finding: false, verdict: null, mode: 'hybrid' };
    }
    const reason: Reason = {
      code: 'llm',
      points: 0,
      text:
        verdict === 'customer'
          ? 'The language model read it as written to the customer'
          : 'The language model could not tell who it was written for',
    };
    const likely =
      verdict === 'customer' && (rule.score >= LIKELY_MIN || rule.language === 'other');
    return {
      score: rule.score,
      reasons: [...rule.reasons, reason],
      evidence: quote.slice(0, EVIDENCE_MAX),
      finding: true,
      verdict: likely ? 'likely' : 'possible',
      mode: 'hybrid',
    };
  }

  const finding = rule.score >= FINDING_MIN;
  return { ...base, finding, verdict: finding ? 'likely' : null, mode: 'rules-only' };
}
