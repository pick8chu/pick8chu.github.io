/* Home dashboard: stats, notes graph, recent list, all notes by year.
   Ported from the approved 06-mix mockup. Data: search.json via P8.loadNotes(). */
(() => {
'use strict';
const { $, $$, esc, icon, effTheme, mqReduce, loadNotes } = window.P8;
const longDate = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/* ---------- notes graph ---------- */
function makeGraph(NOTES, RECENT, TREE) {
const probe = document.createElement('i');
function resolveColor(css) {
  if (!probe.isConnected) { probe.hidden = true; document.body.append(probe); }
  probe.style.color = ''; probe.style.color = css;
  return getComputedStyle(probe).color;
}
NOTES.forEach(n => { n.top = n.path[0]; n.sub = n.path[1] || null; n.crumb = n.path.join(' / '); n.date = n.t ? new Date(n.t) : null; });
const posts = NOTES, byRecent = RECENT, fmtDate = d => longDate(+d);
const graphs = new Set();
function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function rgba(c, a) {
  const m = String(c).match(/[\d.]+/g) || [0, 0, 0];
  return `rgba(${m[0]},${m[1]},${m[2]},${a})`;
}
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const trunc = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s;

function createGraph(frame, data, opt) {
  const canvas = $('canvas', frame), ctx = canvas.getContext('2d');
  const tip = $('.g-tip', frame), live = $('[data-live]', frame), hint = $('[data-hint]', frame);
  const {nodes, links} = data;
  const byId = new Map(nodes.map(n => [n.id, n]));
  nodes.forEach(n => { n.nb = new Set(); n.deg = 0; n.vx = 0; n.vy = 0; });
  links.forEach(l => { l.s = byId.get(l.source); l.t = byId.get(l.target); l.s.nb.add(l.t); l.t.nb.add(l.s); l.s.deg++; l.t.deg++; });
  links.forEach(l => { l.k = (l.str || 1) / Math.min(l.s.deg, l.t.deg); });
  const RANK = {note: 0, sub: 1, hub: 2, root: 3};
  const drawOrder = nodes.slice().sort((a, b) => RANK[a.kind] - RANK[b.kind]);
  const labelOrder = [...nodes.filter(n => n.self), ...drawOrder.slice().reverse().filter(n => !n.self)];
  const [GX, GY] = opt.gravity || [.012, .012];
  const order = data.order;
  const rnd = mulberry32(5);
  const stars = Array.from({length: opt.stars || 0}, () => ({x: rnd(), y: rnd(), s: rnd() < .86 ? 1 : 1.6, a: .18 + rnd() * .5}));
  const pad = opt.pad || [24, 24, 24, 24];
  const view = {x: 0, y: 0, k: 1};
  const reduce = mqReduce.matches;
  const AMIN = .004, ADECAY = 1 - Math.pow(AMIN, 1 / 240), VDECAY = .4, KMIN = .25, KMAX = 6;
  let W = 0, H = 0, dpr = 1, autoFit = true, alpha = 1, alphaTarget = 0, raf = 0;
  let hover = null, kbd = -1, hiCat = null, touchSel = null, C = {}, dark = false;
  const api = {nodes, byId, view, settled: false};

  function readColors() {
    dark = effTheme() === 'black';
    const g = v => resolveColor(`var(${v})`);
    C = {Algorithm: g('--g-alg'), Study: g('--g-study'), Android: g('--g-android'), About: g('--g-about'), ink: g('--text-strong'), muted: g('--muted'), bg: g('--bg'), surface: g('--bg-raise')};
    const e = g('--faint');
    C.edgeNote = rgba(e, .3);
    C.edgeTrunk = rgba(e, .55);
    C.halo = rgba(C.bg, .9);
    C.star = g('--star');
  }

  function tick() {
    alpha += (alphaTarget - alpha) * ADECAY;
    for (const l of links) {
      const a = l.s, b = l.t;
      let dx = b.x + b.vx - a.x - a.vx, dy = b.y + b.vy - a.y - a.vy;
      const d = Math.sqrt(dx * dx + dy * dy) || 1e-3;
      const f = (d - l.dist) / d * alpha * l.k;
      dx *= f; dy *= f;
      const bias = a.deg / (a.deg + b.deg);
      b.vx -= dx * bias; b.vy -= dy * bias;
      a.vx += dx * (1 - bias); a.vy += dy * (1 - bias);
    }
    const n = nodes.length;
    for (let i = 0; i < n; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < n; j++) {
        const b = nodes[j];
        let dx = b.x - a.x, dy = b.y - a.y;
        let d2 = dx * dx + dy * dy;
        if (d2 < .01) { dx = rnd() - .5; dy = rnd() - .5; d2 = dx * dx + dy * dy; }
        if (d2 < 250000) {
          const l2 = Math.max(d2, 16);
          a.vx += dx * b.charge * alpha / l2; a.vy += dy * b.charge * alpha / l2;
          b.vx -= dx * a.charge * alpha / l2; b.vy -= dy * a.charge * alpha / l2;
        }
        const rr = a.r + b.r + 2.5;
        if (d2 < rr * rr) {
          const d = Math.sqrt(d2), push = (rr - d) / d * .5;
          const wa = b.r * b.r / (a.r * a.r + b.r * b.r);
          a.vx -= dx * push * wa; a.vy -= dy * push * wa;
          b.vx += dx * push * (1 - wa); b.vy += dy * push * (1 - wa);
        }
      }
      a.vx -= a.x * GX * alpha; a.vy -= a.y * GY * alpha;
    }
    for (const p of nodes) {
      if (p.fx != null) { p.x = p.fx; p.y = p.fy; p.vx = p.vy = 0; }
      else { p.vx *= 1 - VDECAY; p.vy *= 1 - VDECAY; p.x += p.vx; p.y += p.vy; }
    }
  }

  function fit(t) {
    if (!W || !H) return 0;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of nodes) {
      x0 = Math.min(x0, n.x - n.r); x1 = Math.max(x1, n.x + n.r);
      y0 = Math.min(y0, n.y - n.r); y1 = Math.max(y1, n.y + n.r + (n.kind === 'note' ? 0 : 12));
    }
    const [pt, pr, pb, pl] = pad;
    const k = Math.min((W - pl - pr) / Math.max(x1 - x0, 1), (H - pt - pb) / Math.max(y1 - y0, 1), opt.maxK || 2.2);
    const tx = pl + (W - pl - pr) / 2 - (x0 + x1) / 2 * k, ty = pt + (H - pt - pb) / 2 - (y0 + y1) / 2 * k;
    const d = Math.abs(k - view.k) * 200 + Math.abs(tx - view.x) + Math.abs(ty - view.y);
    view.k += (k - view.k) * t; view.x += (tx - view.x) * t; view.y += (ty - view.y) * t;
    return d * (1 - t);
  }

  function frameTick() {
    raf = 0;
    const running = !reduce && (alpha >= AMIN || alphaTarget > 0);
    if (running) { tick(); tick(); }
    const moving = autoFit ? fit(reduce ? 1 : .14) > .5 : false;
    draw();
    if (running || moving) { api.settled = false; raf = requestAnimationFrame(frameTick); }
    else api.settled = true;
  }
  const schedule = () => { if (!raf) raf = requestAnimationFrame(frameTick); };

  function focusNode() { return hover || (kbd >= 0 ? order[kbd] : null); }
  function draw() {
    if (!W || !H) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const {k, x: ox, y: oy} = view;
    if (dark && stars.length) {
      ctx.fillStyle = C.star;
      for (const s of stars) { ctx.globalAlpha = s.a; ctx.fillRect(s.x * W, s.y * H, s.s, s.s); }
      ctx.globalAlpha = 1;
    }
    const f = focusNode();
    let lit = null;
    if (f) { lit = new Set(f.nb); lit.add(f); }
    else if (hiCat) lit = new Set(nodes.filter(n => n.top === hiCat));
    ctx.lineCap = 'round';
    for (const l of links) {
      const on = lit ? (f ? (l.s === f || l.t === f) : (lit.has(l.s) && lit.has(l.t))) : false;
      ctx.globalAlpha = lit && !on ? .22 : 1;
      ctx.strokeStyle = on ? (C[l.t.top] || C.ink) : (l.t.kind === 'note' ? C.edgeNote : C.edgeTrunk);
      ctx.lineWidth = on ? 1.6 : 1;
      ctx.beginPath(); ctx.moveTo(l.s.x * k + ox, l.s.y * k + oy); ctx.lineTo(l.t.x * k + ox, l.t.y * k + oy); ctx.stroke();
    }
    for (const n of drawOrder) {
      const x = n.x * k + ox, y = n.y * k + oy, r = Math.max(1.6, n.r * k);
      if (x < -60 || y < -60 || x > W + 60 || y > H + 60) continue;
      const col = n.kind === 'root' ? C.ink : (C[n.top] || C.ink);
      const dim = lit && !lit.has(n);
      ctx.globalAlpha = dim ? .14 : 1;
      if (dark && !dim) { ctx.shadowColor = col; ctx.shadowBlur = (n.kind === 'note' ? 9 : 22) * dpr; }
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
      if (n.kind === 'note') {
        ctx.fillStyle = col; ctx.fill();
        if (!dark) { ctx.lineWidth = 1; ctx.strokeStyle = C.surface; ctx.stroke(); }
      } else if (n.kind === 'sub') {
        ctx.fillStyle = dark ? C.bg : C.surface; ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = col; ctx.stroke();
      } else if (n.kind === 'hub') {
        ctx.fillStyle = col; ctx.fill(); // folder colour in every theme (was solid ink in brown/white)
        ctx.shadowBlur = 0;
        ctx.lineWidth = 1.5; ctx.strokeStyle = dark ? rgba(col, .5) : col;
        ctx.beginPath(); ctx.arc(x, y, r + 4.5, 0, TAU); ctx.stroke();
      } else {
        ctx.fillStyle = C.ink; ctx.fill(); ctx.shadowBlur = 0;
        ctx.setLineDash([2, 3]); ctx.lineWidth = 1; ctx.strokeStyle = C.muted;
        ctx.beginPath(); ctx.arc(x, y, r + 6, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      }
      ctx.shadowBlur = 0;
      if (n.self || n === f) {
        ctx.globalAlpha = 1; ctx.lineWidth = 2; ctx.strokeStyle = C.ink;
        ctx.beginPath(); ctx.arc(x, y, r + (n.kind === 'hub' ? 8 : 4.5), 0, TAU); ctx.stroke();
      }
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.lineJoin = 'round';
    const taken = [];
    for (const n of labelOrder) {
      const showNote = n.self || (opt.noteLabelK && k >= opt.noteLabelK);
      if (n.kind === 'note' && !showNote) continue;
      const x = n.x * k + ox, y = n.y * k + oy, r = Math.max(1.6, n.r * k);
      if (x < -80 || y < -40 || x > W + 80 || y > H + 40) continue;
      const big = n.kind === 'hub' || n.kind === 'root';
      const fs = big ? (opt.hubFont || 14) : n.kind === 'sub' ? 12 : 11.5;
      ctx.font = big ? `700 ${fs}px "JetBrains Mono", ui-monospace, Menlo, monospace` : `${n.kind === 'sub' || n.self ? 600 : 500} ${fs}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
      const label = trunc(n.label, n.kind === 'note' ? 26 : 30);
      const ly = y + r + (n.kind === 'hub' ? 10 : n.kind === 'root' ? 11 : 5);
      // greedy label placement: skip a lower-priority label that would collide
      const w = ctx.measureText(label).width + 6, box = [x - w / 2, ly - 2, x + w / 2, ly + fs + 2];
      if (taken.some(b => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
      taken.push(box);
      ctx.globalAlpha = lit && !lit.has(n) ? .25 : 1;
      ctx.lineWidth = 4; ctx.strokeStyle = C.halo; ctx.strokeText(label, x, ly);
      ctx.fillStyle = n.kind === 'sub' || (n.kind === 'note' && !n.self) ? C.muted : C.ink;
      ctx.fillText(label, x, ly);
    }
    ctx.globalAlpha = 1;
    placeTip();
  }

  let tipNode = null;
  function tipHTML(n) {
    if (n.kind === 'note') {
      const p = n.post;
      const act = touchSel === n ? 'Tap again to open' : (kbd >= 0 && !hover ? 'Press Enter to open' : 'Click to open');
      return `<strong>${esc(p.title)}</strong><span>${esc(p.crumb)}${p.date ? ' · ' + fmtDate(p.date) : ''}</span><em>${act}</em>`;
    }
    if (n.kind === 'root') return `<strong>pick8chu</strong><span>${posts.length} notes since March 2020</span>`;
    const act = touchSel === n ? 'Tap again to browse' : 'Open to browse';
    return `<strong>${esc(n.label)}</strong><span>${n.count} note${n.count === 1 ? '' : 's'}${n.kind === 'sub' ? ' in ' + esc(n.top) : ''}</span><em>${act}</em>`;
  }
  function showTip(n) {
    tipNode = n;
    if (!tip) return;
    if (!n) { tip.hidden = true; return; }
    tip.innerHTML = tipHTML(n); tip.hidden = false; placeTip();
  }
  function placeTip() {
    if (!tip || !tipNode || tip.hidden) return;
    const n = tipNode, x = n.x * view.k + view.x, y = n.y * view.k + view.y, r = n.r * view.k;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    const left = clamp(x - tw / 2, 8, W - tw - 8);
    let top = y - r - th - 12;
    if (top < 8) top = y + r + 14;
    tip.style.transform = `translate(${Math.round(left)}px,${Math.round(top)}px)`;
  }
  function setHover(n) {
    if (n === hover) return;
    hover = n; showTip(n || (kbd >= 0 ? order[kbd] : null));
    canvas.style.cursor = n ? 'pointer' : '';
    schedule();
  }
  function open(n) {
    if (n.kind === 'note') location.href = n.post.url;
    else if (n.kind !== 'root' && opt.onCategory) opt.onCategory(n.top, n.kind === 'sub' ? n.label : null);
  }

  const toLocal = e => { const r = canvas.getBoundingClientRect(); return {x: e.clientX - r.left, y: e.clientY - r.top}; };
  function nodeAt(px, py, slop) {
    let best = null, bd = Infinity;
    for (const n of nodes) {
      const d = Math.hypot(n.x * view.k + view.x - px, n.y * view.k + view.y - py);
      if (d < Math.max(n.r * view.k, slop) + 2 && d < bd) { best = n; bd = d; }
    }
    return best;
  }
  function zoomAt(px, py, f) {
    const k = clamp(view.k * f, KMIN, KMAX);
    const wx = (px - view.x) / view.k, wy = (py - view.y) / view.k;
    view.k = k; view.x = px - wx * k; view.y = py - wy * k;
    autoFit = false; schedule();
  }

  const pts = new Map();
  let drag = null, pan = null, pinch = null, down = null, moved = false;
  function release() {
    if (drag) { if (!drag.pinned) drag.fx = drag.fy = null; drag = null; alphaTarget = 0; schedule(); }
  }
  canvas.addEventListener('pointerdown', e => {
    if (e.button > 0) return;
    canvas.setPointerCapture(e.pointerId);
    const p = toLocal(e); pts.set(e.pointerId, p);
    if (pts.size === 2 && opt.zoom) {
      release(); pan = null;
      const [a, b] = [...pts.values()];
      pinch = {d: Math.hypot(a.x - b.x, a.y - b.y) || 1, m: {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2}, k: view.k, x: view.x, y: view.y};
      autoFit = false; return;
    }
    if (pts.size > 1) return;
    moved = false; down = p;
    const n = nodeAt(p.x, p.y, e.pointerType === 'touch' ? 16 : 9);
    if (n && !n.pinned) { drag = n; n.fx = n.x; n.fy = n.y; }
    else if (n) drag = n;
    else pan = {x: p.x, y: p.y, vx: view.x, vy: view.y};
  });
  canvas.addEventListener('pointermove', e => {
    const p = toLocal(e);
    if (!pts.has(e.pointerId)) { if (e.pointerType === 'mouse') setHover(nodeAt(p.x, p.y, 9)); return; }
    pts.set(e.pointerId, p);
    if (pinch) {
      if (pts.size < 2) return;
      const [a, b] = [...pts.values()];
      const m = {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2};
      const k = clamp(pinch.k * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d, KMIN, KMAX);
      const wx = (pinch.m.x - pinch.x) / pinch.k, wy = (pinch.m.y - pinch.y) / pinch.k;
      view.k = k; view.x = m.x - wx * k; view.y = m.y - wy * k; schedule(); return;
    }
    if (down && Math.hypot(p.x - down.x, p.y - down.y) > 4) moved = true;
    if (!moved) return;
    if (drag && !drag.pinned) {
      drag.fx = (p.x - view.x) / view.k; drag.fy = (p.y - view.y) / view.k;
      if (reduce) { drag.x = drag.fx; drag.y = drag.fy; } else alphaTarget = .25;
      canvas.style.cursor = 'grabbing'; schedule();
    } else if (pan) {
      view.x = pan.vx + p.x - pan.x; view.y = pan.vy + p.y - pan.y;
      autoFit = false; canvas.style.cursor = 'grabbing'; schedule();
    }
  });
  function end(e, cancelled) {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (pinch) { if (!pts.size) pinch = null; down = null; return; }
    const tapped = !moved && !cancelled;
    const n = drag;
    release(); pan = null; down = null;
    canvas.style.cursor = hover ? 'pointer' : '';
    if (!tapped) return;
    if (n) {
      if (e.pointerType === 'touch' && touchSel !== n) { touchSel = n; hover = n; showTip(n); schedule(); return; }
      touchSel = null; open(n);
    } else if (touchSel) { touchSel = null; hover = null; showTip(null); schedule(); }
  }
  canvas.addEventListener('pointerup', e => end(e, false));
  canvas.addEventListener('pointercancel', e => end(e, true));
  canvas.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !pts.size) setHover(null); });
  let hintT = 0;
  if (opt.zoom) canvas.addEventListener('wheel', e => {
    if (!(document.activeElement === canvas || e.ctrlKey || e.metaKey)) {
      if (hint) { hint.classList.add('flash'); clearTimeout(hintT); hintT = setTimeout(() => hint.classList.remove('flash'), 1400); }
      return;
    }
    e.preventDefault();
    const p = toLocal(e);
    zoomAt(p.x, p.y, Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0018)));
  }, {passive: false});
  canvas.addEventListener('keydown', e => {
    const step = d => {
      kbd = kbd < 0 ? (d > 0 ? 0 : order.length - 1) : (kbd + d + order.length) % order.length;
      hover = null;
      const n = order[kbd];
      const sx = n.x * view.k + view.x, sy = n.y * view.k + view.y;
      if (sx < 30 || sy < 30 || sx > W - 30 || sy > H - 30) { view.x = W / 2 - n.x * view.k; view.y = H / 2 - n.y * view.k; autoFit = false; }
      showTip(n); schedule();
      if (live) live.textContent = `${n.kind === 'note' ? n.post.title + ', ' + n.post.crumb : n.label + ', category'}. ${kbd + 1} of ${order.length}. Press Enter to open.`;
    };
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); step(1); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); step(-1); }
    else if (e.key === 'Enter' && kbd >= 0) { e.preventDefault(); open(order[kbd]); }
    else if (e.key === 'Escape' && kbd >= 0) { kbd = -1; showTip(null); schedule(); }
    else if (opt.zoom && (e.key === '+' || e.key === '=')) { e.preventDefault(); zoomAt(W / 2, H / 2, 1.25); }
    else if (opt.zoom && e.key === '-') { e.preventDefault(); zoomAt(W / 2, H / 2, .8); }
    else if (opt.zoom && e.key === '0') { e.preventDefault(); api.reset(); }
  });
  canvas.addEventListener('blur', () => { if (kbd >= 0) { kbd = -1; if (!hover) showTip(null); schedule(); } });

  const ro = new ResizeObserver(() => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) { W = H = 0; return; }
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    W = w; H = h;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    if (autoFit) fit(1);
    draw();
  });
  ro.observe(canvas);

  api.refresh = () => { readColors(); draw(); };
  api.reset = () => { autoFit = true; schedule(); };
  api.zoom = f => zoomAt(W / 2, H / 2, f);
  api.focus = n => { hover = n || null; showTip(hover); schedule(); };
  api.highlight = top => { hiCat = top || null; schedule(); };
  api.toClient = n => { const r = canvas.getBoundingClientRect(); return {x: r.left + n.x * view.k + view.x, y: r.top + n.y * view.k + view.y}; };
  api.destroy = () => { cancelAnimationFrame(raf); raf = 0; ro.disconnect(); graphs.delete(api); };

  readColors();
  graphs.add(api);
  if (reduce) { let guard = 0; while (alpha >= AMIN && guard++ < 600) tick(); }
  else for (let i = 0; i < 24; i++) tick();
  schedule();
  return api;
}
/* graph data */
function placeNear(n, x, y, spread, rand) { const a = rand() * TAU, d = spread * (.4 + rand() * .6); n.x = x + Math.cos(a) * d; n.y = y + Math.sin(a) * d; }
function noteNode(p, rand, parent, extra) {
  const n = Object.assign({id: 'p:' + p.url, kind: 'note', label: p.title, top: p.top, post: p, r: p.words ? 2.6 + Math.sqrt(p.words) * .15 : 3}, extra || {});
  n.charge = -16 - n.r * 2.4;
  placeNear(n, parent.x, parent.y, 30, rand);
  return n;
}
function homeData(portrait) {
  const rand = mulberry32(42), nodes = [], links = [];
  const rootN = {id: 'root', kind: 'root', label: 'pick8chu', top: null, r: 6, x: 0, y: 0, fx: 0, fy: 0, pinned: true, charge: -260};
  nodes.push(rootN);
  const ANG = {Algorithm: Math.PI * .92, Study: -Math.PI * .08, Android: Math.PI * .38, About: -Math.PI * .52};
  for (const t of TREE) {
    const a = ANG[t.name] ?? rand() * TAU, dist = t.name === 'Algorithm' ? 150 : t.name === 'Study' ? 120 : 95;
    const hub = {id: 't:' + t.name, kind: 'hub', label: t.name, top: t.name, r: 11, count: t.count, charge: -420, x: Math.cos(a) * dist, y: Math.sin(a) * dist};
    nodes.push(hub); links.push({source: 'root', target: hub.id, dist});
    for (const s of t.subs) {
      const sub = {id: 's:' + t.name + '/' + s.name, kind: 'sub', label: s.name, top: t.name, count: s.count, r: 5 + Math.sqrt(s.count) * 1.15, charge: -90 - s.count * 1.5};
      placeNear(sub, hub.x, hub.y, 60, rand);
      nodes.push(sub); links.push({source: hub.id, target: sub.id, dist: 62 + Math.sqrt(s.count) * 8, str: 6});
    }
  }
  const byId = new Map(nodes.map(n => [n.id, n]));
  for (const p of posts) {
    const pid = p.sub ? 's:' + p.top + '/' + p.sub : 't:' + p.top;
    const n = noteNode(p, rand, byId.get(pid));
    nodes.push(n); links.push({source: pid, target: n.id, dist: (p.sub ? 16 : 30) + n.r * 1.4});
  }
  if (portrait) nodes.forEach(n => { [n.x, n.y] = [n.y, n.x]; });
  const order = byRecent.map(p => nodes.find(n => n.post === p));
  return {nodes, links, order};
}
return {createGraph, homeData};
}

/* ---------- dashboard ---------- */
const el = $('.dash');
const noteRow = (n, time) => `<li><a href="${esc(n.url)}">${icon('md', 'ic-md')}<span><span class="wr-title">${esc(n.title)}</span><span class="wr-path">${esc(n.crumb)}</span></span>${time ? `<time datetime="${n.iso}">${time}</time>` : ''}</a></li>`;

loadNotes().then(({ notes, recent }) => {
  // folder tree in search.json order (About last, as in the sidebar)
  const tops = new Map();
  for (const n of notes) {
    if (!tops.has(n.path[0])) tops.set(n.path[0], { name: n.path[0], count: 0, subs: new Map() });
    const t = tops.get(n.path[0]); t.count++;
    if (n.path[1]) t.subs.set(n.path[1], (t.subs.get(n.path[1]) || 0) + 1);
  }
  const TREE = Array.from(tops.values(), t => ({ name: t.name, count: t.count, subs: Array.from(t.subs, ([name, count]) => ({ name, count })) }));
  const folders = TREE.reduce((s, t) => s + 1 + t.subs.length, 0);

  $$('[data-stat="notes"]', el).forEach(b => { b.textContent = notes.length; });
  $('[data-stat="folders"]', el).textContent = folders;
  $('[data-stat="last"]', el).textContent = (recent[0] && recent[0].iso) || '–';
  $('#dash-recent', el).innerHTML = recent.slice(0, 7).map(n => noteRow(n, n.iso)).join('');

  const q = $('#dash-q', el);
  function renderNoteList() {
    const v = q.value.trim(), toks = v.toLowerCase().split(/\s+/).filter(Boolean);
    const list = recent.filter(n => toks.every(t => (n.title + ' ' + n.path.join(' ') + ' ' + n.iso).toLowerCase().includes(t)));
    $('#dash-count', el).textContent = toks.length ? `${list.length} of ${notes.length} notes match "${v}"` : `All ${notes.length} notes, newest first`;
    const groups = [];
    for (const n of list) {
      const key = n.t ? n.iso.slice(0, 4) : 'Undated';
      if (!groups.length || groups[groups.length - 1].key !== key) groups.push({ key, items: [] });
      groups[groups.length - 1].items.push(n);
    }
    $('#noteList', el).innerHTML = groups.length
      ? groups.map(g => `<h3 class="year">${g.key}<span>${g.items.length} note${g.items.length === 1 ? '' : 's'}</span></h3><ol class="w-recent">${g.items.map(n => noteRow(n, n.iso && n.iso.slice(5))).join('')}</ol>`).join('')
      : `<p class="sv-count">No notes match "${esc(v)}".</p>`;
  }
  q.addEventListener('input', renderNoteList);
  const pre = new URLSearchParams(location.search).get('q'); // breadcrumb folder links land here
  if (pre) q.value = pre;
  renderNoteList();

  const GRAPH = makeGraph(notes, recent, TREE);
  const frame = $('#homeFrame', el), portrait = innerWidth < 760;
  const graph = GRAPH.createGraph(frame, GRAPH.homeData(portrait), {
    zoom: true, pad: portrait ? [40, 16, 40, 16] : [40, 30, 40, 30], maxK: 2.4, noteLabelK: 2.6, hubFont: 13,
    gravity: portrait ? [.03, .005] : [.016, .007],
    onCategory: (top, sub) => { q.value = sub || top; renderNoteList(); q.scrollIntoView({ block: 'center', behavior: mqReduce.matches ? 'auto' : 'smooth' }); },
  });
  $$('[data-zoom]', frame).forEach(b => b.addEventListener('click', () => graph.zoom(+b.dataset.zoom)));
  $('[data-reset]', frame).addEventListener('click', () => graph.reset());
  addEventListener('p8:theme', () => graph.refresh());
  window.P8.homeGraph = graph;
});
})();
