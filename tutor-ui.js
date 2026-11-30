import { publicLesson } from './shared/tutor-lesson.js';

let mounted = false;
let listening = false;
let keysBound = false;
const state = { date: '', lesson: null, msgs: [], open: false, busy: false };

function workerUrl() {
  const url = String((window.TUTOR_WORKER_URL || '')).trim();
  if (!url || /^paste\b/i.test(url) || url.includes('YOURNAME')) return '';
  return url;
}

function el(id) {
  return document.getElementById(id);
}

export function hideTutor() {
  el('tutor-fab')?.remove();
  el('tutor-panel')?.remove();
  document.body.classList.remove('tutor-on');
  mounted = false;
  listening = false;
  if (window.speechSynthesis) window.speechSynthesis.cancel();
}

function micSupported() {
  return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

function push(role, text) {
  state.msgs.push({ role, text });
  renderLog();
}

function renderLog() {
  const log = el('tutor-log');
  if (!log) return;
  log.replaceChildren();
  state.msgs.forEach((msg, i) => {
    const row = document.createElement('div');
    row.className = msg.role === 'user' ? 'tutor-row tutor-me' : 'tutor-row tutor-bot';
    const p = document.createElement('p');
    p.id = `tutor-m-${i}`;
    p.textContent = msg.text;
    row.appendChild(p);
    if (msg.role === 'tutor') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'act rdb';
      btn.textContent = '🔊 Read this hint';
      btn.addEventListener('click', () => {
        if (typeof window.speakEl === 'function') window.speakEl(p.id);
      });
      row.appendChild(btn);
    }
    log.appendChild(row);
  });
  log.scrollTop = log.scrollHeight;
}

function setBusy(busy) {
  state.busy = busy;
  const input = el('tutor-input');
  const send = el('tutor-send');
  const mic = el('tutor-mic');
  if (input) input.disabled = busy || !workerUrl();
  if (send) send.disabled = busy || !workerUrl();
  if (mic) mic.disabled = busy || !workerUrl();
  const note = el('tutor-status');
  if (note && !listening) note.textContent = busy ? 'Thinking of a hint...' : '';
}

async function sendMessage(raw) {
  const message = String(raw || '').trim();
  const input = el('tutor-input');
  if (!message || state.busy || !workerUrl() || !state.lesson) return;
  if (input) input.value = '';
  push('user', message.slice(0, 500));
  const history = state.msgs.slice(0, -1).slice(-6).map(m => ({
    role: m.role === 'tutor' ? 'model' : 'user',
    text: m.text.slice(0, 400),
  }));
  setBusy(true);
  try {
    const res = await fetch(workerUrl(), {
      method: 'POST',
      mode: 'cors',
      cache: 'no-store',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        message: message.slice(0, 500),
        history,
        lesson: state.lesson,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.reply) push('tutor', data.error || 'The tutor could not answer just now. Try again in a minute.');
    else push('tutor', String(data.reply).slice(0, 600));
  } catch {
    push('tutor', 'The tutor could not connect. Ask a grown-up to check the tutor setup.');
  } finally {
    setBusy(false);
  }
}

function startMic() {
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Rec || listening || state.busy || !workerUrl()) return;
  const rec = new Rec();
  rec.lang = 'en-US';
  rec.interimResults = false;
  rec.maxAlternatives = 1;
  listening = true;
  const note = el('tutor-status');
  if (note) note.textContent = 'Listening...';
  rec.onresult = event => {
    listening = false;
    const said = event.results && event.results[0] && event.results[0][0] && event.results[0][0].transcript;
    if (said) sendMessage(said);
    else if (note) note.textContent = 'I could not hear that. You can type it.';
  };
  rec.onerror = () => {
    listening = false;
    if (note) note.textContent = 'I could not hear that. You can type it.';
  };
  rec.onend = () => {
    listening = false;
  };
  try {
    rec.start();
  } catch {
    listening = false;
    if (note) note.textContent = 'Speaking is not ready. You can type it.';
  }
}

