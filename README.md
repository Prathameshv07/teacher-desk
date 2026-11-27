# Teacher's Desk

A private toolkit for the paperwork of teaching: lesson plans, the teaching logbook, question papers with answer keys, and (later) attendance, marks and CO attainment summaries.

It is a **static web page**. No server, no login, no AI calls. Open it in the browser and point it at your data folder.

## The one rule

**This repo holds code only. It never holds data.**

Question banks, lesson plans, logbooks, attendance and marks live in the separate **private** `teacher-desk-data` repo / folder. The page reads that folder in your browser; nothing is uploaded anywhere. The `.gitignore` here blocks data files as a safety net — don't work around it.

## Modules

| # | Module | Status |
|---|---|---|
| 1 | Lesson plan | planned |
| 2 | Logbook | planned (next) |
| 3 | Question papers + answer keys | planned |
| 4 | Attendance and marks summary | later (spreadsheet first) |
| 5 | CO attainment and course file | later |

## Layout

```
index.html        the app shell
css/style.css     styles
js/app.js         app logic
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
