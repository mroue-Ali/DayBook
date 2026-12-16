# Religious Checklist Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace religious tasks with habits that are ticked per day, shown for today and tomorrow and in a read-only calendar.

**Architecture:** Two new tables, `habits` and `habit_ticks`, with their own router. What a day holds is computed from each habit's weekdays and dates. Changing a habit that has history ends the old row and starts a new one, so the past never changes. Religious then leaves `TaskArea`, and one migration converts the existing rows.

**Tech Stack:** FastAPI, sync SQLAlchemy 2, Alembic, Postgres 17, React 19, TypeScript, TanStack Query, Vitest. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-17-religious-checklist-design.md`

## Global Constraints

- Work on a branch, `religious-checklist`. webos deploys `main` on push.
- Only today (`ctx.today()`, the `TIMEZONE` setting) can be ticked or unticked; the backend enforces it.
- Missed days are grey, never red. The words "late" and "overdue" never appear for a habit.
- Weeks start on Monday. Weekdays are numbers, Monday = 0 to Sunday = 6 (Python's `date.weekday()`).
- Days are `YYYY-MM-DD` strings in the API and the frontend.
- The new router has `dependencies=[Depends(require_user)]`.
- Titles and notes are shown and typed with `dir="auto"`.
- The CSP blocks inline styles: use classes in `index.css`, with the existing colour variables.
- Not included: prayer times, Hijri dates, reminders, streaks, monthly or yearly habits, making up a missed day.
- Backend checks (in `backend/`): `uv run pytest`, `uv run ruff check .`, `uv run ruff format --check .`, `uv run mypy`. Frontend checks (in `frontend/`): `npm test`, `npm run lint`, `npm run build`.

## Review Focus

1. A page left open past midnight: ticking yesterday's row is refused and the lists reload (Tasks 2 and 4).
2. A double tap on a tick: it counts once and gives no error (Task 2).
3. Saving the dialog without changing anything: no new version is made (Task 2).
4. Two changes on the same day: one new version, not two (Task 2).
5. Finishing a weekly task on a different weekday just before the switch: no tick lands on a day the habit doesn't happen (Task 3).

## Files

| File | Responsibility |
|---|---|
| `backend/app/models.py` | `Habit`, `HabitTick`; `TaskArea` loses `religious` |
| `backend/app/schemas.py` | `HabitIn`, `HabitOut`, `DayHabitOut`, `HabitDayOut`, `HabitMonthOut` |
| `backend/app/routers/habits.py` (new) | Habit rules and endpoints |
| `backend/app/migrations/versions/0004_habits.py` (new) | The two tables |
| `backend/app/migrations/versions/0005_religious_tasks_to_habits.py` (new) | Converts the data |
| `backend/app/migrate.py` | Passes the timezone to migrations |
| `frontend/src/lib/habits.ts` (new) | Calendar cells and labels, no React |
| `frontend/src/lib/useNewDay.ts` (new) | Reloads data when the day changes |
| `frontend/src/components/Habits.tsx` (new) | Today/Tomorrow checklist, habit list, dialog |
| `frontend/src/components/HabitCalendar.tsx` (new) | Month grid and the chosen day |
| `frontend/src/pages/TodosPage.tsx`, `TodayPage.tsx` | Show them |

---

### Task 1: Habits, and what each day holds

**Files:**
- Modify: `backend/app/models.py`, `backend/app/schemas.py`, `backend/app/main.py`
- Create: `backend/app/routers/habits.py`, `backend/app/migrations/versions/0004_habits.py`
- Test: `backend/tests/test_habits.py`

**Interfaces (produces):**

```python
class Habit(Base):      # "habits"
    id: int
    title: str                    # String(200)
    notes: str | None             # Text
    weekdays: list[int] | None    # ARRAY(SmallInteger), sorted; None = one date, starts_on
    starts_on: date
    ends_on: date | None          # last day included; always None for one date
    created_at: datetime          # a new version copies it, so the list order holds
    # CHECK "weekdays_not_empty": weekdays IS NULL OR cardinality(weekdays) > 0

