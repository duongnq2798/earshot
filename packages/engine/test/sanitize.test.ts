import { sanitizeForCustomer } from '@earshot/engine';
import { describe, expect, it } from 'vitest';

const colleagues = ['Tom Reyes', 'Priya Shah'];

describe('sanitizeForCustomer', () => {
  it('removes a colleague mention at the start and capitalises what is left', () => {
    expect(
      sanitizeForCustomer('@Tom Reyes, the fix is live. Please try again.', colleagues),
    ).toEqual({
      text: 'The fix is live. Please try again.',
      removed: [{ kind: 'mention', text: '@Tom Reyes' }],
    });
  });

  it('drops lines meant for the team', () => {
    const result = sanitizeForCustomer(
      'Hi Dana, the export works again.\nFYI team: root cause was the parser.',
      colleagues,
    );
    expect(result.text).toBe('Hi Dana, the export works again.');
    expect(result.removed).toEqual([
      { kind: 'line', text: 'FYI team: root cause was the parser.' },
    ]);
  });

  it('removes internal links, also in the (link) form of converted documents', () => {
    const result = sanitizeForCustomer(
      'The fix is live (https://github.com/fernhill/app/pull/9). Please try again.',
      colleagues,
    );
    expect(result.text).toBe('The fix is live. Please try again.');
    expect(result.removed).toEqual([
      { kind: 'link', text: 'https://github.com/fernhill/app/pull/9' },
    ]);
  });

  it('keeps public links and plain customer text', () => {
    const text = 'Hi Dana, see https://status.fernhill.example for updates.';
    expect(sanitizeForCustomer(text, colleagues)).toEqual({ text, removed: [] });
  });

  it('removes other @mentions too', () => {
    expect(
      sanitizeForCustomer('Thanks @Marco for the logs. Dana, please try again.', colleagues).text,
    ).toBe('Thanks for the logs. Dana, please try again.');
  });
});

describe('sanitizeForCustomer leaks (final review fix)', () => {
  it('removes the whole two-word mention of someone not in the colleague list', () => {
    const result = sanitizeForCustomer(
      'Hi Dana, thanks to @Sam Ortiz the export is fixed.',
      colleagues,
    );
    expect(result.text).toBe('Hi Dana, thanks to the export is fixed.');
    expect(result.text).not.toContain('Ortiz');
  });

  it('removes lowercase and accented mentions', () => {
    const result = sanitizeForCustomer('Hi Dana, @élodie and @marco checked it.', colleagues);
    expect(result.text).not.toMatch(/élodie|marco/);
  });

  it('removes agent-view Jira links but keeps customer portal links', () => {
    const result = sanitizeForCustomer(
      'See https://team.atlassian.net/jira/servicedesk/projects/ENG/queues/1 or https://team.atlassian.net/servicedesk/customer/portal/2',
      colleagues,
    );
    expect(result.text).not.toContain('/jira/');
    expect(result.text).toContain('/servicedesk/customer/portal/2');
  });
});
