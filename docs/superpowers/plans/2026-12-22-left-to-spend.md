# Left to Spend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show what Ali can still spend this month on Today, and warn when an expense goes past it.

**Architecture:** The Plan page's list of items moves to a pure function, `planItems`. `leftToSpend`
subtracts its first month from the personal balance. A hook feeds the card and the entry dialog.

**Tech Stack:** React, TypeScript, TanStack Query, Vitest. No new dependencies, no backend change.

**Spec:** `docs/superpowers/specs/2026-12-22-left-to-spend-design.md`

## Global Constraints

- Whole cents, no floats kept. Personal only. No inline styles (CSP).
- webos deploys `main` on push.

## Review Focus

1. Below zero: no "a day" amount, and it says how much is missing (Task 1).
2. The last day of the month: the whole amount is for today (Task 1).
3. Editing an expense: its old amount isn't counted twice (Task 1).
4. Already below zero, and an edit that lowers an expense: no warning (Task 1).
5. A loan paid ahead, or settled: not subtracted (Task 1).

### Task 1: The calculation

**Files:** Modify `frontend/src/lib/plan.ts`, `frontend/src/pages/PlanPage.tsx`. Create
`frontend/src/lib/spend.ts`, `frontend/src/lib/spend.test.ts`.

**Produces:**
- `planItems(data: { bills: Bill[]; loans: Loan[]; savings: Saving[] }, area: MoneyArea, count: number, now?: string): PlanItem[][]`
- `leftToSpend(balance: number, data, now?: string): LeftToSpend`, which is
  `{ left, balance, planned, days, perDay, undated }`
- `leftAfter(left: number, amount: number, entry?: Transaction): number | null`: what is left after
  the expense, or null when there is nothing to warn about

- [x] Write `spend.test.ts` for the sum, late items, business excluded, undated loans and the
  Review Focus lines. Run `npm test`: it fails.
- [x] Move the list, write `spend.ts`, use `planItems` in `PlanPage`. `npm test` passes.

### Task 2: On screen

**Files:** Create `frontend/src/components/LeftToSpend.tsx`. Modify `TodayPage.tsx`,
`EntryDialog.tsx`, `overview.css`, `CLAUDE.md`.

**Consumes:** `leftToSpend`, `leftAfter`.
**Produces:** `useLeftToSpend(): { data?: LeftToSpend; queries }` in `api/queries.ts`

- [x] Card on Today, warning under the amount in the dialog.
- [x] `npm test`, `npm run lint`, `npm run build` pass.
- [x] Try it in a throwaway copy of the app: the card's numbers match the Plan page, the warning
  shows and saving still works, on desktop and phone sizes.
