# Teacher's Desk

A private toolkit for the paperwork of teaching: lesson plans, the teaching logbook, question papers with answer keys, and (later) attendance, marks and CO attainment summaries.

It is a **static web page**. No server, no login, no AI calls. Open it in the browser and point it at your data folder.

## The one rule

**This repo holds code only. It never holds data.**

Lesson plans, logbooks, attendance, marks and the paper usage log live in the separate **private** `teacher-desk-data` repo. The `.gitignore` here blocks data files as a safety net; don't work around it.

## How the page reaches your private data

- **Token login (any device):** a fine-grained GitHub token, scoped only to `teacher-desk-data` with *Contents: Read and write*, is stored on the device **encrypted with your passphrase** (PBKDF2-SHA256 + AES-GCM). Daily use: type the passphrase.
- The page talks only to `api.github.com`. Every save is a commit in the private repo.
- **Safeguards:** no outside scripts and a strict Content-Security-Policy; auto-lock after 15 minutes idle plus a Lock button; the token never appears in URLs, logs or messages; no analytics; a warning before the token expires.
- **Lost device:** delete the token at https://github.com/settings/personal-access-tokens.
- Folder picker (PC, offline): planned, alongside the paper generator.

## Modules

| # | Module | Status |
|---|---|---|
| – | Token login | done |
| 0 | Today's lecture: attendance (tap absentees) + topics + remarks, one save | done |
| 4 | Attendance view, register print (A4 landscape), summary + defaulters | done |
| 2 | Logbook: records kept now; college print format later | data done |
| 3 | Question papers + answer keys (from the notes) | next |
| 1 | Lesson plan | waiting for college format |
| 4 | Attendance and marks summary | later (spreadsheet first) |
| 5 | CO attainment and course file | later |

## Layout

```
index.html        the app shell
css/style.css     styles
js/app.js         entry: tabs + access
js/config.js      fixed settings (no secrets)
js/vault.js       encrypted token storage, unlock, auto-lock
js/github.js      minimal client for the private data repo
js/access-ui.js   setup / unlock / status bar
js/store.js       data layer (memory only, wiped on lock)
js/today.js       Today's lecture screen
js/attendance.js  month view, register + summary print
js/classes.js     classes, roll lists, batches, register header
js/logbook.js     logbook list
js/csv.js, ui.js  small helpers
patterns/         exam pattern files (YAML), one per exam type
```

### Exam patterns

| File | Exam |
|---|---|
| `see-theory-30.yaml` | Semester end, theory — 30 marks, 1 hr |
| `see-practical-30.yaml` | Semester end, practical — 30 marks, 2 hrs |

`class-test-15` will be added once the class-test structure is confirmed with the HOD.

## Running it

- Online: `https://prathameshv07.github.io/teacher-desk/` (after GitHub Pages is turned on).
- Offline: open `index.html` in Chrome or Edge (best support for folder access).

## Licence

MIT — see `LICENSE`.