function setOpen(open) {
  state.open = open;
  const panel = el('tutor-panel');
  const fab = el('tutor-fab');
  if (panel) panel.hidden = !open;
  if (fab) fab.setAttribute('aria-expanded', open ? 'true' : 'false');
  if (open) el('tutor-input')?.focus();
  else if (window.speechSynthesis) window.speechSynthesis.cancel();
}

function mount() {
  document.body.classList.add('tutor-on');
  const fab = document.createElement('button');
  fab.type = 'button';
  fab.id = 'tutor-fab';
  fab.className = 'tutor-fab';
  fab.textContent = '💡 Need a hint?';
  fab.setAttribute('aria-expanded', 'false');
  fab.addEventListener('click', () => setOpen(!state.open));

  const panel = document.createElement('section');
  panel.id = 'tutor-panel';
  panel.className = 'tutor-panel';
  panel.hidden = !state.open;
  panel.setAttribute('aria-label', 'Hint tutor');
  panel.innerHTML = `
    <div class="tutor-head">
      <strong id="tutor-title">Hint tutor</strong>
      <button type="button" id="tutor-close" class="act">Close</button>
    </div>
    <p id="tutor-setup" class="tutor-setup" hidden></p>
    <div id="tutor-log" class="tutor-log" aria-live="polite"></div>
    <p id="tutor-status" class="tutor-status"></p>
    <form id="tutor-form">
      <label class="sr" for="tutor-input">Your question</label>
      <textarea id="tutor-input" rows="2" maxlength="500" placeholder="Ask about this lesson" autocomplete="off"></textarea>
      <div class="tutor-actions">
        <button type="submit" id="tutor-send" class="act">Send</button>
        <button type="button" id="tutor-mic" class="act">🎤 Speak</button>
      </div>
    </form>`;
  document.body.append(fab, panel);
  panel.querySelector('#tutor-close').addEventListener('click', () => setOpen(false));
  panel.querySelector('#tutor-form').addEventListener('submit', event => {
    event.preventDefault();
    sendMessage(el('tutor-input').value);
  });
  panel.querySelector('#tutor-mic').addEventListener('click', startMic);
  panel.querySelector('#tutor-input').addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      sendMessage(event.target.value);
    }
  });
  if (!keysBound) {
    document.addEventListener('keydown', onKey);
    keysBound = true;
  }
  mounted = true;
}

function onKey(event) {
  if (event.key === 'Escape' && state.open) setOpen(false);
}

function showSetup(text) {
  const setup = el('tutor-setup');
  if (!setup) return;
  setup.hidden = false;
  setup.replaceChildren();
  const p = document.createElement('p');
  p.id = 'tutor-setup-text';
  p.textContent = text;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'act rdb';
  btn.textContent = '🔊 Read this';
  btn.addEventListener('click', () => {
    if (typeof window.speakEl === 'function') window.speakEl(p.id);
  });
  setup.append(p, btn);
}

export function syncTutor(date, day) {
  const lesson = publicLesson(day, 'henry');
  if (!lesson || !lesson.title) {
    hideTutor();
    return;
  }
  if (state.date !== date) {
    state.date = date;
    state.msgs = [];
    state.open = false;
  }
  state.lesson = lesson;
  if (!mounted) mount();
  const title = el('tutor-title');
  if (title) title.textContent = `Hint tutor — ${lesson.title}`;
  const ready = !!workerUrl();
  const setup = el('tutor-setup');
  const form = el('tutor-form');
  const mic = el('tutor-mic');
  if (mic) mic.hidden = !micSupported();
  if (!ready) {
    state.msgs = [];
    if (setup) showSetup("Tutor isn't set up yet. You can still do the lesson. A grown-up can turn the tutor on later.");
    if (form) form.hidden = true;
    renderLog();
  } else {
    if (setup) {
      setup.hidden = true;
      setup.replaceChildren();
    }
    if (form) form.hidden = false;
    if (!state.msgs.length) push('tutor', 'Hi. I give hints, not answers. What part of this lesson is tricky?');
    else renderLog();
  }
  setOpen(state.open);
  setBusy(state.busy);
}
