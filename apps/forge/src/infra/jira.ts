import api, { type Route } from '@forge/api';
import type { Identity } from '../ports';

export interface Reply {
  status: number;
  body: unknown;
}

export interface JiraClient {
  request(path: Route, init?: { method?: string; body?: unknown }): Promise<Reply>;
}

export type JiraAs = (identity: Identity) => JiraClient;

export class JiraError extends Error {
  constructor(
    readonly status: number,
    what: string,
  ) {
    super(`${what} failed with HTTP ${status}`);
    this.name = 'JiraError';
  }
}

export const forgeJiraAs: JiraAs = (identity) => ({
  async request(path, init = {}) {
    const client = identity === 'app' ? api.asApp() : api.asUser();
    const response = await client.requestJira(path, {
      method: init.method ?? 'GET',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    });
    const raw = await response.text();
    let body: unknown = null;
    if (raw !== '') {
      try {
        body = JSON.parse(raw);
      } catch {
        body = raw;
      }
    }
    return { status: response.status, body };
  },
});

export const ok = (reply: Reply) => reply.status >= 200 && reply.status < 300;
