/* ============================================================
   Missed-Call Revenue Calculator — data + math + render + capture
   Lead magnet for aurovi.ai/missed-calls
   ============================================================

   Every constant that drives the math is declared below as
   { value, label, source } and rendered — with its source — in the
   "Show the math" disclosure, where it is also user-editable. This
   is deliberate: a skeptical trade audience dismisses a number from
   a black box, but can't dismiss arithmetic they can see and adjust.

   Source-quality note (read before editing defaults):
   Ticket-price figures come from named cost aggregators (HomeAdvisor/
   Angi) and vendor benchmark reports (CallRail, Housecall Pro) —
   treat those as reasonably solid. The no-callback rate, after-hours
   share, and recovery rates are aggregated from AI-answering-service
   marketing content that recycles the same handful of statistics
   without a fully traceable primary study — treat those as directional
   starting points, not verified fact. All of it is overridable in the
   UI for exactly this reason. Replacing this whole file's assumptions
   with the planned "100 HVAC contractors" original research (see
   lead-magnet-ideas.md, idea #5) is the intended long-term fix.
*/

// ---------- Lead-capture config (mirrors stitch/index.html) ----------
const SUPABASE_URL = 'https://yzzftkgfxjbipylckxbj.supabase.co';
// anon key: public by design — safe in client code because of the INSERT-only RLS policy on `leads`.
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inl6emZ0a2dmeGpiaXB5bGNreGJqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODEwNzAwMjUsImV4cCI6MjA5NjY0NjAyNX0.mQVO5YZUnTTr6wImCtRmcta8JfrDbe681RKRa1ayz2w';
// n8n "missed-call report" (W3) webhook. On-page report renders regardless of this being
// set, so this stays best-effort by design (see plan §Lead capture).
const N8N_REPORT_WEBHOOK_URL = 'https://n8n.arbazsurti.com/webhook/aurovi-missed-call-report';

// ---------- Shared assumptions (apply across all trades) ----------
const SHARED_ASSUMPTIONS = {
  noCallbackRate: {
    value: 0.85,
    label: 'Callers who don’t reach a live person and never call back',
    source: 'Forbes / BrightLocal / CallRail data, as aggregated by SkipCalls (2026): 85% of callers who reach voicemail or a dead ring never call back. They move on to the next number on the list.',
  },
  afterHoursShare: {
    value: 0.35,
    label: 'Share of missed calls that happen outside business hours',
    source: 'Home Services Industry Phone Statistics (AgentZap, 2026): 25–40% of inbound home-service calls arrive outside standard 8am–5pm hours. Aurovi defaults to the midpoint.',
  },
  afterHoursRecoveryRate: {
    value: 0.70,
    label: 'Share of after-hours loss recovered by answering 24/7',
    source: 'Aurovi estimate, not an external stat. An always-on receptionist catches most but not all after-hours callers (some still hang up or need a faster human hand-off). Adjust freely.',
  },
  textBackRecoveryRate: {
    value: 0.25,
    label: 'Share of business-hours loss recovered by instant text-back',
    source: 'Industry-vendor estimates put revenue recovered via automated missed-call text-back at 18–34% of what would otherwise be lost (aggregated by SchedulingKit/Aloware, 2026). Aurovi defaults near the midpoint.',
  },
};

