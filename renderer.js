/* global Terminal, FitAddon, WebLinksAddon, api, THEMES */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const SVG = {
  chev: '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M5.5 3l5 5-5 5z"/></svg>',
  plus: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M8 3v10M3 8h10"/></svg>',
  resume: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M3 8a5 5 0 1 0 1.5-3.6M3 2.5v2.5h2.5"/></svg>',
  shell: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M3 4.5l3.5 3.5L3 11.5M8 12h5"/></svg>',
  folder: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M1.5 3.5h4.5l1.5 1.5h7v8h-13z"/></svg>',
  x: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>',
};

let accounts = [];
let home = '';
const sessions = [];
let activeId = null;
const collapsed = new Set(JSON.parse(localStorage.getItem('claudes.collapsed') || '[]'));
const pluginsOpen = new Set();

const acct = id => accounts.find(a => a.id === id);
const sess = id => sessions.find(s => s.id === id);
const tilde = p => (home && p.startsWith(home) ? '~' + p.slice(home.length) : p);
const base = p => (p === home ? 'home' : p.split('/').filter(Boolean).pop() || '/');
const store = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const load = (k, d = null) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };

/* ---------- themes ---------- */
let theme = THEMES.find(t => t.id === load('claudes.theme')) || THEMES[0];

function termTheme(t) {
  const n = ['black','red','green','yellow','blue','magenta','cyan','white'];
  const o = { background: t.ui.bg, foreground: t.ui.fg, cursor: t.ui.fg, cursorAccent: t.ui.bg,
    selectionBackground: t.ui.accent + '55' };
  n.forEach((k, i) => { o[k] = t.term[i]; o['bright' + k[0].toUpperCase() + k.slice(1)] = t.term[i + 8]; });
  return o;
}
function applyTheme(t, persist = true) {
  theme = t;
  const r = document.documentElement.style;
  for (const [k, v] of Object.entries(t.ui)) r.setProperty('--' + k, v);
  document.documentElement.style.colorScheme = t.type;
  for (const s of sessions) s.term.options.theme = termTheme(t);
  if (persist) store('claudes.theme', t.id);
  renderStatus();
}

/* ---------- sessions ---------- */
async function newSession(accountId, { cwd = null, mode = 'claude', resume = false } = {}) {
  const a = acct(accountId); if (!a) return;
  if (mode === 'claude' && !cwd) {
    cwd = await api.pickDir(load('claudes.lastDir.' + accountId));
    if (!cwd) return;
  }
  if (mode === 'claude') store('claudes.lastDir.' + accountId, cwd);

  const el = document.createElement('div');
  el.className = 'term';
  $('#stage').appendChild(el);
  const term = new Terminal({
    fontFamily: getComputedStyle(document.documentElement).getPropertyValue('--mono'),
    fontSize: 13.5, lineHeight: 1.2, cursorBlink: true, cursorStyle: 'bar', allowProposedApi: true,
    scrollback: 20000, theme: termTheme(theme),
  });
  const fit = new FitAddon.FitAddon();
  term.loadAddon(fit);
  term.loadAddon(new WebLinksAddon.WebLinksAddon((_e, url) => api.open(url)));
  term.open(el);
  el.classList.add('on'); fit.fit(); el.classList.remove('on');

  const { id, cwd: realCwd } = await api.spawn({ accountId, cwd, mode: mode === 'claude' && resume ? 'resume' : mode, cols: term.cols, rows: term.rows });
  const s = { id, accountId, cwd: realCwd, mode, term, fit, el,
    name: mode === 'claude' ? base(realCwd) : mode,
    status: 'running', working: false, attention: false, unseen: 0, quiet: null };
  sessions.push(s);

  term.onData(d => api.write(id, d));
  term.onResize(({ cols, rows }) => api.resize(id, cols, rows));
  term.attachCustomKeyEventHandler(e => {
    if (e.type !== 'keydown') return true;
    if (e.ctrlKey && e.shiftKey && e.code === 'KeyC') { const t = term.getSelection(); if (t) api.clipWrite(t); return false; }
    if (e.ctrlKey && e.shiftKey && e.code === 'KeyV') { api.clipRead().then(t => t && api.write(id, t)); return false; }
    return !isAppShortcut(e);
  });
  activate(id);
  saveLayout();
}

function ordered() { return accounts.flatMap(a => sessions.filter(s => s.accountId === a.id)); }

