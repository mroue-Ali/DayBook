# مذكرات: a daily diary

2026-12-22

## Why

Ali wants a place for his مذكرات in the app he starts the new year with.

## What Ali decided

- A daily diary: one page per day, written freely in Arabic or English, which he can go back to,
  edit and search. Not separate notes with titles.

Everything else below is my call.

## Approaches

| | For | Against |
|---|---|---|
| **One text per day, saved while writing (picked)** | Opens ready to write, nothing to name or save | Saving must be careful with slow connections and two devices |
| Notes with titles and dates | Several per day | Ali said it isn't what he wants |
| Rich text with photos | Nicer pages | A large dependency, and files to store and back up |

## How it works

- **Diary** opens on today. Arrows and a date go to any other day, but not to the future.
- What he writes is saved a second after he stops, and when he leaves the page. The page says
  whether it is saved. If saving fails it keeps trying, and closing the tab asks first.
- If the same day was changed on another device, nothing is overwritten: the page says so, and
  he chooses which text to keep.
- Beside the page: the days written in a month, with how each starts, and a search over all days.
  Search ignores Arabic vowel marks and the different forms of alef, ya and ta marbuta.
- Emptying a page removes the day from the lists.

## For the builder

- `diary_pages`: `day` (the key), `text`, `version`. A save names the version it started from, and
  the backend refuses it with 409 when that isn't the current one. An emptied page keeps its row,
  so versions never start again.
- Searching is a POST, so what he looks for isn't written in the server's access logs.
- The text is stored as it is in the database, like everything else in the app.

## Not in this version

Photos, formatting, moods or tags, and reminders to write.
