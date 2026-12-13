/**
 * The demo company of spec §13: Fernhill Analytics and its customers. Fictional names, every
 * address at example.com. Each request is created in this order, so in a new project request i
 * becomes FERN-i.
 */
export const DEMO_PROJECT = {
  key: 'FERN',
  name: 'Fernhill Support',
  template: 'com.atlassian.servicedesk:simplified-external-service-desk',
} as const;

/** How many keys Set up the demo tries: FERN, then FERN2 to FERN9. */
export const DEMO_KEY_TRIES = 9;

/**
 * The n-th demo project (1-based). A removed demo stays in the Jira trash for 60 days and keeps
 * its key, so a second setup uses FERN2, named Fernhill Support 2.
 */
export function demoProjectAt(n: number): { key: string; name: string } {
  return n === 1
    ? { key: DEMO_PROJECT.key, name: DEMO_PROJECT.name }
    : { key: `${DEMO_PROJECT.key}${n}`, name: `${DEMO_PROJECT.name} ${n}` };
}

export function demoProjectName(key: string): string {
  const n = key === DEMO_PROJECT.key ? 1 : Number(key.slice(DEMO_PROJECT.key.length));
  return Number.isInteger(n) && n >= 1 ? demoProjectAt(n).name : DEMO_PROJECT.name;
}

export const DEMO_ORGANIZATIONS = [
  'Kestrel Logistics',
  'Harbor & Pine',
  'Alder Health Partners',
] as const;
export type DemoOrganization = (typeof DEMO_ORGANIZATIONS)[number];

export interface DemoCustomer {
  email: string;
  name: string;
  organization: DemoOrganization;
}

export const DEMO_CUSTOMERS: readonly DemoCustomer[] = [
  {
    email: 'dana.whitfield@example.com',
    name: 'Dana Whitfield',
    organization: 'Kestrel Logistics',
  },
  { email: 'lee.okafor@example.com', name: 'Lee Okafor', organization: 'Kestrel Logistics' },
  { email: 'hugo.martins@example.com', name: 'Hugo Martins', organization: 'Kestrel Logistics' },
  { email: 'sam.patel@example.com', name: 'Sam Patel', organization: 'Harbor & Pine' },
  { email: 'grace.lindqvist@example.com', name: 'Grace Lindqvist', organization: 'Harbor & Pine' },
  { email: 'omar.haddad@example.com', name: 'Omar Haddad', organization: 'Harbor & Pine' },
  {
    email: 'nina.kowalski@example.com',
    name: 'Nina Kowalski',
    organization: 'Alder Health Partners',
  },
  {
    email: 'felix.brandt@example.com',
    name: 'Felix Brandt',
    organization: 'Alder Health Partners',
  },
];

/** `app-internal`: an internal note posted by the Earshot app itself, standing in for a bot. */
export type DemoCommentKind = 'public' | 'internal' | 'app-internal';

export interface DemoComment {
  kind: DemoCommentKind;
  text: string;
}

/** What the request shows in the demo; tests hold each role to what the engine decides. */
export type DemoRole = 'misdirected' | 'silent' | 'hard-negative' | 'ordinary';

export interface DemoRequest {
  seed: string;
  role: DemoRole;
  /** The customer's email; the request is raised on their behalf. */
  reporter: string;
  participants: string[];
  /** Shared with the reporter's organization. */
  share: boolean;
  summary: string;
  description: string;
  comments: DemoComment[];
  /** Resolved right after the last comment. */
  resolve: boolean;
  /** Days the request's events are moved back, because Jira cannot backdate them (spec §13). */
  shiftDays: number;
}

const DANA = 'dana.whitfield@example.com';
const LEE = 'lee.okafor@example.com';
const HUGO = 'hugo.martins@example.com';
const SAM = 'sam.patel@example.com';
const GRACE = 'grace.lindqvist@example.com';
const OMAR = 'omar.haddad@example.com';
const NINA = 'nina.kowalski@example.com';
const FELIX = 'felix.brandt@example.com';

