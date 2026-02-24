# validApprovalModes

Apple Reminders now supports `AUTO`, `MANUAL`, and `BLOCK`.

`AUTO` is best-effort on iOS device execution:
- the server first sends a silent push for background execution
- if no device result arrives quickly, the server sends a visible push fallback
- if still unresolved, the request times out and the agent receives a terminal failure

This keeps the same 3-mode model while acknowledging iOS background delivery constraints.

## reminders.create dueDate behavior

- `dueDate` is optional.
- Omit `dueDate` to create reminders with no due date/time.
- If provided, `dueDate` accepts either:
  - full ISO datetime with timezone (example: `2026-02-24T18:30:00-05:00`)
  - date-only `YYYY-MM-DD` (example: `2026-02-24`)
