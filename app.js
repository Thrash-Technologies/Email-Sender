'use strict';

/* ============================================================
   Email Sender
   Static frontend for GitHub Pages.

   Security rules (do not break them):
     1. No innerHTML for dynamic content — everything goes through
        textContent / DOM API (anti XSS).
     2. The API key is never logged to the console, never in a URL.
     3. The key only lives in the browser's localStorage / sessionStorage.
     4. No third-party libraries, no CDN.
   ============================================================ */

const ENV_KEY = 'emailSender.env';
const LOG_KEY = 'emailSender.log';
const SEND_DELAY_MS = 600; // Resend allows 2 requests per second by default
const MAX_RETRIES = 3;     // when Resend answers 429 (too many requests)
const MAX_LOG = 500;

const state = {
  env: loadEnv(),
  rows: [],
  sent: new Set(), // indexes of rows already delivered
  sending: false,
  stop: false,
};

/* ---------------- util ---------------- */

const $ = (sel, root) => (root || document).querySelector(sel);

function el(tag, attrs, text) {
  const node = document.createElement(tag);
  if (attrs) {
    for (const key of Object.keys(attrs)) {
      if (key === 'class') node.className = attrs[key];
      else node.setAttribute(key, attrs[key]);
    }
  }
  if (text != null) node.textContent = String(text);
  return node;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function debounce(fn, ms) {
  let t = null;
  return function () {
    clearTimeout(t);
    t = setTimeout(fn, ms);
  };
}

function maskKey(key) {
  if (!key) return '(none)';
  if (key.length <= 10) return '****';
  return key.slice(0, 3) + '****' + key.slice(-4);
}

function setStatus(node, kind, text) {
  node.className = 'status' + (kind ? ' ' + kind : '');
  node.textContent = text;
}

function friendlyError(err) {
  const msg = err && err.message ? String(err.message) : String(err);
  if (msg.indexOf('NETWORK:') === 0) {
    return 'Could not reach the worker. Check WORKER_URL, make sure the worker is deployed, ' +
      'and that its ALLOWED_ORIGIN matches this Pages URL. (' + msg.slice(8) + ')';
  }
  return msg;
}

/* ---------------- env storage ---------------- */

function loadEnv() {
  const stores = [window.localStorage, window.sessionStorage];
  for (const store of stores) {
    try {
      const raw = store.getItem(ENV_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch (_) { /* corrupt → try the other store */ }
  }
  return null;
}

function saveEnv(env) {
  const target = env.remember === false ? window.sessionStorage : window.localStorage;
  const other = target === window.localStorage ? window.sessionStorage : window.localStorage;
  try { other.removeItem(ENV_KEY); } catch (_) {}
  try {
    target.setItem(ENV_KEY, JSON.stringify(env));
    return true;
  } catch (_) {
    return false; // storage blocked or full
  }
}

function clearEnv() {
  try { window.localStorage.removeItem(ENV_KEY); } catch (_) {}
  try { window.sessionStorage.removeItem(ENV_KEY); } catch (_) {}
}

function envStoreName(env) {
  if (!env) return 'not stored';
  return env.remember === false ? 'sessionStorage' : 'localStorage';
}

/* ---------------- log ---------------- */

function loadLog() {
  try {
    const raw = window.localStorage.getItem(LOG_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch (_) {
    return [];
  }
}

function pushLog(entry) {
  const log = loadLog();
  log.unshift(entry);
  if (log.length > MAX_LOG) log.length = MAX_LOG;
  try { window.localStorage.setItem(LOG_KEY, JSON.stringify(log)); } catch (_) {}
}

/* ---------------- send ---------------- */

async function sendEmail(env, payload) {
  if (!env || !env.RESEND_API_KEY) {
    throw new Error('API key not set — open the Settings tab.');
  }
  if (!env.WORKER_URL) {
    throw new Error('WORKER_URL not set — open the Settings tab.');
  }
  const base = String(env.WORKER_URL).replace(/\/+$/, '');

  let res;
  try {
    res = await fetch(base + '/emails', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + env.RESEND_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
  } catch (e) {
    throw new Error('NETWORK:' + (e && e.message ? e.message : 'fetch failed'));
  }

  let body = {};
  try { body = await res.json(); } catch (_) { /* body is not JSON */ }

  if (!res.ok) {
    const message = (body && (body.message || body.error)) || ('HTTP ' + res.status);
    const error = new Error(String(message));
    error.status = res.status;
    throw error;
  }
  return body;
}

/* ============================================================
   TABS
   ============================================================ */

function wireTabs() {
  const tabs = Array.from(document.querySelectorAll('.tab'));
  const panels = Array.from(document.querySelectorAll('.panel'));
  tabs.forEach((btn) => {
    btn.addEventListener('click', () => {
      tabs.forEach((b) => {
        b.classList.toggle('active', b === btn);
        b.setAttribute('aria-selected', String(b === btn));
      });
      panels.forEach((p) => p.classList.toggle('active', p.id === 'tab-' + btn.dataset.tab));
    });
  });
}

/* ============================================================
   SETTINGS
   ============================================================ */

function fillSettingsForm() {
  const env = state.env;
  $('#env-key').value = env && env.RESEND_API_KEY ? env.RESEND_API_KEY : '';
  $('#env-worker').value = env && env.WORKER_URL ? env.WORKER_URL : '';
  $('#env-from').value = env && env.FROM ? env.FROM : '';
  $('#env-remember').checked = !env || env.remember !== false;
  $('#env-key-masked').textContent = env ? maskKey(env.RESEND_API_KEY) : '(none)';
}

function refreshStatusBanner() {
  const env = state.env;
  const secure = location.protocol === 'https:' ||
    location.hostname === 'localhost' ||
    location.hostname === '127.0.0.1';

  const parts = ['Env: ' + envStoreName(env)];
  if (env) parts.push('Key: ' + maskKey(env.RESEND_API_KEY));
  parts.push(secure ? 'HTTPS ✓' : 'HTTP ⚠ not localhost');
  $('#env-status').textContent = parts.join('  ·  ');
}

function saveSettings() {
  const env = {
    RESEND_API_KEY: $('#env-key').value.trim(),
    WORKER_URL: $('#env-worker').value.trim(),
    FROM: $('#env-from').value.trim(),
    remember: $('#env-remember').checked,
  };

  if (!env.RESEND_API_KEY) return setStatus($('#settings-msg'), 'err', 'API key is required.');
  if (!env.WORKER_URL) return setStatus($('#settings-msg'), 'err', 'WORKER_URL is required.');
  const isValidWorkerUrl = /^https:\/\/.+/i.test(env.WORKER_URL) ||
    /^http:\/\/(localhost|127\.0\.0\.1):8787(\/|$)/i.test(env.WORKER_URL);
  if (!isValidWorkerUrl) {
    return setStatus($('#settings-msg'), 'err',
      'WORKER_URL must start with https:// (or http://localhost:8787 / http://127.0.0.1:8787).');
  }

  state.env = env;
  const saved = saveEnv(env);
  fillSettingsForm();
  refreshStatusBanner();
  if (!saved) {
    return setStatus($('#settings-msg'), 'err',
      'This browser blocks storage. The settings work until you close or reload this page.');
  }
  setStatus($('#settings-msg'), 'ok',
    'Saved to ' + envStoreName(env) + ' in this browser.');
}

function clearSettings() {
  clearEnv();
  state.env = null;
  fillSettingsForm();
  refreshStatusBanner();
  setStatus($('#settings-msg'), 'ok', 'Cleared from this browser.');
  setStatus($('#test-msg'), '', '');
}

function toggleKey() {
  const input = $('#env-key');
  const showing = input.type === 'text';
  input.type = showing ? 'password' : 'text';
  $('#toggle-key').textContent = showing ? 'Show' : 'Hide';
}

async function sendTest() {
  const to = $('#test-to').value.trim();
  if (!to) return setStatus($('#test-msg'), 'err', 'Enter a test recipient email.');
  const env = state.env;
  if (!env) return setStatus($('#test-msg'), 'err', 'Save Settings first.');
  if (!env.FROM) return setStatus($('#test-msg'), 'err', 'Set a default FROM in Settings.');

  setStatus($('#test-msg'), 'pending', 'Sending…');
  try {
    const result = await sendEmail(env, {
      from: env.FROM,
      to: [to],
      subject: 'Test — Email Sender',
      text: 'Test send from Email Sender (GitHub Pages).\n\n' +
        'If you received this email, your configuration is correct.',
    });
    const id = result && result.id ? result.id : '-';
    setStatus($('#test-msg'), 'ok', 'Sent ✓ ID: ' + id);
    pushLog({
      at: new Date().toISOString(), mode: 'test', to: to,
      subject: 'Test — Email Sender', status: 'ok', emailId: id, error: '',
    });
    renderLog();
  } catch (err) {
    const message = friendlyError(err);
    setStatus($('#test-msg'), 'err', 'Failed: ' + message);
    pushLog({
      at: new Date().toISOString(), mode: 'test', to: to,
      subject: 'Test — Email Sender', status: 'err', emailId: '', error: message,
    });
    renderLog();
  }
}

function wireSettings() {
  $('#settings-form').addEventListener('submit', (e) => {
    e.preventDefault();
    saveSettings();
  });
  $('#settings-clear').addEventListener('click', clearSettings);
  $('#toggle-key').addEventListener('click', toggleKey);
  $('#test-form').addEventListener('submit', (e) => {
    e.preventDefault();
    sendTest();
  });
}

/* ============================================================
   SINGLE
   ============================================================ */

function wireSingle() {
  $('#single-form').addEventListener('submit', (e) => {
    e.preventDefault();
    sendSingle();
  });

  const preview = debounce(() => {
    $('#html-preview').srcdoc = $('#single-html').value;
  }, 250);
  $('#single-html').addEventListener('input', preview);
}

async function sendSingle() {
  const env = state.env;
  if (!env) return setStatus($('#single-msg'), 'err', 'Save Settings first.');

  const from = $('#single-from').value.trim() || env.FROM || '';
  const toRaw = $('#single-to').value.trim();
  const subject = $('#single-subject').value.trim();
  const text = $('#single-text').value;
  const html = $('#single-html').value;

  const to = toRaw.split(',').map((s) => s.trim()).filter(Boolean);

  if (!from) return setStatus($('#single-msg'), 'err', 'From is required.');
  if (!to.length) return setStatus($('#single-msg'), 'err', 'To is required.');
  if (!subject) return setStatus($('#single-msg'), 'err', 'Subject is required.');
  if (!text.trim() && !html.trim()) {
    return setStatus($('#single-msg'), 'err', 'Enter a text or HTML body.');
  }

  const payload = { from: from, to: to, subject: subject, text: text };
  if (html.trim()) payload.html = html;

  const btn = $('#single-send');
  btn.disabled = true;
  setStatus($('#single-msg'), 'pending', 'Sending…');

  try {
    const result = await sendEmail(env, payload);
    const id = result && result.id ? result.id : '-';
    setStatus($('#single-msg'), 'ok', 'Sent ✓ ID: ' + id);
    pushLog({
      at: new Date().toISOString(), mode: 'single', to: to.join(', '),
      subject: subject, status: 'ok', emailId: id, error: '',
    });
    renderLog();
  } catch (err) {
    const message = friendlyError(err);
    setStatus($('#single-msg'), 'err', 'Failed: ' + message);
    pushLog({
      at: new Date().toISOString(), mode: 'single', to: to.join(', '),
      subject: subject, status: 'err', emailId: '', error: message,
    });
    renderLog();
  } finally {
    btn.disabled = false;
  }
}

/* ============================================================
   BULK — parse
   ============================================================ */

// Reads the whole text at once, so a quoted cell may contain the delimiter,
// doubled quotes and line breaks. Blank lines are skipped.
function parseCsv(text, delim) {
  const rows = [];
  let row = [];
  let cur = '';
  let inQuotes = false;
  const endRow = () => {
    row.push(cur);
    cur = '';
    if (row.some((c) => c.trim() !== '')) rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c !== '"') cur += c;
      else if (text[i + 1] === '"') { cur += '"'; i++; }
      else inQuotes = false;
    } else if (c === '"' && cur.trim() === '') {
      cur = '';
      inQuotes = true;
    } else if (c === delim) {
      row.push(cur);
      cur = '';
    } else if (c === '\n') {
      endRow();
    } else {
      cur += c;
    }
  }
  if (inQuotes) throw new Error('A quoted cell is never closed (missing ").');
  endRow();
  return rows;
}

// The delimiter that appears most often in the first line, outside quotes.
function detectDelimiter(text) {
  const counts = { ',': 0, ';': 0, '\t': 0 };
  let inQuotes = false;
  for (const c of text) {
    if (c === '"') inQuotes = !inQuotes;
    else if (inQuotes) continue;
    else if (c === '\n') break;
    else if (c in counts) counts[c]++;
  }
  return Object.keys(counts).reduce((best, d) => (counts[d] > counts[best] ? d : best), ',');
}

function normalizeRow(obj, index) {
  const row = {};
  for (const key of Object.keys(obj)) {
    row[key.trim().toLowerCase()] = obj[key] == null ? '' : String(obj[key]).trim();
  }
  if (!row.email) {
    throw new Error('Row ' + (index + 1) + ': email column is empty.');
  }
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(row.email)) {
    throw new Error('Row ' + (index + 1) + ': "' + row.email + '" is not a valid email address.');
  }
  return row;
}

function parseRows(text) {
  const trimmed = String(text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (!trimmed) throw new Error('No data.');

  if (trimmed.charAt(0) === '[') {
    let arr;
    try { arr = JSON.parse(trimmed); }
    catch (e) { throw new Error('Invalid JSON: ' + e.message); }
    if (!Array.isArray(arr)) throw new Error('JSON must be an array of objects.');
    if (!arr.length) throw new Error('Empty JSON array.');
    return arr.map((o, i) => {
      if (!o || typeof o !== 'object' || Array.isArray(o)) {
        throw new Error('Row ' + (i + 1) + ': not an object.');
      }
      return normalizeRow(o, i);
    });
  }

  const lines = parseCsv(trimmed, detectDelimiter(trimmed));
  const head = lines[0].map((s) => s.trim().toLowerCase());

  let keys;
  let dataLines;
  if (head.indexOf('email') !== -1) {
    keys = head;
    dataLines = lines.slice(1);
  } else {
    // no header → assume the order name,email,role,share
    keys = ['name', 'email', 'role', 'share'];
    dataLines = lines;
  }

  if (!dataLines.length) throw new Error('No data rows.');

  return dataLines.map((cells, i) => {
    const obj = {};
    keys.forEach((k, idx) => { obj[k] = (cells[idx] || '').trim(); });
    return normalizeRow(obj, i);
  });
}

const PLACEHOLDER = /\{\{\s*([^{}]+?)\s*\}\}/g;

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
}

// Values come from pasted data, so they are escaped when the template is HTML.
// An empty cell becomes an empty string.
function fillTemplate(str, row, isHtml) {
  const vars = Object.assign({ date: new Date().toISOString().slice(0, 10) }, row);
  return String(str).replace(PLACEHOLDER, (match, key) => {
    const value = vars[key.toLowerCase()];
    if (value == null) return match;
    return isHtml ? escapeHtml(String(value)) : String(value);
  });
}

// Placeholders with no matching column: they would reach recipients as "{{...}}".
function unknownPlaceholders(templates, rows) {
  const known = new Set(['date']);
  rows.forEach((row) => Object.keys(row).forEach((key) => known.add(key)));
  const missing = new Set();
  templates.forEach((tpl) => {
    for (const m of tpl.matchAll(PLACEHOLDER)) {
      if (!known.has(m[1].toLowerCase())) missing.add('{{' + m[1] + '}}');
    }
  });
  return Array.from(missing);
}

/* ============================================================
   BULK — UI
   ============================================================ */

async function sendWithRetry(env, payload, onWait) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await sendEmail(env, payload);
    } catch (err) {
      if (err.status !== 429 || attempt > MAX_RETRIES || state.stop) throw err;
      onWait();
      await sleep(1000 * attempt);
    }
  }
}