function activate(id) {
  activeId = id;
  for (const s of sessions) s.el.classList.toggle('on', s.id === id);
  const s = sess(id);
  if (s) {
    s.attention = false; s.unseen = 0;
    requestAnimationFrame(() => { s.fit.fit(); api.resize(s.id, s.term.cols, s.term.rows); s.term.focus(); });
  }
  render();
}

function closeSession(id) {
  const list = ordered();
  const i = list.findIndex(s => s.id === id); if (i < 0) return;
  const s = list[i];
  api.kill(id); s.term.dispose(); s.el.remove();
  sessions.splice(sessions.indexOf(s), 1);
  if (activeId === id) {
    activeId = null;
    const next = list[i + 1] || list[i - 1];
    if (next) return activate(next.id);
  }
  saveLayout(); render();
}

api.onData((id, d) => {
  const s = sess(id); if (!s) return;
  s.term.write(d);
  const bg = id !== activeId || !document.hasFocus();
  const was = s.working;
  s.working = true;
  if (bg) s.unseen += d.length;
  if (bg && d.includes('\x07')) flag(s);
  clearTimeout(s.quiet);
  s.quiet = setTimeout(() => {
    s.working = false;
    if (s.unseen > 400 && (s.id !== activeId || !document.hasFocus())) flag(s); else render();
  }, 2500);
  if (!was) render();
});
api.onExit(id => {
  const s = sess(id); if (!s) return;
  s.status = 'exited'; s.working = false;
  s.term.write('\r\n\x1b[2m[process exited — Ctrl+Shift+W to close]\x1b[0m\r\n');
  render();
});
function flag(s) {
  if (s.attention) return;
  s.attention = true;
  api.notify(`${acct(s.accountId).label} · ${s.name}`, 'Claude is waiting for input');
  render();
}
window.addEventListener('focus', () => { const s = sess(activeId); if (s?.attention) { s.attention = false; s.unseen = 0; render(); } });

function saveLayout() {
  store('claudes.layout', JSON.stringify(sessions.filter(s => s.mode === 'claude').map(s => ({ accountId: s.accountId, cwd: s.cwd, name: s.name }))));
}
const savedLayout = () => { try { return JSON.parse(load('claudes.layout', '[]')); } catch { return []; } };
async function restore() {
  for (const p of savedLayout()) if (acct(p.accountId)) { await newSession(p.accountId, { cwd: p.cwd, resume: true }); sessions.at(-1).name = p.name; }
  render();
}

/* ---------- command palette ---------- */
let pal = null;
function openPalette({ placeholder, items, onPick, onMove, onCancel, selected = 0 }) {
  pal = { items, onPick, onMove, onCancel, hl: selected, filtered: items };
  $('#pIn').value = ''; $('#pIn').placeholder = placeholder;
  $('#palette').classList.add('on');
  drawPalette(); $('#pIn').focus();
}
function closePalette(cancel) {
  if (!pal) return;
  const p = pal; pal = null;
  $('#palette').classList.remove('on');
  if (cancel && p.onCancel) p.onCancel();
  sess(activeId)?.term.focus();
}
function drawPalette() {
  const q = $('#pIn').value.toLowerCase();
  pal.filtered = pal.items.filter(i => i.sep || !q || i.label.toLowerCase().includes(q));
  if (q) pal.filtered = pal.filtered.filter(i => !i.sep);
  const opts = pal.filtered.filter(i => !i.sep);
  pal.hl = Math.max(0, Math.min(pal.hl, opts.length - 1));
  let k = -1;
  $('#pList').innerHTML = pal.filtered.map(i => {
    if (i.sep) return `<div class="sep">${esc(i.sep)}</div>`;
    k++;
    return `<div class="opt ${k === pal.hl ? 'hl' : ''}" data-k="${k}">${i.pre || ''}<span class="grow">${esc(i.label)}</span><span class="hint">${esc(i.hint || '')}</span></div>`;
  }).join('');
  $('#pList .hl')?.scrollIntoView({ block: 'nearest' });
  pal.onMove?.(opts[pal.hl]);
}
$('#pIn').addEventListener('input', () => { pal.hl = 0; drawPalette(); });
$('#pIn').addEventListener('keydown', e => {
  const n = pal.filtered.filter(i => !i.sep).length;
  if (e.key === 'ArrowDown') { pal.hl = (pal.hl + 1) % n; drawPalette(); e.preventDefault(); }
  else if (e.key === 'ArrowUp') { pal.hl = (pal.hl - 1 + n) % n; drawPalette(); e.preventDefault(); }
  else if (e.key === 'Enter') { const o = pal.filtered.filter(i => !i.sep)[pal.hl]; const p = pal; closePalette(false); o && p.onPick(o); }
  else if (e.key === 'Escape') closePalette(true);
});
$('#pIn').addEventListener('blur', () => setTimeout(() => pal && document.activeElement !== $('#pIn') && closePalette(true), 120));
$('#pList').addEventListener('mousedown', e => {
  const o = e.target.closest('.opt'); if (!o) return;
  e.preventDefault();
  const item = pal.filtered.filter(i => !i.sep)[+o.dataset.k]; const p = pal;
  closePalette(false); p.onPick(item);
});

