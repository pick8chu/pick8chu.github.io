/* Site shell: theme, sidebar drawer, outline + scroll-spy, Cmd+K palette.
   Ported from the approved 06-mix mockup; pages are real Jekyll pages, not a SPA. */
(() => {
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ESC[c]);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* storage blocked: keep going */ } },
};
const IS_MAC = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent || '');
const MODK = IS_MAC ? '⌘K' : 'Ctrl K';
const mqReduce = matchMedia('(prefers-reduced-motion: reduce)');
const mqPhone = matchMedia('(max-width: 760px)');
const icon = (n, c) => `<svg class="ic${c ? ' ' + c : ''}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const announce = msg => { const s = $('#sr-status'); s.textContent = ''; setTimeout(() => { s.textContent = msg; }, 30); };

/* ---------- scroll: every page load starts at the top ---------- */
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
const scroller = $('#content');
const toTop = () => { if (location.hash) return; window.scrollTo(0, 0); scroller.scrollTop = 0; };
addEventListener('pageshow', toTop); // also covers back/forward cache restores

/* ---------- notes data (search.json, generated from the sidebar YAML) ---------- */
const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
function parseDate(s) {
  s = String(s || '').trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3]);
  m = /^([A-Za-z]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/.exec(s);
  const mon = m ? MON[m[1].slice(0, 3).toLowerCase()] : undefined;
  return mon === undefined ? 0 : Date.UTC(+m[3], mon, +m[2]);
}
const isoDate = t => new Date(t).toISOString().slice(0, 10);
const longDate = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
let notesP = null;
function loadNotes() {
  if (!notesP) notesP = fetch(window.P8_DATA).then(r => r.json()).then(list => {
    const notes = list.map(p => {
      const t = parseDate(p.updated);
      return Object.assign(p, { t, iso: t ? isoDate(t) : '', long: t ? longDate(t) : '', crumb: p.path.join(' / '), file: p.url.replace(/^\//, '').replace(/\.html$/, '').toLowerCase().replace(/_/g, '-') });
    });
    return { notes, recent: notes.slice().sort((a, b) => b.t - a.t) };
  });
  return notesP;
}

/* ---------- theme ---------- */
const root = document.documentElement;
const THEMES = ['black', 'white', 'brown'];
const effTheme = () => THEMES.includes(root.getAttribute('data-theme')) ? root.getAttribute('data-theme') : 'brown';
const nextTheme = () => THEMES[(THEMES.indexOf(effTheme()) + 1) % 3];
function syncTheme() {
  $('#theme-toggle').setAttribute('aria-label', `Theme: ${effTheme()}. Switch to ${nextTheme()}`);
  dispatchEvent(new Event('p8:theme'));
}
function setTheme(mode) { root.setAttribute('data-theme', mode); store.set('p8-theme', mode); syncTheme(); }
const toggleTheme = () => setTheme(nextTheme());
syncTheme();

/* ---------- sidebar ---------- */
const app = $('#app');
function toggleSidebar() { if (mqPhone.matches) openDrawer(); else app.classList.toggle('side-hidden'); }
function openDrawer() {
  app.classList.add('drawer-open');
  $('#scrim').hidden = false;
  $('#drawer-btn').setAttribute('aria-expanded', 'true');
  for (const el of [$('.topbar'), $('#main')]) el.inert = true;
  requestAnimationFrame(() => ($('#tree .x-file.active') || $('#sidebar .side-close')).focus());
}
function closeDrawer() {
  if (!app.classList.contains('drawer-open')) return;
  const inside = $('#sidebar').contains(document.activeElement);
  app.classList.remove('drawer-open');
  $('#scrim').hidden = true;
  $('#drawer-btn').setAttribute('aria-expanded', 'false');
  for (const el of [$('.topbar'), $('#main')]) el.inert = false;
  if (inside) $('#drawer-btn').focus();
}
(() => { // keep the current note visible in the tree
  const a = $('#tree .x-file.active');
  if (!a || mqPhone.matches) return;
  const box = $('#tree-scroll'), br = box.getBoundingClientRect(), ar = a.getBoundingClientRect();
  if (ar.top < br.top || ar.bottom > br.bottom) box.scrollTop += ar.top - br.top - br.height / 3;
})();
const crumbEnd = () => { const ol = $('#crumb-list'); ol.scrollLeft = ol.scrollWidth; };
crumbEnd();

/* ---------- prose: wrap tables so they scroll instead of the page ---------- */
$$('.prose table').forEach(t => {
  const w = document.createElement('div');
  w.className = 'tbl'; w.tabIndex = 0; w.setAttribute('role', 'region'); w.setAttribute('aria-label', 'Table');
  t.replaceWith(w); w.append(t);
});

/* ---------- outline + reading progress + scroll-spy ---------- */
const otp = $('.doc .otp');
const heads = otp ? $$('.prose h2[id], .prose h3[id]') : [];
if (heads.length > 1) {
  const html = heads.map(h => `<li class="ol-${h.tagName.toLowerCase()}"><button data-jump="${esc(h.id)}">${esc(h.textContent)}</button></li>`).join('');
  $('#outline-list').innerHTML = html;
  $('.otp-list', otp).innerHTML = html;
  otp.hidden = false;
  $('#editor').classList.remove('no-outline');
}
const progress = $('#progress'), isDoc = !!$('.doc');
const winScroll = () => mqPhone.matches;
let spyRaf = 0;
const spy = () => { cancelAnimationFrame(spyRaf); spyRaf = requestAnimationFrame(doSpy); };
function doSpy() {
  const win = winScroll();
  const y = win ? window.scrollY : scroller.scrollTop;
  const top = win ? 0 : scroller.getBoundingClientRect().top;
  const max = win ? document.documentElement.scrollHeight - innerHeight : scroller.scrollHeight - scroller.clientHeight;
  const p = max > 4 ? Math.min(1, Math.max(0, y / max)) : 0;
  progress.style.transform = `scaleX(${isDoc ? p : 0})`;
  if (heads.length < 2) return;
  const line = top + (win ? 130 : 100);
  let act = heads[0];
  for (const h of heads) { if (h.getBoundingClientRect().top <= line) act = h; else break; }
  if (p > 0.995) act = heads[heads.length - 1];
  for (const b of $$('[data-jump]')) {
    const on = b.dataset.jump === act.id;
    b.classList.toggle('on', on);
    if (on) b.setAttribute('aria-current', 'location'); else b.removeAttribute('aria-current');
  }
}
scroller.addEventListener('scroll', spy, { passive: true });
addEventListener('scroll', spy, { passive: true });
addEventListener('resize', () => { spy(); crumbEnd(); });
spy();

/* ---------- fuzzy + palette ---------- */
function fz(q, s) {
  if (!q) return { score: 0, idx: [] };
  const S = s.toLowerCase();
  const at = S.indexOf(q);
  if (at >= 0) {
    const edge = at === 0 || /[^\p{L}\p{N}]/u.test(S[at - 1]);
    return { score: 200 + (at === 0 ? 60 : 0) + (edge ? 30 : 0) - at - S.length * 0.2, idx: Array.from({ length: q.length }, (_, i) => at + i) };
  }
  const Q = q.replace(/\s+/g, '');
  let qi = 0, score = 0, prev = -2;
  const idx = [];
  for (let i = 0; i < S.length && qi < Q.length; i++) {
    if (S[i] !== Q[qi]) continue;
    score += i === prev + 1 ? 6 : 1;
    if (i === 0 || /[^\p{L}\p{N}]/u.test(S[i - 1])) score += 4;
    idx.push(i); prev = i; qi++;
  }
  return qi === Q.length ? { score: score - S.length * 0.2, idx } : null;
}
function mk(s, idx) {
  if (!idx || !idx.length) return esc(s);
  const set = new Set(idx);
  let o = '', open = false;
  for (let i = 0; i < s.length; i++) {
    const h = set.has(i);
    if (h && !open) { o += '<mark>'; open = true; }
    if (!h && open) { o += '</mark>'; open = false; }
    o += esc(s[i]);
  }
  return o + (open ? '</mark>' : '');
}
const HOME = $('.brand').getAttribute('href');
const COMMANDS = [
  { label: 'Toggle theme', ic: 'sun', hint: () => `${effTheme()} → ${nextTheme()}`, run: toggleTheme },
  { label: 'Go home', ic: 'home', hint: () => 'index.html', run: () => { location.href = HOME; } },
  { label: 'Toggle sidebar', ic: 'files', hint: () => '', run: toggleSidebar },
];
const pal = $('#palette'), palIn = $('#pal-input'), palList = $('#pal-list'), palHead = $('#pal-head'), palEmpty = $('#pal-empty');
let palItems = [], palAct = 0, palOpener = null, data = null;
function palOpen(initial) {
  if (!pal.hidden) { palIn.focus(); return; }
  palOpener = document.activeElement;
  pal.hidden = false;
  app.inert = true;
  palIn.value = initial || '';
  palUpdate();
  palIn.focus();
  if (!data) loadNotes().then(d => { data = d; if (!pal.hidden) palUpdate(); }, () => { palHead.textContent = 'Could not load notes'; });
}
function palClose() {
  if (pal.hidden) return;
  pal.hidden = true;
  app.inert = false;
  const o = palOpener;
  palOpener = null;
  if (o && o.isConnected && o !== document.body && typeof o.focus === 'function') o.focus();
}
function palUpdate() {
  const v = palIn.value, isCmd = v.startsWith('>');
  const q = (isCmd ? v.slice(1) : v).trim().toLowerCase();
  if (isCmd) {
    palItems = COMMANDS.map(c => ({ type: 'cmd', c, m: fz(q, c.label) })).filter(x => x.m).sort((a, b) => b.m.score - a.m.score);
    palHead.textContent = 'Commands';
  } else if (!data) {
    palItems = [];
    palHead.textContent = 'Loading notes…';
  } else if (!q) {
    palItems = data.recent.slice(0, 8).map(n => ({ type: 'note', n, ti: null }));
    palHead.textContent = 'Recently updated';
  } else {
    palItems = data.notes.map(n => {
      const t = fz(q, n.title), c = fz(q, n.crumb), f = fz(q, n.file), k = n.keywords ? fz(q, n.keywords) : null;
      let s = -Infinity;
      if (t) s = t.score;
      if (c) s = Math.max(s, c.score * 0.75);
      if (f) s = Math.max(s, f.score * 0.85);
      if (k) s = Math.max(s, k.score * 0.5);
      return s === -Infinity ? null : { type: 'note', n, ti: t ? t.idx : null, s: s + (n.t ? n.t / 1e12 : 0) };
    }).filter(Boolean).sort((a, b) => b.s - a.s).slice(0, 40);
    palHead.textContent = palItems.length ? `${palItems.length}${palItems.length === 40 ? '+' : ''} matching ${palItems.length === 1 ? 'note' : 'notes'}` : 'No matches';
  }
  palAct = 0;
  palList.innerHTML = palItems.map((it, i) => `<li role="option" id="po-${i}" class="po${i === 0 ? ' on' : ''}" aria-selected="${i === 0}" data-i="${i}">`
    + (it.type === 'cmd'
      ? `${icon(it.c.ic)}<span class="po-main"><span class="po-title">${mk(it.c.label, it.m.idx)}</span></span><span class="po-hint">${esc(it.c.hint())}</span>`
      : `${icon('md', 'ic-md')}<span class="po-main"><span class="po-title">${mk(it.n.title, it.ti)}</span></span><span class="po-path">${esc(it.n.crumb)}</span>`)
    + '</li>').join('');
  palList.hidden = !palItems.length;
  palEmpty.hidden = !!palItems.length || !data && !isCmd;
  if (!palItems.length) {
    palEmpty.innerHTML = isCmd
      ? `No command matches “<b>${esc(q)}</b>”. Try <b>theme</b>, <b>run</b> or <b>home</b>.`
      : `No notes match “<b>${esc(q)}</b>”.<br>Try a folder name like <b>leetcode</b> or <b>Study</b>, or start with <kbd>&gt;</kbd> for commands.`;
  }
  if (palItems.length) palIn.setAttribute('aria-activedescendant', 'po-0'); else palIn.removeAttribute('aria-activedescendant');
}
function palSet(i) {
  if (!palItems.length) return;
  palAct = (i + palItems.length) % palItems.length;
  $$('.po', palList).forEach((li, j) => { li.classList.toggle('on', j === palAct); li.setAttribute('aria-selected', String(j === palAct)); });
  palIn.setAttribute('aria-activedescendant', 'po-' + palAct);
  const li = $('#po-' + palAct);
  if (li) li.scrollIntoView({ block: 'nearest' });
}
function palChoose(i) {
  const it = palItems[i];
  if (!it) return;
  palClose();
  if (it.type === 'cmd') it.c.run(); else location.href = it.n.url;
}
palIn.addEventListener('input', palUpdate);
palIn.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown') { e.preventDefault(); palSet(palAct + 1); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); palSet(palAct - 1); }
  else if (e.key === 'Enter') { e.preventDefault(); palChoose(palAct); }
  else if (e.key === 'Escape') { e.preventDefault(); palClose(); }
  else if (e.key === 'Tab') e.preventDefault();
});
palList.addEventListener('mousemove', e => { const li = e.target.closest('.po'); if (li && +li.dataset.i !== palAct) palSet(+li.dataset.i); });
palList.addEventListener('click', e => { const li = e.target.closest('.po'); if (li) palChoose(+li.dataset.i); });
pal.addEventListener('mousedown', e => { if (e.target === pal) palClose(); });

/* ---------- global events ---------- */
function runCmd(name) {
  switch (name) {
    case 'palette': palOpen(''); break;
    case 'theme': toggleTheme(); break;
    case 'drawer-open': openDrawer(); break;
    case 'drawer-close': closeDrawer(); break;
    case 'collapse': $$('#tree details').forEach(d => { d.open = false; }); break;
  }
}
document.addEventListener('click', e => {
  const t = e.target;
  let el;
  if ((el = t.closest('[data-jump]'))) {
    const h = document.getElementById(el.dataset.jump);
    if (h) h.scrollIntoView({ behavior: mqReduce.matches ? 'auto' : 'smooth', block: 'start' });
    return;
  }
  if ((el = t.closest('[data-cmd]'))) { runCmd(el.dataset.cmd); return; }
  if (t.closest('#tree a') && mqPhone.matches) closeDrawer();
});
document.addEventListener('keydown', e => {
  const k = (e.key || '').toLowerCase();
  if ((e.metaKey || e.ctrlKey) && !e.altKey && k === 'k') { e.preventDefault(); if (pal.hidden) palOpen(''); else palClose(); return; }
  if (e.key === 'Escape' && app.classList.contains('drawer-open')) closeDrawer();
});
mqPhone.addEventListener('change', () => { closeDrawer(); spy(); });

$$('.mod-k').forEach(k => { k.textContent = MODK; });
$('#palette-btn').setAttribute('aria-label', `Search notes (${IS_MAC ? 'Command' : 'Control'} K)`);
if (document.fonts) document.fonts.ready.then(crumbEnd);

/* shared with js/home.js and js/code.js */
window.P8 = { $, $$, esc, icon, announce, loadNotes, effTheme, MODK, mqReduce, palOpen, commands: COMMANDS };
})();
