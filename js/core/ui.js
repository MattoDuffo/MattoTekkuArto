// Small DOM toolkit + reusable widgets (shader view, code block, sliders, meters).
import { renderer } from './renderer.js';

/** hyperscript: h('div.card#id', {onclick, style:{}, html:'...'}, children...) */
export function h(sel, props, ...kids) {
  if (props == null || typeof props !== 'object' || props instanceof Node || Array.isArray(props)) {
    if (props != null) kids.unshift(props);
    props = {};
  }
  const m = sel.match(/^([a-z0-9-]+)?((?:[.#][\w-]+)*)$/i);
  const el = document.createElement((m && m[1]) || 'div');
  if (m && m[2]) for (const part of m[2].match(/[.#][\w-]+/g)) {
    if (part[0] === '.') el.classList.add(part.slice(1)); else el.id = part.slice(1);
  }
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className += ' ' + v;
    else if (k in el && k !== 'list') { try { el[k] = v; } catch { el.setAttribute(k, v); } }
    else el.setAttribute(k, v);
  }
  append(el, kids);
  return el;
}
function append(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.appendChild(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}
export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }
export function html(str) { const t = document.createElement('template'); t.innerHTML = str; return t.content; }

// ------------------------------------------------------------------ GLSL highlighting
const KW = new Set('if else for while return break continue discard in out inout uniform varying attribute const void true false precision highp mediump lowp struct'.split(' '));
const TY = new Set('float int bool vec2 vec3 vec4 ivec2 ivec3 bvec2 mat2 mat3 mat4 sampler2D half half2 half3 half4 float2 float3 float4 float4x4'.split(' '));
const FN = new Set(('sin cos tan asin acos atan pow exp log exp2 log2 sqrt inversesqrt abs sign floor ceil fract mod min max clamp mix step smoothstep length distance dot cross normalize reflect refract texture2D texture lerp frac saturate tex2D fwidth dFdx dFdy ' +
  'hash hash2 vnoise gnoise fbm voronoi rot sdCircle sdBox sdSegment sphereNormal hsv2rgb luma checker remap').split(' '));
const VARS = new Set('uv col alpha N P pos normal uTime uRes uMouse gl_FragColor gl_FragCoord gl_Position'.split(' '));

export function highlight(code) {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  // Every token except whitespace is wrapped in a ".tk" span (data-c = token class),
  // so a tap on it can open a plain-language explanation (see glossary.js).
  const tk = (c, cls, txt) => `<span class="tk${cls ? ' ' + cls : ''}" data-c="${c}">${txt}</span>`;
  let out = '';
  const re = /(\/\/[^\n]*)|(\[\[(\d+)\]\])|(\{\{hl:)|(:hl\}\})|("[^"\n]*")|(#[A-Za-z_]\w*)|([A-Za-z_][A-Za-z0-9_]*)|(\d+\.?\d*(?:e[-+]?\d+)?|\.\d+)|(\+\+|--|->|::|&&|\|\||<<|>>|[-+*\/%=!<>]=)|(\s+)|([\s\S])/g;
  let m;
  while ((m = re.exec(code))) {
    if (m[1]) out += tk('com', 'tk-com', esc(m[1]));
    else if (m[2]) out += `<span class="tk-blank" data-slot="${m[3]}">?</span>`;
    else if (m[4]) out += '<span class="tk-hl">';
    else if (m[5]) out += '</span>';
    else if (m[6]) out += tk('str', 'tk-str', esc(m[6]));
    else if (m[7]) out += tk('dir', 'tk-kw', m[7]);
    else if (m[8]) {
      const w = m[8];
      const cls = KW.has(w) ? 'tk-kw' : TY.has(w) ? 'tk-ty' : FN.has(w) ? 'tk-fn' : (VARS.has(w) || /^u[A-Z]/.test(w)) ? 'tk-var' : '';
      out += tk('id', cls, w);
    } else if (m[9]) out += tk('num', 'tk-num', m[9]);
    else if (m[10]) out += tk('op', '', esc(m[10]));
    else if (m[11]) out += m[11];
    else out += tk('op', '', esc(m[12]));
  }
  return out;
}

// ------------------------------------------------------------------ tap a token → explanation
// One listener for the whole app: any ".tk" inside a <pre class="code"> opens a popup.
// Code inside answer buttons / chips is left alone so tapping it still picks the answer.
let glossaryMod = null;
function closeGloss() {
  document.querySelectorAll('.gloss, .gloss-backdrop').forEach((e) => e.remove());
  document.querySelectorAll('.tk.picked').forEach((e) => e.classList.remove('picked'));
}
async function openGloss(span) {
  const pre = span.closest('pre.code');
  const spans = [...pre.querySelectorAll('.tk, .tk-blank')];
  const toks = spans.map((e) => ({ t: e.textContent, c: e.classList.contains('tk-blank') ? 'blank' : e.dataset.c }));
  const i = spans.indexOf(span);
  glossaryMod ||= await import('./glossary.js');
  let info;
  try { info = glossaryMod.explainToken(toks, i, pre.textContent); } catch (err) { console.error(err); info = { word: span.textContent, kind: 'Code', html: '<p>Part of the code.</p>' }; }
  closeGloss();
  span.classList.add('picked');
  const back = h('div.gloss-backdrop', { onclick: closeGloss });
  const box = h('div.gloss', { role: 'dialog' },
    h('div.gloss-head', h('code.gloss-word', info.word), h('span.gloss-kind', info.kind), h('button.gloss-x', { onclick: closeGloss, 'aria-label': 'Close' }, '✕')),
    h('div.gloss-body', { html: info.html }),
    info.ex ? h('div', h('div.small.dim', 'Example'), codeBlock(info.ex, 'wrap')) : null);
  document.body.append(back, box);
}
if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => {
    const span = e.target.closest && e.target.closest('pre.code .tk');
    if (!span || span.closest('button, .opt, .chip, a')) return;
    e.stopPropagation();
    openGloss(span);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeGloss(); });
  window.addEventListener('hashchange', closeGloss);
  // Code written straight into html (cheat sheets, explanations…) gets the same treatment.
  // Blocks that already hold markup (pre-formatted readouts) or are marked .plain are left alone.
  const tokenize = (root) => {
    const list = root.matches?.('pre.code') ? [root] : root.querySelectorAll ? root.querySelectorAll('pre.code') : [];
    for (const p of list) {
      if (p.classList.contains('plain') || p.dataset.hl || p.children.length) continue;
      p.dataset.hl = '1';
      p.innerHTML = highlight(p.textContent.replace(/^\n+|\s+$/g, ''));
    }
  };
  new MutationObserver((muts) => { for (const m of muts) for (const n of m.addedNodes) if (n.nodeType === 1) tokenize(n); })
    .observe(document.documentElement, { childList: true, subtree: true });
}

/** <pre> block with GLSL highlighting. Use {{hl:...:hl}} to highlight a part. */
export function codeBlock(code, cls = '', lang = null) {
  return h('pre.code' + (cls ? '.' + cls : ''), { html: highlight(code.replace(/^\n+|\s+$/g, '')), 'data-lang': lang });
}

/** A maths / pseudocode block: NOT shader code, so it is styled differently and not highlighted. */
export function mathBlock(text, label = null) {
  return h('pre.math', { text: text.replace(/^\n+|\s+$/g, ''), 'data-label': label });
}

// ------------------------------------------------------------------ shader view
const live = new Set();
let loopOn = false;
function loop() {
  const t = renderer().time;
  for (const v of live) {
    if (!v.el.isConnected) { live.delete(v); continue; }
    const r = v.el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) continue;
    v.draw(t);
  }
  if (live.size) requestAnimationFrame(loop); else loopOn = false;
}
function startLoop() { if (!loopOn) { loopOn = true; requestAnimationFrame(loop); } }

export function usesTime(spec) {
  return !!(spec && (spec.animate || (spec.camera && spec.camera.spin) || /uTime/.test((spec.frag || '') + (spec.vert || '') + (spec.defs || '') + (spec.vdefs || '')) || (spec.passes || []).some(usesTime)));
}

/**
 * A canvas showing a shader spec.
 * opts: { size: css px (number) or null for 100% width, res: pixel resolution, caption, animate, onTap(u,v,ev) }
 * Returned element has .update(spec), .setUniforms(obj), .spec
 */
export function shaderView(spec, opts = {}) {
  const el = h('div.sview');
  const cv = h('canvas');
  el.appendChild(cv);
  if (opts.caption) el.appendChild(h('div.cap', opts.caption));
  if (opts.size) { el.style.width = opts.size + 'px'; el.style.height = (opts.height || opts.size) + 'px'; }
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const res = opts.res || Math.min(400, Math.round((opts.size || 300) * dpr));
  cv.width = res; cv.height = opts.height ? Math.round(res * opts.height / opts.size) : res;
  const ctx = cv.getContext('2d');
  const state = { el, spec };
  const draw = (t) => {
    const r = renderer().renderTo(ctx, state.spec, opts.time ?? t);
    if (r.error) { el.classList.add('err'); el.dataset.err = r.error; } else el.classList.remove('err');
    if (opts.overlay) opts.overlay(ctx, cv.width, cv.height);
  };
  state.draw = draw;
  const refresh = () => {
    if (usesTime(state.spec) && opts.time == null) { live.add(state); startLoop(); }
    else { live.delete(state); draw(renderer().time); }
  };
  el.update = (s) => { state.spec = s; el.spec = s; refresh(); };
  el.setUniforms = (u) => { state.spec = { ...state.spec, uniforms: { ...(state.spec.uniforms || {}), ...u } }; el.spec = state.spec; refresh(); };
  el.redraw = () => draw(renderer().time);
  el.spec = spec;
  el.canvas = cv;
  if (opts.onTap) {
    const handler = (ev) => {
      const r = cv.getBoundingClientRect();
      const p = ev.touches ? ev.touches[0] : ev;
      const u = (p.clientX - r.left) / r.width, v = 1 - (p.clientY - r.top) / r.height;
      opts.onTap(Math.min(1, Math.max(0, u)), Math.min(1, Math.max(0, v)), ev);
    };
    cv.addEventListener('pointerdown', handler);
    // Only draggable views swallow the finger; tap-only views keep page scrolling.
    if (opts.drag) cv.style.touchAction = 'none';
    if (opts.drag) cv.addEventListener('pointermove', (ev) => { if (ev.buttons || ev.pointerType === 'touch') handler(ev); });
  }
  // initial draw once connected (so getBoundingClientRect works)
  requestAnimationFrame(refresh);
  return el;
}

// ------------------------------------------------------------------ controls
/**
 * Slider control. def: {name, label, min, max, step, value, fmt(v)}
 */
export function slider(def, onChange) {
  const fmt = def.fmt || ((v) => (+v).toFixed(def.digits ?? (def.step >= 1 ? 0 : 2)));
  const val = h('b', fmt(def.value));
  const input = h('input', { type: 'range', min: def.min, max: def.max, step: def.step ?? 0.01, value: def.value });
  input.addEventListener('input', () => { val.textContent = fmt(+input.value); onChange(+input.value); });
  // Big touch zone: the whole row is grabbable, and you don't need to hit the thumb.
  // The native input keeps keyboard/accessibility support but ignores pointers itself.
  const zone = h('div.range-zone', input);
  const THUMB = 32; // keep in sync with the thumb size in app.css
  const setFromX = (x) => {
    const r = input.getBoundingClientRect();
    const min = +input.min, max = +input.max, step = +input.step || 0;
    let f = (x - r.left - THUMB / 2) / Math.max(1, r.width - THUMB);
    f = Math.min(1, Math.max(0, f));
    let v = min + f * (max - min);
    if (step > 0) v = Math.round((v - min) / step) * step + min;
    v = Math.min(max, Math.max(min, +v.toFixed(10)));
    if (v !== +input.value) { input.value = v; input.dispatchEvent(new Event('input', { bubbles: true })); }
  };
  let drag = null;
  zone.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, live: e.pointerType !== 'touch' };
    zone.setPointerCapture?.(e.pointerId);
    if (drag.live) { e.preventDefault(); input.focus({ preventScroll: true }); zone.classList.add('active'); setFromX(e.clientX); }
  });
  zone.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.live) {
      // touch: start dragging once the finger moves sideways (vertical = page scroll)
      const dx = Math.abs(e.clientX - drag.x), dy = Math.abs(e.clientY - drag.y);
      if (dx < 4 && dy < 4) return;
      if (dy > dx) { drag = null; return; }
      drag.live = true; zone.classList.add('active');
    }
    setFromX(e.clientX);
  });
  const end = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (e.type === 'pointerup') setFromX(e.clientX); // a simple tap jumps there
    drag = null; zone.classList.remove('active');
  };
  zone.addEventListener('pointerup', end);
  zone.addEventListener('pointercancel', () => { drag = null; zone.classList.remove('active'); });
  const el = h('div.ctrl', h('div.lab', h('span', def.label || def.name), val), zone);
  el.input = input;
  el.set = (v) => { input.value = v; val.textContent = fmt(+v); };
  return el;
}

