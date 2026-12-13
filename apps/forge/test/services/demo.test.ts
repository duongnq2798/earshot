import { beforeEach, describe, expect, it } from 'vitest';
import { DEMO_CUSTOMERS, DEMO_REQUESTS } from '../../src/domain/demo-data';
import { unseenId } from '../../src/domain/finding';
import { listBlindSpots } from '../../src/services/blindspots';
import { confirmNote } from '../../src/services/confirm';
import { demoStatus, demoStep, removeDemo } from '../../src/services/demo';
import { UserError } from '../../src/services/errors';
import { onComment } from '../../src/services/notes';
import { addRequest, comment, type Fakes, makeFakes } from '../fakes';

const ADMIN = { accountId: 'acc-admin' };
const NOTE =
  'Hi Maria, I have reset your password. Could you please try again and let me know if it works for you? Thanks for your patience.';

let f: Fakes;
beforeEach(() => {
  f = makeFakes();
  // The model confirms the Portuguese note with a quote taken from it.
  f.llmReply.value = '{"verdict":"customer","quote":"já corrigimos a sincronização das rotas"}';
});

/** Presses Set up the demo the way the admin page does: step after step until ready. */
async function setUp() {
  for (let i = 0; i < 40; i += 1) {
    const status = await demoStep(ADMIN, f.deps);
    if (status.phase === 'ready') return status;
  }
  throw new Error('the demo never finished');
}

/** Runs the queued language model checks, as the queue consumer would. */
async function drainQueue() {
  while (f.queued.length > 0) {
    const job = f.queued.shift();
    if (job) await confirmNote(job, f.deps);
  }
}

describe('Set up the demo', () => {
  it('ends with 5 replies the customer never saw and 3 silent requests', async () => {
    const status = await setUp();
    await drainQueue();
    expect(status).toMatchObject({ phase: 'ready', projectKey: 'FERN', loaded: 40, total: 40 });
    const spots = await listBlindSpots('FERN', 7, f.deps);
    expect(spots.unseen).toHaveLength(5);
    expect(spots.silent).toHaveLength(3);
    expect(spots.silent.map((s) => s.ageDays).sort((a, b) => a - b)).toEqual([6, 8, 10]);
  });

  it('creates the project with the admin as lead and every customer in the desk', async () => {
    await setUp();
    expect(f.demo.calls[0]).toBe('keyTaken');
    expect(f.demo.calls[1]).toBe('createProject');
    expect(f.demo.deskCustomers.size).toBe(DEMO_CUSTOMERS.length);
    expect(f.demo.sharedOrganizations.size).toBe(3);
    expect([...f.requests.keys()].filter((k) => k.startsWith('FERN-'))).toHaveLength(40);
  });

  it('never uses a FERN key it did not create: sets up in FERN2 when FERN is taken or in the trash', async () => {
    // Live (p3 decisions row 17): a removed demo stays in the Jira trash for 60 days and keeps
    // its key, so Set up the demo again must not need FERN.
    f.demo.taken.add('FERN');
    await setUp();
    expect(f.demo.created).toEqual([{ key: 'FERN2', name: 'Fernhill Support 2' }]);
    expect([...f.requests.keys()].filter((k) => k.startsWith('FERN2-'))).toHaveLength(40);
    expect([...f.requests.keys()].filter((k) => k.startsWith('FERN-'))).toEqual([]);
    expect(await demoStatus(f.deps)).toMatchObject({
      phase: 'ready',
      projectKey: 'FERN2',
      projectName: 'Fernhill Support 2',
    });
  });

  it('adopts the project a failed create made, instead of making a second one', async () => {
    // Review I1: the create call dies after Jira made FERN (a timeout or a lost reply).
    f.demo.failAfter = 'createProject';
    await expect(demoStep(ADMIN, f.deps)).rejects.toThrow();
    await setUp();
    expect(f.demo.created.map((p) => p.key)).toEqual(['FERN']);
    expect(await demoStatus(f.deps)).toMatchObject({ phase: 'ready', projectKey: 'FERN' });
    expect([...f.requests.keys()].filter((k) => k.startsWith('FERN-'))).toHaveLength(40);
  });

  it('reads a demo state saved before the project reservation as a created project', async () => {
    await demoStep(ADMIN, f.deps);
    const saved = (await f.deps.settings.demo()) as unknown as Record<string, unknown>;
    delete saved.projectCreated;
    await f.deps.settings.saveDemo(saved as never);
    await setUp();
    expect(f.demo.created.map((p) => p.key)).toEqual(['FERN']);
  });

  it('refuses when FERN to FERN9 are all taken, and creates nothing', async () => {
    for (let n = 1; n <= 9; n += 1) f.demo.taken.add(n === 1 ? 'FERN' : `FERN${n}`);
    await expect(demoStep(ADMIN, f.deps)).rejects.toBeInstanceOf(UserError);
    expect(f.demo.calls.filter((c) => c !== 'keyTaken')).toEqual([]);
  });

  it('resumes after a failed step without creating a request or a comment twice', async () => {
    let failures = 0;
    for (const method of ['raise', 'comment', 'resolve', 'mark'] as const) {
      f.demo.failNext = method;
      for (let i = 0; i < 40; i += 1) {
        try {
          if ((await demoStep(ADMIN, f.deps)).phase === 'ready') break;
        } catch {
          failures += 1;
          break;
        }
      }
    }
    await setUp();
    expect(failures).toBe(4);
    const fern = [...f.requests.entries()].filter(([k]) => k.startsWith('FERN-'));
    expect(fern).toHaveLength(40);
    const posted = fern.reduce((n, [, raw]) => n + raw.comments.length, 0);
    expect(posted).toBe(DEMO_REQUESTS.reduce((n, r) => n + r.comments.length, 0));
  });

  it('reports progress while it loads', async () => {
    expect(await demoStatus(f.deps)).toMatchObject({ phase: 'none', loaded: 0, total: 40 });
    await demoStep(ADMIN, f.deps);
    await demoStep(ADMIN, f.deps);
    const after = await demoStep(ADMIN, f.deps);
    expect(after).toMatchObject({ phase: 'loading', loaded: 3 });
  });
});

