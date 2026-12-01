// Learning-order audit: flags game questions that use a term before the lesson that teaches it.
// A term counts as "taught" in the first concept (in learning-path order) whose lesson has it in a
// slide title / the concept title, or mentions it at least MIN_MENTIONS times. Passing mentions
// in earlier lessons don't count. Generators are sampled at every level.
// Usage: node tools/audit-order.mjs [--json] [--samples=12]
import { createRequire } from 'node:module';
import { serve } from './serve.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const args = process.argv.slice(2);
const asJson = args.includes('--json');
const samples = +((args.find((a) => a.startsWith('--samples=')) || '--samples=12').slice(10));

// [label, regex source]. Identifiers use word boundaries; concept words use stems.
const TERMS = [
  ...['step', 'smoothstep', 'mix', 'clamp', 'fract', 'floor', 'ceil', 'mod', 'sin', 'cos', 'atan', 'pow', 'exp', 'sqrt', 'abs', 'sign', 'min', 'max', 'length', 'distance', 'dot', 'cross', 'normalize', 'reflect', 'refract', 'texture2D', 'dFdx', 'fwidth', 'discard', 'gl_FragCoord', 'gl_FrontFacing',
    'saturate', 'remap', 'hash', 'vnoise', 'gnoise', 'fbm', 'voronoi', 'rot', 'sdCircle', 'sdBox', 'sdSegment', 'hsv2rgb', 'luma', 'checker',
    'uTime', 'uMouse', 'uRes', 'mat2', 'mat3', 'mat4', 'highp', 'mediump', 'lowp'].map((w) => [w, `\\b${w}\\s*\\(|\\b${w}\\b(?=\\s*[;,)\\]=*+\\-/.]|$)`]),
  ['uniform', '\\buniforms?\\b'], ['varying', '\\bvaryings?\\b'], ['attribute', '\\battributes?\\b'], ['swizzle', '\\bswizzl'],
  ['vertex shader', '\\bvertex (shader|stage)'], ['rasterizer', '\\brasteri[sz]'], ['interpolation (varyings)', '\\binterpolat'],
  ['normal map', '\\bnormal[- ]?maps?\\b'], ['Lambert', '\\blambert'], ['Phong / Blinn', '\\b(phong|blinn)'], ['specular', '\\bspecular'], ['Fresnel', '\\bfresnel'],
  ['sRGB', '\\bsrgb\\b'], ['gamma', '\\bgamma\\b'], ['premultiplied alpha', '\\bpremultipl'], ['additive blend', '\\badditive\\b'],
  ['mipmap', '\\bmip ?maps?\\b|\\bmips?\\b'], ['bilinear', '\\bbilinear'], ['SDF / signed distance', '\\bsdfs?\\b|\\bsigned distance'],
  ['noise', '\\bnoise\\b'], ['octave', '\\boctaves?\\b'], ['Perlin / gradient noise', '\\bperlin\\b|\\bgradient noise'], ['Worley / cellular', '\\bworley\\b|\\bcellular\\b'],
  ['lerp', '\\blerp\\b'], ['inverse lerp', '\\binverse lerp'], ['easing', '\\beas(e|ing)[- ](in|out)'],
  ['overdraw', '\\boverdraw'], ['divergence', '\\bdivergen'], ['early-z / depth test', '\\bearly[- ]z\\b|\\bdepth test'], ['z-buffer / depth buffer', '\\bz-?buffer|\\bdepth buffer'],
  ['culling', '\\bcull(ing|ed)?\\b'], ['draw call', '\\bdraw calls?\\b'], ['matrix', '\\bmatri(x|ces)\\b'], ['projection', '\\bprojection\\b'],
  ['tangent space / TBN', '\\btangent[- ]space|\\btbn\\b|\\bbitangent'], ['bloom', '\\bbloom\\b'], ['tonemapping', '\\btone ?map'], ['vignette', '\\bvignett'],
  ['blur / kernel', '\\bblur\\b|\\bkernel\\b'], ['LOD', '\\blods?\\b'], ['flow map', '\\bflow ?maps?\\b'], ['triplanar', '\\btriplanar'], ['dissolve', '\\bdissolve'], ['parallax', '\\bparallax'],
  ['HSV / hue', '\\bhsv\\b|\\bhue\\b'], ['luminance', '\\bluminance\\b'], ['dithering', '\\bdither'], ['posterize', '\\bposteri[sz]'], ['aspect ratio', '\\baspect'],
  ['polar coordinates', '\\bpolar\\b'], ['dot product', '\\bdot product'], ['cross product', '\\bcross product'], ['normalized vector / unit vector', '\\bunit (length|vector)'],
  ['G-buffer / deferred', '\\bg-?buffer\\b|\\bdeferred\\b'], ['PSO', '\\bpsos?\\b'], ['half-Lambert', '\\bhalf[- ]lambert'], ['rim light', '\\brim\\b'], ['toon / cel', '\\btoon\\b|\\bcel[- ]shad'],
  ['precision', '\\bprecision\\b'], ['branching', '\\bbranch(es|ing)?\\b'], ['vertex displacement', '\\bdisplac'], ['fps / frame budget', '\\bfps\\b|\\bframe budget'],
];
const MIN_MENTIONS = 3;