// ---------- Per-trade defaults ----------
// callsPerDay is contextual (bounds the missed-calls slider and gives the number meaning);
// missedPerDay is the number that actually drives the math — a direct count reads more
// clearly to an owner than a percentage ("I get 8 a day, I miss about 2 of them").
const TRADES = {
  hvac: {
    label: 'HVAC',
    headline: 'What your HVAC phone is costing you.',
    subhead: 'Four numbers. Thirty seconds. No email required to see it.',
    defaults: { callsPerDay: 8, missedPerDay: 2, avgJobValue: 650, closeRate: 40 },
    sources: {
      callsPerDay: 'Small residential HVAC shops field dozens of inbound calls per week outside peak season (dispatcher call-volume reporting, Better Call Armstrong, 2026). Peak summer/winter weeks can run 2–4x higher. Raise this during your busy season.',
      missedPerDay: 'The typical HVAC contractor misses roughly one-quarter of incoming calls, spiking to 35%+ in peak season (Home Services Industry Phone Statistics, AgentZap, 2026). That’s about 2 in 8 at Aurovi’s default volume.',
      avgJobValue: 'HVAC repair tickets run $400–700 on the common range (BuiltOnTenth, 2025) up to a reported $1,205 average by 2025 (Housecall Pro 2026 Industry Trends Report). Aurovi defaults to $650, a blended repair/service figure. Equipment replacements ($7,500–14,000+) are excluded since those are usually scheduled estimates, not same-call bookings.',
      closeRate: 'Close rates on answered HVAC calls run 30–50% on replacement estimates and 60–70%+ on repair/service calls for top operators (Foundry CRO / Pipeline On 2026 benchmarks). Aurovi defaults to a blended 40%.',
    },
  },
  plumbing: {
    label: 'Plumbing',
    headline: 'What your plumbing phone is costing you.',
    subhead: 'Four numbers. Thirty seconds. No email required to see it.',
    defaults: { callsPerDay: 9, missedPerDay: 2, avgJobValue: 340, closeRate: 35 },
    sources: {
      callsPerDay: 'Established plumbers report up to 15–25 calls/day in peak periods (industry call-volume reporting, 2026); Aurovi defaults to a more typical off-peak day for a small 3–10-tech shop.',
      missedPerDay: 'Home-service businesses average call-miss rates in the low-to-mid 20s percent range outside HVAC-style seasonal spikes (Home Services Industry Phone Statistics, AgentZap, 2026). That’s about 2 in 9 at Aurovi’s default volume.',
      avgJobValue: 'Professional plumber services average $340 nationally, ranging $182–500 (HomeAdvisor/Angi 2025 cost data).',
      closeRate: 'Phone-inquiry-to-booking conversion for plumbing is reported anywhere from ~15% to 45%+ depending on methodology (CallRail 2026 Home Services Marketing Statistics). Aurovi defaults to a conservative 35%. Adjust to your own numbers if you track them.',
    },
  },
  electrical: {
    label: 'Electrical',
    headline: 'What your electrical phone is costing you.',
    subhead: 'Four numbers. Thirty seconds. No email required to see it.',
    defaults: { callsPerDay: 5, missedPerDay: 1, avgJobValue: 380, closeRate: 35 },
    sources: {
      callsPerDay: 'Small electrical contractors typically run lower call volume than HVAC/plumbing outside storm or code-inspection season (industry call-volume reporting, 2026).',
      missedPerDay: 'Home-service businesses average call-miss rates in the low-to-mid 20s percent range outside HVAC-style seasonal spikes (Home Services Industry Phone Statistics, AgentZap, 2026). That’s about 1 in 5 at Aurovi’s default volume.',
      avgJobValue: 'Electrician services average $348 across all electrical work, $419 for common residential tasks like outlets, fixtures, and panels (HomeAdvisor/Angi 2025 cost data).',
      closeRate: 'Phone-inquiry-to-booking conversion for electrical work is reported in a wide range depending on methodology (CallRail 2026 Home Services Marketing Statistics). Aurovi defaults to a conservative 35%.',
    },
  },
  pest: {
    label: 'Pest control',
    headline: 'What your pest-control phone is costing you.',
    subhead: 'Four numbers. Thirty seconds. No email required to see it.',
    defaults: { callsPerDay: 6, missedPerDay: 1, avgJobValue: 220, closeRate: 45 },
    sources: {
      callsPerDay: 'Pest control offices are typically better-staffed during business hours than emergency trades, but still see meaningful after-hours call volume (industry reporting, 2026). Adjust to your own average.',
      missedPerDay: 'Pest control businesses generally run a lower call-miss rate than emergency trades thanks to office/reception staffing (directional estimate). That’s about 1 in 6 at Aurovi’s default volume. Adjust to your own numbers.',
      avgJobValue: 'First-time pest-control service calls run $150–300; ongoing monthly visits run $40–75 (HomeBudgetExpert / BetterTermite, 2025–26). Aurovi defaults to $220, weighted toward the initial-service calls most likely to be lost when a call is missed.',
      closeRate: 'Pest control shows the highest reported phone-close rate of the four trades: around 45% (CallRail 2026 Home Services Marketing Statistics).',
    },
  },
};

const DEFAULT_TRADE = 'hvac';
const DAYS_PER_MONTH = 30.4; // 365.25 / 12

