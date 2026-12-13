import { escapeRegex } from './rules.js';

export const DEFAULT_INTERNAL_HOSTS = [
  'github.com',
  'gitlab.com',
  'bitbucket.org',
  'atlassian.net/browse',
  'atlassian.net/wiki',
  'atlassian.net/jira',
  'localhost',
];

export interface Removal {
  kind: 'line' | 'mention' | 'link';
  text: string;
}

export interface SanitizeResult {
  text: string;
  removed: Removal[];
}

const TEAM_LINE = /^\s*(?:fyi\b|internal\s*:|note\s+to\s+self|cc\s*:?\s*@|@here\b|team\s*:)/i;
const LINK = /\s*\(\s*(https?:\/\/[^\s)<>"]+)\s*\)|(https?:\/\/[^\s)<>"]+)/g;
/** An @mention: one word in any script, plus a following capitalised word (a surname). */
const OTHER_MENTION = /(^|[\s(])@\p{L}[\p{L}\p{N}_.'-]*(?:\s\p{Lu}[\p{L}\p{N}_.'-]*)?/gu;

/** A reply-ready copy of an internal note: team-only lines, mentions and internal links removed. */
export function sanitizeForCustomer(
  text: string,
  colleagues: string[],
  internalHosts: string[] = DEFAULT_INTERNAL_HOSTS,
): SanitizeResult {
  const removed: Removal[] = [];
  const lines: string[] = [];
  for (const raw of text.split('\n')) {
    if (TEAM_LINE.test(raw)) {
      removed.push({ kind: 'line', text: raw.trim() });
      continue;
    }
    let line = raw;
    let changedStart = false;
    /** Removes each match; keepLead puts back the pattern's first group (the character before @). */
    const cut = (pattern: RegExp, keepLead: boolean) => {
      line = line.replace(pattern, (match: string, ...rest: unknown[]) => {
        const lead = keepLead && typeof rest[0] === 'string' ? rest[0] : '';
        const offset = rest.find((r) => typeof r === 'number') as number;
        if (line.slice(0, offset + lead.length).trim() === '') changedStart = true;
        removed.push({ kind: 'mention', text: match.trim() });
        return lead;
      });
    };
    for (const name of colleagues) cut(new RegExp(`@${escapeRegex(name)}`, 'g'), false);
    cut(OTHER_MENTION, true);
    line = line.replace(LINK, (match: string, inParens?: string, bare?: string) => {
      const url = inParens ?? bare ?? '';
      if (!internalHosts.some((host) => url.includes(host))) return match;
      removed.push({ kind: 'link', text: url });
      return '';
    });
    line = line
      .replace(/\(\s*\)/g, '')
      .replace(/ {2,}/g, ' ')
      .replace(/\s+([,.;:!?])/g, '$1')
      .trim();
    if (changedStart) {
      line = line.replace(/^[,;:\-\s]+/, '');
      line = line.charAt(0).toUpperCase() + line.slice(1);
    }
    if (line !== '') lines.push(line);
  }
  const cleaned = lines.join('\n').replace(/\n{3,}/g, '\n\n');
  return { text: cleaned, removed };
}
