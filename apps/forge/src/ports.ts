import type { LlmAnswer, LlmRequest } from '@earshot/engine';
import type { DemoCommentKind } from './domain/demo-data';
import type { DemoMark } from './domain/demo-shift';
import type { DemoState } from './domain/demo-state';
import type { EarshotProperty, FindingRow, FindingStatus } from './domain/finding';
import type { RequestSnapshot } from './domain/jsm-map';
import type { GlobalSettings, Health, ProjectSettings } from './domain/settings';

/** Background work runs as the app; a person's request runs as that person. */
export type Identity = 'app' | 'user';

export interface Logger {
  info(message: string, data?: Record<string, unknown>): void;
  warn(message: string, data?: Record<string, unknown>): void;
}

export interface Clock {
  /** ISO 8601, UTC. */
  now(): string;
}

export interface FindingStore {
  get(id: string): Promise<FindingRow | null>;
  forIssue(issueKey: string): Promise<FindingRow[]>;
  /** Open silent-outside findings, and open unseen-reply findings created since `sinceIso`. */
  openInProject(projectKey: string, sinceIso: string): Promise<FindingRow[]>;
  /** Comment IDs of notes Earshot saw being changed to public. */
  madePublicComments(issueKey: string): Promise<Set<string>>;
  save(row: FindingRow): Promise<void>;
  /** Moves a row from one status to another only if it still has `from`; true when it moved. */
  claim(id: string, from: FindingStatus, to: FindingStatus, nowIso: string): Promise<boolean>;
  deleteOlderThan(iso: string): Promise<number>;
  /** Deletes every finding of a project (Remove demo data); returns how many. */
  deleteProject(projectKey: string): Promise<number>;
}

export interface CachePort {
  /** undefined: not cached; null: the model's reply was unusable. */
  get(hash: string): Promise<LlmAnswer | null | undefined>;
  set(hash: string, answer: LlmAnswer | null, now: string): Promise<void>;
  /** Deletes answers written before the cutoff; returns how many. */
  deleteOlderThan(iso: string): Promise<number>;
}

export interface UsagePort {
  count(day: string): Promise<number>;
  increment(day: string): Promise<void>;
}

export interface SettingsPort {
  project(projectKey: string): Promise<ProjectSettings>;
  saveProject(projectKey: string, settings: ProjectSettings): Promise<void>;
  global(): Promise<GlobalSettings>;
  saveGlobal(settings: GlobalSettings): Promise<void>;
  health(): Promise<Health>;
  saveHealth(health: Health): Promise<void>;
  demo(): Promise<DemoState | null>;
  /** null removes the record. */
  saveDemo(state: DemoState | null): Promise<void>;
  demoCustomers(): Promise<Record<string, string>>;
  saveDemoCustomers(customers: Record<string, string>): Promise<void>;
}

export interface LlmPort {
  complete(request: LlmRequest): Promise<string>;
}

export interface ConfirmJob {
  issueKey: string;
  commentId: string;
}

export interface QueuePort {
  pushConfirm(job: ConfirmJob): Promise<void>;
}

/** Realtime goes over a global channel: the event names the request by its ID and nothing else. */
export interface LiveEvent {
  issueId: string;
}

export interface RealtimePort {
  publish(event: LiveEvent): Promise<void>;
}

export interface RequestPort {
  /** null when the request does not exist, is not a service request, or the identity cannot see it. */
  load(issueKey: string, identity: Identity): Promise<RequestSnapshot | null>;
}

export interface PosterPort {
  /** Posts a public reply as the calling user; returns the new comment ID. */
  postPublic(issueKey: string, text: string): Promise<string>;
}

export interface VisibleIssue {
  key: string;
  summary: string;
  done: boolean;
}

export interface SearchPort {
  /** The requests among `keys` that the calling user can see. */
  visible(keys: string[]): Promise<Map<string, VisibleIssue>>;
  /** Keys of open service requests, most recently updated first (as the app). */
  openRequests(limit: number): Promise<string[]>;
  /** Keys a JQL search finds for the calling user, in its order, at most `limit`. */
  recent(jql: string, limit: number): Promise<string[]>;
}

export interface PropertyPort {
  set(issueKey: string, value: EarshotProperty): Promise<void>;
}

export interface ServiceProject {
  key: string;
  name: string;
}

export interface ProjectsPort {
  /** Service projects the calling user can see. */
  serviceProjects(): Promise<ServiceProject[]>;
  /** Whether the calling user is a Jira admin. */
  isAdmin(): Promise<boolean>;
}

/** The demo project's service desk, as the demo setup needs it. */
export interface DemoDesk {
  serviceDeskId: string;
  requestTypeId: string;
  /** Field ID of the request's Organizations field, or null when the project has none. */
  organizationsField: string | null;
}

export interface NewDemoRequest {
  serviceDeskId: string;
  requestTypeId: string;
  summary: string;
  description: string;
  /** Account ID of the customer the request is raised for. */
  onBehalfOf: string;
  participants: string[];
}

/** Jira and JSM writes for Set up the demo and Remove demo data: administration as the app, request writes as the admin. */
export interface DemoPort {
  /** Whether a project uses this key: live, or in the trash, where it keeps the key. */
  keyTaken(key: string): Promise<boolean>;
  createProject(input: {
    key: string;
    name: string;
    template: string;
    leadAccountId: string;
  }): Promise<void>;
  desk(projectKey: string): Promise<DemoDesk>;
  /** The organization with this name: an existing one (created false), or a new one. */
  organization(name: string): Promise<{ id: string; created: boolean }>;
  shareOrganization(serviceDeskId: string, organizationId: string): Promise<void>;
  /** Creates a portal customer, or finds the account that already has this email. */
  customer(email: string, displayName: string): Promise<string>;
  addCustomers(serviceDeskId: string, accountIds: string[]): Promise<void>;
  addToOrganization(organizationId: string, accountIds: string[]): Promise<void>;
  raise(input: NewDemoRequest): Promise<{ issueKey: string; issueId: string }>;
  share(issueKey: string, organizationsField: string, organizationId: string): Promise<void>;
  mark(issueKey: string, mark: DemoMark): Promise<void>;
  comment(issueKey: string, text: string, kind: DemoCommentKind): Promise<void>;
  resolve(issueKey: string): Promise<void>;
  /** To the trash, so a Jira admin can restore it for 60 days. A missing project is not an error. */
  deleteProject(key: string): Promise<void>;
  /** A missing organization is not an error. */
  deleteOrganization(id: string): Promise<void>;
}

export interface Deps {
  log: Logger;
  clock: Clock;
  findings: FindingStore;
  cache: CachePort;
  usage: UsagePort;
  settings: SettingsPort;
  llm: LlmPort;
  queue: QueuePort;
  realtime: RealtimePort;
  requests: RequestPort;
  poster: PosterPort;
  search: SearchPort;
  property: PropertyPort;
  projects: ProjectsPort;
  demo: DemoPort;
}
