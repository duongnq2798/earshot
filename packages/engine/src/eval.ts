import { type NoteInput, type Route, scoreNote } from './rules.js';
import type { AuthorKind, Person } from './types.js';

export const DEFAULT_COLLEAGUES = ['Tom Reyes', 'Priya Shah', 'Marco Bianchi'];

export interface EvalCase {
  id: string;
  /** Cell of the style matrix, for reading misses. */
  style: string;
  label: 'customer' | 'colleague';
  reporter: string;
  participants?: string[];
  colleagues?: string[];
  authorKind?: AuthorKind;
  resolvedAfterMinutes?: number | null;
  text: string;
}

export interface EvalSummary {
  total: number;
  customers: number;
  colleagues: number;
  /** Customer notes the rules route to a finding or to the language model. */
  recall: number;
  /** Customer notes the rules route straight to a finding. */
  rulesOnlyRecall: number;
  /** Colleague notes the rules route straight to a finding. */
  falseAlarmRate: number;
  routes: Record<Route, number>;
  misses: string[];
  falseAlarms: string[];
}

const person = (name: string): Person => ({
  accountId: `eval-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
  displayName: name,
});

export function toNoteInput(c: EvalCase): NoteInput {
  return {
    text: c.text,
    authorKind: c.authorKind ?? 'human',
    reporter: person(c.reporter),
    participants: (c.participants ?? []).map(person),
    colleagues: c.colleagues ?? DEFAULT_COLLEAGUES,
    projectKey: 'FERN',
    resolvedAfterMinutes: c.resolvedAfterMinutes ?? null,
  };
}

const ratio = (part: number, whole: number) => (whole === 0 ? 0 : part / whole);

export function evaluate(cases: EvalCase[]): EvalSummary {
  const routes: Record<Route, number> = { finding: 0, llm: 0, drop: 0 };
  const misses: string[] = [];
  const falseAlarms: string[] = [];
  let customers = 0;
  let colleagues = 0;
  let caught = 0;
  let direct = 0;
  for (const c of cases) {
    const { route } = scoreNote(toNoteInput(c));
    routes[route] += 1;
    if (c.label === 'customer') {
      customers += 1;
      if (route === 'drop') misses.push(c.id);
      else caught += 1;
      if (route === 'finding') direct += 1;
    } else {
      colleagues += 1;
      if (route === 'finding') falseAlarms.push(c.id);
    }
  }
  return {
    total: cases.length,
    customers,
    colleagues,
    recall: ratio(caught, customers),
    rulesOnlyRecall: ratio(direct, customers),
    falseAlarmRate: ratio(falseAlarms.length, colleagues),
    routes,
    misses,
    falseAlarms,
  };
}
