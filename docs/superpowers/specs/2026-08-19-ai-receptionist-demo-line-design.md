# AI Receptionist Demo Line — Design Spec

**Date:** 2026-08-19
**Status:** Spec — pending user review
**Author:** Arbaz Surti (drafted with Claude)
**Related:** `~/Documents/Projects/Business/Lead Magnets/lead-magnet-ideas.md` (idea #1, scored 8.7 — highest of the five), `stitch/missed-calls/` (sibling lead magnet, same delivery pattern)

---

## Goal

Build a second lead magnet, the "live AI receptionist demo line": a visitor enters their
business name, trade, and hours, then talks to an AI voice agent in-browser that answers
as if it were their own business's receptionist — qualifying a job, offering to book,
confirming hours. The demo *is* the product; hearing your own business answered correctly
is the pitch.

Pairs with the already-built missed-call calculator (`stitch/missed-calls/`): the
calculator produces the dollar number, this produces the visceral proof.

Per the Lead Magnets repo's H1B-driven **deploy-hold workflow**: build and commit fully on
a `wip/` branch, push to GitHub for backup, do **not** merge to `main`. Nothing here goes
live until Arbaz explicitly decides to run it as a live service.

## Non-goals (this build)

- No real phone number / telephony. Confirmed decision: browser-only calling via WebRTC,
  no number ever purchased. See "Vendor & call model" below.
- No IP-based rate limiting or bot protection — reasonable to skip for a build-and-test
  phase with zero real traffic; flagged under "Open items" as a pre-launch requirement.
- No per-visitor persistent Vapi assistant — one shared assistant template, configured
  per call via variable injection.

---

## Vendor & call model

**Vapi**, chosen over Retell and Bland after checking each vendor's docs:

| | Vapi | Retell | Bland |
|---|---|---|---|
| Browser web call | Yes, client-side only | Yes, but requires a server-minted access token per call (secret key can't touch the browser) | Yes |
| Per-call variable injection | `assistantOverrides.variableValues`, passed directly to `vapi.start()` from the browser | `retell_llm_dynamic_variables`, set via the server-side create-call call | `dynamic_data` |
| Backend needed to start a call | **No** — public key + `vapi.start(assistantId, overrides)` is safe client-side, same trust model as the Supabase anon key already in this repo | Yes — one more moving part (would mean routing through n8n) | Yes |
| Free trial | $10 credit | $10 / 60 min | ~$2–5 |
| Real-usage pricing | Usage-based | Usage-based | $299/mo plan for real use |

Vapi wins on fit: it's the only option that keeps this a pure static-site addition, no
backend round-trip, matching how `stitch/missed-calls/calc.js` already ships a public key
client-side. Bland's plan pricing is a bad fit for a pre-revenue lead magnet regardless.

**One-time manual setup (not code):** create a single Vapi assistant via the Vapi
dashboard, with a system prompt templated on `{{business_name}}`, `{{trade}}`, and
`{{hours}}` (see "Agent persona" below). Its ID and the account's public key are hardcoded
as consts in `demo.js`, the same way `SUPABASE_ANON_KEY` and
`N8N_REPORT_WEBHOOK_URL` are hardcoded in `calc.js` — no env vars, no build step.

## Agent persona

System prompt (draft, tunable after first test calls):

> You are the AI receptionist for {{business_name}}, a {{trade}} company. Hours: {{hours}}.
> A caller has just reached your business. Greet them naturally, find out what they need
> (a repair, an estimate, an emergency), ask 1-2 qualifying questions appropriate to
> {{trade}}, then offer to book a time or take a message if outside {{hours}}. Keep it
> brief and natural — this is a phone call, not a chat.

Assistant name: placeholder "Ava" — cosmetic, easy to change later.

## Cost controls

Set directly on the Vapi assistant config, so they apply no matter how the page is used:

- `maxDurationSeconds`: 180 (3 min) — hard cap on any single call's cost
- Silence-timeout auto-hangup: 30s — an abandoned open tab doesn't keep burning minutes

No further caps for this build phase (see Non-goals).

---

## Page & flow

New page, same static-site pattern as the calculator:

| File | Purpose |
|---|---|
| `stitch/demo-line/index.html` | The demo landing page |
| `stitch/demo-line/demo.js` | Vapi wiring, form handling, Supabase insert |

**URL:** `aurovi.ai/demo-line` (matches `aurovi.ai/missed-calls`'s pattern).

**Delivery decision:** this is a dedicated, single-purpose landing page — not a button or
section embedded in the homepage. A lead magnet's value is a link that can be dropped
directly into a cold email, DM, or ad; sending someone to the homepage to hunt for a button
adds friction and dilutes the pitch. Matches how the calculator already works.

Homepage gets one small addition: a nav/CTA link pointing to `/demo-line`, for organic
visitors — additive, not the primary delivery path. Since this whole feature stays on a
`wip/` branch until explicitly merged, this link can be wired in now rather than held back
as a separate "publish-day" step (unlike the older case-study spec's pattern, which predates
the deploy-hold convention formalized on 2026-08-19).

**Flow:**

1. Visitor lands on `/demo-line`. Form: business name (text), trade (dropdown, reusing the
   calculator's `TRADES` list: HVAC / Plumbing / Electrical / Pest Control), hours (text
   input with a placeholder example like "8am–6pm weekdays").
2. Visitor clicks "Call now" → browser requests mic permission → Vapi web call starts via
   `vapi.start(ASSISTANT_ID, { variableValues: { business_name, trade, hours } })`.
3. In-call UI: simple state indicator (connecting / live / ended), matching the site's
   existing visual language (amber accents, `rounded-lg` surfaces).
4. Call ends (visitor hangs up, or hits the 3-min cap) → **no email gate before the call**
   (confirmed decision — lowest friction, matches the "try it now" pitch). After the call
   ends, show an optional secondary capture: "Want a copy of this / try the missed-call
   calculator too?" with name + email, same as the calculator's post-result capture.
5. Lead insert fires only if the visitor submits that optional email step (unlike the
   calculator, which requires email to see the result at all — this magnet's proof is the
   call itself, so email is genuinely optional).

**Error states to handle:**
- Mic permission denied → inline message, no crash, explain the mic is needed and how to
  re-enable it
- Browser lacks WebRTC support → graceful fallback message (rare, but Vapi's web SDK needs it)
- Vapi call fails to connect → retry affordance, doesn't lose the entered business
  name/trade/hours (keep in form state)

## Lead capture

Same Supabase pattern as `calc.js` (direct insert, public anon key, INSERT-only RLS):

```js
{
  full_name: firstName || null,
  email: email || null,
  source: 'lm-ai-receptionist-demo-line',
  source_name: 'AI Receptionist Demo Line',
  responses: {
    business_name: businessName,
    trade: trade,
    hours: hours,
    call_completed: true,   // false if they submit email without ever starting/finishing a call
  },
}
```

No n8n webhook needed for this magnet initially — there's no "report" to email, unlike the
calculator. (Could add a "email me a transcript" follow-up later; out of scope now.)

## Design tokens

Inherited from `stitch/index.html` / `stitch/missed-calls/index.html`, nothing new: same
Tailwind CDN config, Fraunces (headings) + Inter (body), `#D97706` amber primary,
`#fafaf8` background, `rounded-lg` buttons, `hover-lift` / `animate-fade-in-up` utilities.

## Testing

- Validate the assistant persona and variable injection using Vapi's own test/web-call mode
  directly against trial credits — no deploy needed
- Manual browser testing: mic permission flow, call start/end, duration cap firing, silence
  timeout firing, Supabase insert on the optional email step, error states above
- No automated test suite — matches the calculator, which also shipped without one (static
  site, no build/test tooling in this repo)

## Deploy-hold

Branch: `wip/ai-receptionist-demo-line`. Build, commit, push to origin. Do not open a PR or
merge to `main`. Record the branch name in the Lead Magnets repo's `CLAUDE.md` Build status
table when work starts, same as the calculator entry.

## Open items (deferred, not blocking this build)

- IP/session-based rate limiting and abuse protection — needed before any real traffic,
  not before
- Whether to eventually add a real-phone-number version (dialing in) — explicitly deferred
  in favor of browser-only for now
- Voice/persona tuning after hearing the first few test calls
- Whether to email a call transcript/recap (would reintroduce n8n into this magnet's path)