function swatch(t) { return `<span class="swatch">${[t.ui.bg, t.ui.side, t.ui.accent, t.term[1], t.term[2], t.term[4]].map(c => `<i style="background:${c}"></i>`).join('')}</span>`; }
function pickTheme() {
  const before = theme;
  const items = [{ sep: 'dark themes' }, ...THEMES.filter(t => t.type === 'dark'), { sep: 'light themes' }, ...THEMES.filter(t => t.type === 'light')]
    .map(t => t.sep ? t : { label: t.name, hint: t.id === before.id ? 'current' : '', pre: swatch(t), theme: t });
  openPalette({
    placeholder: 'Select Color Theme (Up/Down to preview)',
    items, selected: THEMES.filter(t => t.type === 'dark').concat(THEMES.filter(t => t.type === 'light')).indexOf(before),
    onMove: o => o && applyTheme(o.theme, false),
    onPick: o => applyTheme(o.theme, true),
    onCancel: () => applyTheme(before, true),
  });
}
function commands() {
  const cur = sess(activeId);
  const items = [
    { label: 'Preferences: Color Theme', hint: 'Ctrl+K Ctrl+T', run: pickTheme },
    ...accounts.map((a, i) => ({ label: `New Session: ${a.label}`, hint: i < 9 ? `Ctrl+Shift+${i + 1}` : '', run: () => newSession(a.id) })),
    ...accounts.map(a => ({ label: `Resume Last Conversation: ${a.label}`, run: () => newSession(a.id, { resume: true }) })),
    ...accounts.map(a => ({ label: `Open Shell: ${a.label}`, run: () => newSession(a.id, { mode: 'shell' }) })),
    ...accounts.map(a => ({ label: `Manage Plugins: ${a.label}`, run: () => newSession(a.id, { mode: 'plugins' }) })),
    ...accounts.map(a => ({ label: `Open Profile Folder: ${a.label}`, run: () => api.openPath(a.dir) })),
  ];
  if (cur) items.unshift(
    { label: 'Session: New in Same Folder', hint: 'Ctrl+Shift+T', run: () => newSession(cur.accountId, { cwd: cur.cwd }) },
    { label: 'Session: Close', hint: 'Ctrl+Shift+W', run: () => closeSession(cur.id) });
  if (savedLayout().length) items.push({ label: `Restore Previous Sessions (${savedLayout().length})`, run: restore });
  items.push({ label: 'Edit accounts.json', run: editAccounts });
  return items.map(i => ({ ...i, pre: '' }));
}
function openCommands() { openPalette({ placeholder: 'Type a command', items: commands(), onPick: o => o.run() }); }
function editAccounts() { if (accounts[0]) api.openPath(accounts[0].dir.replace(/\/[^/]+$/, '/accounts.json')); }

/* ---------- shortcuts ---------- */
let chord = false;
function isAppShortcut(e) {
  if (e.ctrlKey && e.shiftKey && /^Digit[1-9]$/.test(e.code)) return true;
  if (e.ctrlKey && e.code === 'Tab') return true;
  if (e.ctrlKey && e.shiftKey && ['KeyW', 'KeyT', 'KeyP'].includes(e.code)) return true;
  if (e.ctrlKey && !e.shiftKey && e.code === 'KeyK') return true;
  if (chord && e.ctrlKey && e.code === 'KeyT') return true;
  return false;
}
window.addEventListener('keydown', e => {
  if (pal) return;
  if (!isAppShortcut(e)) { chord = false; return; }
  e.preventDefault();
  if (chord && e.code === 'KeyT') { chord = false; return pickTheme(); }
  if (e.ctrlKey && !e.shiftKey && e.code === 'KeyK') { chord = true; return; }
  chord = false;
  const cur = sess(activeId);
  if (e.code.startsWith('Digit')) { const a = accounts[+e.code.slice(5) - 1]; if (a) newSession(a.id); }
  else if (e.code === 'Tab' && sessions.length) {
    const o = ordered(); const i = o.findIndex(s => s.id === activeId);
    activate(o[(i + (e.shiftKey ? -1 : 1) + o.length) % o.length].id);
  }
  else if (e.code === 'KeyW' && cur) closeSession(cur.id);
  else if (e.code === 'KeyT' && cur) newSession(cur.accountId, { cwd: cur.cwd });
  else if (e.code === 'KeyP') openCommands();
}, true);

