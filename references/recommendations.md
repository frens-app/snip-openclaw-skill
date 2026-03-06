# Onboarding Recommendations

Use this guidance after login to suggest starter actions from enabled operations.

## Fixed examples

If these operation keys are enabled, prefer these exact suggestions:

| Operation key | Suggested action |
| --- | --- |
| `apple-reminders:reminders.create` | Remind me to take a walk today. |
| `google-calendar:events.list` | What do I have on my calendar for the rest of the week? |
| `google-gmail:messages.list` | Summarize my last 5 emails. |

## Onboarding safety rules

1. Suggest only operations that are currently enabled for the token.
2. Suggest only READ-like or CREATE-like operations during onboarding.
3. Never suggest UPDATE, DELETE, COMPLETE, or TRASH actions during onboarding.
4. Return at most 3 total suggestions.
5. Prioritize integration diversity first (do not give all 3 from one integration unless necessary).

## READ/CREATE classification heuristics

Use operation key suffixes/slugs to classify onboarding-safe candidates.

- READ-like: `list`, `get`, `search`, `read`.
- CREATE-like: `create`, `insert`, `send`.
- Exclude mutating slugs: `update`, `delete`, `trash`, `complete`.

## How to generate reasonable suggestions

When fixed examples are unavailable, generate short natural-language suggestions from enabled READ/CREATE candidates.

- READ-like pattern: "Show", "List", "Summarize", "What do I have..."
- CREATE-like pattern: "Create", "Add", "Remind me to..."

Examples:

- `apple-reminders:reminders.list` -> "What reminders do I have due this week?"
- `google-calendar:events.get` -> "Show details for my next calendar event."
- `google-calendar:events.insert` -> "Add a 30 minute walk to my calendar today."
- `google-gmail:messages.get` -> "Show my latest email."
