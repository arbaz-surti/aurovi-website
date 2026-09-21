# Review Gap Report — Design Spec

**Date:** 2026-09-03
**Status:** Spec — pending user review
**Author:** Arbaz Surti (drafted with Claude)
**Related:** `~/Documents/Projects/Business/Lead Magnets/lead-magnet-ideas.md` (Round 2 idea #7, scored 8.2), `stitch/missed-calls/` and `stitch/demo-line/` (sibling lead magnets, same delivery pattern), `~/.claude/projects/-Users-arbazsurti-Documents-Projects-Business-Lead-Magnets/memory/project_review_gap_report.md` (locked decisions + Google Cloud setup)

---

## Goal

Build the third lead magnet: the Review Gap Report. A visitor enters their business name, ZIP, and trade. The page confirms which Google listing is theirs, then shows where they rank on Google review count against the five same-trade shops with the most reviews within about 10 miles. The standings table is free and shown instantly. An email unlocks the rest: how many reviews to pass each competitor, a read on how fast they are currently earning reviews, the exact script for asking a customer, and a 30-day plan.

Seeing your own 47 reviews next to a competitor's 412 is the product. Everything below the email wall is the prescription for closing that gap, and the bridge to the paid offer's review-request automation.

Per the Lead Magnets repo's H1B-driven **deploy-hold workflow**: build and commit fully on the `wip/review-gap-report` branch, push to GitHub for backup, do **not** merge to `main`. Nothing goes live until Arbaz decides to run it as a live service.

## Non-goals (this build)

- **No n8n "email a copy" workflow.** The page ships with a blank webhook URL and tolerates it, exactly how the calculator shipped with `N8N_REPORT_WEBHOOK_URL`. The inline unlock delivers the full report client-side, so the emailed copy is a later best-effort add.
- **No Google Places Autocomplete widget.** That needs a second, referrer-restricted client-side key and the Maps JS library. The name-plus-ZIP-then-confirm flow gets the accuracy without a browser key.
- **No true review velocity.** The Places API (New) returns at most 5 reviews and orders them by relevance, not recency. Velocity is estimated from the publish times of those 5. See "Velocity read" for how this is framed honestly.
- **No IP reputation or bot defense beyond a simple per-IP rate limit.** Reasonable for a build-and-hold phase with no real traffic.
- **No admin UI.** Leads are reviewed in the Supabase Table Editor, like the other two magnets.
- **US and English only.** Requests pin `regionCode: "US"` and `languageCode: "en"`.

---

## API model: Places API (New)

Google Cloud is already set up (see the memory file): dedicated project `lead-magnets-aurovi` (project number `929518154112`), billing on, **Places API (New)** (`places.googleapis.com`) enabled, API key `Maps Platform API Key` restricted to that one API with no referrer or IP restriction, and a `$15/month` budget alert at 50/90/100%.

New API over legacy (`places-backend.googleapis.com`) because field masking keeps each call in the cheaper SKU tier, `includedPrimaryTypes` gives a clean same-trade filter, and legacy SKUs are being deprecated.

### Endpoints and field masks

| Call | Endpoint | Field mask | SKU (approx) |
|---|---|---|---|
| Text Search | `POST /v1/places:searchText` | `places.id,places.displayName,places.formattedAddress,places.primaryType,places.primaryTypeDisplayName,places.location,places.rating,places.userRatingCount,places.businessStatus` | Text Search Pro, ~$0.032 |
| Place Details (target only) | `GET /v1/places/{placeId}` | `id,displayName,formattedAddress,primaryType,location,rating,userRatingCount,businessStatus,reviews` | Place Details Enterprise + Atmosphere, ~$0.017 |
| Nearby Search | `POST /v1/places:searchNearby` | `places.id,places.displayName,places.rating,places.userRatingCount,places.businessStatus` | Nearby Search Pro, ~$0.032 |

Auth header on every call: `X-Goog-Api-Key: <GOOGLE_PLACES_KEY>`. Field mask header: `X-Goog-FieldMask: <mask>`.

**Marginal cost per uncached report:** roughly `$0.08` (one of each call), or about `$0.11` if the radius retry fires. Cached reports and repeat competitor lookups are `$0`. Maps Platform's monthly free SKU allotments (thousands of calls per SKU) will likely keep all test traffic at `$0`. This updates the `lead-magnet-ideas.md` marginal-cost table entry for #7 (currently "Small but real").

---

## Components

Same static-site pattern as the calculator and the demo line, plus one new server file.

| File | Purpose |
|---|---|
| `stitch/review-gap/index.html` | The landing page |
| `stitch/review-gap/report.js` | Form handling, calls the API, renders standings, lead capture, reveals the plan |
| `stitch/api/review-gap.js` | Vercel serverless function. Runs the Places calls with the secret key. Two modes. |

**URL:** `aurovi.ai/review-gap` (matches `aurovi.ai/missed-calls` and `aurovi.ai/demo-line`).

**Vercel:** the project's Root Directory is `stitch`, so `stitch/api/review-gap.js` deploys as `https://aurovi.ai/api/review-gap`. Vercel auto-detects `api/`, no config and no `package.json`. The function uses the runtime's global `fetch` and calls Supabase over REST (same as `calc.js` does for its insert), so it has zero npm dependencies.

### Environment variables (Vercel project, Production + Preview)

| Var | Value |
|---|---|
| `GOOGLE_PLACES_KEY` | the restricted key from `lead-magnets-aurovi` |
| `SUPABASE_URL` | `https://yzzftkgfxjbipylckxbj.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | service role key, already in n8n's credential store, never in the repo |
| `REVIEW_GAP_ENABLED` | `true`. Set to anything else to make the endpoint return a maintenance response. |
| `RATE_SALT` | any fixed random string, used to hash client IPs before they touch the database so raw IPs are never stored |

---

## The server function: `stitch/api/review-gap.js`

POST only. `mode` field in the JSON body selects behavior. Responds `405` to other methods, `503` if `REVIEW_GAP_ENABLED` is not `true`.

### Mode `match`

Input: `{ mode: "match", business_name, zip }`.

1. Normalize: `q = business_name.trim()`, `zip = zip.trim()`. Reject if either is empty or `zip` is not 5 digits (`400`).
2. Cache key: `matchKey = "m:" + sha1(q.toLowerCase() + "|" + zip)`. Look up `review_gap_cache` where `place_id = matchKey and kind = 'match' and fetched_at > now() - interval '2 days'`. Hit returns the cached candidate list.
3. Miss: `places:searchText` with `textQuery: q + " " + zip`, `maxResultCount: 5`, `regionCode: "US"`, `languageCode: "en"`.
4. Shape each result to `{ placeId, name, address, primaryType, primaryTypeLabel }`. Store the array under `matchKey`, kind `match`. Return `{ candidates: [...] }`.

The page shows the candidates for the visitor to confirm. No paid call happens in `report` mode until they pick one.

### Mode `report`

Input: `{ mode: "report", placeId, trade }` where `trade` is one of `hvac | plumbing | electrical | pest`.

1. **Rate limit.** `ipHash = sha256(clientIp + RATE_SALT)`, `clientIp` from the first entry of `x-forwarded-for`. `select count(*) from review_gap_ratelimit where ip_hash = $1 and ts > now() - interval '1 hour'`. If `>= 10`, respond `429` with the rate-limited copy and stop. Otherwise insert `(ipHash, now())` and continue. On roughly 1 in 20 calls, also `delete from review_gap_ratelimit where ts < now() - interval '1 day'`.
2. **Cache.** Look up `review_gap_cache` where `place_id = placeId and kind = 'report' and fetched_at > now() - interval '10 days'`. Hit returns `payload` as-is.
3. **Miss.** Run these two calls:
   - `places/{placeId}` (Place Details) for the target's `rating`, `userRatingCount`, `location`, `businessStatus`, `displayName`, and `reviews`.
   - `places:searchNearby` centered on the target's `location`, `radius: 16093` (10 miles), `includedPrimaryTypes: [CONFIG.TRADES[trade].primaryType]`, `maxResultCount: 20`, `rankPreference: "POPULARITY"`.
4. **Filter the Nearby results.** Drop any where `businessStatus !== "OPERATIONAL"`, `id === placeId`, or `userRatingCount` is missing.
5. **Radius retry.** If fewer than 5 entries survive the filter, run `searchNearby` once more at `radius: 32187` (20 miles) and re-filter. Record which radius produced the set (`radiusMiles`).
6. **Build the standings.**
   - Sort the surviving entries by `userRatingCount` descending, take the top 5 as `competitors`.
   - `standings = sortByReviewsDesc([target, ...competitors])`.
   - `yourRank = indexOf(target in standings) + 1`, `fieldSize = standings.length`.
   - `leader = standings[0]`, `gapToLeader = max(0, leader.userRatingCount - target.userRatingCount)`.
   - For each shop ranked above the target: `reviewsToPass = shop.userRatingCount - target.userRatingCount + 1`.
7. **Velocity read** (see next section) from the target's `reviews`.
8. Assemble `payload`:
   ```
   {
     you:        { name, rating, userRatingCount, placeId },
     competitors:[ { name, rating, userRatingCount } ],   // up to 5, ranked
     standings:  [ { name, rating, userRatingCount, isYou } ],
     yourRank, fieldSize, gapToLeader,
     reviewsToPass: [ { name, count } ],                   // shops above you only
     velocity:   { recentDate, oldestShownDate, sampleSize, estPerMonth|null, yearsToLeader|null, note },
     radiusMiles, fetchedAt
   }
   ```
9. Upsert `payload` into `review_gap_cache` (`place_id = placeId`, `kind = 'report'`, `fetched_at = now()`). Return `payload`.

### Competitor set: the defensible definition

> The five operating businesses of the same Google primary type as yours, with the highest Google review counts, within 10 miles of your confirmed location (20 if fewer than five exist within 10), excluding your own listing, ranked by review count.

Ranked by count because the whole report is about a review-count gap, and "reviews to pass each" only means something against a count ranking. The page says "near you", not "in your ZIP", because Nearby Search takes a radius, not a ZIP polygon. If a trade's `primaryType` returns thin results even at 20 miles, fall back to a Text Search for `"<trade label> near <city from the target's address>"` for the competitor set. This fallback is flagged to verify during the build.

### Velocity read

The New API returns at most 5 reviews per place, ordered by relevance. There is no newest-first option. So the function cannot compute a true reviews-per-month rate.

What it does instead, from the up-to-5 reviews on the target:
- `recentDate` = the most recent `publishTime` among them.
- `oldestShownDate` = the oldest `publishTime` among them.
- `sampleSize` = how many reviews came back.
- If `sampleSize >= 3` and the span between `oldestShownDate` and now is under 3 years: `estPerMonth = sampleSize / monthsBetween(oldestShownDate, now)`, and `yearsToLeader = gapToLeader / (estPerMonth * 12)`.
- Otherwise `estPerMonth` and `yearsToLeader` are `null`, and the report shows only the recency statement.

Copy frames this as what it is. When a rate is available: "Google is showing 5 reviews for you, the newest from {recentDate}. That points to roughly {estPerMonth} a month. At that pace, passing {leader} takes about {yearsToLeader} years." When it is not: "Your most recent visible review is from {recentDate}." If that date is over a year old, the line lands on its own.

This is the softest number in the report, the same way the missed-call calculator flags its softest constants. Revisit if Google adds review sorting to the New API, or if testing shows the estimate misleads, in which case a single legacy Place Details call with `reviews_sort=newest` for the target only is the fallback.

---

## Report content: free vs gated

### Free, shown right after the visitor confirms their listing

- **The standings table.** Rank, business name, review count, star rating, for the visitor plus up to 5 competitors. The visitor's row is highlighted.
- **One headline line**, for example: "You rank #4 of 6 nearby on Google reviews. The leader has 412. You have 47."
- The email form, framed as unlocking the plan.

### Gated, shown after the email is submitted

Rendered client-side from the `payload` already in hand plus static copy. No second server call.

- **Catch-up targets.** One line per shop ranked above them: "42 more reviews to move past Comfort Air."
- **Velocity read.** As described above.
- **The review ask script.** Text and email versions, vendor-neutral, in the same plain style as the #6 guide. Draft:
  - Text, same day as the job: "Hi {customer}, this is {your name} at {business}. Thanks for having us out today. If the work went well, a quick Google review helps other homeowners find us more than anything else does. Here is the link, it takes about a minute: {link}. Thank you."
  - Email, sent within a day: a two-line version of the same, with the link on its own line.
- **The 30-day plan.** Concrete, ordered, doable without buying anything:
  1. Ask on the job, out loud, before you leave. The tech who did the work asks, not the office three days later.
  2. Send the link by text within the hour, while it is fresh. Use the script above.
  3. Put the review link on a card in every truck and at the bottom of every invoice.
  4. Reply to every review within a day. Google counts the response, and the next customer reads it.
  5. Have the office call every job the day after. If someone is unhappy, you want that call before they post.
- **The bridge.** "This is the review-request step Aurovi builds into your Jobber or Housecall Pro account, so it fires on every closed job instead of when someone remembers. If you want that set up, reply to this email."

---

## Page and flow

### Layout

Aurovi brand system: Fraunces for headings (`font-serif`), Inter for body (`font-body`), the brand color tokens used in `calc.js` (`bg-primary`, `text-on-surface`, `bg-surface-container`, and so on), Material Symbols for icons. Reference the brand design system folder, not `brand-assets.md`, where they disagree (page background `#fafaf8`, `rounded-lg` buttons, no dark sections).

Form elements sized to content, not `w-full` (repo convention, `feedback_form_element_sizing` memory). Business name gets a normal text width, ZIP is narrow, the trade select fits its longest option ("Pest control"), the submit button is centered with `px-10`.

### Sections, revealed in order

1. **Intro and form.** Headline, one sentence on what they get, then: business name (text, required), ZIP (text, `inputmode="numeric"`, `pattern="\d{5}"`, required), trade (select: HVAC, Plumbing, Electrical, Pest control), submit.
2. **Confirm match** (hidden until `match` returns). "Is this you?" and a radio list of candidates (name and address per row), plus a "None of these" option that returns the visitor to the form with a hint to use the exact Google Business Profile name.
3. **Standings** (hidden until `report` returns). The table and the headline line.
4. **Email unlock** (shown with the standings). First name (optional), email (required), honeypot `hp_check` (off-screen), submit. Copy: "Send me the plan."
5. **The plan** (hidden until the email is saved). Catch-up targets, velocity read, ask script, 30-day plan, bridge.

### Client logic, `report.js`

- `CONFIG.TRADES`: `{ hvac: { label: "HVAC", primaryType: "hvac_contractor" }, plumbing: { label: "Plumbing", primaryType: "plumber" }, electrical: { label: "Electrical", primaryType: "electrician" }, pest: { label: "Pest control", primaryType: "pest_control_service" } }`, plus every copy string the plan section renders. This is the portability config from the avatar note: a med spa version swaps this object and nothing else.
- `API_BASE = "/api/review-gap"`.
- Form submit: POST `{ mode: "match", business_name, zip }`, render candidates.
- Candidate pick: POST `{ mode: "report", placeId, trade }`, render standings, show the email form. Write `?place=<placeId>&trade=<trade>` to the URL with `history.replaceState` so a finished report is shareable and reloadable.
- On page load, if `?place=` and `?trade=` are present, skip straight to `report` mode.
- Email submit:
  1. Honeypot check. If `hp_check` is filled, show the plan and save nothing.
  2. Insert the lead into Supabase over REST with the public anon key, exactly like `calc.js`: `source: "lm-review-gap-report"`, `source_name: "Review Gap Report"`, `full_name` and `email` in the common columns, and `responses` holding `first_name`, `business_name`, `place_id`, `zip`, `trade`, and the full `payload` (standings, ranks, gaps, velocity). Gate success on this insert.
  3. Best-effort POST to `N8N_REVIEW_GAP_WEBHOOK_URL` (blank const for now, the call is skipped when blank).
  4. Reveal the plan section.

Supabase config in `report.js` mirrors `calc.js`: `SUPABASE_URL` and the public `SUPABASE_ANON_KEY` as consts, safe client-side because of the INSERT-only RLS policy on `leads`. The service role key is only ever in the Vercel function's environment.

---

## Supabase

Two new tables, created by hand in the SQL editor (this project has no migrations directory). Run once before testing.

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

Reusing `place_id` to hold the match-hash for `kind='match'` rows is a small schema smell. It is accepted here to keep this to one cache table; the composite primary key keeps the two kinds from colliding.

The `leads` table is unchanged. New lead magnet, new `source` slug, answers land in `responses`, no schema change, per the repo's hybrid model.

---

## Error and edge handling

| Case | Behavior |
|---|---|
| Business not found (`match` returns nothing) | "We could not find that business. Check the spelling and the ZIP, or use the exact name shown on your Google Business Profile." Return to the form. |
| Visitor picks "None of these" | Same as above. |
| Confirmed business has 0 reviews | Report still runs. Rank is last. Headline shifts: "You have no Google reviews yet. Every shop on this list started there. Here is the fastest way up." Velocity section shows the ask script framing only. |
| Fewer than 5 competitors after the 20-mile retry | Show what came back. Add: "There are only {n} other {trade} shops with reviews near you. That makes each review count for more here." |
| Places API error, quota, or `REVIEW_GAP_ENABLED` off | Function returns a clear status. Page: "The lookup is unavailable right now. Leave your email and we will send your report by hand within one business day." The email still inserts to Supabase, so the lead is kept. |
| Rate limited (429) | "You have run this a few times already. Try again in an hour, or email us and we will pull it for you." |
| Supabase insert fails on email submit | Block the plan reveal, show a retry message. Success is gated on the insert, same as `calc.js`. |
| n8n webhook down or blank | Silent. The plan is already on screen. Best-effort by design. |

---

## Testing

No automated suite in this repo. Follow the manual-verification pattern the other two magnets use.

- **`scripts/review-gap-smoke.js`** (a repo-level script, not under `stitch/`): loads `.env.local`, runs `match` then `report` against the live Places API for a known real HVAC business, prints the payload, and asserts the shape: `yourRank` between 1 and `fieldSize`, `competitors.length <= 5`, `reviewsToPass` entries only for shops ranked above the target, `velocity` present. Run once against live.
- **Cache path:** run the same `report` twice, confirm the second is a database hit (log line or timing).
- **Edges:** a made-up business name (not found), a brand-new listing with 0 reviews, a rural ZIP (fewer than 5 competitors, exercises the radius retry).
- **Page, headless browser, like `calc.js`:** fill the form, confirm the match, see the standings, submit the email, see the plan. Confirm a `leads` row with `source = lm-review-gap-report` and the full payload in `responses`.

---

## What Arbaz provides

Mostly done. Remaining:

1. Add `GOOGLE_PLACES_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `REVIEW_GAP_ENABLED=true` to the Vercel project's environment (Production and Preview).
2. Run the two `create table` statements in the Supabase SQL editor.
3. Provide the API key for a local `.env.local` during the build (not committed, not pasted in chat).

Already complete: the `lead-magnets-aurovi` project, billing, Places API (New), the restricted key, the budget alert.

---

## Deploy-hold

Branch `wip/review-gap-report` in `aurovi-website`. Commit the spec, then the plan, then the build. Push the branch to `origin` for backup. No PR, no merge to `main`. Add a row to the Lead Magnets `CLAUDE.md` build-status table. Merge to `main` only when Arbaz is ready to run this as a live service; Vercel deploys within minutes of that push.

---

## Open items

- **Velocity accuracy.** The estimate is off at most 5 relevance-ordered reviews. Framed conservatively in copy. Fallback if it misleads in testing: one legacy Place Details call with `reviews_sort=newest` for the target only.
- **Primary type coverage (resolved during the build, 2026-09-03).** Only `plumber` and `electrician` are valid searchable Google Places (New) types. `hvac_contractor` and `pest_control_service` do not exist (live-verified: `searchNearby` returns HTTP 400), and Google has no HVAC or pest-control type at all. So `hvac` and `pest` skip Nearby Search entirely and build the competitor pool from Text Search (`"HVAC contractor near <city>"` / `"pest control near <city>"`), location-biased to the target with a 10-mile then 20-mile circle and then hard-filtered by straight-line distance to that radius. Known residual: Text Search results are relevance-ranked, not hard-filtered by Google `primaryType`, so an off-trade business could still enter an `hvac` or `pest` pool. The stored `responses.payload` carries each competitor's `primaryType` so bad pools are diagnosable, and idea #5 (the "100 HVAC contractors" original research) is the intended long-term replacement for machine-sourced competitor data. `plumbing` / `electrical` are unchanged: Nearby 10 miles, retry at 20, Text Search top-up if still thin.
- **Rate-limit table growth.** Opportunistic delete is in the design. Consider a Supabase scheduled job instead if the table still grows.
- **Owner-interview validation.** Still not done, repo-wide, unchanged. All 17 lead-magnet scores are desk work.