const request = (
  r: Partial<DemoRequest> &
    Pick<DemoRequest, 'seed' | 'role' | 'reporter' | 'summary' | 'description'>,
): DemoRequest => ({
  participants: [],
  share: true,
  comments: [],
  resolve: false,
  shiftDays: 0,
  ...r,
});

const internal = (text: string): DemoComment => ({ kind: 'internal', text });
const reply = (text: string): DemoComment => ({ kind: 'public', text });

/** Five replies the customer never saw (one by a bot, one in Portuguese, one resolved at once). */
const MISDIRECTED: DemoRequest[] = [
  request({
    seed: 'd01',
    role: 'misdirected',
    reporter: DANA,
    participants: [LEE],
    summary: 'CSV export fails for the shipments report',
    description:
      'Every time I export the shipments report to CSV the download stops halfway. We need it for the weekly carrier review.',
    comments: [
      internal(
        'Hi Dana, the CSV export is fixed now. Please try the shipments report again and let us know if anything still looks off. Thanks for your patience!\nFYI team: the root cause was the 50 MB export limit.',
      ),
    ],
    shiftDays: 1,
  }),
  request({
    seed: 'd02',
    role: 'misdirected',
    reporter: SAM,
    summary: 'Invoices show the wrong currency',
    description: 'Since Monday our invoices show USD instead of EUR. Our finance team noticed it.',
    comments: [
      internal(
        "Hello Sam, I've switched your workspace currency back to EUR. You should now see the correct totals on every invoice. Please let us know if any invoice still shows USD. Kind regards",
      ),
    ],
    resolve: true,
  }),
  request({
    seed: 'd03',
    role: 'misdirected',
    reporter: NINA,
    summary: 'Dashboard does not load for new users',
    description: 'Two colleagues who joined this week only see a spinner on the main dashboard.',
    comments: [
      {
        kind: 'app-internal',
        text: 'Hi Nina, the access sync for new users has run again. Please ask your colleagues to sign in again and let us know if the dashboard still does not load. Thank you for your patience.',
      },
    ],
    shiftDays: 1,
  }),
  request({
    seed: 'd04',
    role: 'misdirected',
    reporter: HUGO,
    summary: 'Route sync stopped overnight',
    description: 'The route sync to our depot tablets stopped at 2 am and has not caught up.',
    comments: [
      internal(
        'Olá Hugo, já corrigimos a sincronização das rotas. Pode tentar novamente e nos avisar se o problema continuar? Obrigado pela paciência.',
      ),
    ],
    shiftDays: 1,
  }),
  request({
    seed: 'd05',
    role: 'misdirected',
    reporter: GRACE,
    summary: 'Duplicate alert emails',
    description: 'We get every stock alert twice since yesterday afternoon.',
    comments: [
      internal(
        'Hi there, thanks for your patience. The duplicate alerts came from a rule we have now removed, so you can now turn notifications back on. Please let us know if any duplicates come back.',
      ),
    ],
    shiftDays: 1,
  }),
];

/** Three requests the team worked on inside while the customer heard nothing for days. */
const SILENT: DemoRequest[] = [
  request({
    seed: 'd06',
    role: 'silent',
    reporter: FELIX,
    summary: 'How long do you keep our usage logs?',
    description: 'Our auditor asks how long usage logs are kept and whether we can shorten it.',
    comments: [
      internal(
        'Checked with the data team: retention is set per workspace. Legal must confirm first.',
      ),
      internal('Legal is reviewing the retention wording. Ping them again on Thursday.'),
    ],
    shiftDays: 8,
  }),
  request({
    seed: 'd07',
    role: 'silent',
    reporter: LEE,
    summary: 'Driver app crashes on login',
    description: 'Drivers on Android phones get thrown out of the app right after they log in.',
    comments: [
      internal('Reproduced on Android 15, crash in the token refresh. Logged as MOB-212.'),
      internal('MOB-212 fix is in code review, release planned with the next mobile build.'),
    ],
    shiftDays: 6,
  }),
  request({
    seed: 'd08',
    role: 'silent',
    reporter: OMAR,
    summary: 'SSO certificate renewal',
    description: 'Our SSO certificate expires at the end of the month. What do we need to do?',
    comments: [
      internal('Cert expires on the 30th. Asked infra to schedule the rotation.'),
      internal('Infra scheduled the rotation for next week, change window still to confirm.'),
      internal('Change window confirmed by infra, waiting for the rotation.'),
    ],
    shiftDays: 10,
  }),
];