// ---------- Math ----------
function computeResults(inputs, assumptions) {
  const { missedPerDay, avgJobValue, closeRate } = inputs;
  const missedPerMonth = missedPerDay * DAYS_PER_MONTH;
  const lostOpportunities = missedPerMonth * assumptions.noCallbackRate.value;
  const jobsLostPerMonth = lostOpportunities * (closeRate / 100);
  const monthlyLoss = jobsLostPerMonth * avgJobValue;
  const annualLoss = monthlyLoss * 12;
  const afterHoursLoss = monthlyLoss * assumptions.afterHoursShare.value;
  const businessHoursLoss = monthlyLoss - afterHoursLoss;
  const fixAfterHours = afterHoursLoss * assumptions.afterHoursRecoveryRate.value;
  const fixTextBack = businessHoursLoss * assumptions.textBackRecoveryRate.value;
  const fixBoth = fixAfterHours + fixTextBack;

  return {
    missedPerMonth, lostOpportunities, jobsLostPerMonth, monthlyLoss, annualLoss,
    afterHoursLoss, businessHoursLoss, fixAfterHours, fixTextBack, fixBoth,
  };
}

// ---------- Formatting ----------
function formatCurrency(n) {
  return '$' + Math.round(n).toLocaleString('en-US');
}
function formatNumber(n) {
  return Math.round(n).toLocaleString('en-US');
}

// ---------- State ----------
const state = {
  trade: DEFAULT_TRADE,
  inputs: { ...TRADES[DEFAULT_TRADE].defaults },
  assumptions: JSON.parse(JSON.stringify(SHARED_ASSUMPTIONS)), // deep copy so overrides don't mutate the source table
};

// ---------- URL sync ----------
function readStateFromURL() {
  const params = new URLSearchParams(window.location.search);
  const tradeParam = params.get('trade');
  const trade = TRADES[tradeParam] ? tradeParam : DEFAULT_TRADE;
  state.trade = trade;
  state.inputs = { ...TRADES[trade].defaults };

  const c = parseFloat(params.get('c'));
  const m = parseFloat(params.get('m'));
  const j = parseFloat(params.get('j'));
  const r = parseFloat(params.get('r'));
  if (!isNaN(c)) state.inputs.callsPerDay = c;
  if (!isNaN(m)) state.inputs.missedPerDay = m;
  if (!isNaN(j)) state.inputs.avgJobValue = j;
  if (!isNaN(r)) state.inputs.closeRate = r;
  clampMissedToCallVolume();
}

// Missed calls can never exceed total calls — enforced whenever either changes.
function clampMissedToCallVolume() {
  state.inputs.missedPerDay = Math.min(state.inputs.missedPerDay, state.inputs.callsPerDay);
}

function writeStateToURL() {
  const params = new URLSearchParams();
  params.set('trade', state.trade);
  params.set('c', state.inputs.callsPerDay);
  params.set('m', state.inputs.missedPerDay);
  params.set('j', state.inputs.avgJobValue);
  params.set('r', state.inputs.closeRate);
  const newUrl = window.location.pathname + '?' + params.toString();
  window.history.replaceState({}, '', newUrl);
}

function getShareUrl() {
  return window.location.origin + window.location.pathname + '?' + new URLSearchParams({
    trade: state.trade,
    c: state.inputs.callsPerDay,
    m: state.inputs.missedPerDay,
    j: state.inputs.avgJobValue,
    r: state.inputs.closeRate,
  }).toString();
}

// ---------- Render ----------
function renderAll() {
  const results = computeResults(state.inputs, state.assumptions);
  renderInputs();
  renderResults(results);
  renderMath(results);
  renderReportPreviewData(results); // keeps the (hidden) report content in sync so reveal is instant
  return results;
}

function renderInputs() {
  const trade = TRADES[state.trade];
  document.getElementById('page-headline').textContent = trade.headline;
  document.getElementById('page-subhead').textContent = trade.subhead;

  document.getElementById('input-calls').value = state.inputs.callsPerDay;
  document.getElementById('input-calls-out').textContent = formatNumber(state.inputs.callsPerDay);

  // Missed calls can't exceed total calls — cap the slider's range to match.
  const missSlider = document.getElementById('input-miss');
  missSlider.max = state.inputs.callsPerDay;
  missSlider.value = state.inputs.missedPerDay;
  document.getElementById('input-miss-out').textContent =
    `${formatNumber(state.inputs.missedPerDay)} of ${formatNumber(state.inputs.callsPerDay)}`;

  document.getElementById('input-job').value = state.inputs.avgJobValue;
  document.getElementById('input-close').value = state.inputs.closeRate;
  document.getElementById('input-close-out').textContent = Math.round(state.inputs.closeRate) + '%';

  document.querySelectorAll('.trade-option').forEach((btn) => {
    const active = btn.dataset.trade === state.trade;
    btn.classList.toggle('bg-primary', active);
    btn.classList.toggle('text-on-primary', active);
    btn.classList.toggle('bg-surface-container', !active);
    btn.classList.toggle('text-on-surface', !active);
  });
}