class HabitTick(Base):  # "habit_ticks", primary key (habit_id, day), habit_id ON DELETE CASCADE
    habit_id: int
    day: date

class HabitIn:       title: Title; notes: Note | None = None; weekdays: list[int] | None; starts_on: Day
class HabitOut:      id, title, notes, weekdays, starts_on, has_past: bool
class DayHabitOut:   id, title, notes, done: bool
class HabitDayOut:   day: date; habits: list[DayHabitOut]
class HabitMonthOut: today: date; days: list[HabitDayOut]

# routers/habits.py
def happens_on(habit: Habit, day: date) -> bool
def habit_days(db: Session, first: date, until: date) -> list[HabitDayOut]   # until is excluded
```

`HabitIn.weekdays` is required but may be null. It accepts 0 to 6, is sorted with duplicates removed, and an empty list is refused (422). Habits are ordered by `created_at`, then `id`.

| Endpoint | Returns |
|---|---|
| `GET /api/habits` | `list[HabitOut]`: repeating with no `ends_on`, and one-date with `starts_on >= today` |
| `POST /api/habits` | 201 `HabitOut`; 400 if `starts_on` is before today |
| `GET /api/habits/today` | `list[HabitDayOut]`, exactly today and tomorrow |
| `GET /api/habits/days?month=YYYY-MM` | `HabitMonthOut` with every day of the month, including empty ones |

- [ ] **Step 1: Write the failing tests.** The test clock starts on Thursday 2026-12-03. Helpers used by all habit tests:

```python
EVERY_DAY = [0, 1, 2, 3, 4, 5, 6]

def habit(api: Api, title: str = "1 page Quran", status: int = 201, **extra: Any) -> Any:
    body = {"title": title, "weekdays": EVERY_DAY, "starts_on": TODAY, **extra}
    return api.post("/habits", body, status=status)

def month(api: Api, name: str = "2026-12") -> dict[str, list[tuple[str, bool]]]:
    days = api.get(f"/habits/days?month={name}")["days"]
    return {d["day"]: [(h["title"], h["done"]) for h in d["habits"]] for d in days}
```

  - `test_today_and_tomorrow`: every-day "Quran", `[0]` "Du'aa", `[0, 3]` "Fasting". `/habits/today` gives 2026-12-03 `["Quran", "Fasting"]` and 2026-12-04 `["Quran"]`.
  - `test_the_month_shows_each_day`: with the same three, `month(api)` has 31 keys, `2026-12-02` is `[]`, and `2026-12-07` (Monday) has all three, not done.
  - `test_one_date_happens_once`: `weekdays=None, starts_on="2026-12-10"` appears only on that day of December.
  - `test_the_day_changes_at_midnight_in_beirut`: after `clock.advance(seconds=13 * 3600)`, the first day of `/habits/today` is `2026-12-04`.
  - `test_bad_habits_are_refused`: `weekdays=[]` and `weekdays=[7]` give 422; `starts_on="2026-12-02"` gives 400.
  - `test_signed_out`: `anon.get("/api/habits")` gives 401.

- [ ] **Step 2: Run** `uv run pytest tests/test_habits.py`. Expected: FAIL, 404 from `/api/habits`.
- [ ] **Step 3: Implement** the models, migration `0004` (tables only), schemas, router, and its `include_router` entry in `main.py`. `habit_days` loads the overlapping habits and their ticks in two queries, then builds the days in Python.
- [ ] **Step 4: Run** all backend checks. Expected: pass, including `test_migrations.py`.
- [ ] **Step 5: Commit** `Add habits and what each day holds`.

### Task 2: Ticking, changing and stopping

**Files:**
- Modify: `backend/app/routers/habits.py`
- Test: `backend/tests/test_habits.py`

**Interfaces:**
- Consumes: Task 1.
- Produces:

| Endpoint | Behaviour |
|---|---|
| `PUT /api/habits/{id}/ticks/{day}` | 204, also when already ticked |
| `DELETE /api/habits/{id}/ticks/{day}` | 204, also when not ticked |
| `PUT /api/habits/{id}` with `HabitIn` | `HabitOut` of the current version |
| `DELETE /api/habits/{id}` | 204: deletes it, or stops it if it has a past |

Rules, with the habit row locked (`with_for_update`):

- Both tick calls give 409 `Only today can be changed` unless `day == ctx.today()`, and 409 `That habit isn't on this day` unless `happens_on`.
- `kept` = today if today is ticked, else yesterday. `has_past` = `starts_on <= kept`.
- A habit not listed by `GET /api/habits` can't be changed or stopped: 409 `That habit has ended`.
- A one-date habit with `has_past` (ticked today): 409 `Untick it first`.
- Without a past: PUT updates the row, with 400 if the new `starts_on` is before today; DELETE removes it.
- With a past: DELETE sets `ends_on = kept`. PUT returns the row untouched if title, notes and weekdays are all the same. Otherwise it sets `ends_on = kept` and adds a row starting on `max(body.starts_on, kept + 1 day)` with the old `created_at`. If the new version is one date and `body.starts_on <= kept`, it gives 400 instead of moving it.

