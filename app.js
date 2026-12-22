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
const SEND_DELAY_MS = 400;
const MAX_LOG = 500;

const state = {
  env: loadEnv(),
  rows: [],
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
  target.setItem(ENV_KEY, JSON.stringify(env));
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
    throw new Error(String(message));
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
      tabs.forEach((b) => b.classList.toggle('active', b === btn));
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
  saveEnv(env);
  fillSettingsForm();
  refreshStatusBanner();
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

function splitLine(line, delim) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQuotes) {
      if (c === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; }
        else inQuotes = false;
      } else {
        cur += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === delim) {
      out.push(cur);
      cur = '';
    } else {
      cur += c;
    }
  }
  out.push(cur);
  return out;
}

function normalizeRow(obj, index) {
  const row = {};
  for (const key of Object.keys(obj)) {
    row[key] = obj[key] == null ? '' : String(obj[key]).trim();
  }
  if (!row.email) {
    throw new Error('Row ' + (index + 1) + ': email column is empty.');
  }
  return row;
}

function parseRows(text) {
  const trimmed = String(text).trim();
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

  const firstLine = trimmed.split(/\r?\n/)[0];
  let delim = ',';
  if (firstLine.indexOf('\t') !== -1) delim = '\t';
  else if (firstLine.indexOf(';') !== -1 && firstLine.indexOf(',') === -1) delim = ';';

  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim() !== '');
  const head = splitLine(lines[0], delim).map((s) => s.trim().toLowerCase());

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

  return dataLines.map((line, i) => {
    const cells = splitLine(line, delim);
    const obj = {};
    keys.forEach((k, idx) => { obj[k] = (cells[idx] || '').trim(); });
    return normalizeRow(obj, i);
  });
}

function fillTemplate(str, row) {
  const vars = Object.assign({}, row, {
    date: new Date().toISOString().slice(0, 10),
  });
  return String(str).replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (match, key) => {
    const value = vars[key];
    return value != null && value !== '' ? String(value) : match;
  });
}

/* ============================================================
   BULK — UI
   ============================================================ */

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
    renderBulkTable();
    updateProgress(0, rows.length);
    setStatus($('#bulk-msg'), 'ok', rows.length + ' rows ready to send.');
  } catch (err) {
    state.rows = [];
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

  state.sending = true;
  state.stop = false;
  setBulkButtons(true);
  updateProgress(0, state.rows.length);

  let ok = 0;
  let fail = 0;
  const total = state.rows.length;

  for (let i = 0; i < total; i++) {
    if (state.stop) break;

    const row = state.rows[i];
    setRowStatus(i, 'sending', '…');

    const payload = {
      from: env.FROM,
      to: [row.email],
      subject: fillTemplate(subjectTpl, row),
    };
    if (hasText) payload.text = fillTemplate(textTpl, row);
    if (hasHtml) payload.html = fillTemplate(htmlTpl, row);

    try {
      const result = await sendEmail(env, payload);
      const id = result && result.id ? result.id : '';
      ok++;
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

    updateProgress(i + 1, total);

    if (i < total - 1 && !state.stop) await sleep(SEND_DELAY_MS);
  }

  state.sending = false;
  setBulkButtons(false);
  renderLog();

  const summary = 'Done: ' + ok + ' succeeded, ' + fail + ' failed' +
    (state.stop ? ' (stopped manually).' : '.');
  setStatus($('#bulk-msg'), fail ? 'err' : 'ok', summary);
}

function wireBulk() {
  $('#bulk-parse').addEventListener('click', parseBulk);
  $('#bulk-send').addEventListener('click', sendBulk);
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
