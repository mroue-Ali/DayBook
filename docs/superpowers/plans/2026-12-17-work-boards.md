# Work Boards Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace work tasks with Trello-like boards, one per freelance project or separate list.

**Architecture:** Two new tables, `work_lists` and `cards`, with their own router. A card belongs to exactly one project or list, so a freelance project is its own board. One migration turns work tasks into cards and removes `tasks.area`, which then has a single value.

**Tech Stack:** FastAPI, sync SQLAlchemy 2, Alembic, Postgres 17, React 19, TypeScript, TanStack Query, Vitest. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-17-work-boards-design.md`

## Global Constraints

- Work on a branch, `work-boards`. webos deploys `main` on push.
- **Before any change in `backend/app`:** `docker compose stop web`, then dump the local database to a file outside the repo. The local container applies migrations as soon as files change.
- Stages are `todo`, `doing`, `done`, shown as "To do", "Doing", "Done". The database column is `stage`, because `column` is a reserved SQL word.
- `done_on` is set exactly while a card is in Done. "Today" is `ctx.today()`, never UTC.
- The new router has `dependencies=[Depends(require_user)]`.
- Names, titles and notes are shown and typed with `dir="auto"`.
- The CSP blocks inline styles: use classes in `index.css`, with the existing colour variables.
- Not included: own columns, labels, checklists in a card, attachments, repeating cards, dragging by touch, the timer from a card.
- Backend checks (in `backend/`): `uv run pytest`, `uv run ruff check .`, `uv run ruff format --check .`, `uv run mypy`. Frontend checks (in `frontend/`): `npm test`, `npm run lint`, `npm run build`.

## Review Focus

1. Two open tabs: moving a card before one that has since moved or gone gives 409 and reloads; it never lands somewhere unexpected (Task 2).
2. A due card on an archived board: not on Today, and back there once the board returns (Task 3).
3. Moving a finished card to another board: it keeps the day it was finished (Task 2).
4. Opening the address of a board that was deleted or archived: the Work tab shows All, not an error or a blank page (Task 5).
5. A long or Arabic title in a narrow column: it wraps and doesn't widen the page (Task 5).

## Files

| File | Responsibility |
|---|---|
| `backend/app/models.py` | `WorkList`, `Card`, `Stage`; later `Task.area` and `TaskArea` go |
| `backend/app/schemas.py` | Bodies below |
| `backend/app/routers/work.py` (new) | Board and card rules, endpoints, `due_cards`, `cards_done` |
| `backend/app/migrations/versions/0007_work_boards.py` (new) | The two tables |
| `backend/app/migrations/versions/0008_work_tasks_to_cards.py` (new) | Converts the data, drops `tasks.area` |
| `frontend/src/lib/work.ts` (new) | Board keys and picking cards, no React |
| `frontend/src/components/Board.tsx` (new) | Columns, cards, drag and drop |
| `frontend/src/components/CardDialogs.tsx` (new) | Card and list dialogs |
| `frontend/src/components/WorkView.tsx` (new) | Board row, All, one board |
| `frontend/src/pages/TodosPage.tsx`, `TodayPage.tsx`, `components/Tasks.tsx` | Show them |

---

### Task 1: Lists, cards and boards

**Files:**
- Modify: `backend/app/models.py`, `backend/app/schemas.py`, `backend/app/main.py`
- Create: `backend/app/routers/work.py`, `backend/app/migrations/versions/0007_work_boards.py`
- Test: `backend/tests/test_work.py`

**Interfaces (produces):**

```python
class Stage(StrEnum): todo, doing, done

class WorkList(Base):  # "work_lists"
    id: int; name: str  # String(120)
    archived: bool      # default false
    created_at: datetime

class Card(Base):      # "cards"
    id: int
    project_id: int | None   # projects.id, ON DELETE CASCADE, indexed
    list_id: int | None      # work_lists.id, ON DELETE CASCADE, indexed
    title: str               # String(200)
    notes: str | None
    important: bool          # default false
    due_on: date | None
    stage: Stage
    position: int            # lower is higher up
    done_on: date | None
    created_at: datetime
    # CHECK "one_board": num_nonnulls(project_id, list_id) = 1
    # CHECK "done_has_day": (stage = 'done') = (done_on IS NOT NULL)

