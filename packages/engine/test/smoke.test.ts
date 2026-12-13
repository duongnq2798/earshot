import type { Person } from '@earshot/engine';
import { describe, expect, it } from 'vitest';

describe('engine package', () => {
  it('exports its types through the workspace alias', () => {
    const dana: Person = { accountId: 'dana', displayName: 'Dana Whitfield' };
    expect(dana.displayName).toBe('Dana Whitfield');
  });
});
