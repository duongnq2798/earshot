import { z } from 'zod';

/** Progress of one demo request, so a step pressed again never creates anything twice. */
export interface DemoRequestState {
  issueKey: string;
  issueId: string;
  shared: boolean;
  /** Comments posted so far, in the order the dataset lists them. */
  comments: number;
  resolved: boolean;
  done: boolean;
}

/** What Set up the demo has created on this site (KVS). */
export interface DemoState {
  projectKey: string;
  /**
   * False between reserving the key and Jira confirming the project: a create whose reply was
   * lost is adopted on the next press, never made twice. States saved before this read as true.
   */
  projectCreated: boolean;
  desk: { serviceDeskId: string; requestTypeId: string; organizationsField: string | null } | null;
  /** Organization name to ID. */
  organizations: Record<string, string>;
  /**
   * IDs of the organizations Earshot created, the only ones Remove demo data deletes. Absent in
   * states saved before it was recorded: those remove every organization, as they did then.
   */
  createdOrganizations?: string[];
  /** Customers added to the desk and their organizations. */
  people: boolean;
  /** Dataset seed to request. */
  requests: Record<string, DemoRequestState>;
  startedAt: string;
  finishedAt: string | null;
}

const DemoStateSchema = z.object({
  projectKey: z.string(),
  projectCreated: z.boolean().optional().default(true),
  desk: z
    .object({
      serviceDeskId: z.string(),
      requestTypeId: z.string(),
      organizationsField: z.string().nullable(),
    })
    .nullable(),
  organizations: z.record(z.string(), z.string()),
  createdOrganizations: z.array(z.string()).optional(),
  people: z.boolean(),
  requests: z.record(
    z.string(),
    z.object({
      issueKey: z.string(),
      issueId: z.string(),
      shared: z.boolean(),
      comments: z.number().int().min(0),
      resolved: z.boolean(),
      done: z.boolean(),
    }),
  ),
  startedAt: z.string(),
  finishedAt: z.string().nullable(),
});

/** A stored value that does not parse reads as no demo, so Set up the demo can start again. */
export function readDemoState(value: unknown): DemoState | null {
  const parsed = DemoStateSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Demo customer email to account ID: kept after Remove demo data, because accounts stay. */
export function readDemoCustomers(value: unknown): Record<string, string> {
  const parsed = z.record(z.string(), z.string()).safeParse(value);
  return parsed.success ? parsed.data : {};
}
