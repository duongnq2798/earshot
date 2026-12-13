import {
  customerOf,
  DEMO_CUSTOMERS,
  DEMO_KEY_TRIES,
  DEMO_ORGANIZATIONS,
  DEMO_PROJECT,
  DEMO_REQUESTS,
  type DemoRequest,
  demoProjectAt,
  demoProjectName,
} from '../domain/demo-data';
import type { DemoRequestState, DemoState } from '../domain/demo-state';
import type { Deps } from '../ports';
import { UserError } from './errors';
import { assessNote } from './notes';
import { refreshSilent } from './silent';

/** Requests per step: one resolver call stays well inside Forge's 25-second limit. */
export const DEMO_BATCH = 3;
/** The demo mark covers everything up to a second after the request was loaded. */
const MARK_SLACK_MS = 1000;

export type DemoPhase = 'none' | 'loading' | 'ready';

export interface DemoStatus {
  phase: DemoPhase;
  projectKey: string;
  projectName: string;
  loaded: number;
  total: number;
  /** Demo customer accounts on this site; Jira has no way for an app to delete them. */
  customersKept: number;
}

export const PROJECT_TAKEN = `Projects already use the keys ${DEMO_PROJECT.key} to ${demoProjectAt(DEMO_KEY_TRIES).key}, some perhaps in the Jira trash. Earshot sets up its demo only in a new project: delete one of those projects for good, then press again.`;
const NO_DEMO = 'There is no Earshot demo to remove.';

async function status(state: DemoState | null, deps: Deps): Promise<DemoStatus> {
  const customers = await deps.settings.demoCustomers();
  const projectKey = state?.projectKey ?? DEMO_PROJECT.key;
  return {
    phase: state === null ? 'none' : state.finishedAt ? 'ready' : 'loading',
    projectKey,
    projectName: demoProjectName(projectKey),
    loaded: state ? Object.values(state.requests).filter((r) => r.done).length : 0,
    total: DEMO_REQUESTS.length,
    customersKept: Object.keys(customers).length,
  };
}

async function createDemoProject(key: string, ctx: { accountId: string }, deps: Deps) {
  await deps.demo.createProject({
    key,
    name: demoProjectName(key),
    template: DEMO_PROJECT.template,
    leadAccountId: ctx.accountId,
  });
}

/** The first demo key no project uses, live or in the trash: Earshot never touches the others. */
async function freeDemoProject(deps: Deps): Promise<{ key: string; name: string }> {
  for (let n = 1; n <= DEMO_KEY_TRIES; n += 1) {
    const project = demoProjectAt(n);
    if (!(await deps.demo.keyTaken(project.key))) return project;
  }
  throw new UserError(PROJECT_TAKEN);
}

export async function demoStatus(deps: Deps): Promise<DemoStatus> {
  return status(await deps.settings.demo(), deps);
}

const markNow = (deps: Deps, r: DemoRequest) => ({
  shiftDays: r.shiftDays,
  before: new Date(Date.parse(deps.clock.now()) + MARK_SLACK_MS).toISOString(),
});

/** Scores the demo request's notes and checks it for silence, the way the triggers would. */
async function assess(issueKey: string, deps: Deps): Promise<void> {
  const snapshot = await deps.requests.load(issueKey, 'app');
  if (!snapshot) throw new Error('A demo request cannot be read back.');
  for (const note of snapshot.comments) {
    if (!note.isPublic) await assessNote(snapshot, note.id, deps);
  }
  await refreshSilent(snapshot, deps);
}

async function loadRequest(
  r: DemoRequest,
  state: DemoState,
  customers: Record<string, string>,
  deps: Deps,
): Promise<void> {
  const desk = state.desk;
  if (!desk) throw new Error('The demo desk is not known yet.');
  const save = () => deps.settings.saveDemo(state);
  let entry: DemoRequestState | undefined = state.requests[r.seed];
  if (!entry) {
    const created = await deps.demo.raise({
      serviceDeskId: desk.serviceDeskId,
      requestTypeId: desk.requestTypeId,
      summary: r.summary,
      description: r.description,
      onBehalfOf: customers[r.reporter] ?? '',
      participants: r.participants.flatMap((p) => (customers[p] ? [customers[p]] : [])),
    });
    entry = { ...created, shared: false, comments: 0, resolved: false, done: false };
    state.requests[r.seed] = entry;
    await save();
    // Marked at once, so triggers that fire while the notes go in already see the old request date.
    await deps.demo.mark(entry.issueKey, markNow(deps, r));
  }
  const organization = state.organizations[customerOf(r.reporter)?.organization ?? ''];
  if (!entry.shared && r.share && desk.organizationsField && organization) {
    await deps.demo.share(entry.issueKey, desk.organizationsField, organization);
    entry.shared = true;
    await save();
  }
  while (entry.comments < r.comments.length) {
    const c = r.comments[entry.comments];
    if (c) await deps.demo.comment(entry.issueKey, c.text, c.kind);
    entry.comments += 1;
    await save();
  }
  if (r.resolve && !entry.resolved) {
    await deps.demo.resolve(entry.issueKey);
    entry.resolved = true;
    await save();
  }
  await deps.demo.mark(entry.issueKey, markNow(deps, r));
  await assess(entry.issueKey, deps);
  entry.done = true;
  await save();
}

