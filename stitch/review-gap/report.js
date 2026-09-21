/* ============================================================
   Review Gap Report - client: match, report, standings, capture, plan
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
// anon key: public by design, safe in client code because of the INSERT-only RLS policy on `leads`.
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inl6emZ0a2dmeGpiaXB5bGNreGJqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODEwNzAwMjUsImV4cCI6MjA5NjY0NjAyNX0.mQVO5YZUnTTr6wImCtRmcta8JfrDbe681RKRa1ayz2w';
// n8n "email a copy" (W-review-gap) webhook. The on-page plan renders regardless,
// so this stays best-effort by design.
const N8N_REVIEW_GAP_WEBHOOK_URL = 'https://n8n.arbazsurti.com/webhook/aurovi-review-gap-report';

const API_BASE = '/api/review-gap';

const CONFIG = {
  // primaryType here mirrors the server's TRADES (stitch/api/review-gap.js) for retargeting.
  // The client never reads it; the server copy is authoritative.
  TRADES: {
    hvac:       { label: 'HVAC',         primaryType: null },
    plumbing:   { label: 'Plumbing',     primaryType: 'plumber' },
    electrical: { label: 'Electrical',   primaryType: 'electrician' },
    pest:       { label: 'Pest control', primaryType: null },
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
    bridge: 'This is the review-request step Aurovi builds into how you already run jobs, so it fires on every closed job instead of when someone remembers. If you want that set up, reply to this email.',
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
    state.businessName = state.businessName || (body.you && body.you.name) || '';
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
  const rows = p.standings.map((row, i) => `
    <tr class="${row.isYou ? 'bg-primary/10 font-semibold' : ''}">
      <td class="py-2 pr-4 text-on-surface-variant">${i + 1}</td>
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

  if (p.competitorCount > 0 && p.competitorCount < 5) {
    const label = (CONFIG.TRADES[p.trade] && CONFIG.TRADES[p.trade].label) || 'trade';
    $('rg-thin-note').textContent =
      `There are only ${p.competitorCount} other ${label} shops with reviews near you. That makes each review count for more here.`;
  } else {
    $('rg-thin-note').textContent = '';
  }
}

function buildHeadline(p) {
  if (p.you.userRatingCount === 0) return CONFIG.COPY.zeroReviewHeadline;
  if (p.yourRank === 1 || p.gapToLeader === 0) {
    const label = (CONFIG.TRADES[p.trade] && CONFIG.TRADES[p.trade].label) || 'trade';
    return `You have the most Google reviews of any ${label} shop near you: ${p.you.userRatingCount.toLocaleString('en-US')}. Here is how to hold the lead.`;
  }
  return `You rank #${p.yourRank} of ${p.fieldSize} nearby on Google reviews. The leader has ${p.leaderCount.toLocaleString('en-US')}. You have ${p.you.userRatingCount.toLocaleString('en-US')}.`;
}

// ---------- email capture ----------
async function submitEmail(e) {
  e.preventDefault();
  setError('rg-email-error', '');
  const form = $('rg-email-form');

  // Honeypot: bots fill hidden fields. Pretend success, save nothing.
  if (form.querySelector('input[name="hp_check"]')?.value) { revealPlan(); return; }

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
      }).catch(() => { /* best-effort: the plan is already on screen */ });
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

// The ask-script, 30-day-plan, and bridge blocks render the same whether or not
// the lookup produced a payload, so renderPlan and renderPlanStatic both build
// them through these helpers instead of repeating the markup.
function renderAskScript() {
  $('rg-ask-script').innerHTML = sectionShell(CONFIG.COPY.askHeading, `
    <p class="font-medium">${esc(CONFIG.COPY.askTextLabel)}</p>
    <p class="bg-surface-container-low rounded-lg p-4 whitespace-pre-line">${esc(CONFIG.COPY.askText)}</p>
    <p class="font-medium pt-2">${esc(CONFIG.COPY.askEmailLabel)}</p>
    <p class="bg-surface-container-low rounded-lg p-4 whitespace-pre-line">${esc(CONFIG.COPY.askEmail)}</p>
  `);
}

function renderPlan30() {
  $('rg-plan-30').innerHTML = sectionShell(CONFIG.COPY.planHeading,
    `<ol class="list-decimal list-inside space-y-2">${CONFIG.COPY.plan30.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>`);
}

function renderBridge() {
  $('rg-bridge').innerHTML = `<div class="bg-primary/10 rounded-xl p-6 font-body text-sm">${esc(CONFIG.COPY.bridge)}</div>`;
}

function renderPlan(p) {
  const catchup = p.reviewsToPass.length
    ? p.reviewsToPass.map((x) => `<div class="flex justify-between border-b border-outline-variant/30 py-2"><span>Pass ${esc(x.name)}</span><strong>${x.count.toLocaleString('en-US')} more reviews</strong></div>`).join('')
    : '<p>You are already ahead of every shop on this list. Hold the lead: keep asking on every job.</p>';
  $('rg-catchup').innerHTML = sectionShell(CONFIG.COPY.catchupHeading, catchup);

  $('rg-velocity').innerHTML = sectionShell(CONFIG.COPY.velocityHeading,
    `<p>${esc(buildVelocityLine(p.velocity, p.leaderName))}</p>
     <p class="text-xs text-on-surface-variant/70">${esc(CONFIG.COPY.velocityCaveat)}</p>`);

  renderAskScript();
  renderPlan30();
  renderBridge();
}

// Fallback when the lookup failed but the lead was still captured: no
// payload, so show the static half of the plan only.
function renderPlanStatic() {
  $('rg-catchup').innerHTML = '';
  $('rg-velocity').innerHTML = '';
  renderAskScript();
  renderPlan30();
  renderBridge();
}

function buildVelocityLine(v, leaderName) {
  if (!v) return '';
  if (v.mode === 'rate') {
    let line = `Google shows ${v.sampleSize} reviews for you, the newest from ${fmtDate(v.recentDate)}. That points to roughly ${v.estPerMonth} a month.`;
    if (typeof v.yearsToLeader === 'number' && v.yearsToLeader > 0) {
      line += ` At that pace, passing ${leaderName} takes about ${v.yearsToLeader} years.`;
    }
    return line;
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
