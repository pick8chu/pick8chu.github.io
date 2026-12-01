/* Code blocks: Copy on every rouge block; Run / Reset on every JavaScript block,
   which becomes editable, with console output shown under it.
   Ported from the approved 06-mix mockup. A runnable block gets `input`: the text of
   the nearest plain code block above it (the puzzle input in the advent notes). */
(() => {
'use strict';
const { $, $$, esc, icon, announce, commands } = window.P8;

/* highlighter for edited JS (rouge only runs at build time) */
const KW = new Set('break case catch class const continue debugger default delete do else export extends finally for function if import in instanceof let new of return static super switch this throw try typeof var void while with yield async await true false null undefined'.split(' '));
const BUILTIN = new Set('console Object Number Map Set Array Math String JSON Promise Boolean Symbol Date RegExp Error BigInt'.split(' '));
const TOKEN = /(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|(`(?:\\[\s\S]|[^\\`])*`?)|("(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?)|(\b0[xXbBoO][\da-fA-F_]+n?\b|\b\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?n?\b)|([A-Za-z_$][\w$]*)|(=>|\?\?=?|\?\.|\.\.\.|[{}()[\];,.<>+\-*/%=&|!?:^~])/g;
function highlight(src) {
  let out = '', last = 0, m;
  TOKEN.lastIndex = 0;
  while ((m = TOKEN.exec(src))) {
    out += esc(src.slice(last, m.index));
    const t = m[0];
    let c = 'pun';
    if (m[1]) c = 'com';
    else if (m[2]) c = 'tpl';
    else if (m[3]) c = 'str';
    else if (m[4]) c = 'num';
    else if (m[5]) c = KW.has(t) ? 'kw' : BUILTIN.has(t) ? 'bi' : /^\s*\(/.test(src.slice(TOKEN.lastIndex)) ? 'fn' : '';
    out += c ? `<span class="t-${c}">${esc(t)}</span>` : esc(t);
    last = TOKEN.lastIndex;
  }
  return out + esc(src.slice(last));
}

const lineNos = text => text.split('\n').map((_, i) => i + 1).join('\n');
let input = '';
const runnables = [];
$$('.prose div.highlighter-rouge, .prose figure.highlight').forEach(src => {
  const code = $('code', src);
  if (!code) return;
  const m = /language-([\w+#-]+)/.exec(src.className + ' ' + code.className);
  const lang = m && m[1] !== 'plaintext' ? m[1] : 'text';
  const runnable = lang === 'js' || lang === 'javascript';
  const text = code.textContent.replace(/\n$/, '');
  if (!runnable) input = text;
  const fig = document.createElement('figure');
  fig.className = 'code highlight' + (runnable ? ' runnable' : '');
  fig.innerHTML = `<figcaption class="code-head"><span class="code-name">${icon(runnable ? 'js' : 'txt')}${esc(lang)}</span><span class="code-mod">modified</span><span class="code-acts">`
    + (runnable ? `<button class="cbtn cbtn-run" data-act="run" aria-label="Run ${esc(lang)} block">${icon('play')}<span>Run</span></button>` : '')
    + `<button class="cbtn" data-act="copy" aria-label="Copy ${esc(lang)} block">${icon('copy')}<span>Copy</span></button>`
    + (runnable ? `<button class="cbtn" data-act="reset" aria-label="Reset ${esc(lang)} block" disabled>${icon('reset')}<span>Reset</span></button>` : '')
    + `</span></figcaption><div class="code-body"><pre class="gutter" aria-hidden="true"></pre><div class="code-stack"><pre class="code-hl"${runnable ? ' aria-hidden="true"' : ''}><code></code></pre></div></div>`
    + (runnable ? '<div class="code-out" hidden></div>' : '');
  src.replaceWith(fig);
  const hl = $('.code-hl code', fig), gut = $('.gutter', fig);
  if (!runnable) { hl.innerHTML = code.innerHTML.replace(/\n$/, ''); gut.textContent = lineNos(text); return; }
  const ta = document.createElement('textarea');
  ta.className = 'code-ta';
  ta.value = text;
  Object.assign(ta, { spellcheck: false, wrap: 'off' });
  ta.setAttribute('autocapitalize', 'off');
  ta.setAttribute('autocomplete', 'off');
  ta.setAttribute('aria-label', 'Editable JavaScript');
  $('.code-stack', fig).append(ta);
  const sync = () => {
    const v = ta.value;
    hl.innerHTML = highlight(v) + (v.endsWith('\n') ? ' ' : '');
    gut.textContent = lineNos(v);
    ta.rows = v.split('\n').length;
    const dirty = v !== text;
    fig.classList.toggle('dirty', dirty);
    $('[data-act="reset"]', fig).disabled = !dirty;
  };
  fig._input = input;
  fig._reset = () => { ta.value = text; sync(); const o = $('.code-out', fig); o.hidden = true; o.innerHTML = ''; };
  ta.addEventListener('input', sync);
  sync();
  runnables.push(fig);
});

const fmtVal = v => {
  if (typeof v === 'string') return v;
  if (v instanceof Map) return `Map(${v.size}) ${fmtVal(Array.from(v))}`;
  try { const s = JSON.stringify(v); return s === undefined ? String(v) : s; } catch (e) { return String(v); }
};
function runFig(fig) {
  const ta = $('.code-ta', fig), out = $('.code-out', fig);
  const lines = [];
  const cap = kind => (...a) => { lines.push({ kind, text: a.map(fmtVal).join(' ') }); };
  const fake = { log: cap('log'), info: cap('log'), debug: cap('log'), warn: cap('warn'), error: cap('error') };
  let status = 0;
  const t0 = performance.now();
  try {
    new Function('console', 'input', ta.value)(fake, fig._input);
  } catch (e) {
    status = 1;
    const blocked = e && /unsafe-eval|Content Security Policy/i.test(e.message || '');
    lines.push({ kind: 'error', text: blocked ? 'Running code is disabled on this host' : `${(e && e.name) || 'Error'}: ${(e && e.message) || e}` });
  }
  const ms = (performance.now() - t0).toFixed(1) + ' ms';
  const body = lines.length ? lines.map(l => `<div class="out-line ${l.kind}">${esc(l.text)}</div>`).join('') : '<div class="out-line none">(no output)</div>';
  out.hidden = false;
  out.className = 'code-out' + (status ? ' is-err' : '');
  out.innerHTML = `<div class="out-head"><span class="lbl">Output</span><span class="out-exit">exit ${status}</span><span>${ms}</span><span class="grow"></span><button class="cbtn" data-act="clear-out" aria-label="Clear output">${icon('x')}</button></div><div class="out-body" role="status">${body}</div>`;
}
const runAll = () => runnables.forEach(runFig);
async function copyFig(fig, btn) {
  const ta = $('.code-ta', fig);
  const text = ta ? ta.value : $('.code-hl', fig).textContent;
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch (e) { ok = false; }
  const s = $('span', btn), msg = ok ? 'Copied' : 'Copy failed';
  clearTimeout(btn._t);
  s.textContent = msg;
  btn.classList.add('flash', ok ? 'is-ok' : 'is-bad');
  announce(msg);
  btn._t = setTimeout(() => { s.textContent = 'Copy'; btn.classList.remove('flash', 'is-ok', 'is-bad'); }, 1600);
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const fig = el.closest('.code'), act = el.dataset.act;
  if (act === 'run') runFig(fig);
  else if (act === 'copy') copyFig(fig, el);
  else if (act === 'reset') { fig._reset(); $('.code-ta', fig).focus(); announce('Code reset'); }
  else if (act === 'clear-out') { const o = $('.code-out', fig); o.hidden = true; o.innerHTML = ''; $('[data-act="run"]', fig).focus(); }
  else if (act === 'run-all') runAll();
});

if (runnables.length) {
  commands.push({ label: 'Run all code blocks', ic: 'play', hint: () => 'this page', run: runAll });
  const foot = document.createElement('div');
  foot.className = 'ol-foot';
  foot.innerHTML = `${runnables.length} runnable block${runnables.length === 1 ? '' : 's'}. Edit any of them, then run.<button class="btn" data-act="run-all">${icon('play')}Run all</button>`;
  $('#outline').append(foot);
}
})();