- [ ] **Step 1: Write the failing tests.**
  - `test_tick_and_untick_today`: tick twice, both 204, today is done; untick, today isn't.
  - `test_only_today_can_be_ticked`: 409 for `2026-12-02` and `2026-12-04`. After `clock.advance(days=1)`, both PUT and DELETE for `2026-12-03` give 409, and that day still shows what it had.
  - `test_a_habit_not_on_today_cant_be_ticked`: a Monday habit, tick `TODAY`, 409.
  - `test_a_change_keeps_the_past`: "1 page" from today, advance 2 days, change to "2 pages". `month` shows "1 page" on the 3rd and 4th, "2 pages" on the 5th and 6th.
  - `test_a_change_after_ticking_starts_tomorrow`: tick today, change the title. Today keeps the old title and its tick; tomorrow has the new title.
  - `test_two_changes_on_one_day_make_one_version`: advance 1 day, change twice using the id each PUT returns. `GET /habits` has one row, and the 4th shows only the last title.
  - `test_saving_without_changes_does_nothing`: advance 1 day, PUT the same values; the returned id is unchanged.
  - `test_a_change_keeps_the_order`: habits A and B, advance 1 day, change A; today lists A's new version before B.
  - `test_stopping_keeps_the_past`: advance 1 day, DELETE. The 3rd still has it, the 4th doesn't, `GET /habits` is empty, and a second DELETE gives 409.
  - `test_deleting_a_new_habit_removes_it`: DELETE on the first day; `month` is empty everywhere.
  - `test_a_ticked_one_date_habit`: one date today, ticked; PUT and DELETE give 409; after unticking, DELETE gives 204.

- [ ] **Step 2: Run** `uv run pytest tests/test_habits.py`. Expected: the new tests FAIL with 404 or 405.
- [ ] **Step 3: Implement** the four endpoints. Insert ticks with Postgres `on_conflict_do_nothing`.
- [ ] **Step 4: Run** all backend checks. Expected: pass.
- [ ] **Step 5: Commit** `Tick habits today, and change them without touching the past`.

### Task 3: Convert the religious tasks

**Files:**
- Modify: `backend/app/migrate.py`, `backend/app/main.py`, `backend/app/models.py` (`TaskArea`)
- Create: `backend/app/migrations/versions/0005_religious_tasks_to_habits.py`
- Test: `backend/tests/test_migrations.py`; update `test_tasks.py` and `test_today.py`

