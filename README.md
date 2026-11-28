<p align="center"><img src="assets/logo.svg" width="96" alt="Wazifa logo"></p>

<h1 align="center">Wazifa · وظيفة</h1>

<p align="center"><b>A private job application tracker. Pipeline board, follow-up reminders, notes and insights, in Arabic and English.</b></p>

<p align="center"><a href="https://yousefkhames.github.io/wazifa/">Live demo</a> · <a href="#features">Features</a> · <a href="#run-it">Run it</a> · <a href="#honest-limits">Limits</a></p>

---

## Screenshots

Captured from the live site (https://yousefkhames.github.io/wazifa/) with sample demo content entered for the screenshot. It is not real user data.

<p>
  <img src="docs/screenshots/live-desktop.png" alt="wazifa desktop view" width="640">
  <img src="docs/screenshots/live-mobile.png" alt="wazifa mobile view" width="200">
</p>

## Why

Job hunting turns into a pile of tabs, half-remembered emails and "I should follow up with them" thoughts. Wazifa keeps every application in one place, tells you who to chase today, and shows whether your search is actually moving. No account, no server, no tracking. Your data stays in your browser.

## Screenshots

| Pipeline (Arabic, RTL) | Follow-ups on mobile |
|---|---|
| ![Pipeline board in Arabic](docs/02-board-ar.png) | ![Follow-ups on mobile](docs/09-mobile-followups-ar.png) |

| Application details | Insights |
|---|---|
| ![Editor](docs/04-editor-ar.png) | ![Insights](docs/05-insights-ar.png) |

| Settings, dark theme, English | Mobile board |
|---|---|
| ![Settings in dark mode](docs/06-settings-dark-en.png) | ![Mobile board](docs/07-mobile-board-en.png) |

## Features

- **Pipeline board** with seven stages: Wishlist, Applied, Screening, Interview, Offer, Accepted, Rejected. Drag cards between columns on desktop, or tap the next-stage button on a phone. A list view with a stage picker is one tap away.
- **Follow-up engine.** Move a card to Applied and a follow-up date is set for you (default 7 days, configurable). The Follow-ups tab groups what is overdue, due today, this week and later. One tap logs "followed up" as a note, or snoozes by 3 or 7 days.
- **Interview dates** show as a chip on the card and in an upcoming-interviews list.
- **Notes log, prep checklist and stage timeline** for each application.
- **Insights:** response rate, average days until a reply, a funnel by stage, applications per week (weeks start Saturday) and a weekly goal bar.
- **Search, priority filter, sorting**, hide closed applications, duplicate an application as a new one, delete with undo.
- **Your data is portable:** JSON backup and import (validated, merged by id), CSV export (formula-safe), and `.ics` export so follow-ups and interviews land in any calendar app.
- **Arabic and English** with full RTL layout, light, dark or automatic theme, installable as a PWA, works offline after the first visit, print stylesheet.
- Mobile first: bottom tab bar, bottom-sheet editor, large tap targets.

## Tech

Plain HTML, CSS and JavaScript. No framework, no build step, no dependencies, no network calls.

- `logic.js`: pure functions (dates, stage moves, follow-up buckets, stats, CSV, ICS, import validation). Unit tested in Node.
- `app.js`: UI. All user text is inserted with `textContent`, never as HTML.
- `i18n.js`: Arabic and English strings.
- `sw.js`: network-first service worker for offline use.
- Storage: `localStorage`, key `wazifa.v1`.

## Run it

```bash
git clone https://github.com/yousefkhames/wazifa.git
cd wazifa
python3 -m http.server 8080   # or any static server
# open http://localhost:8080
```

Or just open `index.html` in a browser (the offline service worker only registers over http(s)).

## Tests

```bash
npm test                                   # 20 unit tests (logic and i18n key parity)
node tests/e2e.js http://localhost:8080/   # real-browser click-through with headless Chrome, 34 checks
```

The end-to-end run drives Chrome over the DevTools protocol with no extra packages: onboarding, demo data, add, edit, notes, checklist, drag and drop, filters, follow-ups, insights, language and theme switching, export, import, delete with undo, corrupted storage, 600-card performance, accessibility names, focus handling, and a mobile pass. Pass `?today=YYYY-MM-DD` in the URL to pin the date (used by the tests).

## Honest limits

- **Data is per browser.** Nothing syncs between devices. Clearing site data erases your applications, so use the JSON backup.
- **No real notifications.** Follow-ups are shown inside the app and can be exported to your calendar. The app cannot push alerts when closed.
- **GitHub Pages is a demo host.** The live link is for trying it out, not a managed production service.
- No accounts, sharing or team features. Dates are plain calendar days, with no time or time zone.
- Tested in headless Chrome and by hand layout checks, not on every browser and phone.

## License

MIT. See [LICENSE](LICENSE).


## Demo / portfolio project

Static GitHub Pages site. Data stays in your browser. Sample data is fictional and results are not professional, legal, medical or financial advice.

By Yousef Khames · من تطوير يوسف خميس
