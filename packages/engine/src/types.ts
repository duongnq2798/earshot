/** Who wrote something: a person, an Automation for Jira rule, an AI agent, or another app. */
export type AuthorKind = 'human' | 'automation' | 'agent' | 'app';

/** Which side of the request someone is on. */
export type Side = 'customer' | 'support';

export interface Person {
  accountId: string;
  displayName: string;
}

export interface Actor extends Person {
  kind: AuthorKind;
  side: Side;
}

export interface Organization {
  id: string;
  name: string;
}

/** The customers on a request: reporter, request participants, organizations it is shared with. */
export interface RequestPeople {
  reporter: Person;
  participants: Person[];
  organizations: Organization[];
}

/** One plain-language reason behind a score; points may be 0 for information only. */
export interface Reason {
  code: string;
  points: number;
  text: string;
}