/* ---------- rendering ---------- */
function acctState(a) {
  if (!a.signedInAs) return { c: 'var(--faint)', text: 'not signed in', warn: false };
  if (a.signedInAs.toLowerCase() !== a.email.toLowerCase()) return { c: '#f14c4c', text: `wrong account: ${a.signedInAs}`, warn: true };
  return { c: '#89d185', text: a.email, warn: false };
}
function ind(s) { return s.status === 'exited' ? 'exited' : s.attention ? 'attention' : s.working ? 'working' : 'idle'; }

function renderSide() {
  $('#accounts').innerHTML = accounts.map((a, i) => {
    const st = acctState(a);
    const open = !collapsed.has(a.id);
    const list = sessions.filter(s => s.accountId === a.id);
    let h = `<div class="acct" data-aid="${a.id}" style="--c:${a.color}">
      <div class="row acct-row ${open ? 'open' : ''}" data-act="toggle">
        <span class="chev">${SVG.chev}</span><span class="mark"></span>
        <span class="grow">${esc(a.label)} <span class="key">${i < 9 ? '^⇧' + (i + 1) : ''}</span></span>
        <span class="acts">
          <button class="ico" data-act="new" title="New session…">${SVG.plus}</button>
          <button class="ico" data-act="resume" title="Resume last conversation…">${SVG.resume}</button>
          <button class="ico" data-act="shell" title="Shell for this account">${SVG.shell}</button>
          <button class="ico" data-act="dir" title="Open profile folder">${SVG.folder}</button>
        </span></div>`;
    if (!open) return h + '</div>';
    h += `<div class="meta ${st.warn ? 'warn' : ''}" style="--st:${st.c}" title="${esc(a.email)}"><span class="st"></span><span class="grow">${esc(st.text)}</span></div>`;
    h += list.map(s => `<div class="row child ${s.id === activeId ? 'sel' : ''}" data-sid="${s.id}">
        <span class="ind ${ind(s)}"></span><span class="grow">${esc(s.name)}<span class="path">${esc(tilde(s.cwd))}</span></span>
        ${s.mode !== 'claude' ? `<span class="mode">${s.mode}</span>` : ''}
        <span class="acts"><button class="ico" data-close="${s.id}" title="Close">${SVG.x}</button></span></div>`).join('');
    const po = pluginsOpen.has(a.id);
    h += `<div class="row child ${po ? 'open' : ''}" data-act="plugins" style="padding-left:22px">
        <span class="chev">${SVG.chev}</span><span class="grow" style="color:var(--dim)">plugins <span class="kbd">${a.plugins.length}</span></span>
        <span class="acts"><button class="ico" data-act="manage" title="Manage plugins">${SVG.plus}</button></span></div>`;
    if (po) h += a.plugins.length ? a.plugins.map(p => `<div class="row plug">${esc(p)}</div>`).join('') : '<div class="empty-note">none installed</div>';
    return h + '</div>';
  }).join('');
}

function renderTabs() {
  $('#tabs').innerHTML = ordered().map(s => {
    const a = acct(s.accountId);
    return `<div class="tab ${s.id === activeId ? 'on' : ''}" data-sid="${s.id}" style="--c:${a.color}" title="${esc(a.label)} · ${esc(tilde(s.cwd))}">
      <span class="ind ${ind(s)}"></span><span class="lbl">${esc(s.name)}</span><span class="acc">${esc(a.label.split(' ')[0])}</span>
      <button class="ico" data-close="${s.id}">${SVG.x}</button></div>`;
  }).join('');
}

