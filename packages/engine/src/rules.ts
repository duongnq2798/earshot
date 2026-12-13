import type { AuthorKind, Person, Reason } from './types.js';

export const RULES_VERSION = 'rules-2';
export const FINDING_MIN = 60;
export const LLM_MIN = 30;
export const RESOLVE_WINDOW_MINUTES = 10;
export const EVIDENCE_MAX = 240;

export interface NoteInput {
  /** Plain text of the internal note (see adfToText). */
  text: string;
  authorKind: AuthorKind;
  reporter: Person;
  participants: Person[];
  /** Display names of support agents on the request other than the note's author. */
  colleagues: string[];
  projectKey: string;
  /** Minutes from the note to the request being resolved with no public comment in between; null otherwise. */
  resolvedAfterMinutes: number | null;
}

export type Language = 'en' | 'other';
export type Route = 'finding' | 'llm' | 'drop';

export interface RuleResult {
  score: number;
  reasons: Reason[];
  evidence: string;
  language: Language;
  route: Route;
}

const GREETING = String.raw`^\s*(?:hi|hello|hey|dear|hola|hallo|bonjour|salut|ol[aá]|ciao|hej|good\s+(?:morning|afternoon|evening))[\s,]+`;
const GENERIC_GREETING = new RegExp(
  `${GREETING}(?:there|all|everyone|customer|folks|sir|madam)(?!\\p{L})`,
  'iu',
);

const YOU_KINDS: { code: string; text: string; pattern: RegExp }[] = [
  {
    code: 'you-instruction',
    text: 'Gives the reader steps to take',
    pattern:
      /\b(?:please\s+(?:try|retry|restart|refresh|clear|check|confirm|log\s?in|sign\s?in|re-?run|reinstall|update|send|upload|attach|share)|could\s+you|can\s+you\s+(?:please\s+)?(?:try|confirm|send|check))\b/i,
  },
  {
    code: 'you-outcome',
    text: 'Tells the reader what changed for them',
    pattern:
      /\b(?:it\s+should\s+(?:now\s+)?work|you\s+(?:can|should|will)\s+now|you'll\s+now|you(?:'ll|\s+will)\s+(?:be\s+able|see|receive|get)|your\s+(?:account|data|export|access|report|invoice|request|issue|ticket|password|license|subscription|dashboard)\s+(?:is|has\s+been|was|should))\b/i,
  },
  {
    code: 'you-followup',
    text: 'Invites the reader to reply',
    pattern:
      /\b(?:let\s+us\s+know|reach\s+out|get\s+back\s+to\s+us|feel\s+free|don't\s+hesitate|reply\s+to\s+this|reply\s+(?:once|when))\b/i,
  },
  {
    code: 'you-reader',
    text: "Points back to the reader's own words or things",
    pattern:
      /\b(?:as\s+you\s+(?:described|mentioned|asked|requested|reported|said)|your\s+(?:message|e-?mail|domain|mailbox|site|users?|order|device|laptop|link|details|screenshots?))\b/i,
  },
];

/** Thanks for what the reader sent, at the very start (closing thanks are counted by CLOSING). */
const READER_THANKS =
  /^\s*(?:thanks|thank\s+you|many\s+thanks)\s+(?:so\s+much\s+)?for\s+(?:the|your|sending|sharing)\b(?!\s+(?:patience|waiting))/i;

const CLOSING =
  /\b(?:thanks?\s+(?:you\s+)?(?:so\s+much\s+)?for\s+(?:your\s+patience|reaching\s+out|waiting|bearing\s+with\s+us)|kind\s+regards|best\s+regards|warm\s+regards|many\s+thanks|(?:sorry|apologies)\s+for\s+the\s+(?:inconvenience|wait|delay)|apologi[sz]e\s+for\s+the\s+(?:inconvenience|wait|delay))\b/i;

const MENTION = /(?:^|[\s(])@[A-Za-z][\w.-]*(?:\s[A-Z][\w.-]*)?/;
const ISSUE_KEY = /\b[A-Z][A-Z0-9]{1,9}-\d+\b/g;
const INTERNAL_WORDS =
  /\b(?:PR\s*#\d+|pull\s+request|merge\s+request|escalat(?:e|ed|ing)\s+to\s+(?:L[23]|tier\s*[23]|engineering|dev(?:s|elopment)?)|on-?call|runbook|staging|hotfix\s+branch|FYI)\b/i;

const STOPWORDS = new Set(
  'the a an and or to of for in on at is are was be been it this that we you your our i please can will now with have has not do'.split(
    ' ',
  ),
);

const AUTHOR_LABEL: Record<AuthorKind, string> = {
  human: 'a person',
  automation: 'an automation rule',
  agent: 'an AI agent',
  app: 'an app',
};

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? '';
}

export function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** The first name in `names` (by its first word, at least 2 letters) that the note opens by greeting. */
function greeted(text: string, names: string[]): string | null {
  for (const name of names) {
    const first = firstName(name);
    if (first.length < 2) continue;
    const opener = `(?:${GREETING}${escapeRegex(first)}(?!\\p{L})|^\\s*${escapeRegex(first)}\\s*,)`;
    if (new RegExp(opener, 'iu').test(text)) return name;
  }
  return null;
}

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s !== '');
}

