# Work: boards by project

2026-12-17

## Why

Ali wants Work, Personal and Religious to be three different things. Work is for getting
projects done: Trello-like boards, grouped by project. Today it is the same list as Personal
with a label, so there is no way to see what a project still needs or what is in progress.

## What Ali decided

- Work looks like Trello and is grouped by project.
- A board is either one of his freelance projects or a separate list, with no price or money.
- Work has its own storage and screen. Personal stays as it is.
- From the proposal he picked: the same three columns on every board, dragging with a move
  button for the phone, an "All" view grouped by project, cards that can be late, and existing
  work tasks moving to a "General" list.

Everything else below is my call.

## Approaches

**Boards**

| | For | Against |
|---|---|---|
| **A card belongs to a project or to a list (picked)** | A freelance project is its own board: nothing to create, and one name to keep | Every card needs a check that it has exactly one of the two |
| A boards table, linked to a project or not | One kind of owner for cards | Each project needs a second row that is kept in step with its name and archiving |

**Dragging**

| | For | Against |
|---|---|---|
| **The browser's own drag and drop, plus a Move menu (picked)** | No new dependency, and the menu also serves phones and the keyboard | No dragging by touch |
| A drag library | Dragging by touch too | A dependency to keep up to date, and dragging fights with scrolling on a phone |

## How it works

### Boards

- Every freelance project that isn't archived has a board, even when it is empty.
- A separate list has only a name. It can be renamed, archived, brought back or deleted.
- Archiving a project or a list hides its board and its cards everywhere. Bringing it back
  shows them again.
- Deleting a project or a list deletes its cards. The question asked first says how many.

### Cards

- A card has a title, and optionally notes, a due date and an "important" mark.
- It is in **To do**, **Doing** or **Done**. New cards go to the top of To do, or of the column
  they were added from.
- Cards keep the order Ali puts them in. They can move to another column or another board.
- A card with a past due date is shown as late until it is done.
- Done shows the cards finished in the last 30 days, newest first. "Show older" loads the rest.
- Cards don't repeat.

### The Work tab

- A row of boards: All, the freelance projects, then the separate lists, and "Add list".
- One board shows its three columns side by side, each with its own "Add card".
- **All** shows every board that has open cards, one under another, with its To do and Doing
  cards. Done is left out there.
- On a phone, one column shows at a time, with its count, and a switch between the three.
- Tapping a card opens it. Its **Move** menu offers the other columns and the other boards.

### The rest of the app

- Tasks has three tabs: Work, Personal and Religious. The old "All" tab goes away, because the
  three no longer share a list. Today is the place that brings them together.
- "Today's tasks" on the landing page shows personal tasks and cards that are due or late, with
  the board's name on each card. Ticking a card moves it to Done, and it can be undone.
- Adding from the landing page asks where it goes: Personal or one of the boards.

## Existing work tasks

They are converted once, when the new version first starts:

| Today's task | Becomes |
|---|---|
| Not done, doesn't repeat | A card in To do on "General", with its notes, date and "important" mark |
| Finished, doesn't repeat | A card in Done on "General", with the day it was finished |
| Repeats | A **personal** task, unchanged, because cards don't repeat |

"General" is an ordinary list. It is created only if there is something to put in it. Ali can
then move the cards to the right projects.

## For the builder

- `work_lists`: `name`, `archived`. `cards`: `project_id` or `list_id` (exactly one, by a CHECK,
  both ON DELETE CASCADE), `title`, `notes`, `important`, `due_on`, `stage` (`todo`, `doing`,
  `done`), `position`, and `done_on`, which is set exactly while the card is in Done.
- Moving sends the target board, column and the card it goes before. The server renumbers that
  column in one transaction.
- `Task.area` and `TaskArea` are then left with one value, so they go. `/api/today` returns the
  due cards next to the tasks.
- "Today" and `done_on` use `ctx.today()`. The new router needs `require_user`. Names, titles
  and notes use `dir="auto"`.
- Test: the exactly-one rule, ordering after moves within and between columns and boards,
  `done_on` on entering and leaving Done, archived boards missing from Today, deleting a board,
  and every conversion row.
- Stop the local `web` container, and back up its database, before adding migrations: it
  applies them as soon as the files change.
- Update `CLAUDE.md` and the README.

## Not in this version

Your own columns, labels, checklists inside a card, attachments, repeating cards, dragging by
touch, and starting the freelance timer from a card.
