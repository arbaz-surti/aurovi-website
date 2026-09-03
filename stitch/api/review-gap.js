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
