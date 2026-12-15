// Audits every GLSL snippet shown in lessons and cheat sheets:
//   • every line has a comment (on the same line, or a comment-only line just above it)
//   • every uniform / varying / attribute used is declared in the snippet
//   • every app-provided variable (uv, col, N, P, pos, normal, alpha) is declared in the snippet
//   • every non-built-in function called is declared (definition or prototype) in the snippet
//   • PI / TAU are defined in the snippet when used
// Usage: node tools/audit-snippets.mjs [topicId] [--show]   (--show prints failing snippets)
import { createRequire } from 'node:module';
import { serve } from './serve.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('playwright')); }

const args = process.argv.slice(2);
const topicFilter = args.find((a) => !a.startsWith('--'));
const show = args.includes('--show');

const server = await serve(0);
const port = server.address().port;
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(`http://127.0.0.1:${port}/icons/icon.svg`);

const snippets = await page.evaluate(async (topicFilter) => {
  const { TOPIC_FILES } = await import('/js/content/index.js');
  const out = [];
  const pres = (html, where) => {
    if (!html) return;
    const d = new DOMParser().parseFromString(html, 'text/html');
    d.querySelectorAll('pre.code').forEach((p, i) => out.push({ where: `${where} <pre>#${i}`, code: p.textContent, lang: p.getAttribute('data-lang') }));
  };
  for (const file of TOPIC_FILES) {
    const t = (await import(`/js/content/${file}.js`)).default;
    if (topicFilter && t.id !== topicFilter && file !== topicFilter) continue;
    pres(t.cheatsheet, `${t.id} cheatsheet`);
    for (const c of t.concepts) {
      (c.lesson || []).forEach((s, i) => {
        const where = `${c.id} slide ${i + 1} "${s.title || ''}"`;
        const vals = {};
        for (const ct of s.controls || []) vals[ct.name] = ct.value;
        pres(typeof s.body === 'function' ? s.body(vals) : s.body, where + ' body');
        pres(typeof s.after === 'function' ? s.after(vals) : s.after, where + ' after');
        if (s.code) {
          let code;
          try { code = typeof s.code === 'function' ? s.code(vals) : s.code; } catch (e) { code = '// ERROR ' + e; }
          out.push({ where: where + ' code', code, lang: s.codeLang || null });
        }
      });
    }
  }
  return out;
}, topicFilter);

await browser.close();
server.close();

// ---------------------------------------------------------------- checks
const BUILTIN = new Set(('radians degrees sin cos tan asin acos atan pow exp log exp2 log2 sqrt inversesqrt abs sign floor ceil fract mod min max clamp mix step smoothstep length distance dot cross normalize faceforward reflect refract matrixCompMult lessThan lessThanEqual greaterThan greaterThanEqual equal notEqual any all not texture2D texture2DProj texture2DLod textureCube textureCubeLod dFdx dFdy fwidth ' +
  'float int bool vec2 vec3 vec4 ivec2 ivec3 ivec4 bvec2 bvec3 bvec4 mat2 mat3 mat4 if for while return switch').split(' '));
const PROVIDED = ['uv', 'col', 'alpha', 'N', 'P', 'pos', 'normal'];
const TYPES = '(?:float|int|bool|vec[234]|ivec[234]|mat[234]|sampler2D|void|half[234]?|float[234](?:x[234])?)';

function check(sn) {
  const issues = [];
  const lines = sn.code.replace(/^\n+|\s+$/g, '').split('\n');
  const isComment = (l) => /^\s*\/\//.test(l);
  const exempt = (l) => /^[\s{}();,]*$/.test(l) || /^\s*}\s*else\s*{\s*$/.test(l) || /^\s*#\s*(?:version|extension)/.test(l);
  let prev = '';
  lines.forEach((l, i) => {
    if (!l.trim()) { prev = ''; return; }
    if (!isComment(l) && !exempt(l) && !l.includes('//') && !isComment(prev)) issues.push(`line ${i + 1} has no comment: ${l.trim()}`);
    prev = l;
  });
  if (sn.lang) return issues; // HLSL etc.: only the comment rule
  const code = lines.map((l) => l.replace(/\/\/.*$/, '')).join('\n');
  const declared = (name) => new RegExp(`(?:^|[\\s(,])(?:(?:uniform|varying|attribute|const|in|out|inout|highp|mediump|lowp)\\s+)*${TYPES}\\s+(?:[A-Za-z_]\\w*\\s*(?:=[^,;]*)?,\\s*)*${name}\\b`, 'm').test(code)
    || new RegExp(`#define\\s+${name}\\b`).test(code);
  const used = new Set(code.match(/\b[A-Za-z_]\w*\b/g) || []);
  for (const w of used) {
    if (/^[uva][A-Z]\w*$/.test(w) && !declared(w)) issues.push(`"${w}" is used but not declared (uniform/varying/attribute)`);
  }
  for (const w of PROVIDED) if (used.has(w) && !declared(w) && new RegExp(`(^|[^.\\w])${w}\\b`).test(code)) issues.push(`"${w}" is used but not declared`);
  for (const w of ['PI', 'TAU']) if (used.has(w) && !declared(w)) issues.push(`"${w}" is used but not defined`);
  const calls = new Set([...code.matchAll(/(?<![.\w])([A-Za-z_]\w*)\s*\(/g)].map((m) => m[1]));
  for (const fn of calls) {
    if (BUILTIN.has(fn) || fn === 'main') continue;
    if (!new RegExp(`(?:^|\\n)\\s*(?:highp\\s+|mediump\\s+|lowp\\s+)?${TYPES}\\s+${fn}\\s*\\(`).test(code)) issues.push(`function "${fn}" is called but not declared`);
  }
  return issues;
}

let bad = 0;
for (const sn of snippets) {
  const issues = check(sn);
  if (!issues.length) continue;
  bad++;
  console.log(`✗ ${sn.where}\n    ${issues.slice(0, 6).join('\n    ')}${issues.length > 6 ? `\n    … +${issues.length - 6} more` : ''}`);
  if (show) console.log(sn.code.replace(/^/gm, '      | '));
}
console.log(`\n${snippets.length} snippets checked, ${bad} with problems.`);
process.exit(bad ? 1 : 0);
