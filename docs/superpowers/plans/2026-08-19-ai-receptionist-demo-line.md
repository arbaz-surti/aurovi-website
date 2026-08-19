# AI Receptionist Demo Line Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a static landing page where a visitor enters their business name/trade/hours and immediately talks, in-browser, to an AI voice agent role-playing as their own business's receptionist — no phone number, no backend, no signup.

**Architecture:** Pure static-site addition (no build tooling exists in this repo). One pre-configured Vapi assistant is reused for every visitor; business details are injected per call via Vapi's `assistantOverrides.variableValues`, passed directly from browser JS using Vapi's public key — the same client-side-secret trust model this repo already uses for the Supabase anon key. No server round-trip to start a call.

**Tech Stack:** Vanilla HTML/CSS/JS, Tailwind via CDN, Vapi Web SDK via the `html-script-tag` CDN bundle (`window.vapiSDK`), Supabase REST (anon key, INSERT-only RLS) for lead capture — all matching `stitch/missed-calls/`'s existing pattern.

**Spec:** `docs/superpowers/specs/2026-08-19-ai-receptionist-demo-line-design.md`

## Global Constraints

- No email gate before the call — business form → call directly. Email capture is optional and appears only after the call ends.
- Dedicated landing page at `stitch/demo-line/`, not a homepage section — plus one small homepage nav CTA linking to it.
- Cost caps live on the Vapi assistant itself: `maxDurationSeconds` = 180, silence-timeout auto-hangup = 30s. No client-side rate limiting in this build (deferred — see spec's Open Items).
- No phone number, no telephony vendor, no backend/n8n round-trip to start a call.
- Design tokens are 100% inherited from `stitch/missed-calls/index.html` — same Tailwind config block, same Fraunces/Inter fonts, same `#D97706` primary / `#fafaf8` background / `rounded-lg` buttons. No new tokens.
- No automated test suite (this repo has no build/test tooling — matches `stitch/missed-calls/`, which also shipped without one). Each task's "test" step is a concrete manual/browser verification instead of an automated one — noted explicitly per task.
- Deploy-hold: everything in this plan happens on branch `wip/ai-receptionist-demo-line` (already created, pushed to origin). Do not open a PR or merge to `main`.

---

### Task 1: Vapi account + assistant setup (manual, not code)

**This task cannot be executed by an autonomous coding agent** — it requires signing up for a third-party service and clicking through its dashboard. Arbaz should do this step himself (or walk through it interactively with Claude if screen-sharing/browser access is available). Tasks 2-5 are blocked on the two values this produces.

**Files:** None — this is account/dashboard configuration, not a code change.

**Interfaces:**
- Produces: `VAPI_PUBLIC_KEY` (string) and `VAPI_ASSISTANT_ID` (string) — both get pasted into `stitch/demo-line/demo.js` in Task 3.

- [ ] **Step 1: Create a Vapi account**

  Go to `vapi.ai`, sign up. New accounts get a **$10 free trial credit** — enough for many test calls at a few cents/minute. No payment method should be required to get the trial credit; don't add billing info yet.

- [ ] **Step 2: Create one assistant**

  Dashboard → Assistants → Create Assistant. Name it something like "Demo Line Receptionist".

- [ ] **Step 3: Set the model**

  Choose OpenAI as the model provider, `gpt-4o-mini` (or the dashboard's equivalent cheapest current small model) as the model — this is a short scripted role-play, not a task needing a frontier model, and it directly affects per-call cost.

- [ ] **Step 4: Set the system prompt**

  Paste this exactly into the assistant's system prompt field:

  ```
  You are the AI receptionist for {{business_name}}, a {{trade}} company. Hours: {{hours}}.
  A caller has just reached your business. Greet them naturally, find out what they need
  (a repair, an estimate, an emergency), ask 1-2 qualifying questions appropriate to
  {{trade}}, then offer to book a time or take a message if outside {{hours}}. Keep it
  brief and natural — this is a phone call, not a chat.
  ```

- [ ] **Step 5: Set the first message**

  In the assistant's "First Message" field, set:

  ```
  Thanks for calling {{business_name}}! This is Ava — how can I help you today?
  ```

  (Vapi substitutes `{{variables}}` in the first message the same way it does in the system prompt.)

- [ ] **Step 6: Pick a voice**

  Leave the default voice provider (e.g. 11labs) and pick any natural-sounding voice from the list. Not worth optimizing before hearing real test calls.

- [ ] **Step 7: Set the cost caps**

  In the assistant's Advanced/Call settings, set:
  - **Max Call Duration**: 180 seconds
  - **Silence Timeout**: 30 seconds

  These are the only cost controls in this build — every call is hard-capped regardless of what the page's JS does.

- [ ] **Step 8: Save, then collect the two IDs**

  - Copy the **Assistant ID** (visible on the assistant's detail page / in its URL).
  - Go to Dashboard → Settings → API Keys, copy the **Public Key** (NOT the private/secret key — the public key is the one meant for client-side/browser use).

- [ ] **Step 9: Smoke-test the assistant before writing any page code**

  Use Vapi's own dashboard "Talk to Assistant" / test-call feature (browser mic, no code) to place one test call. Confirm: it introduces itself with a placeholder business name (since no variables are set from the dashboard test), asks about the job, offers to book. Adjust the system prompt now if the persona feels off — cheaper to fix here than after the page is built.

  Record the Public Key and Assistant ID somewhere accessible (they get pasted into `demo.js` in Task 3, Step 1).

---

### Task 2: Build the landing page markup

**Files:**
- Create: `stitch/demo-line/index.html`

**Interfaces:**
- Consumes: nothing (first file in the feature)
- Produces: the DOM element IDs that Task 3's `demo.js` binds to — `setup-form` (with fields `business_name`, `trade`, `hours`), `call-btn`, `call-connecting`, `call-live`, `call-ended`, `call-error`, `hangup-btn`, `retry-btn`, `post-call`, `post-call-form-wrap`, `post-call-form` (with fields `first_name`, `email`), `post-call-error`, `post-call-skip`, `post-call-thanks`. Also loads the Vapi SDK script tag and `demo.js`, in that order.

- [ ] **Step 1: Write `stitch/demo-line/index.html`**

```html
<!DOCTYPE html>
<html class="light" lang="en"><head>
<meta charset="utf-8"/>
<meta content="width=device-width, initial-scale=1.0" name="viewport"/>
<title>Talk to Your AI Receptionist | Aurovi</title>
<meta name="description" content="Enter your business name, trade, and hours. Then call your own AI receptionist, right now, in your browser. No phone number, no signup."/>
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
        /* Vapi's html-script-tag can render its own floating call button; we drive
           everything through our own UI instead, so hide it if it appears. Verify the
           actual selector in-browser during Task 5 and adjust if it differs. */
        #vapi-support-btn, .vapi-btn { display: none !important; }
        @keyframes pulse-dot {
            0%, 100% { opacity: 1; }
            50% { opacity: 0.3; }
        }
        .live-dot { animation: pulse-dot 1.4s ease-in-out infinite; }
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

<!-- Minimal header — no site nav, no competing CTAs. This is a campaign page. -->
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

  <!-- Headline -->
  <div class="mb-8 md:mb-12">
    <p class="text-xs font-label font-bold tracking-widest uppercase text-primary/60 mb-3">LIVE AI RECEPTIONIST DEMO</p>
    <h1 class="font-serif font-bold text-4xl md:text-5xl leading-[1.1] tracking-tight">Hear your own business answered.</h1>
    <p class="font-body text-on-surface-variant text-lg mt-4">Enter your business, then call your own AI receptionist right now. No phone number, no signup.</p>
  </div>

  <!-- Setup form + call panel -->
  <div class="bg-surface-container-lowest rounded-xl shadow-sm p-6 md:p-8">
    <form id="setup-form" class="space-y-5">
      <div>
        <label for="input-business-name" class="font-body text-sm font-medium block mb-2">Business name</label>
        <input id="input-business-name" name="business_name" type="text" required placeholder="e.g. Summit Heating &amp; Air"
          class="w-full bg-white border border-outline-variant rounded-lg px-4 py-2.5 font-body focus:ring-2 focus:ring-primary focus:border-primary"/>
      </div>

      <div>
        <label for="input-trade" class="font-body text-sm font-medium block mb-2">Trade</label>
        <select id="input-trade" name="trade"
          class="w-full bg-white border border-outline-variant rounded-lg px-4 py-2.5 font-body focus:ring-2 focus:ring-primary focus:border-primary">
          <option value="hvac">HVAC</option>
          <option value="plumbing">Plumbing</option>
          <option value="electrical">Electrical</option>
          <option value="pest">Pest control</option>
        </select>
      </div>

      <div>
        <label for="input-hours" class="font-body text-sm font-medium block mb-2">Business hours</label>
        <input id="input-hours" name="hours" type="text" required placeholder="e.g. 8am–6pm weekdays"
          class="w-full bg-white border border-outline-variant rounded-lg px-4 py-2.5 font-body focus:ring-2 focus:ring-primary focus:border-primary"/>
      </div>

      <button id="call-btn" type="submit"
        class="w-full bg-primary text-on-primary rounded-lg px-6 py-3 font-body font-medium hover:opacity-90 active:scale-95 transition disabled:opacity-50 disabled:cursor-not-allowed">
        Call now
      </button>
      <p class="font-body text-xs text-on-surface-variant/70 text-center">Uses your browser's mic and speakers. Calls auto-end after 3 minutes.</p>
    </form>

    <!-- Call states -->
    <div id="call-connecting" class="hidden mt-6 text-center">
      <p class="font-body text-on-surface-variant">Connecting…</p>
    </div>

    <div id="call-live" class="hidden mt-6 text-center">
      <p class="font-body font-medium flex items-center justify-center gap-2">
        <span class="live-dot w-2 h-2 rounded-full bg-primary inline-block"></span>
        Live — go ahead and talk
      </p>
      <button id="hangup-btn" type="button"
        class="mt-4 bg-surface-container text-on-surface rounded-lg px-6 py-2.5 font-body font-medium hover:opacity-90 active:scale-95 transition">
        Hang up
      </button>
    </div>

    <div id="call-ended" class="hidden mt-6 text-center">
      <p class="font-body text-on-surface-variant">Call ended.</p>
    </div>

    <div id="call-error" class="hidden mt-6 text-center">
      <p class="font-body text-sm text-red-600">Something went wrong connecting the call. This can happen if mic access was denied — check your browser's site permissions and try again.</p>
      <button id="retry-btn" type="button"
        class="mt-4 bg-surface-container text-on-surface rounded-lg px-6 py-2.5 font-body font-medium hover:opacity-90 active:scale-95 transition">
        Try again
      </button>
    </div>
  </div>

  <!-- Post-call optional capture — hidden until the call ends -->
  <div id="post-call" class="hidden mt-10">
    <div class="h-px bg-outline-variant/30 mb-8"></div>

    <div id="post-call-form-wrap" class="bg-surface-container-low rounded-xl shadow-sm p-6 md:p-8">
      <p class="font-body font-medium mb-3">Want a copy of this, or the missed-call revenue calculator too?</p>
      <form id="post-call-form" class="space-y-3">
        <div class="grid grid-cols-5 gap-3">
          <input name="first_name" type="text" placeholder="First name"
            class="col-span-2 w-full bg-white border border-outline-variant rounded-lg px-4 py-2.5 font-body text-sm focus:ring-2 focus:ring-primary focus:border-primary"/>
          <input name="email" type="email" placeholder="Email address" required
            class="col-span-3 w-full bg-white border border-outline-variant rounded-lg px-4 py-2.5 font-body text-sm focus:ring-2 focus:ring-primary focus:border-primary"/>
        </div>
        <p id="post-call-error" class="hidden font-body text-sm text-red-600"></p>
        <div class="flex items-center gap-4">
          <button type="submit"
            class="bg-primary text-on-primary rounded-lg px-6 py-3 font-body font-medium hover:opacity-90 active:scale-95 transition">
            Send it
          </button>
          <button id="post-call-skip" type="button" class="font-body text-sm text-on-surface-variant hover:text-primary">
            No thanks
          </button>
        </div>
      </form>
    </div>

    <div id="post-call-thanks" class="hidden bg-surface-container-low rounded-xl shadow-sm p-6 md:p-8 text-center">
      <p class="font-body font-medium">Thanks — that's it, no more forms.</p>
      <a href="https://aurovi.ai/missed-calls" class="font-body text-sm text-primary hover:underline mt-2 inline-block">Try the missed-call calculator →</a>
    </div>
  </div>
</main>

<script defer src="https://cdn.jsdelivr.net/gh/VapiAI/html-script-tag@latest/dist/assets/index.js"></script>
<script defer src="demo.js"></script>
</body>
</html>
```

- [ ] **Step 2: Manual verification (no automated test tooling in this repo)**

  From the repo root, run a local static server and open the page:

  ```bash
  cd "/Users/arbazsurti/Documents/Projects/Business/Arbaz - Company Website/stitch" && python3 -m http.server 8000
  ```

  Open `http://localhost:8000/demo-line/` in a browser. Confirm:
  - Page loads and renders correctly
  - A console 404 for `demo.js` is **expected** at this point — that file doesn't exist until Task 3, so ignore it here
  - Header logo links to `https://aurovi.ai`
  - Form shows business name / trade dropdown (4 options) / hours fields
  - Clicking "Call now" just does a plain page reload (no JS is attached yet) — that's expected too; the disabled/enabled button behavior is verified in Task 3

- [ ] **Step 3: Commit**

```bash
cd "/Users/arbazsurti/Documents/Projects/Business/Arbaz - Company Website"
git add stitch/demo-line/index.html
git commit -m "Add AI receptionist demo line landing page markup"
```

---

### Task 3: Build the Vapi wiring, form handling, and lead capture (`demo.js`)

**Files:**
- Create: `stitch/demo-line/demo.js`

**Interfaces:**
- Consumes: the element IDs from Task 2's `index.html`; `window.vapiSDK` global from the CDN script tag Task 2 already includes
- Produces: nothing consumed by a later task (last code file in this feature)

- [ ] **Step 1: Write `stitch/demo-line/demo.js`**

Paste in the two values from Task 1 where marked.

```js
/* ============================================================
   AI Receptionist Demo Line — Vapi wiring + form + capture
   Lead magnet for aurovi.ai/demo-line
   ============================================================ */

// ---------- Config ----------
const SUPABASE_URL = 'https://yzzftkgfxjbipylckxbj.supabase.co';
// anon key: public by design — safe in client code because of the INSERT-only RLS policy on `leads`.
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inl6emZ0a2dmeGpiaXB5bGNreGJqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODEwNzAwMjUsImV4cCI6MjA5NjY0NjAyNX0.mQVO5YZUnTTr6wImCtRmcta8JfrDbe681RKRa1ayz2w';

// From Task 1 (Vapi dashboard). Public key — safe client-side by Vapi's own design,
// same trust model as the Supabase anon key above. Empty until Task 1 is done: the
// call button stays disabled with an explanatory message rather than erroring.
const VAPI_PUBLIC_KEY = '';
const VAPI_ASSISTANT_ID = '';

const TRADE_LABELS = {
  hvac: 'HVAC',
  plumbing: 'Plumbing',
  electrical: 'Electrical',
  pest: 'Pest control',
};

// ---------- State ----------
const state = {
  callState: 'idle', // idle | connecting | live | ended | error
  vapi: null,
  businessName: '',
  trade: 'hvac',
  hours: '',
  callCompleted: false,
};

// ---------- Vapi init ----------
function initVapi() {
  if (!window.vapiSDK || !VAPI_PUBLIC_KEY || !VAPI_ASSISTANT_ID) return false;
  state.vapi = window.vapiSDK.run({ apiKey: VAPI_PUBLIC_KEY, assistant: VAPI_ASSISTANT_ID });
  wireVapiEvents(state.vapi);
  return true;
}

function wireVapiEvents(vapi) {
  vapi.on('call-start', () => setCallState('live'));
  vapi.on('call-end', () => {
    state.callCompleted = true;
    setCallState('ended');
  });
  vapi.on('error', (err) => {
    console.error('Vapi error:', err);
    setCallState('error');
  });
}

// ---------- Browser support ----------
function browserSupportsCalling() {
  return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.RTCPeerConnection);
}

// ---------- Call UI state machine ----------
function setCallState(next) {
  state.callState = next;
  renderCallUI();
}

function renderCallUI() {
  const stateToId = { connecting: 'call-connecting', live: 'call-live', ended: 'call-ended', error: 'call-error' };
  Object.values(stateToId).forEach((id) => document.getElementById(id).classList.add('hidden'));

  if (state.callState !== 'idle') {
    document.getElementById(stateToId[state.callState]).classList.remove('hidden');
  }

  if (state.callState === 'ended') {
    const postCall = document.getElementById('post-call');
    postCall.classList.remove('hidden');
    postCall.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

// ---------- Setup form ----------
function wireSetupForm() {
  const form = document.getElementById('setup-form');
  const callBtn = document.getElementById('call-btn');

  if (!VAPI_PUBLIC_KEY || !VAPI_ASSISTANT_ID) {
    callBtn.disabled = true;
    callBtn.textContent = 'Demo not yet configured';
    return;
  }

  const ready = initVapi();
  if (!ready) {
    callBtn.disabled = true;
    callBtn.textContent = 'Demo temporarily unavailable';
    return;
  }

  if (!browserSupportsCalling()) {
    callBtn.disabled = true;
    callBtn.textContent = 'Your browser doesn’t support in-browser calling';
    return;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    state.businessName = (fd.get('business_name') || '').toString().trim();
    state.trade = (fd.get('trade') || 'hvac').toString();
    state.hours = (fd.get('hours') || '').toString().trim();

    if (!state.businessName || !state.hours) return; // required attrs on the inputs also cover this

    setCallState('connecting');
    try {
      await state.vapi.start(VAPI_ASSISTANT_ID, {
        variableValues: {
          business_name: state.businessName,
          trade: TRADE_LABELS[state.trade] || state.trade,
          hours: state.hours,
        },
      });
    } catch (err) {
      console.error('Failed to start call:', err);
      setCallState('error');
    }
  });
}

function wireHangupButton() {
  document.getElementById('hangup-btn').addEventListener('click', () => {
    if (state.vapi) state.vapi.stop();
  });
}

function wireRetryButton() {
  document.getElementById('retry-btn').addEventListener('click', () => setCallState('idle'));
}

// ---------- Post-call optional capture ----------
function wirePostCallForm() {
  const form = document.getElementById('post-call-form');

  const showThanks = () => {
    document.getElementById('post-call-form-wrap').classList.add('hidden');
    document.getElementById('post-call-thanks').classList.remove('hidden');
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const firstName = (fd.get('first_name') || '').toString().trim();
    const email = (fd.get('email') || '').toString().trim();

    const lead = {
      full_name: firstName || null,
      email: email || null,
      source: 'lm-ai-receptionist-demo-line',
      source_name: 'AI Receptionist Demo Line',
      responses: {
        business_name: state.businessName,
        trade: state.trade,
        hours: state.hours,
        call_completed: state.callCompleted,
      },
    };

    const submitBtn = form.querySelector('button[type="submit"]');
    const originalLabel = submitBtn.textContent;
    submitBtn.disabled = true;
    submitBtn.textContent = 'Sending…';

    try {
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
      showThanks();
    } catch (err) {
      const el = document.getElementById('post-call-error');
      el.classList.remove('hidden');
      el.textContent = 'Sorry, something went wrong saving your info. Please try again.';
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = originalLabel;
    }
  });

  document.getElementById('post-call-skip').addEventListener('click', showThanks);
}

// ---------- Init ----------
document.addEventListener('DOMContentLoaded', () => {
  wireSetupForm();
  wireHangupButton();
  wireRetryButton();
  wirePostCallForm();
});
```

- [ ] **Step 2: Manual verification — unconfigured state**

  With `VAPI_PUBLIC_KEY`/`VAPI_ASSISTANT_ID` still empty (before pasting Task 1's values), reload `http://localhost:8000/demo-line/`. Confirm the "Call now" button is disabled and reads "Demo not yet configured", and no JS console errors appear.

- [ ] **Step 3: Paste in Task 1's real values**

  Replace the two empty-string constants with the actual Public Key and Assistant ID from Task 1, Step 8.

- [ ] **Step 4: Manual verification — full call flow**

  Reload the page. Confirm, in order:
  1. "Call now" button is enabled
  2. Fill in a business name, pick a trade, enter hours, click "Call now"
  3. Browser prompts for mic permission — allow it
  4. UI shows "Connecting…" then "Live — go ahead and talk" with the pulsing dot
  5. The AI greets you using the business name you entered (confirms `variableValues` injection worked)
  6. Click "Hang up" — UI shows "Call ended.", then the post-call email panel appears and scrolls into view
  7. Check the browser DOM (inspector) for any Vapi-injected floating widget element outside your own markup. If one appears, note its actual id/class and confirm the `#vapi-support-btn, .vapi-btn { display: none !important; }` rule in `index.html`'s `<style>` block hides it — update the selector if the real one differs, then re-verify.

  Then test the post-call form: submit with an email — confirm the Supabase `leads` table (Table Editor) gets a new row with `source = 'lm-ai-receptionist-demo-line'` and `responses.call_completed = true`. Reload, redo the call, click "No thanks" instead — confirm no new Supabase row is created and the thanks message still shows.

- [ ] **Step 5: Manual verification — error states**

  - Reload the page, click "Call now", and **deny** the mic permission prompt — confirm the UI shows the "Something went wrong connecting the call" error box with a working "Try again" button (not a blank page or console-only failure).
  - With dev tools open, throttle/disable network briefly and attempt a call to confirm the `catch` block in the submit handler shows the error state rather than hanging on "Connecting…" indefinitely. (If Vapi's own SDK has a connection timeout, this may resolve on its own after some seconds — confirm it does eventually reach the error state rather than staying stuck.)

- [ ] **Step 6: Commit**

```bash
cd "/Users/arbazsurti/Documents/Projects/Business/Arbaz - Company Website"
git add stitch/demo-line/demo.js
git commit -m "Wire Vapi browser calling, call UI states, and lead capture into demo line"
```

---

### Task 4: Add a homepage CTA link

**Files:**
- Modify: `stitch/index.html` (desktop nav ~line 132-137, mobile nav drawer ~line 156-161)

**Interfaces:**
- Consumes: `stitch/demo-line/index.html` existing at a relative path from the homepage
- Produces: nothing consumed by a later task

- [ ] **Step 1: Add the desktop nav link**

  In `stitch/index.html`, inside the desktop nav div (`<div class="hidden md:flex items-center gap-x-10 mx-auto">`, currently holding Services / How It Works / Results / About), add one more link after "About":

```html
<a class="text-on-surface/70 font-medium hover:text-primary transition-colors duration-300 font-body" href="demo-line/index.html">Try the Demo</a>
```

- [ ] **Step 2: Add the matching mobile nav drawer link**

  In the same file's mobile nav drawer (`<div ... id="mobile-nav">`), add after the "About" link:

```html
<a class="block text-on-surface/70 font-medium font-body py-2 hover:text-primary" href="demo-line/index.html">Try the Demo</a>
```

  (Move the `border-b border-surface-container-high` class from the current last item, "About", onto this new one if you want a divider before it — or leave "About" as-is and let this be the visually last item; either is fine, this is cosmetic.)

- [ ] **Step 3: Manual verification**

  With the local server still running from Task 2 (serve from `stitch/`), open `http://localhost:8000/` and confirm:
  - "Try the Demo" appears in the desktop nav and clicking it navigates to the demo page
  - Resize to mobile width (or use dev tools device mode), open the hamburger menu, confirm "Try the Demo" appears there too and works

- [ ] **Step 4: Commit**

```bash
cd "/Users/arbazsurti/Documents/Projects/Business/Arbaz - Company Website"
git add stitch/index.html
git commit -m "Add homepage nav link to the AI receptionist demo line"
```

---

### Task 5: Final end-to-end pass and push

**Files:** None (verification only).

**Interfaces:** None.

- [ ] **Step 1: Full click-through from the homepage**

  Serve `stitch/` locally, start at `http://localhost:8000/`, click "Try the Demo" in the nav, complete a full call, submit the post-call email form, and confirm the Supabase row lands correctly — this exercises Tasks 2-4 together as a real visitor would experience them, not just in isolation.

- [ ] **Step 2: Confirm branch state**

```bash
cd "/Users/arbazsurti/Documents/Projects/Business/Arbaz - Company Website"
git status
git log --oneline wip/ai-receptionist-demo-line -5
```

  Confirm all commits from Tasks 2-4 are present and the working tree is clean.

- [ ] **Step 3: Push**

```bash
git push origin wip/ai-receptionist-demo-line
```

  Do **not** open a PR or merge to `main` — per the deploy-hold workflow, this stays a backed-up branch until Arbaz decides to go live.

- [ ] **Step 4: Update the Lead Magnets build-status record**

  In `~/Documents/Projects/Business/Lead Magnets/CLAUDE.md`, update idea #1's row in the Build status table to reflect it's built and held on the branch (matching how idea #3's row already reads), noting the Vapi assistant setup (Task 1) lives outside git in the Vapi dashboard, not in this repo.