describe('Remove demo data', () => {
  beforeEach(async () => {
    await setUp();
    await drainQueue();
    addRequest(f, { comments: [comment('101', NOTE)] });
    await onComment({ issueKey: 'HR-1', commentId: '101' }, f.deps);
  });

  it('needs the project key typed as the second confirmation', async () => {
    await expect(removeDemo('yes', f.deps)).rejects.toThrow('Type FERN to confirm.');
    expect(f.demo.calls).not.toContain('deleteProject');
  });

  it('moves its own project to the trash and deletes only its findings', async () => {
    const result = await removeDemo('FERN', f.deps);
    expect(result).toMatchObject({ phase: 'none', customersKept: 8 });
    expect(f.demo.projects.has('FERN')).toBe(false);
    expect(f.demo.organizations.size).toBe(0);
    expect([...f.findings.rows.values()].filter((r) => r.projectKey === 'FERN')).toEqual([]);
    expect(f.findings.rows.get(unseenId('101'))?.status).toBe('open');
  });

  it('can set the demo up again, reusing the customer accounts it kept', async () => {
    await removeDemo('FERN', f.deps);
    f.demo.calls = [];
    await setUp();
    expect(f.demo.calls).not.toContain('customer');
  });

  it('never deletes an organization that existed before the demo', async () => {
    // Review M2: creating an organization whose name exists answers with the existing one, and
    // organization delete has no trash.
    await removeDemo('FERN', f.deps);
    f.demo.organizations.set('Harbor & Pine', '900');
    await setUp();
    await removeDemo('FERN', f.deps);
    expect([...f.demo.organizations.entries()]).toEqual([['Harbor & Pine', '900']]);
  });

  it('removes every organization of a demo saved before Earshot recorded which it created', async () => {
    const saved = (await f.deps.settings.demo()) as unknown as Record<string, unknown>;
    delete saved.createdOrganizations;
    await f.deps.settings.saveDemo(saved as never);
    await removeDemo('FERN', f.deps);
    expect(f.demo.organizations.size).toBe(0);
  });

  it('says so when there is no demo to remove', async () => {
    await removeDemo('FERN', f.deps);
    await expect(removeDemo('FERN', f.deps)).rejects.toThrow('There is no Earshot demo to remove.');
  });
});
