# Test Plan — TLDR-Reader

**Issue:** #1 · **Status:** planned · **Written:** 2026-11-18

## Where things stand

There are no automated tests and no test tooling (the README's Status table says so). The code is in three parts:

- **Ingestion pipeline** (`scripts/`, TypeScript, run by GitHub Actions on weekdays): `fetchIssue`, `parseIssue`, `isSponsored`, `writeEdition`, `writeDailyManifest`, `writeYearManifest`, `ingestToday`.
- **API** (`api/`, Azure Functions, CommonJS): `userstate` (flag, unflag, read), `savedarticles` (save, unsave), and `_shared/cosmos.js` (Cosmos client, `getUser`, `checkWriteKey`).
- **Web app** (`src/`, React + Vite): pages This Week / Last Week, Archive, Reading List, Saved Articles, Landing; hooks for auth, archive, user state and saved articles.

## Goal

Unit tests for every module and E2E tests for every user-facing flow, per `CLAUDE.md`. No test hits the live TLDR site, real Cosmos DB, or real Microsoft sign-in.

## Tooling

| Layer | Tool | Location | Command |
|---|---|---|---|
| Unit (scripts, api, web) | Vitest (jsdom for web) + React Testing Library | `tests/unit/` mirroring the source tree | `npm test` |
| E2E | Playwright | `tests/e2e/` | `npm run test:e2e` |

Vitest fits because the app is already built with Vite. Claude asks Bob before installing anything.

**Fixtures:** `tests/fixtures/` holds saved TLDR edition HTML (a normal day, a day with sponsored items, a missing/404 day, a malformed page) and small archive JSON files, so tests never fetch from tldr.tech.

## Unit tests to write

### Ingestion (`scripts/`): highest priority, since it runs unattended

1. `parseIssue`: extracts every article (title, summary, URL, section) from a fixture; returns `null` for a page that isn't an edition; handles missing summaries and odd whitespace.
2. `isSponsored`: true for each sponsored-title pattern, false for normal titles that happen to contain similar words.
3. `fetchIssue`: maps 200, 404 and network errors to the right `FetchResult` variant (fetch mocked).
4. `writeEdition`, `writeDailyManifest`, `writeYearManifest`: write the expected JSON into a temp directory; are idempotent when run twice; `writeYearManifest` handles the first day of a year and a year with gaps.
5. `ingestToday`: end-to-end over a temp directory with mocked fetch: a normal day writes files and exits 0; a no-edition day (weekend, holiday) exits cleanly; a parse failure exits non-zero (the GitHub Actions email depends on this).
6. `config/newsletters.ts`: every configured newsletter has a unique slug.

### API (`api/`)

1. `_shared/cosmos.js` `getUser`: decodes a valid `x-ms-client-principal`; returns `null` for a missing or malformed header; returns the dev user only when `LOCAL_DEV=true`.
2. `checkWriteKey`: accepts the right key, rejects a wrong or missing one.
3. `userstate`: unauthenticated → 401; flag, unflag and read actions update the right document; unknown action → 400. Mock the Cosmos container with an in-memory fake.
4. `savedarticles`: same pattern for save and unsave, plus listing.

### Web (`src/`)

1. `api/client.js`: each method sends the right method, path and body; a non-OK response throws.
2. Hooks (`useUserState`, `useSavedArticles`, `useArchive`, `useAuth`, `useMediaQuery`): loading, success and error states; optimistic updates roll back on failure if the hook does that.
3. Components: `ArticleCard` (flag and save toggles), `FlaggedArticleCard` (read/remove), `DayTabs` and `EditionTabs` (selection), `ArchiveCalendar` (disabled future dates, month navigation), `BottomNav` (active tab), `AuthGate` (signed in / out / loading).
4. Pages render their empty, loading and loaded states with mocked hooks.

## E2E tests to write

**How it runs:** Playwright's `webServer` runs `vite` (dev mode already signs in as `dev-user`). API calls are answered by a small in-memory fake through `page.route('/api/**')`, so flag/save state persists within a test. Archive data comes from fixture JSON in place of `public/data`.

1. `landing.spec.ts`: the landing hub loads and links to each section.
2. `week.spec.ts`: switch days and editions on This Week and Last Week; articles render.
3. `flag-read.spec.ts`: flag an article, see it in the Reading List, mark it read, remove it.
4. `save.spec.ts`: save an article, see it in Saved Articles grouped by edition, unsave it.
5. `archive.spec.ts`: pick a past date in the calendar and see that day's editions; a date with no edition shows the empty state.
6. `mobile.spec.ts`: day/edition chips and bottom navigation at a phone viewport.
7. `auth.spec.ts`: in a production build (`vite preview`) with `/.auth/me` routed to return no user, the auth gate shows sign-in.

## Order of work

1. Claude proposes the tooling and Bob approves it.
2. Claude collects the HTML and JSON fixtures.
3. Claude writes the ingestion unit tests (most valuable first).
4. Claude writes the API unit tests with the in-memory Cosmos fake.
5. Claude writes the web unit tests.
6. Claude sets up Playwright and writes the E2E specs.
7. Claude adds a CI step running `npm test` before ingestion, and updates the README's "Tested" row and `CLAUDE.md`.

## Done when

- `npm test` and `npm run test:e2e` pass locally.
- The README no longer says there's no test suite.
