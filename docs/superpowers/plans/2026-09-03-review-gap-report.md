# Review Gap Report Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the third lead magnet at `aurovi.ai/review-gap`: a visitor enters business name + ZIP + trade, confirms their Google listing, sees a free instant standings table of their Google review count against the 5 same-trade shops with the most reviews within ~10 miles, and unlocks the catch-up plan with an email.

**Architecture:** Same static-site pattern as `stitch/missed-calls/` and `stitch/demo-line/` (plain HTML + Tailwind CDN + vanilla JS, no build system), plus one new Vercel serverless function at `stitch/api/review-gap.js` that holds the Google Places key and the Supabase service-role key server-side. The function has two modes (`match`, `report`), calls Places API (New) and Supabase over REST with the global `fetch`, and caches results plus rate-limits report lookups in two new Supabase tables. The page renders standings from the function's payload, captures the lead with the public Supabase anon key exactly like `calc.js`, then reveals the plan client-side from the payload already in hand.

**Tech Stack:** Vanilla HTML/CSS/JS, Tailwind via CDN (`?plugins=forms,container-queries`), Fraunces/Inter via Google Fonts, Vercel Node serverless function (zero npm deps, Node 18+ global `fetch`, `node:crypto`), Google Places API (New) (`places.googleapis.com`), Supabase REST (`leads` insert with anon key from the browser; `review_gap_cache` + `review_gap_ratelimit` with the service-role key from the function).

**Spec:** `docs/superpowers/specs/2026-09-03-review-gap-report-design.md` (approved 2026-09-03). The plan argues from the spec; executors read both.

## Global Constraints

