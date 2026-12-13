# S1. JSM Cloud customer notifications, from Atlassian's documentation

Read on 13 Dec 2026 from two Atlassian support articles: "Customer notifications won't trigger in Jira Service Management Cloud" (updated 25 Jun 2026) and "Fix JSM Cloud customer notification issues" (updated 4 Dec 2026). The main page "What notifications do my customers and service desk team receive?" was not read (a first URL guess returned 404).

Events the articles list, and who they say is notified:

| Event | Recipients per the articles |
|---|---|
| Customer invited | The invited customer |
| Request created | The customer who raised it on the portal or by email (receipt confirmation) |
| Public comment added | All customers involved in the request |
| Public comment edited | All people involved in the request |
| Request resolved | Reporter and all customers involved; the reporter even with notifications turned off for the request |
| Request reopened | Everyone involved |
| Participant added | The added participants |
| Organization added | The organization's members; later updates only if they open the request on the portal and opt in |
| Approval required | Approvers |
| Customer-visible status changed | The customers involved |

Not stated anywhere read: an on/off default for each event (treated as on, except "Public comment edited", which Earshot reports as Unknown until the admin says), and an explicit rule that internal comments never notify customers (Earshot relies on internal notes being hidden from customers by definition).

Exclusions the articles do state: customers added as watchers or assignees get internal notifications instead; agents who are also customers get internal notifications first; requests without a valid request type, or customers without a valid email or on the email suppression list, get none.

Effect on the model: `JSM_DEFAULT_SETTINGS` has every event on and `publicCommentEdited: null`; organization members on later events are "members who opted in"; the limits footer stays.
