import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../scripts/mask.sh', import.meta.url));
const mask = (input: string) => {
  const run = spawnSync('bash', [script], { input, encoding: 'utf8' });
  expect(run.status, run.stderr).toBe(0);
  return run.stdout;
};

// Each case starts bash; on Windows one start can take several seconds.
describe('mask.sh (privacy rules for committed proof)', { timeout: 30_000 }, () => {
  it('masks site hostnames, account IDs, emails and cloud IDs', () => {
    const out = mask(
      [
        'https://example-team.atlassian.net/rest/servicedeskapi/request/FERN-1/status',
        'accountId 712020:0f1e2d3c-4b5a-6978-8a9b-0c1d2e3f4a5b',
        'legacy 5b10ac8d82e05b22cc7d4ef5',
        'mail dana@fernhill.example',
        'site/0f1e2d3c-4b5a-6978-8a9b-0c1d2e3f4a5b',
      ].join('\n'),
    );
    expect(out).toContain('https://<demo-site>/rest/servicedeskapi/request/FERN-1/status');
    expect(out).toContain('accountId <account-id>');
    expect(out).toContain('legacy <account-id>');
    expect(out).toContain('mail <email>');
    expect(out).toContain('site/<cloud-id>');
    expect(out).not.toMatch(/atlassian\.net|fernhill\.example|712020:/);
  });
});