class BoardRef:    project_id: int | None = None; list_id: int | None = None  # 422 unless exactly one
class CardIn(BoardRef): title: Title; notes: Note | None = None; important: bool = False
                        due_on: Day | None = None; stage: Stage = Stage.todo
class CardPatch(Patch): title, notes, important, due_on   # notes and due_on nullable
class CardOut:     id, project_id, list_id, board: str, title, notes, important, due_on, stage, done_on
class ListIn:      name: Counterparty
class ListPatch(Patch): name, archived
class BoardOut:    project_id, list_id, name, archived: bool, total: int, older_done: int, cards: list[CardOut]
```

| Endpoint | Behaviour |
|---|---|
| `GET /api/work` | `list[BoardOut]`: projects, then lists, each by `created_at`, `id` |
| `GET /api/work/done?project_id=` or `?list_id=` | every Done card of that board |
| `POST /api/work/cards` | 201 `CardOut`, at the top of its stage |
| `PATCH`, `DELETE /api/work/cards/{id}` | `CardOut`; 204 |
| `POST /api/work/lists`, `PATCH`, `DELETE /api/work/lists/{id}` | 201, 200 `BoardOut`; 204 |

`GET /api/work` includes archived boards, so lists can be brought back and delete questions can give a count; their `cards` is empty. `total` counts all cards. `cards` holds To do and Doing by `position`, and Done cards with `done_on >= today - 30 days` by `done_on` descending, then `position`. `older_done` counts the remaining Done cards. A card can't be added to or changed on an archived board: 409 `That board is archived`.

- [ ] **Step 1: Write the failing tests** (clock starts on 2026-12-03; helpers `project(api, name)`, `work_list(api, name)`, `card(api, title, **extra)`, `titles(api, name, stage)`):
  - `test_projects_and_lists_are_boards`: a project and a list give two boards, project first, both with no cards.
  - `test_a_card_has_exactly_one_board`: neither or both ids give 422; an unknown id gives 404.
  - `test_new_cards_go_on_top`: add A, then B; To do is `["B", "A"]`. Adding C with `stage="doing"` leaves To do alone.
  - `test_a_card_added_as_done_has_its_day`: `done_on` is `TODAY`; for To do it is null.
  - `test_editing_a_card`: title, notes, important and due date change; `due_on: null` clears it; stage and board can't be set here.
  - `test_done_shows_the_last_30_days`: add a Done card, advance 30 days (log in again): still in `cards`. One more day: gone from `cards`, `older_done == 1`, and in `/work/done`.
  - `test_archiving_hides_the_cards`: an archived list has `archived: true`, `cards: []`, `total: 1`; adding or editing a card there gives 409; bringing it back shows the card. The same for an archived project, through `/projects`.
  - `test_deleting_a_board_deletes_its_cards`: for a list and for a project; the cards then give 404.
  - `test_signed_out`: 401.

- [ ] **Step 2: Run** `uv run pytest tests/test_work.py`. Expected: FAIL, 404 from `/api/work`.
- [ ] **Step 3: Implement** the models, migration `0007`, schemas and router, and include it in `main.py`.
- [ ] **Step 4: Run** all backend checks. Expected: pass, including `test_migrations.py`.
- [ ] **Step 5: Commit** `Add work boards and their cards`.

### Task 2: Moving cards

**Files:**
- Modify: `backend/app/schemas.py`, `backend/app/routers/work.py`
- Test: `backend/tests/test_work.py`

**Interfaces:**
- Consumes: Task 1.
- Produces: `POST /api/work/cards/{id}/move` with `MoveIn(BoardRef)`: `stage: Stage`, `before_id: int | None = None`. Returns `CardOut`.

Rules: `before_id` null means the end of the column. The target column's cards are locked and renumbered from 0 in one transaction. A `before_id` that isn't another card in the target column gives 409 `That column has changed`. Both boards must not be archived (409). Done ignores `before_id` and puts the card on top. Entering Done sets `done_on` to today, leaving it clears it, and moving from Done to Done on another board keeps it.

- [ ] **Step 1: Write the failing tests:**
  - `test_reordering_a_column`: To do `[C, B, A]`; move A before C gives `[A, C, B]`; move A with no `before_id` gives `[C, B, A]`.
  - `test_moving_to_another_column`: move B to Doing before D; both columns have the right order.
  - `test_moving_to_another_board`: project to list; `board`, `project_id` and `list_id` change, and the old board no longer has it.
  - `test_done_day_follows_the_card`: to Done sets `TODAY`; next day, Done on another board keeps it; back to Doing clears it.
  - `test_a_stale_drop_is_refused`: `before_id` in another column, deleted, or the card itself gives 409, and no order changes.
  - `test_cant_move_to_or_from_an_archived_board`: 409 both ways.

- [ ] **Step 2: Run** the file. Expected: the new tests FAIL with 404 or 405.
- [ ] **Step 3: Implement** the endpoint.
- [ ] **Step 4: Run** all backend checks. Expected: pass.
- [ ] **Step 5: Commit** `Move cards between columns and boards`.

### Task 3: Convert work tasks, and bring cards to Today

**Files:**
- Modify: `backend/app/models.py`, `backend/app/schemas.py`, `backend/app/routers/tasks.py`, `backend/app/routers/today.py`, `backend/app/routers/work.py`
- Create: `backend/app/migrations/versions/0008_work_tasks_to_cards.py`
- Test: `backend/tests/test_migrations.py`, `test_tasks.py`, `test_today.py`

**Interfaces (produces):**
- `TaskIn`, `TaskPatch`, `TaskOut` and `DoneOut` have no `area`; `GET /api/tasks` and `/api/tasks/done` have no `area` parameter.
- `TodayOut` gains `cards: list[CardOut]` (not done, `due_on <= today`, board not archived; by `due_on`, important first, then `id`) and `cards_done: list[CardOut]` (`done_on == today`, board not archived).

Conversion of `tasks` rows with `area = 'work'`:

| Row | Result |
|---|---|
| open, `repeat = 'none'` | To do card on "General", in the order the list showed them: `due_on` with nulls last, important first, `id` |
| finished | Done card on "General"; `done_on` is its latest `completed_on`, or else `completed_at` as a day in the app's timezone |
| repeats | stays a task |

Title, notes, important, `due_on` and `created_at` are copied. "General" is created only if a card needs it. The converted tasks are deleted, then `tasks.area` is dropped with its CHECK. `downgrade` adds `area` back with every task as `personal`; it doesn't convert cards back.

- [ ] **Step 1: Write the failing test** `test_work_tasks_become_cards`, upgrading a database from `0006` to head, with each row above, a personal task that must not change, and a repeating work task that keeps its completions. Add `test_no_general_list_without_work_tasks`. Make the old-database fixture take its starting revision, and end `test_religious_tasks_become_habits` at `0005`, since it checks `area`.
- [ ] **Step 2: Update the other tests:** remove `area` from `test_tasks.py`, where `test_areas_are_separate_lists` goes. In `test_today.py`, add a late card, one due today, one due tomorrow, one on an archived list and one finished today, and check `cards` and `cards_done`.
- [ ] **Step 3: Run** them. Expected: FAIL.
- [ ] **Step 4: Implement** the migration and the changes.
- [ ] **Step 5: Run** all backend checks. Expected: pass.
- [ ] **Step 6: Commit** `Turn work tasks into cards, and show due cards on Today`.

### Task 4: The landing page and Personal

**Files:**
- Create: `frontend/src/lib/work.ts`, `frontend/src/lib/work.test.ts`
- Modify: `frontend/src/api/types.ts`, `api/queries.ts`, `lib/labels.ts`, `components/Tasks.tsx`, `pages/TodayPage.tsx`, `pages/TodosPage.tsx`, `index.css`

**Interfaces (produces):**

```ts
type Stage = 'todo' | 'doing' | 'done'
type BoardRef = { project_id: number | null; list_id: number | null }
// Card, Board, CardInput match CardOut, BoardOut, CardIn
useWork(): Board[]; useOlderDone(ref: BoardRef, enabled: boolean): Card[]