**Interfaces (produces):** `migrate.upgrade(database_url: str, timezone: str, revision: str = "head") -> None`. It stores `timezone` as an Alembic main option. The migration reads it from `context.config`, falling back to `Settings().timezone` for the command line, as `env.py` does for the URL.

Conversion of rows with `area = 'religious'`, where `today` is the real date in that timezone:

| Row | Result |
|---|---|
| open, `daily` or `weekly` | habit with all 7 weekdays, or `[anchor_on.weekday()]` |
| open, `none`, with `due_on` | one-date habit on `max(due_on, today)` |
| open `monthly` or `yearly`, open without a date, or finished | same task with `area = 'personal'` |

A repeating habit starts today and gets a tick for today if a completion has `completed_on = today` **and** today is one of its weekdays. Otherwise it starts on `max(due_on, today)` with no tick. `title`, `notes` and `created_at` are copied; "important" is dropped, since habits don't have it. The converted tasks are then deleted, and the `area` CHECK on `tasks` is replaced by one allowing only `work` and `personal`. `downgrade` only restores the old CHECK; it doesn't convert back.

- [ ] **Step 1: Write the failing test** `test_religious_tasks_become_habits`. Create a second database in the test container, `upgrade(url, "Asia/Beirut", "0004")`, insert the rows with SQL, upgrade to head, then check. Cover every table row above, plus: daily, late by 3 days (starts today, no tick); daily, finished today (ticked); weekly, next date in 4 days (starts then); weekly whose weekday isn't today, finished today (no tick); a one-date task 2 days late (on today); notes kept; work and personal tasks unchanged.
- [ ] **Step 2: Run** `uv run pytest tests/test_migrations.py`. Expected: FAIL, `upgrade()` takes fewer arguments.
- [ ] **Step 3: Implement** it. Check the CHECK constraint's real name in the database (expected `ck_tasks_area`) before writing the drop.
- [ ] **Step 4: Update the older tests:** use `personal` where `religious` was only an example, and assert that creating a `religious` task gives 422.
- [ ] **Step 5: Run** all backend checks. Expected: pass.
- [ ] **Step 6: Commit** `Turn religious tasks into habits`.

### Task 4: Today and Tomorrow on the landing page

**Files:**
- Create: `frontend/src/lib/useNewDay.ts`, `frontend/src/components/Habits.tsx`
- Modify: `frontend/src/api/types.ts`, `frontend/src/api/queries.ts`, `frontend/src/lib/labels.ts`, `frontend/src/pages/TodayPage.tsx`, `frontend/src/App.tsx`, `frontend/src/index.css`

**Interfaces:**
- Consumes: the Task 1 and 2 endpoints.
- Produces: types `Habit`, `HabitInput`, `DayHabit`, `HabitDay`, `HabitMonth` matching the schemas; queries `useHabits()`, `useHabitDays()` (today and tomorrow), `useHabitMonth(month: string)`; `<HabitChecklist />` with no props; `useNewDay(): void`.

- [ ] **Step 1:** Add the types and queries. Remove `religious` from `TaskArea`, `TASK_AREAS` and the `.chip.religious` CSS.
- [ ] **Step 2:** Write `HabitChecklist`. Headings "Today" and "Tomorrow", using the `day` values the server returned. Today's rows toggle with the existing `.tick` button, with `aria-pressed` and an `aria-label` of `Done: <title>`. Tomorrow's rows have no button. Empty lists say "Nothing today." and "Nothing tomorrow." A failed tick shows `ErrorText`; `useSave` already reloads everything after it.
- [ ] **Step 3:** Write `useNewDay`: every 30 seconds and on `visibilitychange`, if `today()` differs from the last value, invalidate all queries. Call it once in the signed-in part of `App.tsx`.
- [ ] **Step 4:** In `TodayPage`, add a card titled "Religious" above "Today's tasks", with a link "Calendar" to `/todos/religious`.
- [ ] **Step 5: Run** all frontend checks. Expected: pass.
- [ ] **Step 6: Commit** `Show today's and tomorrow's habits on the landing page`.

