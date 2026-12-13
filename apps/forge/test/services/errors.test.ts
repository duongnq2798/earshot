import { describe, expect, it } from 'vitest';
import { errorName } from '../../src/services/errors';

describe('errorName', () => {
  it('names the error without its message', () => {
    expect(errorName(new TypeError('Hi Maria, secret'))).toBe('TypeError');
    expect(errorName('boom')).toBe('string');
  });

  it('adds the failed migration and the SQL error code, which carry no request text', () => {
    const cause = Object.assign(new Error('Hi Maria'), {
      name: 'ForgeSQLAPIError',
      code: 'SQL_EXECUTION_ERROR',
    });
    const failed = Object.assign(new Error('Failed to execute migration'), {
      name: 'ForgeSQLError',
      migrationName: 'v002_index_finding_issue',
      cause,
    });
    expect(errorName(failed)).toBe(
      'ForgeSQLError migration=v002_index_finding_issue cause=SQL_EXECUTION_ERROR',
    );
    const api = Object.assign(new Error('Hi Maria'), {
      name: 'ForgeSQLError',
      code: 'INVALID_QUERY',
    });
    expect(errorName(api)).toBe('ForgeSQLError code=INVALID_QUERY');
  });
});
