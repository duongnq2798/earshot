import type { Route } from '@forge/api';
import { describe, expect, it } from 'vitest';
import { adfOf, ForgeDemo, organizationsFieldOf, pickRequestType } from '../../src/infra/demo';
import type { JiraAs, Reply } from '../../src/infra/jira';
import type { Identity } from '../../src/ports';

type Handler = (path: string, init: { method?: string; body?: unknown }) => Reply;
type Call = { identity: Identity; path: string; method: string; body?: unknown };

function demoWith(handler: Handler) {
  const calls: Call[] = [];
  const jiraAs: JiraAs = (identity) => ({
    request: async (path: Route, init = {}) => {
      calls.push({ identity, path: path.value, method: init.method ?? 'GET', body: init.body });
      return handler(path.value, init);
    },
  });
  return { calls, demo: new ForgeDemo(jiraAs) };
}

const reply = (status: number, body: unknown = null): Reply => ({ status, body });

describe('ForgeDemo', () => {
  it('reuses an organization that already has the name, and says it did not create it', async () => {
    const { calls, demo } = demoWith((path, init) => {
      if (path.startsWith('/rest/servicedeskapi/organization?start=0'))
        return reply(200, { values: [{ id: '5', name: 'Other' }], isLastPage: false });
      if (path.startsWith('/rest/servicedeskapi/organization?start=50'))
        return reply(200, { values: [{ id: '9', name: 'Harbor & Pine' }], isLastPage: true });
      if (init.method === 'POST') return reply(201, { id: 36 });
      return reply(404);
    });
    expect(await demo.organization('Harbor & Pine')).toEqual({ id: '9', created: false });
    expect(calls.filter((c) => c.method === 'POST')).toEqual([]);
    expect(await demo.organization('Kestrel Logistics')).toEqual({ id: '36', created: true });
    expect(calls.every((c) => c.identity === 'app')).toBe(true);
  });

  it('reads a key as taken when Jira says a project uses it, in the trash too', async () => {
    const { calls, demo } = demoWith((path) =>
      path.endsWith('key=FERN')
        ? reply(200, {
            errorMessages: [],
            errors: { projectKey: "Project 'Fernhill Support' uses this project key." },
          })
        : reply(200, { errorMessages: [], errors: {} }),
    );
    expect(await demo.keyTaken('FERN')).toBe(true);
    expect(await demo.keyTaken('FERN2')).toBe(false);
    expect(calls.map((c) => [c.identity, c.method, c.path])).toEqual([
      ['app', 'GET', '/rest/api/3/projectvalidate/key?key=FERN'],
      ['app', 'GET', '/rest/api/3/projectvalidate/key?key=FERN2'],
    ]);
  });

  it('sets up the project, customers and organizations as the app, and writes to requests as the admin', async () => {
    // Live (p3 decisions row 11): even after consent, asUser() on
    // /rest/api/3/project/{key} answers NEEDS_AUTHENTICATION_ERR while issue calls work.
    const { calls, demo } = demoWith((path, init) => {
      if (path.startsWith('/rest/servicedeskapi/servicedesk?')) {
        return reply(200, { values: [{ id: '7', projectKey: 'FERN' }] });
      }
      if (path.includes('/requesttype'))
        return reply(200, { values: [{ id: '21', name: 'Get IT help' }] });
      if (path === '/rest/api/3/field') return reply(200, []);
      if (path.endsWith('/transitions?expand=transitions.fields')) {
        return reply(200, {
          transitions: [
            {
              id: '761',
              name: 'Resolve this issue',
              to: { statusCategory: { key: 'done' } },
              fields: {},
            },
          ],
        });
      }
      if (path === '/rest/servicedeskapi/request')
        return reply(201, { issueKey: 'FERN-1', issueId: '10001' });
      if (path === '/rest/servicedeskapi/customer') return reply(201, { accountId: 'acc-c' });
      if (path === '/rest/servicedeskapi/organization' && init.method === 'POST')
        return reply(201, { id: 36 });
      if (init.method === 'DELETE') return reply(204);
      return reply(path.startsWith('/rest/api/3/project/') ? 404 : 204);
    });
    await demo.keyTaken('FERN');
    await demo.desk('FERN').catch(() => undefined);
    await demo.organization('Kestrel Logistics');
    await demo.shareOrganization('7', '36');
    await demo.customer('dana.whitfield@example.com', 'Dana Whitfield');
    await demo.addCustomers('7', ['acc-c']);
    await demo.addToOrganization('36', ['acc-c']);
    await demo.deleteOrganization('36');
    await demo.deleteProject('FERN');
    const setup = calls.splice(0);
    expect(setup.length).toBeGreaterThan(8);
    expect(setup.filter((c) => c.identity !== 'app')).toEqual([]);

    await demo.raise({
      serviceDeskId: '7',
      requestTypeId: '21',
      onBehalfOf: 'acc-c',
      summary: 's',
      description: 'd',
      participants: [],
    });
    await demo.share('FERN-1', 'customfield_10002', '36');
    await demo.mark('FERN-1', { shiftDays: 3, before: '2026-12-13T00:00:00.000Z' });
    await demo.comment('FERN-1', 'Fixed.', 'public');
    await demo.resolve('FERN-1');
    expect(calls.filter((c) => c.identity !== 'user')).toEqual([]);
  });

  it('creates the service project from the template, the admin as lead', async () => {
    const { calls, demo } = demoWith(() => reply(201, { id: 10100, key: 'FERN' }));
    await demo.createProject({
      key: 'FERN',
      name: 'Fernhill Support',
      template: 'tpl',
      leadAccountId: 'acc-admin',
    });
    expect(calls).toEqual([
      {
        identity: 'app',
        path: '/rest/api/3/project',
        method: 'POST',
        body: {
          key: 'FERN',
          name: 'Fernhill Support',
          projectTypeKey: 'service_desk',
          projectTemplateKey: 'tpl',
          leadAccountId: 'acc-admin',
        },
      },
    ]);
  });

  it('finds the desk, a portal request type and the Organizations field', async () => {
    const { demo } = demoWith((path) => {
      if (path.startsWith('/rest/servicedeskapi/servicedesk?'))
        return reply(200, {
          values: [
            { id: '4', projectKey: 'HR' },
            { id: '7', projectKey: 'FERN' },
          ],
        });
      if (path.startsWith('/rest/servicedeskapi/servicedesk/7/requesttype'))
        return reply(200, {
          values: [
            { id: '30', name: 'Emailed request' },
            { id: '31', name: 'Get IT help' },
          ],
        });
      if (path === '/rest/api/3/field')
        return reply(200, [
          { id: 'summary', name: 'Summary' },
          {
            id: 'customfield_10002',
            name: 'Organizations',
            schema: { custom: 'com.atlassian.servicedesk:sd-customerorganization' },
          },
        ]);
      return reply(404);
    });
    expect(await demo.desk('FERN')).toEqual({
      serviceDeskId: '7',
      requestTypeId: '31',
      organizationsField: 'customfield_10002',
    });
  });

  it('uses a tagged address when the email already has an account Jira will not look up', async () => {
    // Live answer (p3-decisions row 3): user search finds no portal customer by email.
    let creates = 0;
    const { calls, demo } = demoWith(() => {
      creates += 1;
      return creates < 3
        ? reply(400, { errorMessage: 'An account already exists for this email' })
        : reply(201, { accountId: 'acc-dana-3' });
    });
    expect(await demo.customer('dana.whitfield@example.com', 'Dana Whitfield')).toBe('acc-dana-3');
    expect(calls.map((c) => (c.body as { email: string }).email)).toEqual([
      'dana.whitfield@example.com',
      'dana.whitfield+2@example.com',
      'dana.whitfield+3@example.com',
    ]);
    expect(calls.every((c) => c.path === '/rest/servicedeskapi/customer')).toBe(true);
  });

  it('stops after the fifth tagged address', async () => {
    const { calls, demo } = demoWith(() => reply(400, { errorMessage: 'exists' }));
    await expect(demo.customer('dana.whitfield@example.com', 'Dana Whitfield')).rejects.toThrow();
    expect(calls).toHaveLength(5);
  });

  it('returns the new account ID of a created customer', async () => {
    const { demo } = demoWith(() => reply(201, { accountId: 'acc-new' }));
    expect(await demo.customer('lee.okafor@example.com', 'Lee Okafor')).toBe('acc-new');
  });

  it('raises a request on behalf of the customer, with participants', async () => {
    const { calls, demo } = demoWith(() => reply(201, { issueKey: 'FERN-1', issueId: '10200' }));
    const created = await demo.raise({
      serviceDeskId: '7',
      requestTypeId: '31',
      summary: 'CSV export fails',
      description: 'It stops halfway.',
      onBehalfOf: 'acc-dana',
      participants: ['acc-lee'],
    });
    expect(created).toEqual({ issueKey: 'FERN-1', issueId: '10200' });
    expect(calls[0]?.body).toEqual({
      serviceDeskId: '7',
      requestTypeId: '31',
      requestFieldValues: { summary: 'CSV export fails', description: 'It stops halfway.' },
      raiseOnBehalfOf: 'acc-dana',
      requestParticipants: ['acc-lee'],
    });
  });

  it('posts replies and notes as the admin and the bot note as the app', async () => {
    const { calls, demo } = demoWith(() => reply(201, { id: '1' }));
    await demo.comment('FERN-1', 'Fixed.', 'public');
    await demo.comment('FERN-1', 'Hi Dana', 'internal');
    await demo.comment('FERN-3', 'Hi Nina', 'app-internal');
    expect(calls.map((c) => [c.identity, c.path, c.body])).toEqual([
      ['user', '/rest/servicedeskapi/request/FERN-1/comment', { body: 'Fixed.', public: true }],
      ['user', '/rest/servicedeskapi/request/FERN-1/comment', { body: 'Hi Dana', public: false }],
      [
        'app',
        '/rest/api/3/issue/FERN-3/comment',
        {
          body: adfOf('Hi Nina'),
          properties: [{ key: 'sd.public.comment', value: { internal: true } }],
        },
      ],
    ]);
  });

  it('resolves through the Done transition with the resolution its screen offers', async () => {
    const { calls, demo } = demoWith((_path, init) => {
      if (init.method === 'POST') return reply(204);
      return reply(200, {
        transitions: [
          { id: '11', to: { statusCategory: { key: 'indeterminate' } } },
          {
            id: '21',
            to: { statusCategory: { key: 'done' } },
            fields: {
              resolution: {
                allowedValues: [
                  { id: '5', name: "Won't do" },
                  { id: '1', name: 'Done' },
                ],
              },
            },
          },
        ],
      });
    });
    await demo.resolve('FERN-2');
    expect(calls[1]?.body).toEqual({
      transition: { id: '21' },
      fields: { resolution: { id: '1' } },
    });
  });

  it('resolves rather than cancels when both lead to a done status', async () => {
    // Live answer (p3-decisions row 7): "Cancel request" is a done transition too.
    const { calls, demo } = demoWith((_path, init) => {
      if (init.method === 'POST') return reply(204);
      return reply(200, {
        transitions: [
          { id: '901', name: 'Cancel request', to: { statusCategory: { key: 'done' } } },
          { id: '761', name: 'Resolve this issue', to: { statusCategory: { key: 'done' } } },
        ],
      });
    });
    await demo.resolve('FERN-2');
    expect(calls[1]?.body).toEqual({ transition: { id: '761' } });
  });

  it('retries once with Done when the screen asks for a resolution it did not list', async () => {
    let posts = 0;
    const { calls, demo } = demoWith((_path, init) => {
      if (init.method !== 'POST')
        return reply(200, { transitions: [{ id: '21', to: { statusCategory: { key: 'done' } } }] });
      posts += 1;
      return posts === 1
        ? reply(400, { errors: { resolution: 'Resolution is required.' } })
        : reply(204);
    });
    await demo.resolve('FERN-2');
    expect(calls.at(-1)?.body).toEqual({
      transition: { id: '21' },
      fields: { resolution: { name: 'Done' } },
    });
  });

  it('moves the project to the trash and treats missing things as already removed', async () => {
    const { calls, demo } = demoWith(() => reply(404));
    await demo.deleteProject('FERN');
    await demo.deleteOrganization('12');
    expect(calls.map((c) => [c.method, c.path])).toEqual([
      ['DELETE', '/rest/api/3/project/FERN?enableUndo=true'],
      ['DELETE', '/rest/servicedeskapi/organization/12'],
    ]);
  });

  it('fails loudly on any other refusal, so the step can be pressed again', async () => {
    const { demo } = demoWith(() => reply(403));
    await expect(demo.organization('Kestrel Logistics')).rejects.toThrow('HTTP 403');
  });
});

describe('demo helpers', () => {
  it('finds the Organizations field by its type, whatever the site language', () => {
    // Live answer (p3-decisions row 1): the field's schema, next to the CSM "Organization" field.
    const fields = [
      {
        id: 'customfield_10839',
        name: 'Organization',
        schema: { custom: 'com.atlassian.servicedesk.customer-context:sd-csm-organization' },
      },
      {
        id: 'customfield_10002',
        name: 'Organisationen',
        schema: {
          custom: 'com.atlassian.servicedesk:sd-customer-organizations',
          items: 'sd-customerorganization',
        },
      },
    ];
    expect(organizationsFieldOf(fields)).toBe('customfield_10002');
  });

  it('picks a portal request type and finds no Organizations field when there is none', () => {
    expect(pickRequestType([{ id: '1', name: 'Emailed request' }])).toBe('1');
    expect(pickRequestType([])).toBeNull();
    expect(organizationsFieldOf([{ id: 'summary', name: 'Summary' }])).toBeNull();
  });
});