function renderResults(results) {
  const monthly = formatCurrency(results.monthlyLoss);
  document.getElementById('result-monthly').textContent = monthly;
  document.getElementById('result-annual').textContent = formatCurrency(results.annualLoss) + ' a year';
  document.getElementById('result-after-hours').textContent = formatCurrency(results.afterHoursLoss);
  document.getElementById('result-business-hours').textContent = formatCurrency(results.businessHoursLoss);
  document.getElementById('result-missed-calls').textContent = formatNumber(results.missedPerMonth);
  document.getElementById('result-jobs-lost').textContent = formatNumber(results.jobsLostPerMonth);

  // Mobile sticky bar mirrors the headline figure.
  const sticky = document.getElementById('sticky-monthly');
  if (sticky) sticky.textContent = monthly + '/mo';
}

function renderMath(results) {
  const a = state.assumptions;
  const i = state.inputs;
  document.getElementById('math-steps').innerHTML = `
    <p>${formatNumber(i.missedPerDay)} missed calls/day (out of ${formatNumber(i.callsPerDay)}) &times; 30.4 days/month = <strong>${formatNumber(results.missedPerMonth)} missed calls/month</strong></p>
    <p>Of those, ${Math.round(a.noCallbackRate.value * 100)}% give up for good instead of calling back later = <strong>${formatNumber(results.lostOpportunities)} calls actually at risk of being lost</strong></p>
    <p>If you caught them before they gave up, ${Math.round(i.closeRate)}% would close like any answered call = <strong>${formatNumber(results.jobsLostPerMonth)} jobs lost/month</strong></p>
    <p>&times; ${formatCurrency(i.avgJobValue)} average job = <strong>${formatCurrency(results.monthlyLoss)}/month, ${formatCurrency(results.annualLoss)}/year</strong></p>
  `;

  const assumptionRows = Object.entries(a).map(([key, assumption]) => `
    <div class="py-3 border-t border-outline-variant/30">
      <div class="flex items-center justify-between gap-4">
        <label class="font-body text-sm text-on-surface-variant flex-1" for="assumption-${key}">${assumption.label}</label>
        <input id="assumption-${key}" data-assumption="${key}" type="number" step="1" min="0" max="100"
          value="${Math.round(assumption.value * 100)}"
          class="w-20 bg-white border border-outline-variant rounded-lg px-2 py-1 text-sm text-right font-body" />
        <span class="text-sm text-on-surface-variant">%</span>
      </div>
      <p class="font-body text-xs text-on-surface-variant/70 mt-1">${assumption.source}</p>
    </div>
  `).join('');
  document.getElementById('assumptions-list').innerHTML = assumptionRows;

  document.querySelectorAll('#assumptions-list input[data-assumption]').forEach((el) => {
    el.addEventListener('input', (e) => {
      const key = e.target.dataset.assumption;
      const pct = parseFloat(e.target.value);
      if (!isNaN(pct)) {
        state.assumptions[key].value = pct / 100;
        renderAll();
      }
    });
  });

  // Per-trade input sources, shown alongside the math.
  const trade = TRADES[state.trade];
  document.getElementById('input-sources').innerHTML = `
    <p><strong>Calls per day:</strong> ${trade.sources.callsPerDay}</p>
    <p><strong>How many go unanswered:</strong> ${trade.sources.missedPerDay}</p>
    <p><strong>Average job value:</strong> ${trade.sources.avgJobValue}</p>
    <p><strong>Close rate:</strong> ${trade.sources.closeRate}</p>
  `;
}

// ---------- Report (rendered on-page immediately on submit; same content emailed best-effort) ----------
let lastResults = null;
function renderReportPreviewData(results) {
  lastResults = results; // cached so the submit handler doesn't need to recompute
}