/** Notes that sound like replies but are written to colleagues: Earshot must stay quiet. */
const HARD_NEGATIVE: [string, string, string, string, string][] = [
  // seed, reporter, summary, description, internal note
  [
    'd09',
    DANA,
    'Totals differ between report and invoice',
    'The monthly report and the invoice disagree by a few euros.',
    '@Priya can you check the billing logs for this one? The totals look off to me too.',
  ],
  [
    'd10',
    SAM,
    'Export limits on the legacy plan',
    'Is there a row limit on exports for our plan?',
    'FYI team: this account is on the legacy plan, so the new export limits do not apply. Escalate to L2 if it happens again.',
  ],
  [
    'd11',
    GRACE,
    'Password reset email never arrives',
    'I asked for a password reset three times and got nothing.',
    "Customer wrote: 'please try to fix this before Friday, you can call me anytime.' Quoting it here for context, no reply sent yet.",
  ],
  [
    'd12',
    NINA,
    'Wrong time zone on schedules',
    'All schedules show times one hour off since the clocks changed.',
    'Draft for review before I send it: we have fixed the time zone setting, please refresh. Thoughts, team?',
  ],
  [
    'd13',
    OMAR,
    'API rate limit errors',
    'Our integration gets 429 errors every morning around 8 am.',
    'PR #482 is merged and deploys tonight. I will update the customer tomorrow morning.',
  ],
  [
    'd14',
    HUGO,
    'Missing depot in the dropdown',
    'The new Porto depot does not appear in the depot list.',
    'Checked the logs, nothing unusual.',
  ],
  [
    'd15',
    FELIX,
    'Invoice address change',
    'Please change our invoice address to the new office.',
    'Can someone double check the address against FIN-88 before we answer?',
  ],
  [
    'd16',
    LEE,
    'Training session request',
    'Could you run a training session for our new dispatchers?',
    'Note to self: send the training deck once the docs team publishes the new version.',
  ],
  [
    'd17',
    DANA,
    'Carrier logo upload fails',
    'Uploading a PNG logo for a carrier gives an error.',
    'Thanks Priya, that fixed it on staging. Moving the fix to production tomorrow.',
  ],
  [
    'd18',
    SAM,
    'Two-factor codes rejected',
    'Some of our users say their two-factor codes are rejected.',
    'Team, the clock drift theory holds: three of the affected phones are minutes off. Escalate to L2 if more reports come in.',
  ],
];

const HARD_NEGATIVES: DemoRequest[] = HARD_NEGATIVE.map(
  ([seed, reporter, summary, description, note]) =>
    request({
      seed,
      role: 'hard-negative',
      reporter,
      summary,
      description,
      comments: [
        reply('Thanks for reporting this. We are looking into it and will update you here.'),
        internal(note),
      ],
    }),
);