function renderEmpty() {
  const e = $('#empty');
  e.style.display = sessions.length ? 'none' : 'block';
  if (sessions.length) return;
  const prev = savedLayout();
  e.innerHTML = `<h1>Claudes</h1><div class="sub">Claude Code · ${accounts.length} isolated accounts</div>
    <div class="group"><h2>Start</h2>
      ${accounts.map((a, i) => `<button class="link" data-new="${a.id}" style="--c:${a.color}"><span class="mark"></span>New ${esc(a.label)} session… <kbd>Ctrl+Shift+${i + 1}</kbd></button>`).join('')}
      ${prev.length ? `<button class="link" data-restore>Restore previous ${prev.length} session${prev.length > 1 ? 's' : ''}</button>` : ''}
    </div>
    <div class="group"><h2>Customize</h2>
      <button class="link" data-theme>Color theme <kbd>Ctrl+K Ctrl+T</kbd></button>
      <button class="link" data-cmds>All commands <kbd>Ctrl+Shift+P</kbd></button>
      <button class="link" data-edit>Edit accounts</button>
    </div>`;
}

function renderStatus() {
  const s = sess(activeId); const a = s && acct(s.accountId);
  const st = s ? (s.status === 'exited' ? 'exited' : s.attention ? 'waiting' : s.working ? 'working' : 'ready') : '';
  const waiting = sessions.filter(x => x.attention).length;
  $('#status').innerHTML = (a ? `
      <span class="item acct-item" style="--c:${a.color}"><span class="mark"></span>${esc(a.label)}</span>
      <span class="item mono">${esc(tilde(s.cwd))}</span>
      <span class="item mono">${st}</span>` : `<span class="item">No session</span>`) + `
    <span class="spacer"></span>
    ${waiting ? `<span class="item mono">${waiting} waiting</span>` : ''}
    <span class="item mono">${sessions.length} session${sessions.length === 1 ? '' : 's'}</span>
    <span class="item btn" data-theme title="Color theme (Ctrl+K Ctrl+T)">${esc(theme.name)}</span>
    <span class="item btn mono" data-cmds title="Command palette">Ctrl+Shift+P</span>`;
  document.title = a ? `${s.name} — ${a.label} — Claudes` : 'Claudes';
}

function render() { renderSide(); renderTabs(); renderEmpty(); renderStatus(); }

/* ---------- events ---------- */
$('#accounts').addEventListener('click', e => {
  const c = e.target.closest('[data-close]'); if (c) { e.stopPropagation(); return closeSession(+c.dataset.close); }
  const sRow = e.target.closest('[data-sid]'); if (sRow) return activate(+sRow.dataset.sid);
  const btn = e.target.closest('[data-act]'); const box = e.target.closest('.acct');
  if (!btn || !box) return;
  const aid = box.dataset.aid;
  switch (btn.dataset.act) {
    case 'toggle': collapsed.has(aid) ? collapsed.delete(aid) : collapsed.add(aid); store('claudes.collapsed', JSON.stringify([...collapsed])); return render();
    case 'plugins': pluginsOpen.has(aid) ? pluginsOpen.delete(aid) : pluginsOpen.add(aid); return render();
    case 'new': e.stopPropagation(); return newSession(aid);
    case 'resume': e.stopPropagation(); return newSession(aid, { resume: true });
    case 'shell': e.stopPropagation(); return newSession(aid, { mode: 'shell' });
    case 'manage': e.stopPropagation(); return newSession(aid, { mode: 'plugins' });
    case 'dir': e.stopPropagation(); return api.openPath(acct(aid).dir);
  }
});
$('#tabs').addEventListener('click', e => {
  const c = e.target.closest('[data-close]'); if (c) return closeSession(+c.dataset.close);
  const t = e.target.closest('.tab'); if (t) activate(+t.dataset.sid);
});
$('#tabs').addEventListener('auxclick', e => { const t = e.target.closest('.tab'); if (t && e.button === 1) closeSession(+t.dataset.sid); });
document.addEventListener('click', e => {
  if (e.target.closest('[data-theme]')) return pickTheme();
  if (e.target.closest('[data-cmds]')) return openCommands();
  if (e.target.closest('[data-edit]')) return editAccounts();
  if (e.target.closest('[data-restore]')) return restore();
  const n = e.target.closest('[data-new]'); if (n) return newSession(n.dataset.new);
});
$('#paletteBtn').addEventListener('click', openCommands);
$('#editAccounts').addEventListener('click', editAccounts);

new ResizeObserver(() => sess(activeId)?.fit.fit()).observe($('#stage'));

async function refreshAccounts() { accounts = await api.accounts(); if (!pal) render(); }

(async () => {
  applyTheme(theme, false);
  home = await api.home();
  await refreshAccounts();
  setInterval(refreshAccounts, 5000);
})();