- **Zero em dashes in any user-facing copy.** Not one. Applies to page text, button labels, error messages, the ask script, the 30-day plan, code comments that render nowhere excepted. Style guide: `~/Documents/Projects/EB1-A Green Card/Final Merits/Guidance & Templates/anti-ai-writing-style-guide.md`. Also avoid the banned words (delve, leverage-as-verb, robust, comprehensive, showcase, foster, etc.) and the "not only X but also Y" / "from X to Y" structures.
- **Deploy-hold.** Everything happens on branch `wip/review-gap-report` (already checked out, one commit `376e220` for the spec). Do not open a PR, do not merge to `main`. Push the branch to `origin` for backup at the end (Task 7).
- **No new brand tokens.** The Tailwind config block, fonts, colors (`#D97706` primary, `#fafaf8` background), and `rounded-lg` (= 4px) buttons are inherited verbatim from `stitch/missed-calls/index.html`. Page background `#fafaf8`, no dark sections.
- **Form elements sized to content, not `w-full`.** Repo convention (`feedback_form_element_sizing` memory, documented in the repo's own CLAUDE.md). Business name gets a normal text width, ZIP is narrow (`w-24`), the trade select fits "Pest control", the submit button is centered with `px-10`.
- **No automated test suite in this repo.** Pure functions in the serverless file get real assertions via a plain-`node` script (`scripts/review-gap-smoke.js`, no test framework). Everything else is concrete manual/browser verification, noted per task.
- **US and English only.** Every Places request pins `regionCode: "US"` and `languageCode: "en"`.
- **Secrets never touch the repo or the browser.** `GOOGLE_PLACES_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `RATE_SALT` live only in the Vercel project env and a local `.env.local` (gitignored via `stitch/.gitignore`'s `.vercel` sibling; `.env.local` is already untracked). The browser only ever sees the public Supabase anon key, same as `calc.js` and `stitch/index.html`.
- **`source` / `source_name`:** `lm-review-gap-report` / `Review Gap Report`. New lead magnet, no `leads` schema change, answers go in `responses` (repo's hybrid model).
- **Supabase project:** ref `yzzftkgfxjbipylckxbj`, URL `https://yzzftkgfxjbipylckxbj.supabase.co`.
- **Google Cloud:** project `lead-magnets-aurovi` (number `929518154112`), Places API (New) enabled, key `Maps Platform API Key` (`b68ecbc2-a1b3-4578-b65b-9754249abcb5`) restricted to `places.googleapis.com` only, no referrer/IP restriction, `$15/mo` budget alert live. Already done. See `~/.claude/projects/-Users-arbazsurti-Documents-Projects-Business-Lead-Magnets/memory/project_review_gap_report.md`.

## Deviations from the spec

Two, both minor and additive. Called out here so they are not buried in a task.

1. **No Material Symbols icon font.** The spec's Layout note lists "Material Symbols for icons", but neither sibling page (`missed-calls`, `demo-line`) loads it and the standings table has no functional need for icons. Following sibling parity and the style guide's "formatting like salt": the visitor's row is marked with a bg highlight plus a text "You" pill, and star ratings render as the `★` glyph. No icon font is loaded. If Arbaz wants the icon font, it is a one-line stylesheet add later.
2. **The `report` payload carries four fields beyond the spec's listed shape:** `leaderName`, `leaderCount`, `competitorCount`, and `trade`. The spec's copy needs all four ("The leader has {leaderCount}", "only {n} other {trade} shops", share-link reload needs `trade`). They are additive, so the spec's consumers are unaffected; this note records the widening.

---

## File Structure

**Created:**

| File | Responsibility |
|---|---|
| `stitch/api/review-gap.js` | Vercel serverless function. Config (`TRADES`), pure helpers (`buildStandings`, `computeVelocity`, `cityFromAddress`, `normalizeCompetitor`, hashing, validation), Places API (New) call wrappers, Supabase REST wrappers (cache + rate limit), `runMatch`, `runReport`, and the request `handler`. Deploys as `/api/review-gap` (Vercel Root Directory is `stitch`). Zero npm deps. |
| `stitch/review-gap/index.html` | The landing page. Inherits the missed-calls Tailwind config block. Five sections revealed in order: intro + form, confirm match, standings, email unlock, the plan. Loads `report.js` last. |
| `stitch/review-gap/report.js` | Client logic. `CONFIG.TRADES` + `CONFIG.COPY` (the portability object), `API_BASE`, match flow, report flow, standings render, headline builder, lead capture (Supabase anon key, mirrors `calc.js`), plan render, `?place=&trade=` share-link handling. |
| `scripts/review-gap-smoke.js` | Repo-root Node script, no framework. `--unit` runs offline assertions on the pure functions. `--match` / `--report` (default: both) run live against the Places API using `.env.local`, print the payload, and assert its shape. |

**Modified:**

| File | Change |
|---|---|
| `~/Documents/Projects/Business/Lead Magnets/CLAUDE.md` | Task 7: add a Build-status table row for idea #7. |

**Not changed:** `stitch/vercel.json` (Vercel auto-detects `stitch/api/*.js`; the existing headers block is fine and the mic/camera Permissions-Policy is irrelevant here). `stitch/index.html` (this is a cold-email campaign page, not site nav; the spec does not ask for a homepage link). The `leads` table (no schema change).

---

### Task 1: Manual prerequisites (Arbaz)

**This task is not code and cannot be executed by an autonomous agent.** It is dashboard and SQL-editor work Arbaz does. Tasks 3, 4, 6, and 7's *live* verification steps are blocked on it; the *code* for every task can be written and unit-verified without it (the smoke script skips live checks when `.env.local` has no `GOOGLE_PLACES_KEY`, and the function degrades to "no cache / not rate-limited" when Supabase env vars are absent).

**Files:** None.

**Interfaces:**
- Produces: the two Supabase tables `review_gap_cache` and `review_gap_ratelimit`; five Vercel env vars in Production + Preview; five lines in the repo-root `.env.local`.

- [ ] **Step 1: Create the two Supabase tables**

  In the Supabase SQL editor for project `yzzftkgfxjbipylckxbj`, run this once (verbatim from the spec):

```sql
create table public.review_gap_cache (
  place_id    text        not null,   -- a real Place ID for kind='report'; "m:"+sha1(name|zip) for kind='match'
  kind        text        not null check (kind in ('match', 'report')),
  payload     jsonb       not null,
  fetched_at  timestamptz not null default now(),
  primary key (place_id, kind)
);

create table public.review_gap_ratelimit (
  ip_hash  text        not null,
  ts       timestamptz not null default now()
);
create index review_gap_ratelimit_ip_ts on public.review_gap_ratelimit (ip_hash, ts);

alter table public.review_gap_cache     enable row level security;
alter table public.review_gap_ratelimit enable row level security;
-- No policies for anon or authenticated. The Vercel function uses the service role key,
-- which bypasses RLS. Nothing else touches these tables.
```

- [ ] **Step 2: Add the Vercel env vars**

  Vercel project `aurovi` (team `arbaz-surtis-projects`), Settings > Environment Variables, add to **both Production and Preview**:

  | Var | Value |
  |---|---|
  | `GOOGLE_PLACES_KEY` | the `Maps Platform API Key` string from the `lead-magnets-aurovi` Google Cloud project |
  | `SUPABASE_URL` | `https://yzzftkgfxjbipylckxbj.supabase.co` |
  | `SUPABASE_SERVICE_ROLE_KEY` | the `service_role` key (already in n8n's credential store; Supabase > Settings > API) |
  | `REVIEW_GAP_ENABLED` | `true` |
  | `RATE_SALT` | any fixed random string, e.g. `openssl rand -hex 16` output |

- [ ] **Step 3: Populate `.env.local`**

  Append the same five to the repo-root `.env.local` (it already holds the two `VAPI_*` keys; leave those). Do not commit it, do not paste the key values into chat.

```
GOOGLE_PLACES_KEY=<the Maps Platform API Key>
SUPABASE_URL=https://yzzftkgfxjbipylckxbj.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<the service_role key>
REVIEW_GAP_ENABLED=true
RATE_SALT=<the same random string used in Vercel>
```

- [ ] **Step 4: Confirm the Vercel project is linked for `vercel dev`**

  `stitch/.vercel/project.json` already exists (`projectId: prj_wM0eT3quoNXIpc1Q2Iz1Z2QgDFS7`). Confirm `npx vercel --version` works, or install with `npm i -g vercel`. Task 6 uses `vercel dev` to serve the page and the function together on one origin.

---

### Task 2: Serverless file skeleton + pure functions, with a unit harness

Create `stitch/api/review-gap.js` with everything that has no network dependency: config, hashing, validation, `cityFromAddress`, `normalizeCompetitor`, `buildStandings`, `computeVelocity`, a `sendJson` helper, and a stub `handler` that returns 501 (so the module's public contract, `module.exports = handler`, is stable from here on). Create `scripts/review-gap-smoke.js` with an `.env.local` loader, a tiny `assert`, and offline unit assertions. This task's deliverable is `node scripts/review-gap-smoke.js --unit` passing.

**Files:**
- Create: `stitch/api/review-gap.js`
- Create: `scripts/review-gap-smoke.js`

**Interfaces:**
- Consumes: nothing (first files).
- Produces:
  - `module.exports = handler` (async `(req, res)`), plus `module.exports.default = handler`.
  - `module.exports._internal` object with: `TRADES`, `buildStandings(target, competitors) -> { you, competitors, standings, yourRank, fieldSize, gapToLeader, reviewsToPass, leaderName, leaderCount, competitorCount }`, `computeVelocity(reviews, gapToLeader, nowMs) -> { sampleSize, recentDate, oldestShownDate, estPerMonth|null, yearsToLeader|null, mode }`, `normalizeCompetitor(place) -> { placeId, name, rating, userRatingCount, businessStatus }`, `cityFromAddress(str) -> string`, `sha1(str)`, `sha256(str)`, `isFiveDigitZip(str) -> bool`, `round(n, places)`.
  - `target` shape consumed by `buildStandings`: `{ placeId, name, rating (number|null), userRatingCount (number, 0 if none) }`.
  - `computeVelocity` `mode` is one of `'rate' | 'recency' | 'none'`. `recentDate` / `oldestShownDate` are `YYYY-MM-DD` strings or `null`.

- [ ] **Step 1: Create `scripts/review-gap-smoke.js` with the harness and failing unit block**

```js
/* ============================================================
   Review Gap Report — smoke + unit checks (no test framework)
     node scripts/review-gap-smoke.js --unit           offline, pure-function assertions
     node scripts/review-gap-smoke.js --match --name "Bob's HVAC" --zip 30301
     node scripts/review-gap-smoke.js --report --name "Bob's HVAC" --zip 30301 --trade hvac
     node scripts/review-gap-smoke.js --name "Bob's HVAC" --zip 30301 --trade hvac   (match + report + cache)
   Live checks read GOOGLE_PLACES_KEY / SUPABASE_* from repo-root .env.local and skip
   themselves (with a printed SKIP line) when those are absent.
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');

function loadEnvLocal() {
  const p = path.join(__dirname, '..', '.env.local');
  if (!fs.existsSync(p)) return;
  for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

let failures = 0;
function assert(cond, msg) {
  if (cond) { console.log('  ok  ', msg); }
  else { console.error('  FAIL', msg); failures += 1; }
}

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) { out[key] = next; i += 1; } else { out[key] = true; }
    } else { out._.push(a); }
  }
  return out;
}

function unitTests() {
  const { buildStandings, computeVelocity, cityFromAddress } = require('../stitch/api/review-gap.js')._internal;

  console.log('buildStandings');
  const target = { placeId: 'YOU', name: 'You HVAC', rating: 4.6, userRatingCount: 47 };
  const comps = [
    { placeId: 'A', name: 'Comfort Air', rating: 4.8, userRatingCount: 412, businessStatus: 'OPERATIONAL' },
    { placeId: 'B', name: 'Bee Cool',    rating: 4.5, userRatingCount: 300, businessStatus: 'OPERATIONAL' },
    { placeId: 'C', name: 'Cee Heat',    rating: 4.2, userRatingCount: 100, businessStatus: 'OPERATIONAL' },
    { placeId: 'D', name: 'Dee HVAC',    rating: 4.9, userRatingCount: 90,  businessStatus: 'OPERATIONAL' },
    { placeId: 'E', name: 'Eee Air',     rating: 4.1, userRatingCount: 80,  businessStatus: 'OPERATIONAL' },
    { placeId: 'F', name: 'Eff Mech',    rating: 4.0, userRatingCount: 70,  businessStatus: 'OPERATIONAL' },
    { placeId: 'G', name: 'Closed Co',   rating: 3.0, userRatingCount: 999, businessStatus: 'CLOSED_PERMANENTLY' },
    { placeId: 'YOU', name: 'You HVAC dup', rating: 4.6, userRatingCount: 47, businessStatus: 'OPERATIONAL' },
  ];
  const s = buildStandings(target, comps);
  assert(s.competitors.length === 5, 'keeps only the top 5 competitors');
  assert(s.standings.length === 6, 'standings = you + 5');
  assert(s.yourRank === 6, 'you rank last with 47 reviews');
  assert(s.fieldSize === 6, 'fieldSize is 6');
  assert(s.gapToLeader === 365, 'gapToLeader = 412 - 47');
  assert(s.leaderName === 'Comfort Air' && s.leaderCount === 412, 'leader is Comfort Air / 412');
  assert(s.reviewsToPass.length === 5, 'a catch-up target for every shop above you');
  assert(s.reviewsToPass[0].name === 'Comfort Air' && s.reviewsToPass[0].count === 366, 'reviewsToPass count = 412 - 47 + 1');
  assert(!s.standings.some((x) => x.name === 'Closed Co'), 'CLOSED_PERMANENTLY shop is excluded');
  assert(s.standings.filter((x) => x.isYou).length === 1, 'own listing is not double-counted from the pool');
  assert(s.competitorCount === 6, 'competitorCount reflects the filtered pool size before truncation');

  console.log('buildStandings — zero-review target');
  const s0 = buildStandings({ placeId: 'YOU', name: 'New Co', rating: null, userRatingCount: undefined }, comps.slice(0, 5));
  assert(s0.you.userRatingCount === 0, 'missing userRatingCount coerces to 0');
  assert(s0.yourRank === s0.fieldSize, 'zero-review target ranks last');
  assert(s0.you.rating === null, 'missing rating coerces to null');

  console.log('computeVelocity');
  const now = Date.parse('2026-09-01T00:00:00Z');
  const t = (d) => ({ publishTime: d + 'T00:00:00Z' });
  const vRate = computeVelocity([t('2026-05-01'), t('2026-06-15'), t('2026-07-20'), t('2026-08-25')], 100, now);
  assert(vRate.mode === 'rate', '4 reviews over ~4 months -> rate mode');
  assert(vRate.sampleSize === 4, 'sampleSize is 4');
  assert(vRate.recentDate === '2026-08-25' && vRate.oldestShownDate === '2026-05-01', 'recent/oldest dates picked from the span');
  assert(vRate.estPerMonth > 0 && vRate.yearsToLeader > 0, 'rate and yearsToLeader are positive numbers');

  const vRecency = computeVelocity([t('2025-01-01'), t('2025-02-01')], 100, now);
  assert(vRecency.mode === 'recency', '2 reviews -> recency mode');
  assert(vRecency.estPerMonth === null && vRecency.yearsToLeader === null, 'recency mode has null rate');

  const vOld = computeVelocity([t('2019-01-01'), t('2019-02-01'), t('2019-03-01')], 100, now);
  assert(vOld.mode === 'recency', '3 reviews but span over 3 years -> recency mode');

  const vNone = computeVelocity([], 100, now);
  assert(vNone.mode === 'none' && vNone.recentDate === null, 'no reviews -> none mode');

  console.log('cityFromAddress');
  assert(cityFromAddress('123 Main St, Springfield, IL 62701, USA') === 'Springfield', 'parses city from a full US address');
  assert(cityFromAddress('Springfield, IL') === 'IL' || cityFromAddress('Springfield, IL') === 'Springfield', 'short address does not throw');
  assert(cityFromAddress('') === '', 'empty address -> empty string');
}

async function main() {
  loadEnvLocal();
  const args = parseArgs(process.argv);

  if (args.unit || args._.includes('unit')) {
    unitTests();
    console.log(failures ? `\n${failures} failure(s)` : '\nall unit checks passed');
    process.exit(failures ? 1 : 0);
  }

  // Live checks are added in Task 3 (match) and Task 4 (report). Until then:
  console.log('No --unit flag. Live match/report checks are added in Tasks 3 and 4.');
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
```

- [ ] **Step 2: Run the unit block and watch it fail**

Run: `node scripts/review-gap-smoke.js --unit`
Expected: FAIL — `Cannot find module '../stitch/api/review-gap.js'`.

- [ ] **Step 3: Create `stitch/api/review-gap.js` with config, pure functions, `sendJson`, and a stub handler**

```js
/* ============================================================
   Review Gap Report — server function
   Lead magnet for aurovi.ai/review-gap
   ============================================================

   Vercel serverless function. Deploys as /api/review-gap because the
   Vercel project's Root Directory is `stitch`. Zero npm dependencies:
   Node 18+ global fetch and node:crypto, and Supabase over its REST API
   with the service-role key.

   Two modes, chosen by the `mode` field in the POSTed JSON body:
     match  -> Google Text Search, returns candidate listings to confirm
     report -> Place Details + Nearby Search, returns the standings payload

   GOOGLE_PLACES_KEY and SUPABASE_SERVICE_ROLE_KEY are read from the
   function environment (Vercel env vars, or .env.local via `vercel dev`).
   They are never sent to the browser.
*/
'use strict';

const crypto = require('crypto');

// ---------- Trade config — mirrors CONFIG.TRADES in stitch/review-gap/report.js ----------
// Retarget the magnet at a different avatar by changing this object (and the one
// in report.js). Nothing else in this file is trade-specific.
const TRADES = {
  hvac:       { primaryType: 'hvac_contractor',     searchLabel: 'HVAC contractor' },
  plumbing:   { primaryType: 'plumber',             searchLabel: 'plumber' },
  electrical: { primaryType: 'electrician',         searchLabel: 'electrician' },
  pest:       { primaryType: 'pest_control_service', searchLabel: 'pest control' },
};

const MATCH_TTL_MS   = 2  * 24 * 60 * 60 * 1000;   // match cache: 2 days
const REPORT_TTL_MS  = 10 * 24 * 60 * 60 * 1000;   // report cache: 10 days
const RATE_WINDOW_MS = 60 * 60 * 1000;             // rate-limit window: 1 hour
const RATE_MAX       = 10;                          // report lookups per IP per hour
const RADIUS_10MI    = 16093;
const RADIUS_20MI    = 32187;
const MONTH_MS       = 30.4 * 24 * 60 * 60 * 1000;
const YEAR_MS        = 365.25 * 24 * 60 * 60 * 1000;

const PLACES_BASE = 'https://places.googleapis.com/v1';
const MASK_TEXT_MATCH        = 'places.id,places.displayName,places.formattedAddress,places.primaryType,places.primaryTypeDisplayName,places.location,places.rating,places.userRatingCount,places.businessStatus';
const MASK_DETAILS           = 'id,displayName,formattedAddress,primaryType,location,rating,userRatingCount,businessStatus,reviews';
const MASK_NEARBY            = 'places.id,places.displayName,places.rating,places.userRatingCount,places.businessStatus';
const MASK_TEXT_COMPETITORS  = 'places.id,places.displayName,places.location,places.rating,places.userRatingCount,places.businessStatus';

// ---------- pure helpers ----------
function sha1(s)   { return crypto.createHash('sha1').update(String(s)).digest('hex'); }
function sha256(s) { return crypto.createHash('sha256').update(String(s)).digest('hex'); }
function isFiveDigitZip(s) { return /^\d{5}$/.test(String(s == null ? '' : s).trim()); }
function round(n, places) { const f = Math.pow(10, places); return Math.round(n * f) / f; }

function displayNameText(dn) {
  if (!dn) return '';
  return typeof dn === 'string' ? dn : (dn.text || '');
}

function cityFromAddress(addr) {
  // "123 Main St, Springfield, IL 62701, USA" -> "Springfield"
  const parts = String(addr || '').split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 4) return parts[parts.length - 3];
  if (parts.length >= 2) return parts[1];
  return parts[0] || '';
}

function normalizeCompetitor(p) {
  return {
    placeId: p.id || null,
    name: displayNameText(p.displayName),
    rating: typeof p.rating === 'number' ? p.rating : null,
    userRatingCount: typeof p.userRatingCount === 'number' ? p.userRatingCount : null,
    businessStatus: p.businessStatus || null,
  };
}

// Build the standings from a confirmed target and a raw competitor pool.
// The pool may contain the target itself, closed shops, entries missing a
// review count, and duplicates. This filters, dedupes, sorts by review
// count, and keeps the top 5.
function buildStandings(target, competitors) {
  const seen = new Set();
  const clean = [];
  for (const c of competitors) {
    if (!c.placeId || c.placeId === target.placeId) continue;
    if (c.businessStatus !== 'OPERATIONAL') continue;
    if (typeof c.userRatingCount !== 'number') continue;
    if (seen.has(c.placeId)) continue;
    seen.add(c.placeId);
    clean.push(c);
  }

  const ranked = clean.slice().sort((a, b) => b.userRatingCount - a.userRatingCount);
  const competitorCount = ranked.length;
  const top5 = ranked.slice(0, 5);

  const you = {
    placeId: target.placeId,
    name: target.name,
    rating: typeof target.rating === 'number' ? target.rating : null,
    userRatingCount: typeof target.userRatingCount === 'number' ? target.userRatingCount : 0,
  };

  const standings = [you, ...top5]
    .slice()
    .sort((a, b) => b.userRatingCount - a.userRatingCount)
    .map((row) => ({
      name: row.name,
      rating: typeof row.rating === 'number' ? row.rating : null,
      userRatingCount: row.userRatingCount,
      isYou: row.placeId === target.placeId,
    }));

  const yourRank = standings.findIndex((row) => row.isYou) + 1;
  const fieldSize = standings.length;
  const leader = standings[0];
  const gapToLeader = Math.max(0, leader.userRatingCount - you.userRatingCount);
  const reviewsToPass = standings
    .filter((row) => !row.isYou && row.userRatingCount > you.userRatingCount)
    .map((row) => ({ name: row.name, count: row.userRatingCount - you.userRatingCount + 1 }));

  return {
    you,
    competitors: top5.map((c) => ({ name: c.name, rating: c.rating, userRatingCount: c.userRatingCount })),
    standings,
    yourRank,
    fieldSize,
    gapToLeader,
    reviewsToPass,
    leaderName: leader.name,
    leaderCount: leader.userRatingCount,
    competitorCount,
  };
}

// Estimate review pace from the up-to-5 relevance-ordered reviews Places (New)
// returns. This is the softest number in the report; copy frames it as a rough
// read, not a rate. mode: 'rate' | 'recency' | 'none'.
function computeVelocity(reviews, gapToLeader, nowMs) {
  const times = (reviews || [])
    .map((r) => (r && r.publishTime ? Date.parse(r.publishTime) : NaN))
    .filter((t) => !Number.isNaN(t))
    .sort((a, b) => a - b);

  const sampleSize = times.length;
  if (sampleSize === 0) {
    return { sampleSize: 0, recentDate: null, oldestShownDate: null, estPerMonth: null, yearsToLeader: null, mode: 'none' };
  }

  const oldest = times[0];
  const newest = times[times.length - 1];
  const recentDate = new Date(newest).toISOString().slice(0, 10);
  const oldestShownDate = new Date(oldest).toISOString().slice(0, 10);

  if (sampleSize >= 3 && (nowMs - oldest) < 3 * YEAR_MS) {
    const months = Math.max((nowMs - oldest) / MONTH_MS, 1);
    const estPerMonth = sampleSize / months;
    const yearsToLeader = estPerMonth > 0 ? gapToLeader / (estPerMonth * 12) : null;
    return {
      sampleSize,
      recentDate,
      oldestShownDate,
      estPerMonth: round(estPerMonth, 2),
      yearsToLeader: yearsToLeader == null ? null : round(yearsToLeader, 1),
      mode: 'rate',
    };
  }

  return { sampleSize, recentDate, oldestShownDate, estPerMonth: null, yearsToLeader: null, mode: 'recency' };
}

// ---------- response helper ----------
function sendJson(res, status, obj) {
  const payload = JSON.stringify(obj);
  res.setHeader('Content-Type', 'application/json');
  if (typeof res.status === 'function') { res.status(status).send(payload); }
  else { res.statusCode = status; res.end(payload); }
}

// ---------- handler (filled in Task 3) ----------
async function handler(req, res) {
  return sendJson(res, 501, { error: 'not_implemented' });
}

module.exports = handler;
module.exports.default = handler;
module.exports._internal = {
  TRADES, buildStandings, computeVelocity, normalizeCompetitor, cityFromAddress,
  displayNameText, sha1, sha256, isFiveDigitZip, round,
};
```

- [ ] **Step 4: Run the unit block and watch it pass**

Run: `node scripts/review-gap-smoke.js --unit`
Expected: PASS — every `ok` line prints, ends with `all unit checks passed`, exit 0.

- [ ] **Step 5: Commit**

```bash
cd "/Users/arbazsurti/Documents/Projects/Business/Arbaz - Company Website"
git add stitch/api/review-gap.js scripts/review-gap-smoke.js
git commit -m "Add review-gap serverless skeleton: config, pure functions, unit harness"
```

---

### Task 3: Places + Supabase plumbing, `runMatch`, and the real handler

Fill in the network layer: Places API (New) call wrappers, Supabase REST wrappers (cache + rate limit, both fail-open when Supabase env vars are absent), `makeDeps`, `runMatch`, and the real `handler` routing `match` here (report returns 501 until Task 4). Extend the smoke script with a live `--match` check.

**Files:**
- Modify: `stitch/api/review-gap.js`
- Modify: `scripts/review-gap-smoke.js`

**Interfaces:**
- Consumes: `TRADES`, `sha1`, `sha256`, `isFiveDigitZip`, `displayNameText`, `sendJson`, the mask constants, and the TTL/window constants from Task 2.
- Produces:
  - `makeDeps() -> { fetch, googleKey, supabaseUrl, supabaseKey, rateSalt, now (fn -> ms), log (fn) }` reading `process.env`.
  - `runMatch(deps, { business_name, zip }) -> { status, body }`. `body` on success is `{ candidates: [ { placeId, name, address, primaryType, primaryTypeLabel } ], cached? }`; on bad input `{ error: 'bad_input', message }` with status 400; on Places failure `{ error: 'lookup_unavailable' }` with status 502.
  - `handler` now: `405` for non-POST, `503` `{ error: 'disabled' }` when `REVIEW_GAP_ENABLED !== 'true'` or `GOOGLE_PLACES_KEY` is empty, `400 { error: 'bad_json' }` on unparseable body, routes `mode: 'match'` to `runMatch`, `mode: 'report'` still returns `501`, anything else `400 { error: 'bad_mode' }`.
  - `module.exports._internal` gains `runMatch`, `makeDeps`.

- [ ] **Step 1: Add the network layer and `runMatch` to `stitch/api/review-gap.js`**

  Insert this block **after** `computeVelocity` and **before** `sendJson`:

```js
// ---------- Places API (New) ----------
async function placesFetch(deps, urlPath, { method = 'POST', mask, body } = {}) {
  const res = await deps.fetch(PLACES_BASE + urlPath, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': deps.googleKey,
      'X-Goog-FieldMask': mask,
    },
    body: method === 'POST' ? JSON.stringify(body || {}) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch (e) { /* leave null */ }
  if (!res.ok) {
    const err = new Error('places_error_' + res.status);
    err.status = res.status;
    err.detail = json || text;
    throw err;
  }
  return json || {};
}

function textSearch(deps, textQuery, mask, maxResultCount) {
  return placesFetch(deps, '/places:searchText', {
    mask,
    body: { textQuery, maxResultCount, regionCode: 'US', languageCode: 'en' },
  });
}

function placeDetails(deps, placeId) {
  return placesFetch(deps, '/places/' + encodeURIComponent(placeId), { method: 'GET', mask: MASK_DETAILS });
}

function nearbySearch(deps, center, radius, primaryType) {
  return placesFetch(deps, '/places:searchNearby', {
    mask: MASK_NEARBY,
    body: {
      includedPrimaryTypes: [primaryType],
      maxResultCount: 20,
      rankPreference: 'POPULARITY',
      locationRestriction: { circle: { center, radius } },
    },
  });
}

// ---------- Supabase REST (service-role key; RLS is bypassed) ----------
async function sbRequest(deps, method, pathAndQuery, { body, prefer } = {}) {
  const headers = {
    apikey: deps.supabaseKey,
    Authorization: 'Bearer ' + deps.supabaseKey,
    'Content-Type': 'application/json',
  };
  if (prefer) headers.Prefer = prefer;
  const res = await deps.fetch(deps.supabaseUrl + '/rest/v1/' + pathAndQuery, {
    method,
    headers,
    body: body != null ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) {
    const err = new Error('supabase_error_' + res.status);
    err.status = res.status;
    err.detail = text;
    throw err;
  }
  return text ? JSON.parse(text) : null;
}

// Cache and rate limit both fail open: if Supabase is not configured or errors,
// the report still runs, it just loses caching / throttling for that call.
async function cacheGet(deps, placeId, kind, ttlMs) {
  if (!deps.supabaseUrl || !deps.supabaseKey) return null;
  try {
    const cutoff = new Date(deps.now() - ttlMs).toISOString();
    const rows = await sbRequest(
      deps,
      'GET',
      'review_gap_cache?place_id=eq.' + encodeURIComponent(placeId) +
        '&kind=eq.' + kind +
        '&fetched_at=gt.' + encodeURIComponent(cutoff) +
        '&select=payload&limit=1',
    );
    return rows && rows.length ? rows[0].payload : null;
  } catch (e) {
    deps.log('cacheGet failed:', e.message);
    return null;
  }
}

async function cachePut(deps, placeId, kind, payload) {
  if (!deps.supabaseUrl || !deps.supabaseKey) return;
  try {
    await sbRequest(deps, 'POST', 'review_gap_cache', {
      body: { place_id: placeId, kind, payload, fetched_at: new Date(deps.now()).toISOString() },
      prefer: 'resolution=merge-duplicates,return=minimal',
    });
  } catch (e) {
    deps.log('cachePut failed:', e.message);
  }
}

async function rateLimited(deps, ipHash) {
  if (!deps.supabaseUrl || !deps.supabaseKey) return false;
  try {
    const cutoff = new Date(deps.now() - RATE_WINDOW_MS).toISOString();
    const rows = await sbRequest(
      deps,
      'GET',
      'review_gap_ratelimit?ip_hash=eq.' + encodeURIComponent(ipHash) +
        '&ts=gt.' + encodeURIComponent(cutoff) +
        '&select=ip_hash&limit=' + (RATE_MAX + 1),
    );
    if (rows && rows.length >= RATE_MAX) return true;
    await sbRequest(deps, 'POST', 'review_gap_ratelimit', { body: { ip_hash: ipHash }, prefer: 'return=minimal' });
    if (Math.random() < 0.05) {
      const old = new Date(deps.now() - 24 * 60 * 60 * 1000).toISOString();
      sbRequest(deps, 'DELETE', 'review_gap_ratelimit?ts=lt.' + encodeURIComponent(old), { prefer: 'return=minimal' })
        .catch(() => { /* opportunistic sweep, ignore */ });
    }
    return false;
  } catch (e) {
    deps.log('rateLimited check failed:', e.message);
    return false;
  }
}

// ---------- modes ----------
async function runMatch(deps, body) {
  const q = String(body.business_name || '').trim();
  const zip = String(body.zip || '').trim();
  if (!q || !isFiveDigitZip(zip)) {
    return { status: 400, body: { error: 'bad_input', message: 'Enter a business name and a 5 digit ZIP.' } };
  }

  const matchKey = 'm:' + sha1(q.toLowerCase() + '|' + zip);
  const cached = await cacheGet(deps, matchKey, 'match', MATCH_TTL_MS);
  if (cached) return { status: 200, body: { candidates: cached, cached: true } };

  let data;
  try {
    data = await textSearch(deps, q + ' ' + zip, MASK_TEXT_MATCH, 5);
  } catch (e) {
    deps.log('match textSearch failed:', e.status, JSON.stringify(e.detail));
    return { status: 502, body: { error: 'lookup_unavailable' } };
  }

  const candidates = (data.places || []).map((p) => ({
    placeId: p.id,
    name: displayNameText(p.displayName),
    address: p.formattedAddress || '',
    primaryType: p.primaryType || '',
    primaryTypeLabel: displayNameText(p.primaryTypeDisplayName),
  }));
  await cachePut(deps, matchKey, 'match', candidates);
  return { status: 200, body: { candidates } };
}

// ---------- deps ----------
function makeDeps() {
  return {
    fetch: globalThis.fetch,
    googleKey: process.env.GOOGLE_PLACES_KEY || '',
    supabaseUrl: process.env.SUPABASE_URL || '',
    supabaseKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
    rateSalt: process.env.RATE_SALT || '',
    now: () => Date.now(),
    log: (...a) => console.warn('[review-gap]', ...a),
  };
}
```

- [ ] **Step 2: Replace the stub handler with the real one**

  Replace the `// ---------- handler (filled in Task 3) ----------` block and its stub `handler` with:

```js
// ---------- handler ----------
async function handler(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'method_not_allowed' });
  if (process.env.REVIEW_GAP_ENABLED !== 'true') return sendJson(res, 503, { error: 'disabled' });

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body || '{}'); } catch (e) { return sendJson(res, 400, { error: 'bad_json' }); }
  }
  if (!body || typeof body !== 'object') body = {};

  const deps = makeDeps();
  if (!deps.googleKey) return sendJson(res, 503, { error: 'disabled' });

  try {
    if (body.mode === 'match') {
      const r = await runMatch(deps, body);
      return sendJson(res, r.status, r.body);
    }
    if (body.mode === 'report') {
      return sendJson(res, 501, { error: 'not_implemented' });
    }
    return sendJson(res, 400, { error: 'bad_mode' });
  } catch (e) {
    deps.log('unhandled:', (e && e.stack) || e);
    return sendJson(res, 500, { error: 'server_error' });
  }
}
```

- [ ] **Step 3: Widen the `_internal` export**

  Change the `module.exports._internal = { ... }` object to also include `runMatch` and `makeDeps`:

```js
module.exports._internal = {
  TRADES, buildStandings, computeVelocity, normalizeCompetitor, cityFromAddress,
  displayNameText, sha1, sha256, isFiveDigitZip, round,
  runMatch, makeDeps,
};
```

- [ ] **Step 4: Add the live `--match` check to `scripts/review-gap-smoke.js`**

  Replace the `main()` function's "Live checks are added in Tasks 3 and 4" placeholder branch with:

```js
  const need = (k) => {
    if (!process.env[k]) { console.log('SKIP live checks: ' + k + ' not in .env.local'); return false; }
    return true;
  };
  if (!need('GOOGLE_PLACES_KEY')) process.exit(0);

  const { runMatch, runReport, makeDeps } = require('../stitch/api/review-gap.js')._internal;
  const deps = makeDeps();
  const name = args.name || "Bob's HVAC";
  const zip = args.zip || '30301';
  const trade = args.trade || 'hvac';

  const wantMatch = args.match || args._.includes('match') || (!args.report && !args._.includes('report'));
  const wantReport = args.report || args._.includes('report') || (!args.match && !args._.includes('match'));

  let placeId = args.place || null;

  if (wantMatch) {
    console.log('\n--- match ---');
    const m = await runMatch(deps, { business_name: name, zip });
    console.log('status', m.status);
    console.log(JSON.stringify(m.body, null, 2));
    assert(m.status === 200, 'match returns 200');
    assert(Array.isArray(m.body.candidates), 'match body has a candidates array');
    if (m.body.candidates && m.body.candidates.length) {
      assert(m.body.candidates.every((c) => c.placeId && c.name), 'every candidate has a placeId and name');
      if (!placeId) placeId = m.body.candidates[0].placeId;
    } else {
      console.log('(match returned zero candidates — expected for a made-up name; report step needs --place)');
    }
  }

  if (wantReport && !placeId) {
    console.log('\nSKIP report: no placeId (pass --place <id> or use a real --name/--zip that matches)');
  } else if (wantReport) {
    console.log('\n--- report --- (added in Task 4)');
  }

  console.log(failures ? `\n${failures} failure(s)` : '\nall checks passed');
  process.exit(failures ? 1 : 0);
```

- [ ] **Step 5: Verify — unit still green, live match works if a key is present**

Run: `node scripts/review-gap-smoke.js --unit`
Expected: PASS (unchanged from Task 2).

Run: `node scripts/review-gap-smoke.js --match --name "<a real local HVAC business>" --zip <its ZIP>`
Expected (only if `.env.local` has `GOOGLE_PLACES_KEY`, i.e. Task 1 is done): prints a candidate list, all assertions `ok`. If the key is absent: prints `SKIP live checks: GOOGLE_PLACES_KEY not in .env.local` and exits 0. Both outcomes are acceptable for this task — the code is what is under review; live confirmation can follow Task 1.

- [ ] **Step 6: Commit**

```bash
cd "/Users/arbazsurti/Documents/Projects/Business/Arbaz - Company Website"
git add stitch/api/review-gap.js scripts/review-gap-smoke.js
git commit -m "Add Places/Supabase plumbing, match mode, and request handler to review-gap function"
```

---

### Task 4: `runReport` — Place Details, Nearby, radius retry, Text Search fallback, cache, rate limit

Add the second mode. This is the meatiest task: it orchestrates the paid Places calls, applies the spec's filter and radius-retry rules, falls back to Text Search when a `primaryType` is thin, runs the pure `buildStandings` / `computeVelocity` from Task 2, assembles the payload, and caches it. Then extend the smoke script with a live `--report` check plus a cache-hit assertion.

**Files:**
- Modify: `stitch/api/review-gap.js`
- Modify: `scripts/review-gap-smoke.js`

**Interfaces:**
- Consumes: `placeDetails`, `nearbySearch`, `textSearch`, `normalizeCompetitor`, `buildStandings`, `computeVelocity`, `cityFromAddress`, `cacheGet`, `cachePut`, `rateLimited`, `TRADES`, `MASK_TEXT_COMPETITORS`, `RADIUS_10MI`, `RADIUS_20MI`, `REPORT_TTL_MS`.
- Produces:
  - `runReport(deps, { placeId, trade, ipHash }) -> { status, body }`.
    - `400 { error: 'bad_input' }` if `placeId` is empty or `trade` is not a `TRADES` key.
    - `429 { error: 'rate_limited' }` if `rateLimited` returns true.
    - `502 { error: 'lookup_unavailable' }` if Place Details fails or returns no `location`, or if every Nearby/Text-Search call throws.
    - `200` with the payload otherwise. Payload keys: `you { name, rating, userRatingCount, placeId }`, `competitors [ { name, rating, userRatingCount } ]` (<= 5, ranked), `standings [ { name, rating, userRatingCount, isYou } ]`, `yourRank`, `fieldSize`, `gapToLeader`, `reviewsToPass [ { name, count } ]` (shops above you only), `velocity { sampleSize, recentDate, oldestShownDate, estPerMonth|null, yearsToLeader|null, mode, note }`, `leaderName`, `leaderCount`, `competitorCount`, `trade`, `radiusMiles` (10 or 20), `fetchedAt` (ISO). A cache hit adds `cached: true`.
  - `handler`'s `report` branch now calls `runReport` with `ipHash = sha256(clientIp + deps.rateSalt)` where `clientIp` is the first entry of `x-forwarded-for` (or `'unknown'`).
  - `module.exports._internal` gains `runReport`.

- [ ] **Step 1: Add `runReport` to `stitch/api/review-gap.js`**

  Insert immediately after `runMatch`:

```js
async function runReport(deps, body) {
  const placeId = String(body.placeId || '').trim();
  const trade = String(body.trade || '').trim();
  if (!placeId || !TRADES[trade]) return { status: 400, body: { error: 'bad_input' } };

  // 1. Rate limit — before the cache, per spec: every report lookup counts.
  if (await rateLimited(deps, body.ipHash)) {
    return { status: 429, body: { error: 'rate_limited' } };
  }

  // 2. Cache.
  const cached = await cacheGet(deps, placeId, 'report', REPORT_TTL_MS);
  if (cached) return { status: 200, body: Object.assign({}, cached, { cached: true }) };

  // 3. Target details.
  let details;
  try {
    details = await placeDetails(deps, placeId);
  } catch (e) {
    deps.log('placeDetails failed:', e.status, JSON.stringify(e.detail));
    return { status: 502, body: { error: 'lookup_unavailable' } };
  }
  const target = {
    placeId: details.id || placeId,
    name: displayNameText(details.displayName),
    rating: typeof details.rating === 'number' ? details.rating : null,
    userRatingCount: typeof details.userRatingCount === 'number' ? details.userRatingCount : 0,
    address: details.formattedAddress || '',
    location: details.location || null,
  };
  if (!target.location) return { status: 502, body: { error: 'lookup_unavailable' } };

  // 4. Competitor pool: Nearby at 10mi, retry at 20mi, then Text Search fallback.
  const primaryType = TRADES[trade].primaryType;
  const passesFilter = (c) =>
    c.placeId && c.placeId !== target.placeId && c.businessStatus === 'OPERATIONAL' && typeof c.userRatingCount === 'number';

  let radiusMiles = 10;
  let pool = [];
  try {
    const near10 = await nearbySearch(deps, target.location, RADIUS_10MI, primaryType);
    pool = (near10.places || []).map(normalizeCompetitor);

    if (pool.filter(passesFilter).length < 5) {
      radiusMiles = 20;
      const near20 = await nearbySearch(deps, target.location, RADIUS_20MI, primaryType);
      pool = (near20.places || []).map(normalizeCompetitor);
    }

    if (pool.filter(passesFilter).length < 5) {
      const city = cityFromAddress(target.address);
      if (city) {
        const ts = await textSearch(deps, TRADES[trade].searchLabel + ' near ' + city, MASK_TEXT_COMPETITORS, 20);
        const merged = new Map();
        for (const c of pool.concat((ts.places || []).map(normalizeCompetitor))) {
          if (c.placeId) merged.set(c.placeId, c);
        }
        pool = Array.from(merged.values());
      }
    }
  } catch (e) {
    deps.log('competitor lookup failed:', e.status, JSON.stringify(e.detail));
    return { status: 502, body: { error: 'lookup_unavailable' } };
  }

  // 5. Standings + velocity (pure).
  const s = buildStandings(target, pool);
  const velocity = computeVelocity(details.reviews, s.gapToLeader, deps.now());
  velocity.note = 'Google shows at most a handful of reviews per business, so this is a rough read, not an exact rate.';

  const payload = {
    you: { name: s.you.name, rating: s.you.rating, userRatingCount: s.you.userRatingCount, placeId: s.you.placeId },
    competitors: s.competitors,
    standings: s.standings,
    yourRank: s.yourRank,
    fieldSize: s.fieldSize,
    gapToLeader: s.gapToLeader,
    reviewsToPass: s.reviewsToPass,
    velocity,
    leaderName: s.leaderName,
    leaderCount: s.leaderCount,
    competitorCount: s.competitorCount,
    trade,
    radiusMiles,
    fetchedAt: new Date(deps.now()).toISOString(),
  };

  await cachePut(deps, placeId, 'report', payload);
  return { status: 200, body: payload };
}
```

- [ ] **Step 2: Wire `report` into the handler**

  In `handler`, replace the `report` branch:

```js
    if (body.mode === 'report') {
      return sendJson(res, 501, { error: 'not_implemented' });
    }
```

  with:

```js
    if (body.mode === 'report') {
      const clientIp = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
      const ipHash = sha256(clientIp + deps.rateSalt);
      const r = await runReport(deps, { placeId: body.placeId, trade: body.trade, ipHash });
      return sendJson(res, r.status, r.body);
    }
```

- [ ] **Step 3: Add `runReport` to `_internal`**

```js
module.exports._internal = {
  TRADES, buildStandings, computeVelocity, normalizeCompetitor, cityFromAddress,
  displayNameText, sha1, sha256, isFiveDigitZip, round,
  runMatch, runReport, makeDeps,
};
```

- [ ] **Step 4: Fill in the live `--report` block in `scripts/review-gap-smoke.js`**

  Replace the `console.log('\n--- report --- (added in Task 4)');` line with:

```js
    console.log('\n--- report ---');
    const r1 = await runReport(deps, { placeId, trade, ipHash: 'smoke-' + Date.now() });
    console.log('status', r1.status);
    console.log(JSON.stringify(r1.body, null, 2));
    assert(r1.status === 200, 'report returns 200');
    const p = r1.body;
    assert(p.yourRank >= 1 && p.yourRank <= p.fieldSize, 'yourRank is within 1..fieldSize');
    assert(Array.isArray(p.competitors) && p.competitors.length <= 5, 'at most 5 competitors');
    assert(p.standings.length === p.fieldSize, 'standings length matches fieldSize');
    assert(p.standings.filter((row) => row.isYou).length === 1, 'exactly one standings row is you');
    assert(p.reviewsToPass.every((x) => x.count > 0), 'every reviewsToPass entry is a positive count');
    assert(p.reviewsToPass.length === Math.max(0, p.yourRank - 1), 'one catch-up target per shop ranked above you');
    assert(p.velocity && ['rate', 'recency', 'none'].includes(p.velocity.mode), 'velocity has a valid mode');
    assert([10, 20].includes(p.radiusMiles), 'radiusMiles is 10 or 20');
    assert(p.trade === trade, 'payload echoes the trade');

    if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      const r2 = await runReport(deps, { placeId, trade, ipHash: 'smoke-' + Date.now() });
      assert(r2.body.cached === true, 'a second identical report is served from cache');
    } else {
      console.log('SKIP cache-hit check: SUPABASE_* not in .env.local');
    }
```

- [ ] **Step 5: Verify**

Run: `node scripts/review-gap-smoke.js --unit`
Expected: PASS (unchanged).

Run: `node scripts/review-gap-smoke.js --name "<real local HVAC business>" --zip <ZIP> --trade hvac`
Expected (Task 1 done): match prints candidates, report prints a full payload, every assertion `ok`, and the cache-hit assertion passes on the second call. Eyeball the payload: your review count and the competitors' counts should look right for that market, `radiusMiles` should usually be 10, `velocity.mode` is typically `rate` or `recency`.
Expected (Task 1 not done): `SKIP live checks: GOOGLE_PLACES_KEY not in .env.local`, exit 0.

- [ ] **Step 6: Verify an edge — a made-up business**

Run: `node scripts/review-gap-smoke.js --match --name "Zzzq Nonexistent Plumbing Xyz" --zip 30301`
Expected (Task 1 done): `match` returns `200` with `candidates: []` and the script prints the "zero candidates" note. This is the not-found path the page turns into the "check the spelling" message.

- [ ] **Step 7: Commit**

```bash
cd "/Users/arbazsurti/Documents/Projects/Business/Arbaz - Company Website"
git add stitch/api/review-gap.js scripts/review-gap-smoke.js
git commit -m "Add report mode: details, nearby, radius retry, text-search fallback, cache"
```

---

### Task 5: The landing page markup

Create `stitch/review-gap/index.html`. Inherit the missed-calls Tailwind config block verbatim. Lay out the five sections with the exact element IDs `report.js` binds to in Task 6. Sections 2 through 5 start `hidden`.

**Files:**
- Create: `stitch/review-gap/index.html`

**Interfaces:**
- Consumes: nothing.
- Produces the DOM contract for Task 6's `report.js`:
  - `#rg-form` with fields `business_name` (text, required), `zip` (text, `inputmode="numeric"`, `pattern="\d{5}"`, `maxlength="5"`, required), `trade` (select: `hvac`/`plumbing`/`electrical`/`pest`); submit button inside it. `#rg-form-wrap` wraps the intro + form. `#rg-form-error` is an empty `<p>` for messages.
  - `#rg-confirm` (hidden) containing `#rg-candidates` (empty `<div>` for the injected radio list) and `#rg-confirm-error`.
  - `#rg-standings` (hidden) containing `#rg-standings-table` (empty `<div>`, table injected), `#rg-headline` (empty `<p>`), `#rg-thin-note` (empty `<p>`).
  - `#rg-email-wrap` (hidden) containing `#rg-email-form` with fields `first_name` (text, optional), `email` (email, required), `hp_check` (text, off-screen honeypot); a submit button; `#rg-email-error`.
  - `#rg-plan` (hidden) containing `#rg-catchup`, `#rg-velocity`, `#rg-ask-script`, `#rg-plan-30`, `#rg-bridge` (all empty containers).
  - Loads `report.js` with a plain `<script src="report.js">` as the last body element.

- [ ] **Step 1: Write `stitch/review-gap/index.html`**

```html
<!DOCTYPE html>
<html class="light" lang="en"><head>
<meta charset="utf-8"/>
<meta content="width=device-width, initial-scale=1.0" name="viewport"/>
<title>Review Gap Report | Aurovi</title>
<meta name="description" content="See where your Google review count ranks against the top shops in your trade nearby. Free standings, no email to see them."/>
<script src="https://cdn.tailwindcss.com?plugins=forms,container-queries"></script>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,100..900;1,9..144,100..900&amp;family=Inter:wght@100..900&amp;display=swap" rel="stylesheet"/>
<style>
        body {
            font-family: 'Inter', sans-serif;
            background-color: #fafaf8;
            color: #1d1c17;
            -webkit-font-smoothing: antialiased;
        }
        .font-serif { font-family: 'Fraunces', serif; }
    </style>
<script id="tailwind-config">
      tailwind.config = {
        darkMode: "class",
        theme: {
          extend: {
            colors: {
              "primary": "#D97706",
              "on-primary": "#ffffff",
              "secondary": "#9a4614",
              "background": "#fafaf8",
              "on-surface": "#1d1c17",
              "on-surface-variant": "#554336",
              "surface-container": "#f2ede5",
              "surface-container-low": "#f8f3eb",
              "surface-container-high": "#ece8e0",
              "surface-container-highest": "#e7e2da",
              "surface-container-lowest": "#ffffff",
              "outline-variant": "#dbc2b0",
              "primary-container": "#D97706",
            },
            fontFamily: {
              "headline": ["Fraunces", "serif"],
              "body": ["Inter", "sans-serif"],
              "label": ["Inter", "sans-serif"]
            },
            borderRadius: {"DEFAULT": "0.125rem", "lg": "0.25rem", "xl": "0.5rem", "full": "0.75rem"},
          },
        },
      }
    </script>
</head>
<body class="bg-background text-on-surface">

<!-- Minimal header — campaign page, no site nav, no competing CTAs. -->
<header class="max-w-7xl mx-auto px-5 md:px-12 py-6">
  <a href="https://aurovi.ai" class="flex items-center gap-1 w-fit">
    <svg width="32" height="32" viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <path d="M 32.1 13 A 14 14 0 1 1 7.9 13" stroke="#1F1A14" stroke-width="5" stroke-linecap="round"/>
      <path d="M 7.9 13 A 14 14 0 0 1 32.1 13" stroke="#D97706" stroke-width="5" stroke-linecap="round"/>
    </svg>
    <span class="text-2xl font-serif font-bold text-primary">Aurovi</span>
  </a>
</header>

<main class="max-w-3xl mx-auto px-5 md:px-12 pb-16">

  <!-- 1. Intro + form -->
  <div id="rg-form-wrap">
    <div class="mb-8 md:mb-10">
      <p class="text-xs font-label font-bold tracking-widest uppercase text-primary/60 mb-3">REVIEW GAP REPORT</p>
      <h1 class="font-serif font-bold text-4xl md:text-5xl leading-[1.1] tracking-tight">Where do your Google reviews rank against the shops nearby?</h1>
      <p class="font-body text-on-surface-variant text-lg mt-4">Enter your business, your ZIP, and your trade. See your review count next to the top five shops in your trade near you. The standings are free.</p>
    </div>

    <form id="rg-form" class="bg-surface-container-lowest rounded-xl shadow-sm p-6 md:p-8 space-y-5">
      <div>
        <label for="rg-business-name" class="font-body text-sm font-medium block mb-2">Business name</label>
        <input id="rg-business-name" name="business_name" type="text" required autocomplete="organization"
          placeholder="Exactly as it appears on your Google listing"
          class="w-full sm:w-96 bg-white border border-outline-variant rounded-lg px-4 py-2.5 font-body focus:ring-2 focus:ring-primary focus:border-primary"/>
      </div>

      <div>
        <label for="rg-zip" class="font-body text-sm font-medium block mb-2">ZIP code</label>
        <input id="rg-zip" name="zip" type="text" required inputmode="numeric" pattern="\d{5}" maxlength="5"
          placeholder="30301"
          class="w-24 bg-white border border-outline-variant rounded-lg px-4 py-2.5 font-body focus:ring-2 focus:ring-primary focus:border-primary"/>
      </div>

      <div>
        <label for="rg-trade" class="font-body text-sm font-medium block mb-2">Trade</label>
        <select id="rg-trade" name="trade"
          class="w-auto bg-white border border-outline-variant rounded-lg pl-4 pr-9 py-2.5 font-body focus:ring-2 focus:ring-primary focus:border-primary">
          <option value="hvac">HVAC</option>
          <option value="plumbing">Plumbing</option>
          <option value="electrical">Electrical</option>
          <option value="pest">Pest control</option>
        </select>
      </div>

      <div class="text-center pt-1">
        <button type="submit"
          class="bg-primary text-on-primary rounded-lg px-10 py-3 font-body font-medium hover:opacity-90 active:scale-95 transition disabled:opacity-50 disabled:cursor-not-allowed">
          See where I rank
        </button>
      </div>
      <p id="rg-form-error" class="font-body text-sm text-red-600 text-center"></p>
    </form>
  </div>

  <!-- 2. Confirm match -->
  <div id="rg-confirm" class="hidden mt-8">
    <div class="bg-surface-container-lowest rounded-xl shadow-sm p-6 md:p-8">
      <p class="text-xs font-label font-bold tracking-widest uppercase text-primary/60 mb-3">STEP 2 OF 2</p>
      <h2 class="font-serif font-bold text-2xl md:text-3xl mb-4">Is this your business?</h2>
      <div id="rg-candidates" class="space-y-2"></div>
      <p id="rg-confirm-error" class="font-body text-sm text-red-600 mt-3"></p>
    </div>
  </div>

  <!-- 3. Standings -->
  <div id="rg-standings" class="hidden mt-10">
    <div class="h-px bg-outline-variant/30 mb-8"></div>
    <p class="text-xs font-label font-bold tracking-widest uppercase text-primary/60 mb-3">YOUR STANDINGS</p>
    <div id="rg-standings-table" class="overflow-x-auto"></div>
    <p id="rg-headline" class="font-serif font-bold text-2xl md:text-3xl mt-6 leading-snug"></p>
    <p id="rg-thin-note" class="font-body text-on-surface-variant mt-3"></p>
  </div>

  <!-- 4. Email unlock — shown together with the standings -->
  <div id="rg-email-wrap" class="hidden mt-8">
    <div class="bg-surface-container-low rounded-xl shadow-sm p-6 md:p-8">
      <p class="font-body font-medium mb-1">Get the plan to close the gap.</p>
      <p class="font-body text-sm text-on-surface-variant mb-4">How many reviews to pass each shop, how fast you are earning them now, the exact ask to use on the job, and a 30 day plan.</p>
      <form id="rg-email-form" class="space-y-3">
        <input type="text" name="hp_check" tabindex="-1" autocomplete="off"
          class="absolute -left-[9999px] w-px h-px overflow-hidden" aria-hidden="true"/>
        <div class="flex flex-wrap gap-3">
          <input name="first_name" type="text" placeholder="First name"
            class="w-40 bg-white border border-outline-variant rounded-lg px-4 py-2.5 font-body text-sm focus:ring-2 focus:ring-primary focus:border-primary"/>
          <input name="email" type="email" required placeholder="Email address"
            class="w-64 bg-white border border-outline-variant rounded-lg px-4 py-2.5 font-body text-sm focus:ring-2 focus:ring-primary focus:border-primary"/>
        </div>
        <div class="text-left">
          <button type="submit"
            class="bg-primary text-on-primary rounded-lg px-8 py-3 font-body font-medium hover:opacity-90 active:scale-95 transition">
            Send me the plan
          </button>
        </div>
        <p id="rg-email-error" class="font-body text-sm text-red-600"></p>
      </form>
      <p class="font-body text-xs text-on-surface-variant/70 mt-3">One email with your report. One follow-up.</p>
    </div>
  </div>

  <!-- 5. The plan -->
  <div id="rg-plan" class="hidden mt-10 space-y-10">
    <div>
      <div class="h-px bg-outline-variant/30 mb-8"></div>
      <p class="text-xs font-label font-bold tracking-widest uppercase text-primary/60 mb-3">YOUR PLAN</p>
      <h2 class="font-serif font-bold text-3xl md:text-4xl">Close the gap.</h2>
    </div>
    <div id="rg-catchup"></div>
    <div id="rg-velocity"></div>
    <div id="rg-ask-script"></div>
    <div id="rg-plan-30"></div>
    <div id="rg-bridge"></div>
  </div>
</main>

<script src="report.js"></script>
</body>
</html>
```

- [ ] **Step 2: Manual verification — page renders (no automated tooling in this repo)**

  Serve the site root and open the page:

```bash
cd "/Users/arbazsurti/Documents/Projects/Business/Arbaz - Company Website/stitch" && python3 -m http.server 8000
```

  Open `http://localhost:8000/review-gap/`. Confirm:
  - Header logo renders and links to `https://aurovi.ai`.
  - The intro headline, subhead, and the form show: business name (normal width, not full-bleed), a narrow ZIP box, a trade select sized to its content showing four options, a centered "See where I rank" button.
  - A console 404 for `report.js` is **expected** here (it lands in Task 6). Ignore it.
  - Clicking the submit button reloads the page (no JS yet). Expected.
  - Sections 2 to 5 are not visible.

- [ ] **Step 3: Commit**

```bash
cd "/Users/arbazsurti/Documents/Projects/Business/Arbaz - Company Website"
git add stitch/review-gap/index.html
git commit -m "Add Review Gap Report landing page markup"
```

---

### Task 6: Client logic (`report.js`) and the browser end-to-end pass

Create `stitch/review-gap/report.js`. This is the portability layer: `CONFIG.TRADES` + `CONFIG.COPY` hold every trade string and every plan-section string, so a med-spa version swaps `CONFIG` and nothing else. The file drives the match flow, the report flow, the standings render, lead capture (Supabase anon key, mirrors `calc.js`), the plan render, and the `?place=&trade=` share-link path. Verified with `vercel dev` so the page and the function share one origin.

**Files:**
- Create: `stitch/review-gap/report.js`

**Interfaces:**
- Consumes: the DOM IDs from Task 5; `POST /api/review-gap` with `{ mode: 'match' | 'report', ... }` from Tasks 3 and 4; the `leads` table via Supabase REST with the public anon key.
- Produces: nothing consumed by a later task (last code file).

- [ ] **Step 1: Write `stitch/review-gap/report.js`**

```js
/* ============================================================
   Review Gap Report — client: match, report, standings, capture, plan
   Lead magnet for aurovi.ai/review-gap
   ============================================================

   The server function (/api/review-gap) holds the Google key and does the
   paid Places calls. This file renders what it returns and captures the
   lead the same way stitch/missed-calls/calc.js does: a direct Supabase
   REST insert with the public anon key (safe because of the INSERT-only
   RLS policy on `leads`), then a best-effort n8n webhook.

   Everything trade-specific or copy-specific lives in CONFIG. A different
   avatar (med spa, law firm) is a CONFIG swap, nothing else.
*/

// ---------- Lead-capture config (mirrors stitch/missed-calls/calc.js) ----------
const SUPABASE_URL = 'https://yzzftkgfxjbipylckxbj.supabase.co';
// anon key: public by design — safe in client code because of the INSERT-only RLS policy on `leads`.
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inl6emZ0a2dmeGpiaXB5bGNreGJqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODEwNzAwMjUsImV4cCI6MjA5NjY0NjAyNX0.mQVO5YZUnTTr6wImCtRmcta8JfrDbe681RKRa1ayz2w';
// n8n "email a copy" (W-review-gap) webhook. The on-page plan renders regardless,
// so this stays best-effort by design and is skipped while blank.
const N8N_REVIEW_GAP_WEBHOOK_URL = '';

const API_BASE = '/api/review-gap';

const CONFIG = {
  TRADES: {
    hvac:       { label: 'HVAC',         primaryType: 'hvac_contractor' },
    plumbing:   { label: 'Plumbing',     primaryType: 'plumber' },
    electrical: { label: 'Electrical',   primaryType: 'electrician' },
    pest:       { label: 'Pest control', primaryType: 'pest_control_service' },
  },
  COPY: {
    notFound: 'We could not find that business. Check the spelling and the ZIP, or use the exact name shown on your Google Business Profile.',
    lookupUnavailable: 'The lookup is unavailable right now. Leave your email and we will send your report by hand within one business day.',
    rateLimited: 'You have run this a few times already. Try again in an hour, or email us and we will pull it for you.',
    saveFailed: 'Sorry, something went wrong saving your request. Please try again.',
    zeroReviewHeadline: 'You have no Google reviews yet. Every shop on this list started there. Here is the fastest way up.',
    catchupHeading: 'How many reviews to pass each shop',
    velocityHeading: 'How fast you are earning reviews now',
    velocityCaveat: 'Google only shows a handful of reviews per business, so treat this as a rough read, not an exact rate.',
    askHeading: 'The exact ask',
    askTextLabel: 'Text, same day as the job',
    askEmailLabel: 'Email, within a day',
    askText: 'Hi {customer}, this is {your name} at {business}. Thanks for having us out today. If the work went well, a quick Google review helps other homeowners find us more than anything else does. Here is the link, it takes about a minute: {link}. Thank you.',
    askEmail: 'Hi {customer}, thanks for having us out today. If the work went well, a quick Google review helps other homeowners find us.\n{link}\nIt takes about a minute. Thank you.\n{your name}, {business}',
    planHeading: 'Your next 30 days',
    plan30: [
      'Ask on the job, out loud, before you leave. The tech who did the work asks, not the office three days later.',
      'Send the link by text within the hour, while it is fresh. Use the script above.',
      'Put the review link on a card in every truck and at the bottom of every invoice.',
      'Reply to every review within a day. Google counts the response, and the next customer reads it.',
      'Have the office call every job the day after. If someone is unhappy, you want that call before they post.',
    ],
    bridge: 'This is the review-request step Aurovi builds into your Jobber or Housecall Pro account, so it fires on every closed job instead of when someone remembers. If you want that set up, reply to this email.',
  },
};

// ---------- state ----------
const state = {
  trade: 'hvac',
  businessName: '',
  zip: '',
  selectedPlaceId: null,
  payload: null,
  lookupFailed: false,
};

// ---------- DOM helpers ----------
const $ = (id) => document.getElementById(id);
const show = (id) => $(id).classList.remove('hidden');
const hide = (id) => $(id).classList.add('hidden');
function setError(id, msg) { $(id).textContent = msg || ''; }
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}
function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso + 'T00:00:00');
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}
function stars(rating) {
  if (typeof rating !== 'number') return '';
  return '★ ' + rating.toFixed(1);
}

// ---------- API ----------
async function callApi(payload) {
  const res = await fetch(API_BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  let body = null;
  try { body = await res.json(); } catch (e) { /* leave null */ }
  return { status: res.status, body: body || {} };
}

// ---------- match flow ----------
async function submitMatch(e) {
  e.preventDefault();
  setError('rg-form-error', '');
  const form = $('rg-form');
  const btn = form.querySelector('button[type="submit"]');
  const fd = new FormData(form);
  state.businessName = (fd.get('business_name') || '').toString().trim();
  state.zip = (fd.get('zip') || '').toString().trim();
  state.trade = (fd.get('trade') || 'hvac').toString();

  if (!state.businessName || !/^\d{5}$/.test(state.zip)) {
    setError('rg-form-error', 'Enter a business name and a 5 digit ZIP.');
    return;
  }

  btn.disabled = true;
  const label = btn.textContent;
  btn.textContent = 'Looking...';
  try {
    const { status, body } = await callApi({ mode: 'match', business_name: state.businessName, zip: state.zip });
    if (status !== 200 || !Array.isArray(body.candidates)) {
      setError('rg-form-error', CONFIG.COPY.lookupUnavailable);
      return;
    }
    if (body.candidates.length === 0) {
      setError('rg-form-error', CONFIG.COPY.notFound);
      return;
    }
    renderCandidates(body.candidates);
    hide('rg-form-wrap');
    show('rg-confirm');
    $('rg-confirm').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) {
    setError('rg-form-error', CONFIG.COPY.lookupUnavailable);
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
}

function renderCandidates(candidates) {
  const rows = candidates.map((c, i) => `
    <label class="flex items-start gap-3 p-3 rounded-lg border border-outline-variant/60 cursor-pointer hover:bg-surface-container-low">
      <input type="radio" name="rg-candidate" value="${esc(c.placeId)}" ${i === 0 ? 'checked' : ''} class="mt-1"/>
      <span class="font-body text-sm">
        <span class="font-medium block">${esc(c.name)}</span>
        <span class="text-on-surface-variant">${esc(c.address)}</span>
      </span>
    </label>
  `).join('');

  $('rg-candidates').innerHTML = `
    ${rows}
    <button type="button" id="rg-confirm-btn"
      class="mt-2 bg-primary text-on-primary rounded-lg px-8 py-2.5 font-body font-medium hover:opacity-90 active:scale-95 transition">
      This is us
    </button>
    <button type="button" id="rg-none-btn"
      class="mt-2 ml-3 font-body text-sm text-on-surface-variant hover:text-primary">
      None of these
    </button>
  `;

  $('rg-confirm-btn').addEventListener('click', () => {
    const picked = $('rg-candidates').querySelector('input[name="rg-candidate"]:checked');
    if (!picked) return;
    runReport(picked.value, state.trade);
  });
  $('rg-none-btn').addEventListener('click', () => {
    hide('rg-confirm');
    show('rg-form-wrap');
    setError('rg-form-error', CONFIG.COPY.notFound);
    $('rg-form-wrap').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}

// ---------- report flow ----------
async function runReport(placeId, trade) {
  state.selectedPlaceId = placeId;
  state.trade = trade;
  setError('rg-confirm-error', '');

  const btn = $('rg-confirm-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Pulling the standings...'; }

  try {
    const { status, body } = await callApi({ mode: 'report', placeId, trade });

    if (status === 429) {
      state.lookupFailed = true;
      revealStandingsFallback(CONFIG.COPY.rateLimited);
      return;
    }
    if (status !== 200 || !body.standings) {
      state.lookupFailed = true;
      revealStandingsFallback(CONFIG.COPY.lookupUnavailable);
      return;
    }

    state.payload = body;
    state.trade = body.trade || trade;
    renderStandings(body);
    hide('rg-confirm');
    hide('rg-form-wrap');
    show('rg-standings');
    show('rg-email-wrap');
    $('rg-standings').scrollIntoView({ behavior: 'smooth', block: 'start' });

    const params = new URLSearchParams({ place: placeId, trade: state.trade });
    history.replaceState({}, '', window.location.pathname + '?' + params.toString());
  } catch (err) {
    state.lookupFailed = true;
    revealStandingsFallback(CONFIG.COPY.lookupUnavailable);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'This is us'; }
  }
}

// When the lookup fails we still want the lead. Show the message, hide the
// standings table, keep the email form (its submit records the lead with
// lookup_failed = true and no payload).
function revealStandingsFallback(message) {
  hide('rg-confirm');
  hide('rg-form-wrap');
  $('rg-standings-table').innerHTML = '';
  $('rg-headline').textContent = '';
  $('rg-thin-note').textContent = message;
  show('rg-standings');
  show('rg-email-wrap');
  $('rg-standings').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderStandings(p) {
  const rows = p.standings.map((row) => `
    <tr class="${row.isYou ? 'bg-primary/10 font-semibold' : ''}">
      <td class="py-2 pr-4 text-on-surface-variant">${p.standings.indexOf(row) + 1}</td>
      <td class="py-2 pr-4">
        ${esc(row.name)}
        ${row.isYou ? '<span class="ml-2 text-xs font-label uppercase tracking-widest bg-primary text-on-primary rounded px-1.5 py-0.5">You</span>' : ''}
      </td>
      <td class="py-2 pr-4 text-right tabular-nums">${row.userRatingCount.toLocaleString('en-US')}</td>
      <td class="py-2 text-right text-on-surface-variant whitespace-nowrap">${stars(row.rating)}</td>
    </tr>
  `).join('');

  $('rg-standings-table').innerHTML = `
    <table class="w-full font-body text-sm border-collapse">
      <thead>
        <tr class="text-xs font-label uppercase tracking-widest text-on-surface-variant/70 text-left border-b border-outline-variant/40">
          <th class="py-2 pr-4 font-medium">#</th>
          <th class="py-2 pr-4 font-medium">Business</th>
          <th class="py-2 pr-4 font-medium text-right">Reviews</th>
          <th class="py-2 font-medium text-right">Rating</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  `;

  $('rg-headline').textContent = buildHeadline(p);

  if (p.competitorCount < 5) {
    const label = (CONFIG.TRADES[p.trade] && CONFIG.TRADES[p.trade].label) || 'trade';
    $('rg-thin-note').textContent =
      `There are only ${p.competitorCount} other ${label} shops with reviews near you. That makes each review count for more here.`;
  } else {
    $('rg-thin-note').textContent = '';
  }
}

function buildHeadline(p) {
  if (p.you.userRatingCount === 0) return CONFIG.COPY.zeroReviewHeadline;
  return `You rank #${p.yourRank} of ${p.fieldSize} nearby on Google reviews. The leader has ${p.leaderCount.toLocaleString('en-US')}. You have ${p.you.userRatingCount.toLocaleString('en-US')}.`;
}

// ---------- email capture ----------
async function submitEmail(e) {
  e.preventDefault();
  setError('rg-email-error', '');
  const form = $('rg-email-form');

  // Honeypot: bots fill hidden fields. Pretend success, save nothing.
  if (form.querySelector('input[name="hp_check"]').value) { revealPlan(); return; }

  const fd = new FormData(form);
  const firstName = (fd.get('first_name') || '').toString().trim();
  const email = (fd.get('email') || '').toString().trim();

  const lead = {
    full_name: firstName || null,
    email: email || null,
    source: 'lm-review-gap-report',
    source_name: 'Review Gap Report',
    responses: {
      first_name: firstName || null,
      business_name: state.businessName || null,
      place_id: state.selectedPlaceId || null,
      zip: state.zip || null,
      trade: state.trade || null,
      lookup_failed: state.lookupFailed || false,
      payload: state.payload || null,
      report_url: window.location.href,
    },
  };

  const btn = form.querySelector('button[type="submit"]');
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Sending...';
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/leads`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify(lead),
    });
    if (!res.ok) throw new Error('Supabase insert failed: ' + res.status);

    revealPlan();

    if (N8N_REVIEW_GAP_WEBHOOK_URL) {
      fetch(N8N_REVIEW_GAP_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, first_name: firstName, ...lead.responses }),
      }).catch(() => { /* best-effort — the plan is already on screen */ });
    }
  } catch (err) {
    setError('rg-email-error', CONFIG.COPY.saveFailed);
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
}

// ---------- plan render ----------
function revealPlan() {
  hide('rg-email-wrap');
  if (state.payload) renderPlan(state.payload);
  else renderPlanStatic();
  show('rg-plan');
  $('rg-plan').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function sectionShell(heading, inner) {
  return `
    <p class="text-xs font-label font-bold tracking-widest uppercase text-primary/60 mb-3">${esc(heading)}</p>
    <div class="font-body text-sm text-on-surface space-y-2">${inner}</div>
  `;
}

function renderPlan(p) {
  const catchup = p.reviewsToPass.length
    ? p.reviewsToPass.map((x) => `<div class="flex justify-between border-b border-outline-variant/30 py-2"><span>Pass ${esc(x.name)}</span><strong>${x.count.toLocaleString('en-US')} more reviews</strong></div>`).join('')
    : '<p>You are already ahead of every shop on this list. Hold the lead: keep asking on every job.</p>';
  $('rg-catchup').innerHTML = sectionShell(CONFIG.COPY.catchupHeading, catchup);

  $('rg-velocity').innerHTML = sectionShell(CONFIG.COPY.velocityHeading,
    `<p>${esc(buildVelocityLine(p.velocity, p.leaderName))}</p>
     <p class="text-xs text-on-surface-variant/70">${esc(CONFIG.COPY.velocityCaveat)}</p>`);

  $('rg-ask-script').innerHTML = sectionShell(CONFIG.COPY.askHeading, `
    <p class="font-medium">${esc(CONFIG.COPY.askTextLabel)}</p>
    <p class="bg-surface-container-low rounded-lg p-4 whitespace-pre-line">${esc(CONFIG.COPY.askText)}</p>
    <p class="font-medium pt-2">${esc(CONFIG.COPY.askEmailLabel)}</p>
    <p class="bg-surface-container-low rounded-lg p-4 whitespace-pre-line">${esc(CONFIG.COPY.askEmail)}</p>
  `);

  $('rg-plan-30').innerHTML = sectionShell(CONFIG.COPY.planHeading,
    `<ol class="list-decimal list-inside space-y-2">${CONFIG.COPY.plan30.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>`);

  $('rg-bridge').innerHTML = `<div class="bg-primary/10 rounded-xl p-6 font-body text-sm">${esc(CONFIG.COPY.bridge)}</div>`;
}

// Fallback when the lookup failed but the lead was still captured: no
// payload, so show the static half of the plan only.
function renderPlanStatic() {
  $('rg-catchup').innerHTML = '';
  $('rg-velocity').innerHTML = '';
  $('rg-ask-script').innerHTML = sectionShell(CONFIG.COPY.askHeading, `
    <p class="font-medium">${esc(CONFIG.COPY.askTextLabel)}</p>
    <p class="bg-surface-container-low rounded-lg p-4 whitespace-pre-line">${esc(CONFIG.COPY.askText)}</p>
    <p class="font-medium pt-2">${esc(CONFIG.COPY.askEmailLabel)}</p>
    <p class="bg-surface-container-low rounded-lg p-4 whitespace-pre-line">${esc(CONFIG.COPY.askEmail)}</p>
  `);
  $('rg-plan-30').innerHTML = sectionShell(CONFIG.COPY.planHeading,
    `<ol class="list-decimal list-inside space-y-2">${CONFIG.COPY.plan30.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>`);
  $('rg-bridge').innerHTML = `<div class="bg-primary/10 rounded-xl p-6 font-body text-sm">${esc(CONFIG.COPY.bridge)}</div>`;
}

function buildVelocityLine(v, leaderName) {
  if (!v) return '';
  if (v.mode === 'rate') {
    return `Google shows ${v.sampleSize} reviews for you, the newest from ${fmtDate(v.recentDate)}. That points to roughly ${v.estPerMonth} a month. At that pace, passing ${leaderName} takes about ${v.yearsToLeader} years.`;
  }
  if (v.mode === 'recency') {
    return `Your most recent visible review is from ${fmtDate(v.recentDate)}.`;
  }
  return 'Google is not showing any reviews for you yet. Start with the script below.';
}

// ---------- share-link path ----------
async function runFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const place = params.get('place');
  const trade = params.get('trade');
  if (!place || !trade || !CONFIG.TRADES[trade]) return false;
  state.trade = trade;
  hide('rg-form-wrap');
  await runReport(place, trade);
  return true;
}

// ---------- init ----------
document.addEventListener('DOMContentLoaded', async () => {
  $('rg-form').addEventListener('submit', submitMatch);
  $('rg-email-form').addEventListener('submit', submitEmail);
  await runFromUrl();
});
```

- [ ] **Step 2: Verify with `vercel dev` — full happy path**

  The page's `API_BASE` is `/api/review-gap`, so the page and the function must be same-origin. `python3 -m http.server` will not serve the function. Use `vercel dev` from `stitch/`:

```bash
cd "/Users/arbazsurti/Documents/Projects/Business/Arbaz - Company Website/stitch" && npx vercel dev --listen 3000
```

  (`vercel dev` picks up env vars from the linked project and from repo-root `.env.local`. Task 1 must be done for the lookup to work; if `REVIEW_GAP_ENABLED`/`GOOGLE_PLACES_KEY` are missing the function returns 503 and you will see the "lookup is unavailable" fallback, which is itself worth confirming.)

  Open `http://localhost:3000/review-gap/`. With Task 1 done, confirm in order:
  1. Enter a real local HVAC business name + its ZIP, pick HVAC, click "See where I rank".
  2. The confirm section appears with a radio list of candidates and a "This is us" / "None of these" pair.
  3. Pick the right listing, click "This is us". The standings table renders: your row highlighted with a "You" pill, ranked by review count, review counts and star ratings shown. The headline line reads "You rank #N of M nearby...". The email form is visible below.
  4. The URL now carries `?place=...&trade=hvac`.
  5. Submit the email form. The plan appears: catch-up targets (one line per shop above you), the velocity line plus the caveat, the text and email ask scripts, the 30-day numbered list, and the bridge box.
  6. In the Supabase Table Editor, a new `leads` row: `source = lm-review-gap-report`, `full_name` and `email` set, `responses.payload` holding the full standings JSON, `responses.place_id` / `zip` / `trade` populated.

- [ ] **Step 3: Verify the share-link reload**

  Copy the `?place=...&trade=hvac` URL, open it in a fresh tab. Confirm the page skips the form and the confirm step, goes straight to the standings (a cache hit, fast), shows the email form, and the plan unlocks on email submit. A second `leads` row is created (every viewer is a lead, by design).

- [ ] **Step 4: Verify the edge and error paths**

  - **Not found:** enter `Zzzq Nonexistent Plumbing Xyz` + any valid ZIP, submit. Confirm the form stays visible with the "We could not find that business..." message and no confirm section.
  - **None of these:** run a real match, then click "None of these". Confirm it returns to the form with the same not-found message.
  - **Lookup down:** stop `vercel dev`, restart it with `REVIEW_GAP_ENABLED` unset (e.g. comment it out of `.env.local`), reload, run a match. `match` itself returns 503, so the fallback message shows on the form. Restore `REVIEW_GAP_ENABLED=true` after.
  - **Honeypot:** in dev tools, set the off-screen `hp_check` input's value to `x`, submit the email form. Confirm the plan still reveals and **no** new `leads` row is created.
  - **Zero-review business:** if you can find a real brand-new listing with 0 reviews, run it and confirm the headline switches to the "You have no Google reviews yet..." line and the plan still renders (velocity line: "Google is not showing any reviews for you yet.").

- [ ] **Step 5: Commit**

```bash
cd "/Users/arbazsurti/Documents/Projects/Business/Arbaz - Company Website"
git add stitch/review-gap/report.js
git commit -m "Wire Review Gap Report client: match, standings, capture, plan reveal"
```

---

### Task 7: Final end-to-end pass, push, and build-status record

**Files:**
- Modify: `~/Documents/Projects/Business/Lead Magnets/CLAUDE.md`

**Interfaces:** None.

- [ ] **Step 1: Run the smoke script one more time, clean**

```bash
cd "/Users/arbazsurti/Documents/Projects/Business/Arbaz - Company Website"
node scripts/review-gap-smoke.js --unit
node scripts/review-gap-smoke.js --name "<real HVAC business>" --zip <ZIP> --trade hvac
```

  Expected: `--unit` all green; the live run prints a sane payload, all assertions `ok`, and the cache-hit assertion passes.

- [ ] **Step 2: One full browser pass from a cold load**

  With `vercel dev` running, open `http://localhost:3000/review-gap/` in a private window (no history, no query string). Complete the whole flow once more: form, confirm, standings, email, plan, Supabase row. This exercises Tasks 5 and 6 together as a first-time visitor sees them.

- [ ] **Step 3: Confirm the branch state**

```bash
cd "/Users/arbazsurti/Documents/Projects/Business/Arbaz - Company Website"
git branch --show-current   # -> wip/review-gap-report
git log --oneline -7        # spec commit + the 5 build commits from Tasks 2-6
git status --short          # only the pre-existing ?? untracked entries; no modified tracked files
```

- [ ] **Step 4: Push the branch for backup**

```bash
git push -u origin wip/review-gap-report
```

  Do **not** open a PR, do **not** merge to `main`. Per the deploy-hold workflow this stays a backed-up branch until Arbaz decides to run the magnet as a live service. Merging to `main` is what triggers the Vercel deploy.

- [ ] **Step 5: Add the Build-status row for idea #7**

  In `~/Documents/Projects/Business/Lead Magnets/CLAUDE.md`, add a row to the Build status table (after the `| 6 |` row), matching how idea #3's row reads:

```markdown
| 7 | Review Gap Report | **Built, held on a branch — not live yet.** Code sits on `wip/review-gap-report` in the `aurovi-website` repo (pushed to GitHub, not merged to `main`), so `aurovi.ai/review-gap` still 404s. New server piece: Vercel function `stitch/api/review-gap.js` (`/api/review-gap`), two modes (`match`, `report`), holds `GOOGLE_PLACES_KEY` + Supabase service-role key. Two new Supabase tables (`review_gap_cache`, `review_gap_ratelimit`). n8n "email a copy" deferred (`N8N_REVIEW_GAP_WEBHOOK_URL` blank, tolerated). Design spec: `aurovi-website/docs/superpowers/specs/2026-09-03-review-gap-report-design.md`; plan: `aurovi-website/docs/superpowers/plans/2026-09-03-review-gap-report.md`. Before go-live: run the two `create table` statements, set the 5 Vercel env vars (Production + Preview). |
```

  Also update the "Round two additions" note near the bottom of that file: idea #7 has moved from "recommended next build" to built. Adjust the sentence that currently reads "then **#7 Review Gap Report** ... most avatar-portable asset on either list" so it reflects #7 being done and #8 Mystery Shop / a later pick being next.

- [ ] **Step 6: Commit the build-status update**

```bash
cd "/Users/arbazsurti/Documents/Projects/Business/Lead Magnets"
git add CLAUDE.md 2>/dev/null || true
# This folder is not a git repo (per its CLAUDE.md it is "research and decision records only").
# If `git` errors, that is expected — just save the file edit; no commit needed here.
```

  (The Lead Magnets folder is notes-only and may not be under version control. Save the edit; skip the commit if `git` is not initialized there.)

---

## Self-Review

**1. Spec coverage**

| Spec section | Covered by |
|---|---|
| API model: Places API (New), endpoints + field masks | Task 3 (`MASK_*` constants, `textSearch`/`placeDetails`/`nearbySearch`, `X-Goog-Api-Key` + `X-Goog-FieldMask` headers) |
| Server function, POST only, `mode` router, 405/503 | Task 3 (`handler`) |
| Mode `match`: normalize, 400 on bad input, `matchKey` sha1 + 2-day cache, Text Search, shape candidates | Task 3 (`runMatch`) |
| Mode `report`: rate limit before cache, 10-day cache, Place Details + Nearby, filter, 20-mile retry, standings, `reviewsToPass`, velocity, payload assembly, upsert | Task 4 (`runReport`) + Task 2 (`buildStandings`, `computeVelocity`) |
| Competitor set definition + ranked by count + Text Search fallback for thin `primaryType` | Task 4 (`passesFilter`, retry ladder, `cityFromAddress` + fallback `textSearch`) |
| Velocity read: recentDate/oldestShownDate/sampleSize, rate vs recency thresholds, null handling, honest copy | Task 2 (`computeVelocity`) + Task 6 (`buildVelocityLine`, `velocityCaveat`) |
| Free vs gated: standings + headline free, plan gated behind email | Task 5 (section order) + Task 6 (`renderStandings` before, `revealPlan` after insert) |
| Report content: catch-up targets, velocity, ask script (text + email), 30-day plan, bridge | Task 6 (`CONFIG.COPY`, `renderPlan`) |
| Page layout: brand tokens, form sizing, sections revealed in order | Task 5 (inherited Tailwind block, `w-*` sizing, `hidden` sections) |
| Client logic: `CONFIG.TRADES`, `API_BASE`, submit → match, pick → report, `history.replaceState`, `?place=` on load, honeypot, Supabase insert gates success, best-effort n8n | Task 6 |
| Supabase: two tables, RLS on, no anon policy, `leads` unchanged | Task 1 (SQL) + Task 6 (`leads` insert mirrors `calc.js`) |
| Error/edge table (not found, none-of-these, 0 reviews, thin field, API error, 429, insert fail, webhook blank) | Task 6 (`CONFIG.COPY` strings, `revealStandingsFallback`, `buildHeadline` zero-review branch, `rg-thin-note`) + Task 4 (429, 502) |
| Testing: `scripts/review-gap-smoke.js`, shape asserts, cache path, edges, headless page pass | Tasks 2/3/4 (smoke script) + Task 6 (browser passes) |
| Env vars, deploy-hold, branch, push, build-status row | Task 1 + Task 7 |

No gaps found.

**2. Placeholder scan**

No "TBD", "add error handling", "similar to Task N", or bare "write tests" — every code step carries the full file or the exact insert/replace block, every copy string is spelled out in `CONFIG.COPY`, every verification step names the command and the expected result. The one deliberately-blank value is `N8N_REVIEW_GAP_WEBHOOK_URL = ''`, which the spec's non-goals require.

**3. Type consistency**

- `deps` shape is defined once in `makeDeps` (Task 3) and consumed by `cacheGet`/`cachePut`/`rateLimited`/`runMatch`/`runReport` with the same keys (`fetch`, `googleKey`, `supabaseUrl`, `supabaseKey`, `rateSalt`, `now`, `log`).
- `target` object: built identically in `runReport` (Task 4) and the unit tests (Task 2) — `{ placeId, name, rating, userRatingCount }` (plus `address`/`location` in `runReport`, unused by `buildStandings`).
- `buildStandings` return keys (`you`, `competitors`, `standings`, `yourRank`, `fieldSize`, `gapToLeader`, `reviewsToPass`, `leaderName`, `leaderCount`, `competitorCount`) match what `runReport` reads (`s.you`, `s.competitors`, ... `s.competitorCount`) and what the payload exposes.
- `computeVelocity` return keys (`sampleSize`, `recentDate`, `oldestShownDate`, `estPerMonth`, `yearsToLeader`, `mode`) match `buildVelocityLine` in Task 6 (`v.sampleSize`, `v.recentDate`, `v.estPerMonth`, `v.yearsToLeader`, `v.mode`); `note` is added in `runReport` and read nowhere client-side except as available data.
- `reviewsToPass` entry shape `{ name, count }` — produced in `buildStandings`, asserted in the smoke script, rendered in `renderPlan` as `x.name` / `x.count`.
- Payload key names are identical across `runReport` (Task 4), the smoke asserts (Task 4), and `report.js` reads (Task 6): `you.userRatingCount`, `yourRank`, `fieldSize`, `leaderCount`, `leaderName`, `competitorCount`, `trade`, `standings[].isYou`, `velocity.mode`.
- API status contract: `match` → `{ candidates }`; `report` → full payload or `{ error }` with 400/429/502/503; `report.js` branches on `status === 429`, `status !== 200 || !body.standings`, else success. Consistent.
- DOM IDs: every `$('rg-...')` call in `report.js` (Task 6) has a matching element id in `index.html` (Task 5) — `rg-form`, `rg-form-wrap`, `rg-form-error`, `rg-business-name`, `rg-zip`, `rg-trade`, `rg-confirm`, `rg-candidates`, `rg-confirm-error`, `rg-standings`, `rg-standings-table`, `rg-headline`, `rg-thin-note`, `rg-email-wrap`, `rg-email-form`, `rg-email-error`, `rg-plan`, `rg-catchup`, `rg-velocity`, `rg-ask-script`, `rg-plan-30`, `rg-bridge`. Injected ids (`rg-confirm-btn`, `rg-none-btn`) are created and bound in the same function.

No inconsistencies found.
