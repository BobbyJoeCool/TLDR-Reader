# TLDR Reader

A personal web app for reading, flagging, and saving articles from the [TLDR Newsletter](https://tldr.tech). Built for daily use on both mobile and desktop.

Live at [tldr.bobbyjoecool.dev](https://tldr.bobbyjoecool.dev): invite-only, so visitors without an invite see a sign-in page. The screenshots below show what's behind it.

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
| **Implemented** | This Week / Last Week browsing by day and edition, archive calendar, Reading List (flag), Saved Articles (star), invite-only sign-in through Cloudflare Access (Google, an emailed one-time PIN, or a passkey) with per-user state in PostgreSQL, and a weekday ingestion job on a self-hosted server that fills in any missed days on its own. |
| **Tested** | Vitest unit tests for the server (Access token checks, the user allow-list, every API action against a real Postgres via PGlite), the ingestion and backfill scripts, the Cosmos migration, and the sign-in and archive hooks. Playwright E2E runs the real server and database for This Week, Last Week, the Archive across a year boundary, the Reading List, Saved Articles and the sign-in states, on desktop and phone layouts, against saved fixtures (never the live TLDR site). |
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
| **Home-screen app** | Add to Home Screen in Safari (or install on Android) for a "TLDR" icon that opens full screen like an app |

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
| Frontend | React + Vite |
| API and web server | Node.js + Express (`server/`), one process serving the app, the archive and `/api` |
| Database | PostgreSQL 17 (users, reading lists, saved articles) |
| Auth | Cloudflare Access (Google, one-time PIN or passkey) in front of the site, plus the app's own user allow-list |
| Hosting | Docker Compose on a home server, reached through a Cloudflare Tunnel |
| Article data | Static JSON files in the archive folder, served as-is |
| Ingestion | Node.js + Cheerio scraper, run by cron on the server |

### How sign-in works

1. Cloudflare Access sits in front of the hostname. Only emails on its allow-list can sign in (with Google, a 6-digit code sent by email, or a passkey); everyone else never reaches the server.
2. Access attaches a signed token to every request. The server verifies it (signature, expiry, issuer, and the app's audience tag) on every request, because other containers on the server could otherwise reach the app directly.
3. `/api` also checks the email against the app's `users` table. An invited user becomes active the first time they sign in; anyone not in the table, or disabled, gets a 403 and a "not invited" page.

Admins manage users with `npm run users -- list | invite <email> | disable <email> | enable <email>` inside the app container.

---

## Data Ingestion Pipeline

Article content is scraped directly from [tldr.tech](https://tldr.tech) using a deterministic Node.js pipeline — no email, no LLM, no manual steps.

### How it works

1. **Fetch** — Each of the 14 TLDR editions is requested at `https://tldr.tech/{slug}/{date}`. If TLDR redirects to the newsletter root (their signal for "no issue today"), the edition is skipped.
2. **Parse** — Cheerio extracts every `<h3>` + following `<p>` pair. Sponsored and hiring items are filtered out.
3. **Write** — Each edition is written as a JSON file to `public/data/archive/{year}/{date}/` (the year is the date's own year, so Jan 1 goes under the new year).
4. **Manifests** — The day's `manifest.json` (which tabs React renders) and the year-level `manifest-{year}.json` (which dates the calendar highlights) are both updated. Weeks in the year manifest are kept newest first. The app loads every year's manifest since 2026 and merges them, so a week that spans New Year shows as one week.
5. **Publish** — On the server, nothing: the job writes into the folder the app serves (`INGEST_PUBLISH=none`). Run locally with the default `INGEST_PUBLISH=git`, all new files are committed and pushed in one commit.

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

On the server, cron runs the backfill every weekday at 9:30 AM Central, looking back 14 days:

```cron
30 9 * * 1-5 cd ~/apps/tldr-reader && . ./.env && docker compose run --rm backfill --days 14 >> ingest.log 2>&1; curl -fsS -m 10 --retry 3 -o /dev/null "$HC_PING_URL/$?"
```

On a normal day that fetches just today; after an outage it fills every missed weekday. The job writes straight into the archive folder the app serves (`INGEST_PUBLISH=none`), so new days appear immediately with no deploy. After each run, cron reports the exit code to [Healthchecks.io](https://healthchecks.io), which emails when a run fails or doesn't happen at all.

Exit codes from `ingestToday.ts`:

| Code | Meaning |
|---|---|
| 0 | At least one edition archived and pushed. Any editions that failed to fetch are listed in a `⚠` line. |
| 1 | Nothing published that day (weekend/holiday), or the git push failed. A past holiday is added to the no-issue list and pushed before exiting. |
| 2 | Nothing written because pages couldn't be fetched (network error, HTTP 403/429, etc.). The runner can't reach tldr.tech; it does **not** mean no newsletters were published. |

---

## Local Development

No Cloudflare account or database server needed: locally the server uses dev sign-in (`AUTH_MODE=dev`, everyone is `dev@local.test`) and an in-process Postgres (PGlite).

**Terminal 1, API:**

```bash
npm run server:dev        # http://localhost:3000, data in memory (set PGLITE_DIR=.pglite to keep it)
```

**Terminal 2, frontend with hot reload:**

```bash
npm run dev               # http://localhost:5173, proxies /api to :3000
```

**Or the whole stack in Docker** (real Postgres, production build):

```bash
docker compose -f compose.local.yaml up --build    # http://localhost:3000
docker compose -f compose.local.yaml down -v       # stop and delete the local database
```

The server refuses to start with `AUTH_MODE=dev` when `NODE_ENV=production`, so the dev sign-in can't ship.

### Server settings

| Variable | Needed | Meaning |
|---|---|---|
| `AUTH_MODE` | | `access` (default) or `dev` |
| `CF_ACCESS_TEAM_DOMAIN` | access mode | `https://<team>.cloudflareaccess.com` |
| `CF_ACCESS_AUD` | access mode | The Access application's audience (AUD) tag |
| `DATABASE_URL` | production | Postgres connection URL (dev falls back to PGlite) |
| `ADMIN_EMAIL` | | Made an active admin on every start |
| `ARCHIVE_DIR` | | Archive folder (default `public/data/archive`) |
| `PORT` | | Default 3000 |

### Deploying

`compose.yaml` is the server's compose file (app, Postgres, and the `ingest`/`backfill` jobs). Every push to `main` builds the image on GitHub Actions (`.github/workflows/docker-image.yml`) and publishes it as `ghcr.io/bobbyjoecool/tldr-reader`, tagged `latest` and `sha-<commit>`. Once the workflow run is green, ship it from the server:

```bash
ssh voyager
cd ~/apps/tldr-reader && docker compose pull && docker compose up -d && docker image prune -f
```

The server applies database migrations itself on start. Nothing deploys automatically: the server only changes when that command runs.

**Roll back:** change `:latest` in `compose.yaml` on the server to an older `:sha-<commit>` tag (listed under the repo's Packages), then `docker compose up -d`.

**Build by hand** (no GitHub, e.g. testing an unpushed branch on the server):

```bash
docker buildx build --platform linux/amd64 -t ghcr.io/bobbyjoecool/tldr-reader:latest --load .
docker save ghcr.io/bobbyjoecool/tldr-reader:latest | ssh voyager docker load
ssh voyager 'cd ~/apps/tldr-reader && docker compose up -d'
```

**Tests:**

```bash
npm test               # Vitest unit tests
npx playwright install chromium   # once, before the first E2E run
npm run test:e2e       # Playwright E2E (builds the app and starts the server itself; uses tests/fixtures, never tldr.tech)
```

**Build for production:**

```bash
npm run build
```

---

## Server Commands

Everyday operations on the home server (Voyager, `ssh voyager`), run in `~/apps/tldr-reader`:

| Task | Command |
|---|---|
| Is it up? | `docker compose ps` |
| App logs | `docker compose logs --tail 100 app` |
| Last ingest | `tail -n 20 ingest.log` |
| Fill every gap (full scan since 2026-06-10) | `docker compose run --rm backfill` |
| See gaps without fetching | `docker compose run --rm backfill --dry-run` |
| Fetch specific days | `docker compose run --rm backfill 2026-12-03 2026-12-04` |
| Re-check a day wrongly marked "no issue" | `docker compose run --rm backfill --recheck 2026-12-24` |
| List users | `docker compose exec app npm run users -- list` |
| Invite, disable or re-enable someone | `docker compose exec app npm run users -- invite friend@example.com` (or `disable` / `enable`) |
| Ship a new version | `docker compose pull && docker compose up -d && docker image prune -f` once the GitHub image build is green ([Deploying](#deploying)). Migrations run on start. |
