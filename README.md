<div align="center">

<img src="favicon.svg" alt="MoneyWise logo: a white shield with a teal upward trend arrow on a rounded teal square" width="72" height="72">

<h1>MoneyWise</h1>

<p><strong>Pocket Money &amp; Savings Tracker for Students</strong></p>

<img alt="HTML5" src="https://img.shields.io/badge/HTML5-E34F26?style=flat-square&logo=html5&logoColor=white">
<img alt="CSS3" src="https://img.shields.io/badge/CSS3-1572B6?style=flat-square&logo=css3&logoColor=white">
<img alt="JavaScript" src="https://img.shields.io/badge/JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=black">

</div>

MoneyWise is a personal finance tracker for students. It records pocket money received and money spent, shows where the money goes by category, and tracks progress toward a savings goal with a target date. It runs entirely in the browser with plain HTML, CSS, and JavaScript, keeps data in `localStorage`, and needs no account, login, or backend server.

**Live app:** [moneywise-bjlq.onrender.com/](https://moneywise-bjlq.onrender.com//) · **Source code:** [God-Hand1/MoneyWise](https://github.com/God-Hand1/MoneyWise)

<p align="center"><img src="screenshot-home.png" alt="MoneyWise home screen with a 1,200 rupee balance, smart alerts, and a spending-by-category donut chart" width="420"></p>

## Requirements

- A modern browser with JavaScript turned on (Chrome, Edge, Firefox, or Safari).
- Node.js 22 or newer, only for running the test suite.
- Internet access only for the optional AI money coach.

## Installation

There is no build step and there are no dependencies. Clone the repository and open the page:

```bash
git clone https://github.com/God-Hand1/MoneyWise.git
cd MoneyWise
```

Then open `index.html` in your browser, or use the [live app](https://moneywise-bjlq.onrender.com//). Opening the file directly runs the tracker in most browsers. The AI coach needs the app served from an allowed web address, so from a local file it answers with the built-in offline tips instead.

## Quick start

1. Open the live app, or open `index.html` from the cloned folder.
2. Optional: go to **Settings → Data → Load Sample Student Data** to try the app with fictional entries.
3. Select **Add Entry**, choose **Money Out** or **Money In**, enter the amount, category, and date, add a note if you want, then select **Save Entry**.
4. Open **Goal**, enter what you are saving for, the target amount, and the target date, then select **Save Goal**.
5. Use **History** to edit or delete entries, filter by category or date, use **This Week**, or search for a note.
6. Open **Coach** to ask a question about your own numbers. The dashboard, charts, progress bars, and alerts all update from the same saved data.

## Features

### Six required features

- **F1. Add an entry.** A form records money in or money out with date, category, rupee amount, and an optional note. Blank fields, zero or negative amounts, and impossible calendar dates (such as 30 February) are rejected.
- **F2. Saved history.** Every record is listed newest first and saved in the browser with `localStorage`, so it stays after a refresh or restart. No account is needed.
- **F3. Edit and delete.** Any record can be corrected or removed, with a confirmation step before deleting. Totals, charts, goal progress, and alerts update immediately.
- **F4. Filter and search.** History can be filtered by type, category, or a date range, with a **This Week** preset. "This week" means today plus the 6 days before it. A search box finds records by note, category, or amount.
- **F5. Goal and dashboard.** A goal has a target amount and target date. The dashboard shows total received, total spent, current balance, a spending-by-category donut chart, and a progress bar and ring for the savings goal.
- **F6. Smart alerts.** Alerts change as soon as the data changes. They include the amount to save each day for the dated goal, the top spending category's share of total spending, budget warnings, and no-spend or inactivity updates.

### Extra features

- **Monthly spending budget.** Set a monthly limit and track the percentage used, with on track, warning, and over-budget states.
- **No-spend streak.** Counts the days since the last expense and shows the current streak.
- **Savings milestones.** Unlocks progress badges as savings grow toward the goal.
- **AI money coach.** A finance-only coach that answers using your own summary: totals, categories, goal, budget, alerts, and recent entries. It sends a summary of at most 1,500 characters, reads the reply from `data.advice`, shows it as plain text, and falls back to local rule-based tips if the request fails.

The interface is mobile-first with a fixed glass header and bottom tab bar, bottom-sheet forms on phones, and a wider two-column layout on desktop. Themes can be light, dark, or auto, and the choice is saved in the browser.

## Data and privacy

Everything is stored in this browser. Three `localStorage` keys are used:

- `moneywise-state-v1`: entries, savings goal, monthly budget, theme, and the alert-badge setting.
- `moneywise-onboarding-v1`: a small flag that records whether the welcome tour has been seen.
- `moneywise-coach-chats-v1`: saved AI coach conversations.

**Settings → Data** can export the finance data as a JSON backup, import it again, load the fictional sample student data, or clear everything. A backup contains the entries, goal, budget, and settings; coach chats are not included in it. Records stay in the browser unless you export a backup or ask the coach a question, and no passwords, API keys, or secrets are stored in this repository.

## Testing

Node.js 22 or newer is required (see `engines` in `package.json`).

```bash
npm test
```

This runs `node --test tests/moneywise.test.js`. The tests cover date and amount validation, totals, goal and budget math, alert wording, filters, backup import and export, route handling, the guided tour targets, coach payload size limits, saved chats, HTML escaping in entry rows, and the coach worker's origin and body-size checks.

## Libraries and AI tools

- **No libraries or frameworks.** The app uses HTML5, CSS3, and plain JavaScript with inline SVG charts and icons. There is no package dependency and no build tool.
- **AI money coach.** The coach calls the Cloudflare Worker in [`worker.js`](CloudFlare%20Workers%20AI/worker.js) at `https://studysprint-coach.yt0622673.workers.dev/`. The worker uses Cloudflare Workers AI with the model `@cf/google/gemma-4-26b-a4b-it` (Gemma 4 26B) and keeps replies finance-only.
- **AI coding tools used.** Antigravity coding assistant.

## Project files

| File | What it does |
| --- | --- |
| `index.html` | Page structure: header, five screens, bottom tabs, dialogs, welcome, tour, and coach overlay. |
| `styles.css` | Colors, spacing, light and dark themes, and responsive layout. |
| `app.js` | App logic: saving, totals, filters, alerts, charts, tour, coach, and backups. |
| `CloudFlare Workers AI/worker.js` | The Cloudflare Worker that calls Workers AI for the coach. |
| `tests/moneywise.test.js` | Node tests for the calculations, storage, and worker. |