/** Organizations and customers: every call is safe to repeat. */
async function addPeople(state: DemoState, deps: Deps): Promise<void> {
  const desk = state.desk;
  if (!desk) throw new Error('The demo desk is not known yet.');
  for (const name of DEMO_ORGANIZATIONS) {
    let id = state.organizations[name];
    if (!id) {
      const found = await deps.demo.organization(name);
      id = found.id;
      if (found.created) state.createdOrganizations = [...(state.createdOrganizations ?? []), id];
      state.organizations[name] = id;
    }
    await deps.demo.shareOrganization(desk.serviceDeskId, id);
  }
  await deps.settings.saveDemo(state);
  const customers = await deps.settings.demoCustomers();
  for (const c of DEMO_CUSTOMERS) {
    customers[c.email] ??= await deps.demo.customer(c.email, c.name);
    await deps.settings.saveDemoCustomers(customers);
  }
  await deps.demo.addCustomers(
    desk.serviceDeskId,
    DEMO_CUSTOMERS.flatMap((c) => (customers[c.email] ? [customers[c.email] as string] : [])),
  );
  for (const name of DEMO_ORGANIZATIONS) {
    const id = state.organizations[name];
    const members = DEMO_CUSTOMERS.filter((c) => c.organization === name).flatMap((c) =>
      customers[c.email] ? [customers[c.email] as string] : [],
    );
    if (id) await deps.demo.addToOrganization(id, members);
  }
  state.people = true;
  await deps.settings.saveDemo(state);
}

/**
 * Set up the demo (spec §13), one piece per call: the admin page calls it until the phase is
 * ready. Each call does the next unfinished piece, so a closed tab or a failed call resumes.
 */
export async function demoStep(ctx: { accountId: string }, deps: Deps): Promise<DemoStatus> {
  let state = await deps.settings.demo();
  if (state?.finishedAt) return status(state, deps);
  if (!state) {
    const project = await freeDemoProject(deps);
    // Saved before the create: if its reply is lost, the next press adopts that project.
    state = {
      projectKey: project.key,
      projectCreated: false,
      desk: null,
      organizations: {},
      createdOrganizations: [],
      people: false,
      requests: {},
      startedAt: deps.clock.now(),
      finishedAt: null,
    };
    await deps.settings.saveDemo(state);
    await createDemoProject(state.projectKey, ctx, deps);
    state.projectCreated = true;
    await deps.settings.saveDemo(state);
    return status(state, deps);
  }
  if (!state.projectCreated) {
    // Taken now means the earlier create reached Jira: that project is ours.
    if (!(await deps.demo.keyTaken(state.projectKey))) {
      await createDemoProject(state.projectKey, ctx, deps);
    }
    state.projectCreated = true;
    await deps.settings.saveDemo(state);
    return status(state, deps);
  }
  if (!state.desk) {
    state.desk = await deps.demo.desk(state.projectKey);
    await deps.settings.saveDemo(state);
  }
  if (!state.people) {
    await addPeople(state, deps);
    return status(state, deps);
  }
  const customers = await deps.settings.demoCustomers();
  const pending = DEMO_REQUESTS.filter((r) => !state.requests[r.seed]?.done).slice(0, DEMO_BATCH);
  for (const r of pending) await loadRequest(r, state, customers, deps);
  if (DEMO_REQUESTS.every((r) => state.requests[r.seed]?.done)) {
    state.finishedAt = deps.clock.now();
    await deps.settings.saveDemo(state);
  }
  return status(state, deps);
}

/**
 * Remove demo data, after the admin typed the project key (the second confirmation). Only the
 * project Earshot created is touched; it goes to the trash, where a Jira admin can restore it.
 */
export async function removeDemo(confirm: unknown, deps: Deps): Promise<DemoStatus> {
  const state = await deps.settings.demo();
  if (!state) throw new UserError(NO_DEMO);
  if (confirm !== state.projectKey) throw new UserError(`Type ${state.projectKey} to confirm.`);
  await deps.demo.deleteProject(state.projectKey);
  const created = state.createdOrganizations ?? Object.values(state.organizations);
  for (const id of created) await deps.demo.deleteOrganization(id);
  await deps.findings.deleteProject(state.projectKey);
  await deps.settings.saveDemo(null);
  return status(null, deps);
}