function renderBulkTable() {
  const tbody = $('#bulk-table').querySelector('tbody');
  tbody.textContent = '';

  state.rows.forEach((row, i) => {
    const tr = el('tr');
    tr.appendChild(el('td', null, String(i + 1)));
    tr.appendChild(el('td', null, row.name || '—'));
    tr.appendChild(el('td', null, row.email));
    const status = el('td', { class: 'cell-status' }, 'pending');
    status.id = 'row-status-' + i;
    tr.appendChild(status);
    tbody.appendChild(tr);
  });
}

function setRowStatus(index, kind, text) {
  const cell = document.getElementById('row-status-' + index);
  if (!cell) return;
  cell.textContent = text;
  cell.className = 'cell-status ' + (kind === 'ok' ? 'cell-ok'
    : kind === 'err' ? 'cell-err'
    : kind === 'sending' ? 'cell-sending' : '');
}

function updateProgress(done, total) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  $('#bulk-progress').style.width = pct + '%';
  $('#bulk-progress-label').textContent = done + ' / ' + total;
}

function setBulkButtons(sending) {
  $('#bulk-send').disabled = sending;
  $('#bulk-stop').disabled = !sending;
  $('#bulk-parse').disabled = sending;
}

function parseBulk() {
  try {
    const rows = parseRows($('#bulk-data').value);
    state.rows = rows;
    state.sent.clear();
    renderBulkTable();
    updateProgress(0, rows.length);
    setStatus($('#bulk-msg'), 'ok', rows.length + ' rows ready to send.');
  } catch (err) {
    state.rows = [];
    state.sent.clear();
    renderBulkTable();
    updateProgress(0, 0);
    setStatus($('#bulk-msg'), 'err', 'Parse failed: ' + err.message);
  }
}