export function seg(options, value, onChange) {
  const el = h('div.seg');
  const btns = options.map((o) => {
    const b = h('button', { onclick: () => { btns.forEach((x) => x.classList.remove('on')); b.classList.add('on'); onChange(o.value); } }, o.label);
    if (o.value === value) b.classList.add('on');
    return b;
  });
  btns.forEach((b) => el.appendChild(b));
  return el;
}

// ------------------------------------------------------------------ meters
export function meters(m) {
  const one = (cls, label, v) => h('div.meter.' + cls,
    h('div.lab', h('span', label), h('span', Math.round(v * 100) + '%')),
    h('div.bar', h('i', { style: { width: Math.round(v * 100) + '%' } })));
  return h('div.meters', one('cov', 'Covered', m.coverage), one('und', 'Understanding', m.understanding), one('ret', 'Retention', m.retention));
}
export function ring(v, icon, color = 'var(--accent)') {
  const r = 20, c = 2 * Math.PI * r;
  const el = h('div.ring');
  el.innerHTML = `<svg width="46" height="46"><circle cx="23" cy="23" r="${r}" fill="none" stroke="#272a37" stroke-width="4"/>
  <circle cx="23" cy="23" r="${r}" fill="none" stroke="${color}" stroke-width="4" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - v)}"/></svg><div class="ico">${icon}</div>`;
  return el;
}

export function toast(msg, ms = 1800) {
  const t = h('div.toast', msg);
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}

export function topbar(title, backHref, extra) {
  return h('div.topbar',
    backHref ? h('button.back', { onclick: () => (backHref === 'back' ? history.back() : (location.hash = backHref)) }, '‹') : null,
    h('div.title', title), extra || null);
}

/** Colour swatch from [r,g,b] 0..1 */
export function swatch(c, label) {
  const t = (x) => Math.round(Math.min(Math.max(x, 0), 1) * 255);
  const el = h('div.swatch', { style: { background: `rgb(${t(c[0])},${t(c[1])},${t(c[2])})` } });
  if (label) return h('div', el, h('div.small.dim.center', label));
  return el;
}

/** Convert rich content (string html | Node | fn(el)) into a node */
export function rich(content) {
  if (content == null) return null;
  if (content instanceof Node) return content;
  if (typeof content === 'function') { const d = h('div'); content(d); return d; }
  return h('div', { html: String(content) });
}
