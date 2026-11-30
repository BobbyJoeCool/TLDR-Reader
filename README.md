# TLDR Reader

A personal web app for reading, flagging, and saving articles from the [TLDR Newsletter](https://tldr.tech). Built for daily use on both mobile and desktop.

Live at: [https://happy-bush-0f619981e.7.azurestaticapps.net](https://happy-bush-0f619981e.7.azurestaticapps.net)

---

## Screenshots

*Real TLDR editions; the reading list and saved articles are sample data.*

![This Week: day and edition navigation with flag and save actions on every article](docs/screenshots/this-week.png)

| Reading List: flagged articles with read/remove actions | Archive: pick any past date from the calendar |
|---|---|
| ![Reading List](docs/screenshots/reading-list.png) | ![Archive](docs/screenshots/archive.png) |
| **Saved Articles, grouped by edition** | **Landing hub with a quick usage guide** |
| ![Saved Articles](docs/screenshots/saved.png) | ![Landing page](docs/screenshots/landing.png) |

<p align="center">
  <img src="docs/screenshots/mobile-this-week.png" alt="This Week on a phone" width="260">
  &nbsp;&nbsp;
  <img src="docs/screenshots/mobile-landing.png" alt="Landing page on a phone" width="260">
</p>
<p align="center"><em>The mobile layout, with day/edition chips and bottom navigation.</em></p>

---

## Status

| | |
|---|---|
| **Implemented** | This Week / Last Week browsing by day and edition, archive calendar, Reading List (flag), Saved Articles (star), Microsoft sign-in with per-user state in Cosmos DB, and a weekday ingestion pipeline run by GitHub Actions. |
| **Tested** | Vitest unit tests for the ingestion and backfill scripts and the archive loading, and Playwright E2E tests for This Week, Last Week and the Archive across a year boundary, run against saved fixtures (never the live TLDR site). The rest of the existing code is covered by hand for now ([#1](https://github.com/BobbyJoeCool/TLDR-Reader/issues/1)). |
| **Planned** | Edition and date filters and keyword search for Saved Articles. |

**Content boundary:** the app stores each item's headline and TLDR's short summary, with a link to the original article. It's a personal reader built for my own use and isn't affiliated with TLDR.

## Features

| Feature | Description |
| --- | --- |
| **This Week / Last Week** | Browse each day's TLDR editions, grouped by newsletter |
| **Archive** | Pick any past date from a calendar and read that day's articles |
| **Reading List** | Articles you've flagged for later, with read/unread tracking |
| **Saved Articles** | Permanently saved articles, organized by newsletter edition |
| **Landing Page** | Hub screen with navigation tiles and a quick usage guide |

---

## How to Use

### Navigating

Open the app and you'll land on the home screen. Use the navigation tiles (or the bottom nav on mobile / top nav on desktop) to move between sections:

- **Reading List** — your flagged articles
- **This Week** — the current week's editions, one day at a time
- **Last Week** — last week's editions
- **Archive** — any past date; grey dates have no articles
- **Saved Articles** — permanently saved articles

Tap **TLDR Reader** (desktop top bar, or the bar at the top of each page on mobile) to return to the home screen at any time. On mobile there is also a home icon button beside the logout button in the top-right corner.

---

### Flagging Articles (Reading List)

Tap the **flag icon** on any article card to add it to your Reading List.

- The flag turns purple when active.
- Flagged articles appear on the **Reading List** page grouped by edition and date.
- To remove an article from your Reading List, tap the **✕** button on its card in the Reading List.

---

### Marking Articles as Read

On the **Reading List** page, tap the **✓ checkmark** on any article card to mark it as read. The card will dim to indicate it has been read. Tap it again to mark as unread.

---

### Saving Articles

Tap the **star icon** on any article card (in any section) to save it permanently to your Saved Articles list.

- Saved articles persist across sessions and are stored in the cloud.
- The star turns gold/accent when active.
- To unsave, tap the star again from any view, or tap the filled star on the article in the **Saved Articles** page.

Saved Articles are grouped by newsletter edition (in canonical TLDR order) and sorted newest-to-oldest within each edition.

---

### The Archive

The Archive lets you browse any past date with available articles:

- **Mobile**: tap a highlighted date on the calendar to open that day's articles. Tap **← Archive** to return to the calendar.
- **Desktop**: the calendar is in the left sidebar. Click a date to load its articles in the main panel. Use the edition tabs to jump between newsletters.

Greyed-out dates have no articles (weekends, gaps in the data, future dates).

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React + Vite, deployed to Azure Static Web Apps |
| API | Azure Functions v3 (Node.js) |
| Database | Azure Cosmos DB (NoSQL) |
| Auth | Microsoft (Azure AD) via Azure SWA built-in auth |
| Article data | Static JSON files served from `public/data/archive/` |
| Ingestion | Node.js + Cheerio scraper (`scripts/jobs/ingestToday.ts`) |

User state (flagged articles, saved articles) is stored per-user in Cosmos DB. Article content is served as static JSON — no database read required for browsing.

---

## Data Ingestion Pipeline

Article content is scraped directly from [tldr.tech](https://tldr.tech) using a deterministic Node.js pipeline — no email, no LLM, no manual steps.

### How it works

1. **Fetch** — Each of the 14 TLDR editions is requested at `https://tldr.tech/{slug}/{date}`. If TLDR redirects to the newsletter root (their signal for "no issue today"), the edition is skipped.
2. **Parse** — Cheerio extracts every `<h3>` + following `<p>` pair. Sponsored and hiring items are filtered out.
3. **Write** — Each edition is written as a JSON file to `public/data/archive/{year}/{date}/` (the year is the date's own year, so Jan 1 goes under the new year).
4. **Manifests** — The day's `manifest.json` (which tabs React renders) and the year-level `manifest-{year}.json` (which dates the calendar highlights) are both updated. Weeks in the year manifest are kept newest first. The app loads every year's manifest since 2026 and merges them, so a week that spans New Year shows as one week.
5. **Publish** — All new files are committed and pushed to `main` in a single git commit. Azure Static Web Apps picks up the push automatically.

A past weekday where every edition is "not published" (a holiday) is recorded in `no-issue-{year}.json` next to the manifests, and that record is committed like any other archive change, so backfill doesn't keep re-checking it. Today is never recorded, because the newsletters may just not be out yet; the next run checks it again.

### Running manually

```bash
npm run ingest                   # scrape today's date (Central time)
npm run ingest 2026-06-27        # scrape a specific date
npx tsx scripts/jobs/ingestToday.ts 2026-06-27   # equivalent longform
```

| Setting | Default | Meaning |
|---|---|---|
| `ARCHIVE_DIR` | `public/data/archive` | Where the archive is read and written |
| `INGEST_PUBLISH` | `git` | `git` commits and pushes after a run (only from `main`); `none` skips git entirely |

### Filling missing days (backfill)

Run it from `main` (`git switch main && git pull` first): the archive commit and push go to the checked-out branch, so backfill and ingest refuse to start anywhere else. A `--dry-run`, or `INGEST_PUBLISH=none`, works on any branch.

```bash
npm run backfill -- --dry-run              # list every missing weekday, fetch nothing
npm run backfill                           # fill every gap since the archive start, one commit + push
npm run backfill -- --from 2026-11-01      # only gaps from this date on (--to also works)
npm run backfill -- --days 14              # only the last 14 days
npm run backfill -- 2026-11-23 2026-11-24  # exactly these dates (re-fetched even if archived)
npm run backfill -- --recheck              # also retry days recorded as "no issue"
```

A weekday counts as missing when it isn't in its year manifest and isn't on the no-issue list. Dates are fetched one at a time with a pause between them. The archive starts on 2026-06-10, and earlier dates are refused.

| Exit code | Meaning |
|---|---|
| 0 | No gaps, or every gap was filled or recorded as no-issue |
| 1 | The git publish failed |
| 2 | At least one date couldn't be fetched and is still missing; run again later |
| 64 | Bad arguments |

### Module layout

```text
scripts/
  config/
    newsletters.ts         # all 14 editions — slug, display name, filename
  scraper/
    fetchIssue.ts          # fetch HTML for one edition/date
    parseIssue.ts          # Cheerio parser → Article[]
    isSponsored.ts         # filter predicate for sponsored items
  archive/
    writeEdition.ts        # write one edition JSON file
    writeDailyManifest.ts  # write/overwrite manifest.json for a day
    writeYearManifest.ts   # update the rolling year-level index (newest week first)
    noIssueList.ts         # days TLDR didn't publish (no-issue-{year}.json)
    archivedDates.ts       # which dates the year manifests already list
  config/archive.ts        # ARCHIVE_DIR, archive start date, today in Central time
  jobs/
    ingestDate.ts          # archive one date (fetch → parse → write → manifests)
    publish.ts             # git add/commit/push, or skip with INGEST_PUBLISH=none
    ingestToday.ts         # CLI: archive one date (the daily job)
    backfillCore.ts        # find and fill missing weekdays
    backfill.ts            # CLI for backfill
```

### Automation

The pipeline runs on weekdays via GitHub Actions ([`.github/workflows/ingest.yml`](.github/workflows/ingest.yml)) at 9:30 AM Central (`America/Chicago`, adjusts for daylight saving). The ingest commit is pushed with `GITHUB_TOKEN`, which doesn't trigger `push` workflows, so the Azure SWA workflow also runs on `workflow_run` and deploys when the ingest succeeds. GitHub emails the repo owner when a run fails.

To rerun one day from GitHub: **Actions → Daily TLDR ingest → Run workflow**, and enter the date (blank = today, Central time). Rerunning an already-archived date is a no-op. To fill several missing days at once, run `npm run backfill` locally (above).

Exit codes from `ingestToday.ts`:

| Code | Meaning |
|---|---|
| 0 | At least one edition archived and pushed. Any editions that failed to fetch are listed in a `⚠` line. |
| 1 | Nothing published that day (weekend/holiday), or the git push failed. A past holiday is added to the no-issue list and pushed before exiting. |
| 2 | Nothing written because pages couldn't be fetched (network error, HTTP 403/429, etc.). The runner can't reach tldr.tech; it does **not** mean no newsletters were published. |

---

## Local Development

You need [Azure Functions Core Tools](https://learn.microsoft.com/azure/azure-functions/functions-run-local) installed.

**Terminal 1 — API:**

```bash
cd api
func start
```

**Terminal 2 — Frontend:**

```bash
npm run dev
```

The Vite dev server proxies `/api` requests to the Functions process on `localhost:7071`. The `LOCAL_DEV=true` flag in `api/local.settings.json` bypasses Azure AD auth and uses a fake dev user.

**Tests:**

```bash
npm test               # Vitest unit tests
npx playwright install chromium   # once, before the first E2E run
npm run test:e2e       # Playwright E2E (starts Vite itself; uses tests/fixtures, never tldr.tech)
```

**Build for production:**

```bash
npm run build
```