async function sendBulk() {
  if (state.sending) return;

  const env = state.env;
  if (!env) return setStatus($('#bulk-msg'), 'err', 'Save Settings first.');
  if (!state.rows.length) return setStatus($('#bulk-msg'), 'err', 'Parse the data first.');
  if (!env.FROM) return setStatus($('#bulk-msg'), 'err', 'Set a default FROM in Settings.');

  const subjectTpl = $('#bulk-subject').value;
  const textTpl = $('#bulk-text').value;
  const htmlTpl = $('#bulk-html').value;
  const hasText = textTpl.trim().length > 0;
  const hasHtml = htmlTpl.trim().length > 0;

  if (!subjectTpl.trim()) return setStatus($('#bulk-msg'), 'err', 'Subject is required.');
  if (!hasText && !hasHtml) return setStatus($('#bulk-msg'), 'err', 'Enter a text or HTML body.');

  const missing = unknownPlaceholders([subjectTpl, textTpl, htmlTpl], state.rows);
  if (missing.length) {
    return setStatus($('#bulk-msg'), 'err', 'No column in your data for ' + missing.join(', ') + '.');
  }

  // Sending again only covers rows that failed or were never reached.
  const queue = state.rows.map((_, i) => i).filter((i) => !state.sent.has(i));
  if (!queue.length) {
    return setStatus($('#bulk-msg'), 'ok', 'Every row was already sent. Parse the data again to send it once more.');
  }
  if (!window.confirm('Send ' + queue.length + ' email(s) from ' + env.FROM + '?')) return;

  state.sending = true;
  state.stop = false;
  setBulkButtons(true);
  const total = queue.length;
  updateProgress(0, total);
  setStatus($('#bulk-msg'), 'pending', 'Sending…');

  let ok = 0;
  let fail = 0;
  for (let n = 0; n < total; n++) {
    if (state.stop) break;

    const i = queue[n];
    const row = state.rows[i];
    setRowStatus(i, 'sending', '…');

    const payload = {
      from: env.FROM,
      to: [row.email],
      subject: fillTemplate(subjectTpl, row),
    };
    if (hasText) payload.text = fillTemplate(textTpl, row);
    if (hasHtml) payload.html = fillTemplate(htmlTpl, row, true);

    try {
      const result = await sendWithRetry(env, payload, () => setRowStatus(i, 'sending', 'Rate limited, retrying…'));
      const id = result && result.id ? result.id : '';
      ok++;
      state.sent.add(i);
      setRowStatus(i, 'ok', '✓ ' + (id || 'sent'));
      pushLog({
        at: new Date().toISOString(), mode: 'bulk', to: row.email,
        subject: payload.subject, status: 'ok', emailId: id, error: '',
      });
    } catch (err) {
      const message = friendlyError(err);
      fail++;
      setRowStatus(i, 'err', '✗ ' + message);
      pushLog({
        at: new Date().toISOString(), mode: 'bulk', to: row.email,
        subject: payload.subject, status: 'err', emailId: '', error: message,
      });
    }

    updateProgress(n + 1, total);
    renderLog();

    if (n < total - 1 && !state.stop) await sleep(SEND_DELAY_MS);
  }

  state.sending = false;
  setBulkButtons(false);

  const left = total - ok - fail;
  const summary = 'Done: ' + ok + ' succeeded, ' + fail + ' failed' +
    (left ? ', ' + left + ' not sent (stopped).' : '.');
  setStatus($('#bulk-msg'), fail ? 'err' : 'ok', summary);
}