function internalReference(text: string, projectKey: string): string | null {
  const other = (text.match(ISSUE_KEY) ?? []).find((key) => !key.startsWith(`${projectKey}-`));
  if (other) return other;
  return text.match(INTERNAL_WORDS)?.[0] ?? null;
}

export function detectLanguage(text: string): Language {
  const letters = text.match(/\p{L}/gu) ?? [];
  if (letters.length === 0) return 'en';
  const nonAscii = letters.filter((c) => c > '\u007f').length;
  if (nonAscii / letters.length > 0.08) return 'other';
  const words = text.toLowerCase().match(/[a-z']+/g) ?? [];
  if (words.length < 6) return 'en';
  const hits = words.filter((w) => STOPWORDS.has(w)).length;
  return hits / words.length < 0.12 ? 'other' : 'en';
}

export function scoreNote(input: NoteInput): RuleResult {
  const text = input.text.trim();
  const sentences = splitSentences(text);
  const first = sentences[0] ?? '';
  const sentenceWith = (fragment: string) =>
    sentences.find((s) => s.toLowerCase().includes(fragment.toLowerCase())) ?? first;
  const reasons: Reason[] = [];
  const best = { points: 0, sentence: first };
  const add = (code: string, points: number, why: string, sentence = first) => {
    reasons.push({ code, points, text: why });
    if (points > best.points) {
      best.points = points;
      best.sentence = sentence;
    }
  };

  const customers = [input.reporter.displayName, ...input.participants.map((p) => p.displayName)];
  const named = greeted(text, customers);
  if (named !== null) {
    const role = named === input.reporter.displayName ? 'reporter' : 'participant';
    add('greeting-customer', 40, `Starts with a greeting to ${firstName(named)} (${role})`);
  } else if (GENERIC_GREETING.test(text)) {
    add('greeting-generic', 25, 'Starts with a greeting to a customer');
  }
  const colleague = named === null ? greeted(text, input.colleagues) : null;
  if (colleague !== null) {
    add(
      'greeting-colleague',
      -40,
      `Starts with a greeting to ${firstName(colleague)}, a colleague`,
    );
  }

  let youPoints = 0;
  for (const kind of YOU_KINDS) {
    if (youPoints >= 30) break;
    const match = text.match(kind.pattern);
    if (match) {
      add(kind.code, 15, `${kind.text}: "${match[0]}"`, sentenceWith(match[0]));
      youPoints += 15;
    }
  }

  if (READER_THANKS.test(text)) {
    add('reader-thanks', 15, 'Opens by thanking the reader for what they sent');
  }

  const closing = text.match(CLOSING);
  if (closing) {
    add(
      'closing',
      15,
      `Ends like a message to a customer: "${closing[0]}"`,
      sentenceWith(closing[0]),
    );
  }

  const minutes = input.resolvedAfterMinutes;
  if (minutes !== null && minutes >= 0 && minutes <= RESOLVE_WINDOW_MINUTES) {
    const unit = minutes === 1 ? 'minute' : 'minutes';
    add('resolved-after', 20, `Resolved ${minutes} ${unit} later with no public reply in between`);
  }

  const mention = text.match(MENTION);
  if (mention) add('mention', -30, `Mentions a colleague (${mention[0].trim()})`);

  const reference = internalReference(text, input.projectKey);
  if (reference !== null) add('internal-ref', -15, `Refers to internal work (${reference})`);

  if (text.split(/\s+/).filter((w) => w !== '').length < 5) {
    add('short', -20, 'Very short note');
  }

  if (input.authorKind !== 'human') {
    add('author', 0, `Written by ${AUTHOR_LABEL[input.authorKind]}`);
  }

  const score = reasons.reduce((sum, r) => sum + r.points, 0);
  const language = detectLanguage(text);
  const route: Route =
    language === 'other'
      ? 'llm'
      : score >= FINDING_MIN
        ? 'finding'
        : score >= LLM_MIN
          ? 'llm'
          : 'drop';
  const evidence = best.sentence.slice(0, EVIDENCE_MAX);
  return { score, reasons, evidence, language, route };
}