function buildReportHTML(firstName, results) {
  const trade = TRADES[state.trade];
  const i = state.inputs;
  const a = state.assumptions;
  const name = firstName ? firstName.split(' ')[0] : 'there';

  return `
    <div class="space-y-10">
      <div>
        <p class="font-body text-on-surface-variant">Hi ${name}, here's exactly where the ${formatCurrency(results.monthlyLoss)}/month for your ${trade.label.toLowerCase()} business comes from, and what to do about it.</p>
      </div>

      <div>
        <p class="text-xs font-label font-bold tracking-widest uppercase text-primary/60 mb-3">01. The math</p>
        <div class="font-body text-sm text-on-surface space-y-1">
          ${document.getElementById('math-steps').innerHTML}
        </div>
      </div>

      <div>
        <p class="text-xs font-label font-bold tracking-widest uppercase text-primary/60 mb-3">02. When the money leaks</p>
        <p class="font-body text-sm text-on-surface-variant mb-3">Most ${trade.label.toLowerCase()} owners assume it's all after-hours. It usually isn't. A meaningful share of missed calls happen during the day, while your team is on a job or the line is already busy.</p>
        <div class="grid grid-cols-2 gap-4">
          <div class="bg-surface-container-low rounded-xl p-4">
            <p class="text-xs font-label uppercase tracking-widest text-on-surface-variant/70">After hours</p>
            <p class="font-serif text-2xl font-bold text-primary">${formatCurrency(results.afterHoursLoss)}</p>
            <p class="font-body text-xs text-on-surface-variant">Nobody's there to answer at all.</p>
          </div>
          <div class="bg-surface-container-low rounded-xl p-4">
            <p class="text-xs font-label uppercase tracking-widest text-on-surface-variant/70">Business hours</p>
            <p class="font-serif text-2xl font-bold text-primary">${formatCurrency(results.businessHoursLoss)}</p>
            <p class="font-body text-xs text-on-surface-variant">Missed while crews are out or the line's busy.</p>
          </div>
        </div>
      </div>

      <div>
        <p class="text-xs font-label font-bold tracking-widest uppercase text-primary/60 mb-3">03. What each fix is worth</p>
        <div class="space-y-2 font-body text-sm">
          <div class="flex justify-between border-b border-outline-variant/30 py-2">
            <span>Answer after-hours calls</span><strong>+${formatCurrency(results.fixAfterHours)}/mo</strong>
          </div>
          <div class="flex justify-between border-b border-outline-variant/30 py-2">
            <span>60-second text-back on every missed call</span><strong>+${formatCurrency(results.fixTextBack)}/mo</strong>
          </div>
          <div class="flex justify-between py-2">
            <span class="font-semibold">Both</span><strong class="text-primary">+${formatCurrency(results.fixBoth)}/mo</strong>
          </div>
        </div>
      </div>

      <div>
        <p class="text-xs font-label font-bold tracking-widest uppercase text-primary/60 mb-3">04. A three-step recovery plan</p>
        <ol class="font-body text-sm text-on-surface-variant space-y-3 list-decimal list-inside">
          <li><strong class="text-on-surface">Turn on missed-call text-back today.</strong> Most phone carriers and field-service platforms (Jobber, Housecall Pro) support this natively. You can do this yourself this week.</li>
          <li><strong class="text-on-surface">Route after-hours calls somewhere that answers.</strong> An answering service or AI receptionist that qualifies the job and books or escalates it.</li>
          <li><strong class="text-on-surface">Connect it to your CRM.</strong> Every answered call becomes a qualified record automatically. No one retypes a name off a sticky note.</li>
        </ol>
        <p class="font-body text-sm text-on-surface-variant mt-4">This is the exact workflow Aurovi builds for ${trade.label.toLowerCase()} contractors: 24/7 answering &rarr; qualification &rarr; booking &rarr; CRM record &rarr; follow-up. If you'd like to see it running on your own number, reply to this email.</p>
      </div>
    </div>
  `;
}

