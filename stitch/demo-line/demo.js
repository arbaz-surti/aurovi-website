/* ============================================================
   AI Receptionist Demo Line — Vapi wiring + form + capture
   Lead magnet for aurovi.ai/demo-line
   ============================================================ */

// ---------- Config ----------
const SUPABASE_URL = 'https://yzzftkgfxjbipylckxbj.supabase.co';
// anon key: public by design — safe in client code because of the INSERT-only RLS policy on `leads`.
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inl6emZ0a2dmeGpiaXB5bGNreGJqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODEwNzAwMjUsImV4cCI6MjA5NjY0NjAyNX0.mQVO5YZUnTTr6wImCtRmcta8JfrDbe681RKRa1ayz2w';

// Vapi keys: read from window.VAPI_CONFIG if set (injected by setup script or .env.local),
// otherwise use fallback (for backwards compatibility during migration).
// Public keys — safe client-side by Vapi's own design, same trust model as Supabase anon key above.
const VAPI_PUBLIC_KEY = window.VAPI_CONFIG?.VAPI_PUBLIC_KEY || '';
const VAPI_ASSISTANT_ID = window.VAPI_CONFIG?.VAPI_ASSISTANT_ID || '433bfa17-f4cc-45e6-acda-ab97a1580e9e';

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
