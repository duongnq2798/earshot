/** A JQL string literal: quotes and backslashes escaped, line breaks turned into spaces. */
export function jqlString(value: string): string {
  const flat = value.replace(/[\r\n\t]+/g, ' ');
  return `"${flat.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/**
 * Service requests updated in the window, optionally for one organization and about one topic,
 * newest first. Every value from the caller goes in as an escaped string literal.
 */
export function toldJql(query: { days: number; organization?: string; topic?: string }): string {
  const days = Math.max(1, Math.min(90, Math.trunc(query.days)));
  const parts = ['"Request Type" is not EMPTY', `updated >= -${days}d`];
  if (query.organization) parts.push(`Organizations = ${jqlString(query.organization)}`);
  if (query.topic) parts.push(`text ~ ${jqlString(query.topic)}`);
  return `${parts.join(' AND ')} ORDER BY updated DESC`;
}
