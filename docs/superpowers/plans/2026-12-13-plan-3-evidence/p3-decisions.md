# P3. Platform answers for the demo and the actions

| # | Question | Answer | Proof | Effect |
|---|---|---|---|---|
| 1 | Template creates a service project; request types; Organizations field | Yes (201). Eight request types, the last "Emailed request". The Organizations field is `customfield_10002`, `schema.custom` `com.atlassian.servicedesk:sd-customer-organizations`, `schema.items` `sd-customerorganization`; no field's `schema.custom` ends in `:sd-customerorganization`. | p3-api.txt | Task 4: `organizationsFieldOf` matches `schema.items` `sd-customerorganization` or `schema.custom` ending `:sd-customer-organizations` (the name match alone depends on the site's language); test first. |
| 2 | Organization create, repeated create, share with desk (`organizationId`) | 201; the same name again answers 201 with the same ID; share 204. | p3-api.txt | none |
| 3 | Customer create, duplicate status, found by `user/search` | 201; duplicate 400 "An account already exists for this email"; `user/search` (by email or name) and `user/picker` find no customer account; the desk customer search finds it only in a desk it already belongs to. | p3-api.txt | Task 4: when the email already has an account and Earshot has no record of it (for example after an uninstall cleared KVS), create the customer with a tagged address (`dana.whitfield+2@example.com`, up to `+5`) instead of searching; test first. |
| 4 | Request on behalf: reporter is a customer; the Organizations field body that works | 201; `PUT issue {fields: {customfield_10002: [<id as number>]}}` 204. | p3-api.txt | none |
| 5 | Internal note through `servicedeskapi` (`public: false`) | 201, `public: false`. | p3-api.txt | none |
| 6 | `properties=earshot-demo` returns the property with the issue | Yes, with `shiftDays` and `before`. | p3-api.txt | none |
| 7 | Transition to done: needs a resolution field? | Two done transitions, "Resolve this issue" and "Cancel request", both with a resolution field. | p3-api.txt | Task 4: `resolve` prefers a done transition whose name does not contain "cancel"; test first. |
| 8 | JQL `Organizations = "name"` | Finds the request (with `"Request Type" is not EMPTY AND updated >= -7d`). | p3-api.txt | none |
| 9 | Organizations changelog format (P2 decision 8) | `field "Organizations"`, `to "[36]"`, `toString "Earshot Temp Org"`: digit IDs and names, as `jsm-map.ts` reads them. | p3-api.txt | none |
| 10 | Organization and project delete statuses | 204 and 204; the project then answers 404. | p3-api.txt | none |

Temporary customer left on the development site: p3-check@example.com.