// ---------- Form / capture ----------
function wireForm() {
  const form = document.getElementById('capture-form');
  const showSuccess = () => {
    document.getElementById('capture-form-wrap').classList.add('hidden');
    document.getElementById('report').classList.remove('hidden');
    document.getElementById('report').scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const showError = () => {
    let el = document.getElementById('capture-error');
    if (!el) {
      el = document.createElement('p');
      el.id = 'capture-error';
      el.className = 'font-body text-sm text-red-600 mt-2';
      form.appendChild(el);
    }
    el.textContent = 'Sorry, something went wrong saving your request. Please try again.';
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    // Honeypot: bots fill hidden fields, humans don't. Pretend success, save nothing.
    if (form.querySelector('input[name="hp_check"]')?.value) {
      renderReport();
      showSuccess();
      return;
    }

    const fd = new FormData(form);
    const firstName = (fd.get('first_name') || '').toString().trim();
    const email = (fd.get('email') || '').toString().trim();
    const results = lastResults || computeResults(state.inputs, state.assumptions);
    const shareUrl = getShareUrl();

    const lead = {
      full_name: firstName || null,
      email: email || null,
      source: 'lm-missed-call-calculator',
      source_name: 'Missed-Call Revenue Calculator',
      responses: {
        first_name: firstName || null,
        trade: state.trade,
        inputs: { ...state.inputs },
        results: {
          missedPerMonth: results.missedPerMonth,
          lostOpportunities: results.lostOpportunities,
          jobsLostPerMonth: results.jobsLostPerMonth,
          monthlyLoss: results.monthlyLoss,
          annualLoss: results.annualLoss,
          afterHoursLoss: results.afterHoursLoss,
          businessHoursLoss: results.businessHoursLoss,
          fixAfterHours: results.fixAfterHours,
          fixTextBack: results.fixTextBack,
          fixBoth: results.fixBoth,
        },
        assumptions_used: Object.fromEntries(
          Object.entries(state.assumptions).map(([k, v]) => [k, v.value])
        ),
        results_url: shareUrl,
      },
    };

    const submitBtn = form.querySelector('button[type="submit"]');
    const originalLabel = submitBtn ? submitBtn.textContent : '';
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Sending…'; }

    try {
      // 1) Save the lead to Supabase first — must succeed before any success UI,
      //    so a lead is never lost to n8n downtime.
      const res = await fetch(`${SUPABASE_URL}/rest/v1/leads`, {
        method: 'POST',
        headers: {
          'apikey': SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
          'Prefer': 'return=minimal',
        },
        body: JSON.stringify(lead),
      });
      if (!res.ok) throw new Error('Supabase insert failed: ' + res.status);

      // 2) Reveal the full report inline immediately — it's renderable client-side,
      //    so deliver it now rather than making them wait on an inbox.
      renderReport(firstName, results);
      showSuccess();

      // 3) Best-effort: email a copy via n8n. Never blocks/breaks the UX.
      if (N8N_REPORT_WEBHOOK_URL) {
        fetch(N8N_REPORT_WEBHOOK_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email, first_name: firstName, trade: state.trade,
            inputs: lead.responses.inputs, results: lead.responses.results,
            assumptions_used: lead.responses.assumptions_used,
            results_url: shareUrl,
          }),
        }).catch(() => { /* best-effort — on-page report already covers delivery */ });
      }
    } catch (err) {
      showError();
    } finally {
      if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = originalLabel; }
    }
  });
}

function renderReport(firstName, results) {
  document.getElementById('report-content').innerHTML = buildReportHTML(firstName, results || lastResults);
}

// ---------- Wiring ----------
function wireInputs() {
  const bind = (id, key) => {
    document.getElementById(id).addEventListener('input', (e) => {
      state.inputs[key] = parseFloat(e.target.value);
      // Calls-per-day is the missed-calls slider's ceiling — dragging it below the
      // current missed count must pull missed down with it, not leave an invalid state.
      clampMissedToCallVolume();
      renderAll();
      writeStateToURL();
    });
  };
  bind('input-calls', 'callsPerDay');
  bind('input-miss', 'missedPerDay');
  bind('input-job', 'avgJobValue');
  bind('input-close', 'closeRate');
}

function wireTradeSelector() {
  document.querySelectorAll('.trade-option').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.trade = btn.dataset.trade;
      state.inputs = { ...TRADES[state.trade].defaults };
      renderAll();
      writeStateToURL();
    });
  });
}

function wireDisclosure() {
  const toggle = document.getElementById('math-toggle');
  const panel = document.getElementById('math-panel');
  toggle.addEventListener('click', () => {
    const isOpen = !panel.classList.contains('hidden');
    panel.classList.toggle('hidden', isOpen);
    toggle.querySelector('.disclosure-caret').classList.toggle('rotate-90', !isOpen);
  });
}

// ---------- Init ----------
document.addEventListener('DOMContentLoaded', () => {
  readStateFromURL();
  writeStateToURL();
  wireInputs();
  wireTradeSelector();
  wireDisclosure();
  wireForm();
  renderAll();
});