### Task 5: The Religious tab, with the calendar

**Files:**
- Create: `frontend/src/lib/habits.ts`, `frontend/src/lib/habits.test.ts`, `frontend/src/components/HabitCalendar.tsx`
- Modify: `frontend/src/components/Habits.tsx`, `frontend/src/pages/TodosPage.tsx`, `frontend/src/index.css`, `CLAUDE.md`, `README.md`

**Interfaces:**
- Consumes: the Task 4 types, queries and `HabitChecklist`.
- Produces:

```ts
monthCells(month: string): (string | null)[]   // Monday first, null before the 1st
whenLabel(habit: Pick<Habit, 'weekdays' | 'starts_on'>): string
dayCount(day: HabitDay, today: string): string // "" when empty, "2/3" up to today, "3" later
```

- [ ] **Step 1: Write the failing tests** in `habits.test.ts`:

```ts
expect(monthCells('2026-12').slice(0, 2)).toEqual([null, '2026-12-01'])   // a Tuesday
expect(monthCells('2026-12')).toHaveLength(32)
expect(monthCells('2027-02')[0]).toBe('2027-02-01')                       // a Monday
expect(whenLabel({ weekdays: [0, 1, 2, 3, 4, 5, 6], starts_on: '2026-12-03' })).toBe('Every day')
expect(whenLabel({ weekdays: [0, 3], starts_on: '2026-12-03' })).toBe('Mon, Thu')
expect(whenLabel({ weekdays: null, starts_on: '2026-12-10' })).toBe('Thu 10 Dec')
```

  And for `dayCount`: an empty day, a past day with 2 of 3 done, today with 0 of 1, and a future day with 3.

- [ ] **Step 2: Run** `npm test`. Expected: FAIL, the module doesn't exist.
- [ ] **Step 3:** Implement `lib/habits.ts`; run `npm test`. Expected: pass.
- [ ] **Step 4:** Write `HabitCalendar`: the same previous/next month header as `ProjectTime` in `FreelancePage.tsx`, a 7-column grid of buttons showing the day number and `dayCount`, with today outlined and today chosen at first. Each button's label includes the full date and the count. Below it, the chosen day's habits, read-only: done (check), "Not done" (muted) for past days, "Planned" for later ones, and "Not done yet" for today. It must fit a 375px wide phone.
- [ ] **Step 5:** Write `HabitDialog({ habit?, onClose })`: title, "When" (Every day / Chosen days / One date), weekday checkboxes Mon to Sun, a date, and notes. With `has_past`, a repeating habit hides the start date and says "Changes start today, or tomorrow if today is ticked. Earlier days stay as they were." The danger button is "Stop" with `has_past`, otherwise "Delete". Submitting "Chosen days" with none chosen shows "Choose at least one day".
- [ ] **Step 6:** In `TodosPage`, add a "Religious" tab at `/todos/religious`: `HabitChecklist`, `HabitCalendar`, then "My habits" (title, `whenLabel`, "from <day>" if it starts later; tap to edit). The header button reads "Add habit" there. The other tabs keep the current task view.
- [ ] **Step 7:** Update the docs. `CLAUDE.md`: habits are in `routers/habits.py`; only today can be ticked; past days never change, so a change to a habit with history makes a new row; missed is computed. `README.md`: religious is a daily checklist, not a kind of task.
- [ ] **Step 8: Run** all backend and frontend checks. Expected: pass.
- [ ] **Step 9: Try it** with `run.bat` at http://localhost:8090, at desktop width and 375px, in light and dark: add an every-day habit with an Arabic title and a Monday and Thursday one, tick and untick, change one after ticking, browse months, open a past day and confirm nothing in it can be changed. Remove the habits you added.
- [ ] **Step 10: Commit** `Add the religious tab with its calendar`.
