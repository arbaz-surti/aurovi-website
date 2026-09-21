/* ============================================================
   Review Gap Report - smoke + unit checks (no test framework)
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

  console.log('buildStandings: zero-review target');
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

  console.log('reportCacheKey');
  const { reportCacheKey } = require('../stitch/api/review-gap.js')._internal;
  assert(reportCacheKey('PID', 'hvac') !== reportCacheKey('PID', 'plumbing'), 'same placeId, different trade -> different cache key');
  assert(reportCacheKey('PID', 'hvac') === 'PID|hvac', 'cache key format is placeId|trade');

  console.log('milesBetween');
  const { milesBetween } = require('../stitch/api/review-gap.js')._internal;
  const phx = { latitude: 33.4484, longitude: -112.0740 };
  const tus = { latitude: 32.2226, longitude: -110.9747 };
  const d = milesBetween(phx, tus);
  assert(d > 100 && d < 120, 'Phoenix to Tucson is about 110 miles');
  assert(milesBetween(phx, null) === Infinity, 'missing point -> Infinity (filtered out)');
  assert(milesBetween(phx, phx) < 0.001, 'same point -> ~0 miles');
}

async function main() {
  loadEnvLocal();
  const args = parseArgs(process.argv);

  if (args.unit || args._.includes('unit')) {
    unitTests();
    console.log(failures ? `\n${failures} failure(s)` : '\nall unit checks passed');
    process.exit(failures ? 1 : 0);
  }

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
      console.log('(match returned zero candidates; expected for a made-up name, report step needs --place)');
    }
  }

  if (wantReport && !placeId) {
    console.log('\nSKIP report: no placeId (pass --place <id> or use a real --name/--zip that matches)');
  } else if (wantReport) {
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
  }

  console.log(failures ? `\n${failures} failure(s)` : '\nall checks passed');
  process.exit(failures ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