/** Ordinary traffic: answered, some resolved, some waiting a few hours for a first reply. */
const ORDINARY_ROWS: [string, string, string, string, string | null, boolean][] = [
  // seed, reporter, summary, description, public reply (or none yet), resolved
  [
    'd19',
    DANA,
    'Add a user to our workspace',
    'Please add our new planner to the workspace.',
    'Done: the new planner can sign in now with the invitation we sent.',
    true,
  ],
  [
    'd20',
    LEE,
    'Change the report schedule',
    'Can the weekly report arrive on Mondays instead of Fridays?',
    'The weekly report is now scheduled for Mondays at 7 am.',
    true,
  ],
  [
    'd21',
    HUGO,
    'Question about data export formats',
    'Do you support Parquet exports?',
    'Not yet: CSV and XLSX are supported today. We have noted your interest in Parquet.',
    true,
  ],
  [
    'd22',
    SAM,
    'Rename a warehouse',
    'Please rename warehouse W3 to Rotterdam North.',
    'W3 is now called Rotterdam North everywhere in your workspace.',
    true,
  ],
  [
    'd23',
    GRACE,
    'Billing contact update',
    'Our new billing contact is our finance lead.',
    'We have updated the billing contact on your account.',
    true,
  ],
  [
    'd24',
    OMAR,
    'Single sign-on for contractors',
    'Can contractors use SSO without a full licence?',
    'Yes: contractors can use SSO with a guest licence. The setup guide is in the help centre under Access.',
    false,
  ],
  [
    'd25',
    NINA,
    'Slow dashboard on Mondays',
    'The dashboard is slow every Monday morning.',
    'We see the Monday peak and are adding capacity this week. We will confirm here when it is done.',
    false,
  ],
  [
    'd26',
    FELIX,
    'Download our contract',
    'Where can we download our signed contract?',
    'Your signed contract is under Settings, Billing, Documents.',
    true,
  ],
  [
    'd27',
    DANA,
    'Map tiles missing in Belgium',
    'Map tiles around Antwerp do not load.',
    'Our map provider had an outage in that region; tiles load again since this morning.',
    true,
  ],
  [
    'd28',
    LEE,
    'Bulk edit shipments',
    'Is there a way to edit many shipments at once?',
    'Yes: select the shipments in the list and use Bulk edit in the toolbar.',
    true,
  ],
  [
    'd29',
    HUGO,
    'Tablet stuck on old version',
    "One depot tablet still runs last month's version.",
    'Please restart the tablet while it is on Wi-Fi; it updates on start. Tell us here if it does not.',
    false,
  ],
  [
    'd30',
    SAM,
    'Audit log access',
    'Our auditor needs read access to the audit log.',
    'We have given your auditor read access to the audit log for 30 days.',
    true,
  ],
  [
    'd31',
    GRACE,
    'Invoice PDF is blank',
    'The invoice PDF for November opens blank.',
    'We regenerated the November invoice; the new PDF is attached to your billing page.',
    true,
  ],
  [
    'd32',
    OMAR,
    'Webhook retries',
    'How many times do you retry a failed webhook?',
    'We retry a failed webhook five times over one hour, then mark it failed in the log.',
    true,
  ],
  [
    'd33',
    NINA,
    'New user roles',
    'Can we create a read-only role?',
    'Yes: Settings, Roles, New role, then pick View only for every area.',
    true,
  ],
  ['d34', FELIX, 'Data residency', 'Is our data stored in the EU?', null, false],
  [
    'd35',
    DANA,
    'Holiday calendar for depots',
    'Can depots have their own holiday calendars?',
    null,
    false,
  ],
  [
    'd36',
    LEE,
    "Report shows yesterday's data",
    "This morning's report still shows yesterday's data.",
    "The overnight import ran late; today's report is now up to date.",
    true,
  ],
  [
    'd37',
    HUGO,
    'Change our plan',
    'We would like to move to the annual plan.',
    'We have moved you to the annual plan from your next billing date.',
    true,
  ],
  [
    'd38',
    SAM,
    'Remove a former employee',
    "Please remove our former logistics manager's account.",
    'The account is removed and their open tasks moved to you.',
    true,
  ],
  [
    'd39',
    GRACE,
    'Barcode scanner support',
    'Which barcode scanners work with the app?',
    'Any scanner that acts as a keyboard works; we test with the two models listed in the help centre.',
    false,
  ],
  ['d40', OMAR, 'Export to our ERP', 'Can shipments flow into our ERP automatically?', null, false],
];

const ORDINARY: DemoRequest[] = ORDINARY_ROWS.map(
  ([seed, reporter, summary, description, answer, resolve]) =>
    request({
      seed,
      role: 'ordinary',
      reporter,
      summary,
      description,
      comments: answer ? [reply(answer)] : [],
      resolve,
    }),
);

export const DEMO_REQUESTS: readonly DemoRequest[] = [
  ...MISDIRECTED,
  ...SILENT,
  ...HARD_NEGATIVES,
  ...ORDINARY,
];

export const customerOf = (email: string): DemoCustomer | undefined =>
  DEMO_CUSTOMERS.find((c) => c.email === email);