const server = await serve(0);
const base = `http://127.0.0.1:${server.address().port}/index.html`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
await page.goto(base);
const res = await page.evaluate(async ({ TERMS, MIN_MENTIONS, samples }) => {
  const cur = await import('/js/core/curriculum.js');
  if (!cur.concepts.length) await cur.loadCurriculum();
  const { makeRng } = await import('/js/core/rng.js');
  const strip = (s) => String(s).replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/g, ' ');
  // collect user-visible text from an item / slide (skips functions except code(values) on slides)
  const collect = (o, out, depth = 0) => {
    if (o == null || depth > 6) return;
    if (typeof o === 'string' || typeof o === 'number') { out.push(strip(o)); return; }
    if (Array.isArray(o)) { o.forEach((x) => collect(x, out, depth + 1)); return; }
    if (typeof o !== 'object') return;
    for (const k of ['prompt', 'sub', 'code', 'text', 'q', 'options', 'explain', 'help', 'hint', 'items', 'buckets', 'template', 'slots', 'why', 'label', 'labels', 'title', 'body', 'after', 'quiz', 'shaders']) {
      if (k in o && typeof o[k] !== 'function') collect(o[k], out, depth + 1);
    }
  };
  const res = TERMS.map(([label, src]) => ({ label, re: new RegExp(src, 'i') }));
  const taughtAt = {};      // label -> concept index
  const mentions = {};      // label -> [concept index of first passing mention]
  const lessonText = cur.concepts.map((c) => {
    const out = [];
    c.lesson.forEach((sl) => {
      collect(sl, out);
      if (typeof sl.code === 'function' && sl.controls) {
        try { out.push(sl.code(Object.fromEntries(sl.controls.map((k) => [k.name, k.value])))); } catch (e) { /* ignore */ }
      }
    });
    return out.join('\n');
  });
  const titles = cur.concepts.map((c) => [c.title, c.blurb, ...c.lesson.map((s) => s.title)].map(strip).join('\n'));
  cur.concepts.forEach((c, i) => {
    for (const { label, re } of res) {
      if (taughtAt[label] != null) continue;
      const g = new RegExp(re.source, 'gi');
      const cnt = (lessonText[i].match(g) || []).length;
      if (re.test(titles[i]) || cnt >= MIN_MENTIONS) taughtAt[label] = i;
      else if (cnt && mentions[label] == null) mentions[label] = i;
    }
  });
  const flags = [];
  cur.concepts.forEach((c, i) => {
    for (const g of c.games) {
      const texts = [];
      if (Array.isArray(g.questions)) g.questions.forEach((q) => { const o = []; collect(q, o); texts.push(o.join(' | ')); });
      if (typeof g.gen === 'function') {
        for (let L = 1; L <= 3; L++) for (let s = 0; s < samples; s++) {
          try { const o = []; collect(g.gen(makeRng(1000 * L + s), L), o); texts.push(o.join(' | ')); } catch (e) { /* validator covers errors */ }
        }
      }
      [g.title, g.blurb, g.howto, g.hint].forEach((x) => { if (typeof x === 'string') texts.push(strip(x)); });
      for (const { label, re } of res) {
        const t = taughtAt[label];
        if (t == null || t <= i) continue;
        const hits = [...new Set(texts.filter((x) => re.test(x)))];
        if (hits.length) flags.push({ concept: c.id, game: g.id, term: label, taughtIn: cur.concepts[t].id, mentionedIn: mentions[label] != null && mentions[label] <= i ? cur.concepts[mentions[label]].id : null, count: hits.length, sample: hits.slice(0, 3).map((x) => x.replace(/\s+/g, ' ').slice(0, 220)) });
      }
    }
  });
  return { flags, taught: Object.fromEntries(Object.entries(taughtAt).map(([k, v]) => [k, cur.concepts[v].id])), concepts: cur.concepts.map((c) => c.id) };
}, { TERMS, MIN_MENTIONS, samples });
await browser.close(); server.close();

if (asJson) { console.log(JSON.stringify(res, null, 1)); process.exit(0); }
const byConcept = new Map();
for (const f of res.flags) { if (!byConcept.has(f.concept)) byConcept.set(f.concept, []); byConcept.get(f.concept).push(f); }
for (const [c, fs] of byConcept) {
  console.log(`\n■ ${c}`);
  for (const f of fs) console.log(`  [${f.game}] "${f.term}" taught in ${f.taughtIn}${f.mentionedIn ? ` (mentioned in ${f.mentionedIn})` : ''} — ${f.count} question(s)\n     e.g. ${f.sample[0]}`);
}
console.log(`\n${res.flags.length} flags in ${byConcept.size} concepts.`);
process.exit(res.flags.length ? 1 : 0);