// lib/work.ts
boardKey(ref: BoardRef): string                          // "p3" or "l2"
boardRef(key: string): BoardRef | null                   // null if it isn't one
inStage(board: Board, stage: Stage): Card[]
beforeId(cards: Card[], moving: number, target: number | null): number | null | undefined
// the before_id for dropping `moving` on card `target` (null = the end);
// undefined when the drop changes nothing
```

- [ ] **Step 1: Write the failing tests** in `work.test.ts`: both keys there and back; `boardRef('x')` and `boardRef('p')` are null; for cards 1, 2, 3: dropping 3 on 1 gives 1, dropping 1 on 2 gives undefined (it is already there), dropping 1 at the end gives null, dropping 3 at the end gives undefined, and dropping a card from another column on 2 gives 2.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL, the module doesn't exist.
- [ ] **Step 3:** Implement `lib/work.ts`, the types and the queries. Remove `TaskArea` and `TASK_AREAS`.
- [ ] **Step 4:** In `Tasks.tsx`, remove the area parts. `QuickAdd` on Today gets a select, "Personal" first, then each active board; a board posts to `/work/cards` with today's date.
- [ ] **Step 5:** In "Today's tasks", list cards with the tasks: board name in a chip, `dueLabel`, important. The tick moves the card to Done. A card finished today appears under "Completed today", where Undo moves it to the top of To do. The heading's count covers both.
- [ ] **Step 6:** `TodosPage` has the tabs Work, Personal, Religious. `/todos` and unknown areas redirect to `/todos/work`. Until Task 5, Work shows an `Empty`.
- [ ] **Step 7: Run** all frontend checks. Expected: pass.
- [ ] **Step 8: Commit** `Show cards on the landing page, and split Tasks into three tabs`.

### Task 5: The boards

**Files:**
- Create: `frontend/src/components/Board.tsx`, `CardDialogs.tsx`, `WorkView.tsx`
- Modify: `frontend/src/App.tsx`, `pages/TodosPage.tsx`, `components/ProjectDialogs.tsx`, `index.css`, `CLAUDE.md`, `README.md`

**Interfaces:**
- Consumes: Task 4.
- Produces: `<WorkView board={string | undefined} />`, with the route `/todos/:area/:board?`.

- [ ] **Step 1:** `WorkView`: a wrapping row of links (All, projects, lists) and "Add list". An unknown or archived key shows All. All shows each active board that has open cards, with its name linking to it, and its To do and Doing columns. With no open cards anywhere it says "Nothing open. Choose a board to add a card." Archived lists are in a closed `<details>` at the bottom, each with "Bring back".
- [ ] **Step 2:** `Board`: three columns with a name, a count and "Add card" (a one-line form like `QuickAdd`). A card shows its title, the important chip, `dueLabel` unless it is done, and a mark if it has notes. "Show older" appears in Done when `older_done > 0`. Below 700px, a `Segmented` switch with counts shows one column at a time; hide the others with CSS.
- [ ] **Step 3:** Drag and drop with the browser's own events. Dropping on a card puts it before that card; dropping on empty column space puts it at the end. Highlight the target with a class. Use `beforeId`, and send nothing when it is undefined. In All, cards can be dragged only within their own board.
- [ ] **Step 4:** `CardDialog`: title, date, important, notes, Save, Delete, and "Move to" with a board select and a stage select. Saving sends the PATCH, then the move only if the board or stage changed, placing the card on top (`before_id` is the first card there, or null). `ListDialog`: name, Archive, and Delete, which asks `Delete “<name>” and its <n> cards?`.
- [ ] **Step 5:** `ProjectDialog`'s delete question also says how many cards go, when there are any.
- [ ] **Step 6:** Update the docs. `CLAUDE.md`: work is cards in `routers/work.py`, not tasks; a card has exactly one board; `done_on` is set only in Done; `Task` is personal only. `README.md`: the Tasks, Work and Religious lines.
- [ ] **Step 7: Run** all checks, backend and frontend. Expected: pass.
- [ ] **Step 8: Try it** in a throwaway copy with its own database, never the local one, at desktop width and 375px, in light and dark: add cards to a project and a list, one with a long Arabic title; drag within and between columns; move between boards from the dialog; finish and undo one on the landing page; archive and bring back a list; open the address of a deleted board.
- [ ] **Step 9: Commit** `Add the work boards`.
