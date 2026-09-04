/* ============================================================
   Review Gap Report - server function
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

// ---------- Trade config: mirrors CONFIG.TRADES in stitch/review-gap/report.js ----------
// Retarget the magnet at a different avatar by changing this object (and the one
// in report.js). Nothing else in this file is trade-specific.
const TRADES = {
  hvac:       { primaryType: null,         searchLabel: 'HVAC contractor' },
  plumbing:   { primaryType: 'plumber',    searchLabel: 'plumber' },
  electrical: { primaryType: 'electrician', searchLabel: 'electrician' },
  pest:       { primaryType: null,         searchLabel: 'pest control' },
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
const MASK_TEXT_MATCH = 'places.id,places.displayName,places.formattedAddress,places.primaryType,places.primaryTypeDisplayName';
const MASK_DETAILS           = 'id,displayName,formattedAddress,primaryType,location,rating,userRatingCount,businessStatus,reviews';
const MASK_NEARBY            = 'places.id,places.displayName,places.rating,places.userRatingCount,places.businessStatus';
const MASK_TEXT_COMPETITORS = 'places.id,places.displayName,places.location,places.rating,places.userRatingCount,places.businessStatus,places.primaryType';

// ---------- pure helpers ----------
function sha1(s)   { return crypto.createHash('sha1').update(String(s)).digest('hex'); }
function sha256(s) { return crypto.createHash('sha256').update(String(s)).digest('hex'); }
function isFiveDigitZip(s) { return /^\d{5}$/.test(String(s == null ? '' : s).trim()); }
function reportCacheKey(placeId, trade) { return placeId + '|' + trade; }
function round(n, places) { const f = Math.pow(10, places); return Math.round(n * f) / f; }

// Straight-line miles between two { latitude, longitude } points. Infinity if either is missing.
function milesBetween(a, b) {
  if (!a || !b || typeof a.latitude !== 'number' || typeof b.latitude !== 'number') return Infinity;
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 3958.8;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const s = Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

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
    primaryType: p.primaryType || null,
    location: p.location || null,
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

function textSearch(deps, textQuery, mask, maxResultCount, locationBias) {
  const body = { textQuery, maxResultCount, regionCode: 'US', languageCode: 'en' };
  if (locationBias) body.locationBias = locationBias;
  return placesFetch(deps, '/places:searchText', { mask, body });
}

function placeDetails(deps, placeId) {
  return placesFetch(deps, '/places/' + encodeURIComponent(placeId) + '?languageCode=en&regionCode=US', { method: 'GET', mask: MASK_DETAILS });
}

function nearbySearch(deps, center, radius, primaryType) {
  return placesFetch(deps, '/places:searchNearby', {
    mask: MASK_NEARBY,
    body: {
      includedPrimaryTypes: [primaryType],
      maxResultCount: 20,
      rankPreference: 'POPULARITY',
      regionCode: 'US',
      languageCode: 'en',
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
  if (!deps.rateSalt) {
    deps.log('RATE_SALT is not set; skipping rate-limit so no unsalted IP hash is stored');
    return false;
  }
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

async function runReport(deps, body) {
  const placeId = String(body.placeId || '').trim();
  const trade = String(body.trade || '').trim();
  if (!placeId || !TRADES[trade]) return { status: 400, body: { error: 'bad_input' } };
  const cacheKey = reportCacheKey(placeId, trade);

  // 1. Rate limit (before the cache, per spec): every report lookup counts.
  if (await rateLimited(deps, body.ipHash)) {
    return { status: 429, body: { error: 'rate_limited' } };
  }

  // 2. Cache.
  const cached = await cacheGet(deps, cacheKey, 'report', REPORT_TTL_MS);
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

  // 4. Competitor pool.
  //    plumbing / electrical have a Google Places type: Nearby at 10mi, retry at
  //    20mi, then a Text Search top-up if still under 5 passing shops.
  //    hvac / pest have no Places type: Text Search only, location-biased to the
  //    target so results stay within roughly the same radius.
  const primaryType = TRADES[trade].primaryType;
  const passesFilter = (c) =>
    c.placeId && c.placeId !== target.placeId && c.businessStatus === 'OPERATIONAL' && typeof c.userRatingCount === 'number';
  const enoughPassing = (arr) => arr.filter(passesFilter).length >= 5;
  const city = cityFromAddress(target.address);
  const compQuery = TRADES[trade].searchLabel + (city ? ' near ' + city : '');

  let radiusMiles = 10;
  let pool = [];
  try {
    if (primaryType) {
      const near10 = await nearbySearch(deps, target.location, RADIUS_10MI, primaryType);
      pool = (near10.places || []).map(normalizeCompetitor);
      if (!enoughPassing(pool)) {
        radiusMiles = 20;
        const near20 = await nearbySearch(deps, target.location, RADIUS_20MI, primaryType);
        const m = new Map();
        for (const c of pool.concat((near20.places || []).map(normalizeCompetitor))) {
          if (c.placeId) m.set(c.placeId, c);
        }
        pool = Array.from(m.values());
      }
    }

    if (!enoughPassing(pool)) {
      const firstRadius = primaryType ? RADIUS_20MI : RADIUS_10MI;
      const ts = await textSearch(deps, compQuery, MASK_TEXT_COMPETITORS, 20, {
        circle: { center: target.location, radius: firstRadius },
      });
      const tsRecords = (ts.places || [])
        .map(normalizeCompetitor)
        .filter((c) => milesBetween(target.location, c.location) <= radiusMiles);
      const merged = new Map();
      for (const c of pool.concat(tsRecords)) {
        if (c.placeId) merged.set(c.placeId, c);
      }
      pool = Array.from(merged.values());

      if (!primaryType && !enoughPassing(pool)) {
        radiusMiles = 20;
        const ts20 = await textSearch(deps, compQuery, MASK_TEXT_COMPETITORS, 20, {
          circle: { center: target.location, radius: RADIUS_20MI },
        });
        const ts20Records = (ts20.places || [])
          .map(normalizeCompetitor)
          .filter((c) => milesBetween(target.location, c.location) <= radiusMiles);
        for (const c of ts20Records) {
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

  await cachePut(deps, cacheKey, 'report', payload);
  return { status: 200, body: payload };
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

// ---------- response helper ----------
function sendJson(res, status, obj) {
  const payload = JSON.stringify(obj);
  res.setHeader('Content-Type', 'application/json');
  if (typeof res.status === 'function') { res.status(status).send(payload); }
  else { res.statusCode = status; res.end(payload); }
}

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
      const clientIp = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
      const ipHash = sha256(clientIp + deps.rateSalt);
      const r = await runReport(deps, { placeId: body.placeId, trade: body.trade, ipHash });
      return sendJson(res, r.status, r.body);
    }
    return sendJson(res, 400, { error: 'bad_mode' });
  } catch (e) {
    deps.log('unhandled:', (e && e.stack) || e);
    return sendJson(res, 500, { error: 'server_error' });
  }
}

module.exports = handler;
module.exports.default = handler;
module.exports._internal = {
  TRADES, buildStandings, computeVelocity, normalizeCompetitor, cityFromAddress,
  displayNameText, sha1, sha256, isFiveDigitZip, round, reportCacheKey, milesBetween,
  runMatch, runReport, makeDeps,
};