function wireBulk() {
  $('#bulk-parse').addEventListener('click', parseBulk);
  $('#bulk-send').addEventListener('click', sendBulk);
  $('#bulk-data').addEventListener('input', () => {
    if (!state.rows.length || state.sending) return;
    state.rows = []; // never send rows that no longer match the text
    state.sent.clear();
    renderBulkTable();
    updateProgress(0, 0);
    setStatus($('#bulk-msg'), '', 'Data changed. Parse it again.');
  });
  window.addEventListener('beforeunload', (e) => {
    if (state.sending) e.preventDefault(); // leaving would cut the bulk send short
  });
  $('#bulk-stop').addEventListener('click', () => {
    state.stop = true;
    setStatus($('#bulk-msg'), 'pending', 'Stopping after the current email…');
  });
}

/* ============================================================
   LOG
   ============================================================ */

function renderLog() {
  const log = loadLog();
  const tbody = $('#log-table').querySelector('tbody');
  tbody.textContent = '';

  $('#log-empty').hidden = log.length > 0;

  log.forEach((entry) => {
    const tr = el('tr');
    tr.appendChild(el('td', null, entry.at || '—'));
    tr.appendChild(el('td', null, entry.mode || '—'));
    tr.appendChild(el('td', null, entry.to || '—'));
    tr.appendChild(el('td', null, entry.subject || '—'));

    const status = el('td', null, entry.status === 'ok' ? '✓ success' : '✗ failed');
    status.className = entry.status === 'ok' ? 'cell-ok' : 'cell-err';
    tr.appendChild(status);

    tr.appendChild(el('td', null, entry.emailId || entry.error || '—'));
    tbody.appendChild(tr);
  });
}

function exportLog() {
  const log = loadLog();
  const blob = new Blob([JSON.stringify(log, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: 'email-log.json' });
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  setStatus($('#log-msg'), 'ok', log.length + ' entries exported.');
}

function clearLog() {
  try { window.localStorage.removeItem(LOG_KEY); } catch (_) {}
  renderLog();
  setStatus($('#log-msg'), 'ok', 'Log cleared.');
}

function wireLog() {
  $('#log-export').addEventListener('click', exportLog);
  $('#log-clear').addEventListener('click', clearLog);
}

/* ============================================================
   INIT
   ============================================================ */

function init() {
  wireTabs();
  wireSettings();
  wireSingle();
  wireBulk();
  wireLog();
  fillSettingsForm();
  refreshStatusBanner();
  renderLog();
}

init();
