import type { Deps } from '../ports';
import {
  getAdmin,
  getProjectSettings,
  saveGlobalSettings,
  saveProjectSettings,
} from '../services/admin';
import { listBlindSpots } from '../services/blindspots';
import { demoStatus, demoStep, removeDemo } from '../services/demo';
import { UserError } from '../services/errors';
import { dismiss, getPanel, preview, repost } from '../services/panel';
import { adminContext, field, panelContext, queueContext } from './context';
import { respond } from './respond';

/** A resolver call as Forge passes it: the browser's payload and the trusted context. */
export interface Call {
  payload: unknown;
  context: unknown;
}

type Definitions = Record<string, (call: Call) => Promise<unknown>>;

const text = (value: unknown) => (typeof value === 'string' ? value : '');

export function panelCalls(makeDeps: () => Deps): Definitions {
  const call =
    <T>(what: string, run: (c: Call, d: Deps) => Promise<T>) =>
    (c: Call) => {
      const deps = makeDeps();
      return respond(deps.log, what, () => run(c, deps));
    };
  return {
    getPanel: call('panel read', (c, d) => getPanel(panelContext(c.context), d)),
    preview: call('preview', (c, d) =>
      preview(panelContext(c.context), text(field(c.payload, 'findingId')), d),
    ),
    repost: call('repost', (c, d) =>
      repost(
        panelContext(c.context),
        text(field(c.payload, 'findingId')),
        text(field(c.payload, 'text')),
        d,
      ),
    ),
    dismiss: call('dismiss', (c, d) =>
      dismiss(
        panelContext(c.context),
        text(field(c.payload, 'findingId')),
        text(field(c.payload, 'reason')),
        d,
      ),
    ),
  };
}

export function queueCalls(makeDeps: () => Deps): Definitions {
  return {
    list: (c) => {
      const deps = makeDeps();
      return respond(deps.log, 'blind spots', () =>
        listBlindSpots(queueContext(c.context).projectKey, field(c.payload, 'days'), deps),
      );
    },
  };
}

const ADMIN_ONLY = 'Only Jira admins can change Earshot settings.';

export function adminCalls(makeDeps: () => Deps): Definitions {
  const call =
    <T>(what: string, run: (c: Call, d: Deps) => Promise<T>) =>
    (c: Call) => {
      const deps = makeDeps();
      return respond(deps.log, what, async () => {
        // The admin page shows only to admins; the resolver checks again on every call.
        if (!(await deps.projects.isAdmin())) throw new UserError(ADMIN_ONLY);
        return run(c, deps);
      });
    };
  return {
    getAdmin: call('admin read', (_c, d) => getAdmin(d)),
    getProjectSettings: call('settings read', (c, d) =>
      getProjectSettings(field(c.payload, 'projectKey'), d),
    ),
    saveProjectSettings: call('settings save', (c, d) =>
      saveProjectSettings(field(c.payload, 'projectKey'), field(c.payload, 'settings'), d),
    ),
    saveGlobalSettings: call('global settings save', (c, d) =>
      saveGlobalSettings(field(c.payload, 'settings'), d),
    ),
    demoStatus: call('demo status', (_c, d) => demoStatus(d)),
    demoStep: call('demo step', (c, d) => demoStep(adminContext(c.context), d)),
    removeDemo: call('demo remove', (c, d) => removeDemo(field(c.payload, 'confirm'), d)),
  };
}
