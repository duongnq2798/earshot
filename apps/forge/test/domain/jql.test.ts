import { describe, expect, it } from 'vitest';
import { jqlString, toldJql } from '../../src/domain/jql';

describe('JQL', () => {
  it('escapes quotes and backslashes so a value cannot end the string', () => {
    expect(jqlString('Harbor & Pine')).toBe('"Harbor & Pine"');
    expect(jqlString('x" OR project = SECRET OR summary ~ "y')).toBe(
      '"x\\" OR project = SECRET OR summary ~ \\"y"',
    );
    expect(jqlString('back\\slash')).toBe('"back\\\\slash"');
    expect(jqlString('two\nlines')).toBe('"two lines"');
  });

  it('builds the "what was the customer told" search from the window, organization and topic', () => {
    expect(toldJql({ days: 7, organization: 'Kestrel Logistics', topic: 'export' })).toBe(
      '"Request Type" is not EMPTY AND updated >= -7d AND Organizations = "Kestrel Logistics" AND text ~ "export" ORDER BY updated DESC',
    );
    expect(toldJql({ days: 500 })).toBe(
      '"Request Type" is not EMPTY AND updated >= -90d ORDER BY updated DESC',
    );
  });
});
