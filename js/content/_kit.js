// Helpers for content authors. Import what you need in a topic file:
//   import { G, f, v, tf, q, distinct, BW, GRAY3 } from './_kit.js';
import * as G from '../core/glsl.js';
export { G };
export const { f, v, n, nv, css } = G;
export { h, codeBlock, shaderView, swatch } from '../core/ui.js';
export { graph, canvas2d, plot, vectorPlane, arrow } from '../core/draw2d.js';

/** True/False question for the mcq engine */
export const tf = (statement, isTrue, explain, level = 1) => ({
  prompt: statement, options: ['True', 'False'], answer: isTrue ? 0 : 1, noShuffle: true, explain, level, grid: true,
});

/** Multiple-choice question where the FIRST option is the correct one (engine shuffles). */
export const q = (prompt, options, explain, extra = {}) => ({ prompt, options, answer: 0, explain, ...extra });

/**
 * Build a list of n distinct options: the correct one first, then distractors
 * produced by makeWrong(rng, i) until n unique ones exist (compared by key()).
 */
export function distinct(rng, correct, makeWrong, n = 4, key = (x) => JSON.stringify(x)) {
  const out = [correct];
  const seen = new Set([key(correct)]);
  for (let tries = 0; out.length < n && tries < 200; tries++) {
    const w = makeWrong(rng, tries);
    const k = key(w);
    if (w == null || seen.has(k)) continue;
    seen.add(k); out.push(w);
  }
  return out;
}

/** Palettes for the paint engine */
export const BW = [{ color: [0, 0, 0], label: '0' }, { color: [1, 1, 1], label: '1' }];
export const GRAY3 = [{ color: [0, 0, 0], label: '0' }, { color: [0.5, 0.5, 0.5], label: '.5' }, { color: [1, 1, 1], label: '1' }];
export const RGBK = [
  { color: [0, 0, 0], label: 'K' }, { color: [1, 0, 0], label: 'R' }, { color: [0, 1, 0], label: 'G' },
  { color: [0, 0, 1], label: 'B' }, { color: [1, 1, 0], label: 'Y' }, { color: [1, 1, 1], label: 'W' },
];

/** Named colours (0..1) */
export const C = {
  black: [0, 0, 0], white: [1, 1, 1], red: [1, 0, 0], green: [0, 1, 0], blue: [0, 0, 1],
  yellow: [1, 1, 0], cyan: [0, 1, 1], magenta: [1, 0, 1], gray: [0.5, 0.5, 0.5], orange: [1, 0.5, 0],
};

/** Shuffle helper that returns a new array */
export const shuffled = (rng, arr) => rng.shuffle(arr.slice());

// ================================================================ snippet context
// Every GLSL snippet shown to the learner must stand on its own: it declares every
// uniform / varying it reads, the app variables (uv, col) and every helper function
// it calls, and every line has a comment (see "Code snippets" in README.md).
// These pieces keep that boilerplate identical across topics. Use them inside a
// template string:  code: (v) => `${FRAG_TOP}\n${uniform('float', 'uK', 'slider value')}\n\n${MAIN_START}\n…\n${MAIN_END}`

/** Fragment-shader inputs the app provides: declare vUv at the top of the snippet. */
export const FRAG_TOP = `// ── at the top of the fragment shader ──
// this pixel's position, sent by the vertex shader:
// (0, 0) = bottom-left, (1, 1) = top-right
varying vec2 vUv;`;

/** Start of main(): the app's two working variables. */
export const MAIN_START = `// ── inside main() ──
// short name for this pixel's position
vec2 uv = vUv;
// the colour this pixel will show; starts black
vec3 col = vec3(0.0);`;

/** End of main(): hand the colour to the screen. */
export const MAIN_END = `// send the colour to the screen (alpha 1 = opaque)
gl_FragColor = vec4(col, 1.0);`;

/** A commented uniform declaration: uniform('float', 'uK', 'how strong the effect is (a slider)') */
export const uniform = (type, name, what) => `// ${what}\nuniform ${type} ${name};`;
/** A commented varying declaration. */
export const varying = (type, name, what) => `// ${what}\nvarying ${type} ${name};`;

/** The app's prelude helpers, written out with a comment on every line.
 *  Use decl('fbm') to get a helper AND the helpers it depends on, in a valid order. */
export const DECL = {
  PI: `// π, half a turn in radians
#define PI 3.14159265359`,
  TAU: `// τ = 2π, one full turn in radians
#define TAU 6.28318530718`,
  saturate: `// clamp a value into 0..1 (HLSL's saturate)
float saturate(float x) {
  // anything below 0 becomes 0, above 1 becomes 1
  return clamp(x, 0.0, 1.0);
}
// the same for 2 numbers at once (each clamped on its own)
vec2 saturate(vec2 x) {
  // clamp both components into 0..1
  return clamp(x, 0.0, 1.0);
}
// the same for 3 numbers at once, e.g. a colour
vec3 saturate(vec3 x) {
  // clamp r, g and b into 0..1
  return clamp(x, 0.0, 1.0);
}`,
  remap: `// map x from the range a..b onto the range c..d
float remap(float x, float a, float b, float c, float d) {
  // (x − a)/(b − a) = how far x is through a..b (0..1),
  // then stretch that fraction across c..d
  return c + (x - a) * (d - c) / (b - a);
}`,
  hash: `// a "random" number 0..1 for a 2D point (same point → same number)
float hash(vec2 p) {
  // mix x and y into one number, blow it up with sin × a big number,
  // and keep only the digits after the dot: looks random
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}`,
  hash2: `// two "random" numbers 0..1 for a 2D point
vec2 hash2(vec2 p) {
  // same trick as hash(), done twice with different constants
  return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453);
}`,
  vnoise: `// value noise: smooth random hills, values 0..1
float vnoise(vec2 p) {
  // i = which grid cell we're in (its corner)
  vec2 i = floor(p);
  // f = where we are inside that cell (0..1)
  vec2 f = fract(p);
  // smooth the blend (no creases at cell edges)
  vec2 u = f * f * (3.0 - 2.0 * f);
  // random height at the bottom-left corner
  float a = hash(i);
  // … bottom-right corner
  float b = hash(i + vec2(1.0, 0.0));
  // … top-left corner
  float c = hash(i + vec2(0.0, 1.0));
  // … top-right corner
  float d = hash(i + vec2(1.0, 1.0));
  // blend bottom corners, top corners, then the two rows
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}`,
  grad2: `// a random unit-length direction for a grid corner
vec2 grad2(vec2 p) {
  // a random angle (0..TAU) for this corner
  float a = hash(p) * TAU;
  // turn the angle into a direction
  return vec2(cos(a), sin(a));
}`,
  gnoise: `// gradient (Perlin-style) noise: smooth hills, values ≈ 0..1
float gnoise(vec2 p) {
  // i = which grid cell we're in (its corner)
  vec2 i = floor(p);
  // f = where we are inside that cell (0..1)
  vec2 f = fract(p);
  // smooth the blend (no creases at cell edges)
  vec2 u = f * f * (3.0 - 2.0 * f);
  // bottom-left corner's slope, measured at our spot (dot = height)
  float a = dot(grad2(i), f);
  // … bottom-right corner's slope
  float b = dot(grad2(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
  // … top-left corner's slope
  float c = dot(grad2(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
  // … top-right corner's slope
  float d = dot(grad2(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
  // blend the 4 corners, then move from −0.7..0.7 to about 0..1
  return 0.5 + 0.7 * mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}`,
  fbm: `// fractal noise: 5 layers (octaves) of value noise added up
float fbm(vec2 p) {
  // running total of all layers
  float v = 0.0;
  // strength of the current layer (first one: half)
  float a = 0.5;
  // 5 layers, each finer and fainter than the last
  for (int i = 0; i < 5; i++) {
    // add this layer
    v += a * vnoise(p);
    // next layer: twice the detail…
    p *= 2.0;
    // …at half the strength
    a *= 0.5;
  }
  // total of all layers, about 0..1
  return v;
}`,
  voronoi: `// cell noise: distance to the nearest random "seed" point
float voronoi(vec2 p) {
  // i = which grid cell we're in (its corner)
  vec2 i = floor(p);
  // f = where we are inside that cell (0..1)
  vec2 f = fract(p);
  // closest distance found so far (start far away)
  float md = 8.0;
  // look at this cell and its 8 neighbours
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    // offset to the neighbour cell
    vec2 g = vec2(float(x), float(y));
    // that cell's seed: a random spot inside it
    vec2 o = hash2(i + g);
    // keep the smallest distance to a seed
    md = min(md, length(g + o - f));
  }
  // 0 on a seed, growing towards cell borders
  return md;
}`,
  rot: `// a 2D rotation matrix: rot(a) * p turns p by angle a (radians)
mat2 rot(float a) {
  // cosine and sine of the angle
  float c = cos(a), s = sin(a);
  // the rotation, written column by column
  return mat2(c, s, -s, c);
}`,
  sdCircle: `// signed distance to a circle of radius r centred on (0, 0):
// negative inside, 0 on the edge, positive outside
float sdCircle(vec2 p, float r) {
  // distance to the centre, minus the radius
  return length(p) - r;
}`,
  sdBox: `// signed distance to a box centred on (0, 0), b = half its size:
// negative inside, 0 on the edge, positive outside
float sdBox(vec2 p, vec2 b) {
  // fold into one corner; how far past the edges are we?
  vec2 d = abs(p) - b;
  // outside part (to the corner/edge) + inside part (negative)
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}`,
  sdSegment: `// distance from p to the line segment a→b
float sdSegment(vec2 p, vec2 a, vec2 b) {
  // p and b, both measured from a
  vec2 pa = p - a, ba = b - a;
  // how far along the segment p's closest point is (0..1)
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  // distance from p to that closest point
  return length(pa - ba * h);
}`,
  sphereNormal: `// fake sphere filling the square: xyz = its normal, w = 1 inside / 0 outside
vec4 sphereNormal(vec2 uv) {
  // uv 0..1 → p −1..1, centred
  vec2 p = uv * 2.0 - 1.0;
  // squared distance from the centre
  float r2 = dot(p, p);
  // 1 inside the circle, 0 outside
  float m = step(r2, 1.0);
  // z bulges towards us: x² + y² + z² = 1
  return vec4(normalize(vec3(p, sqrt(max(0.0, 1.0 - r2)))), m);
}`,
  hsv2rgb: `// hue / saturation / value (all 0..1) → RGB colour
vec3 hsv2rgb(vec3 c) {
  // one triangle wave per channel, shifted by a third of the hue circle
  vec3 p = abs(fract(c.xxx + vec3(1.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0);
  // fade from white by saturation, scale by value (brightness)
  return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);
}`,
  luma: `// perceived brightness of a colour (green counts most, blue least)
float luma(vec3 c) {
  // weighted sum of r, g, b (Rec. 709 weights)
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}`,
  checker: `// checkerboard: n × n squares, returns 0 or 1
float checker(vec2 uv, float n) {
  // which square we're in (column, row)
  vec2 c = floor(uv * n);
  // column + row even → 0, odd → 1
  return mod(c.x + c.y, 2.0);
}`,
};
const DECL_DEPS = { hash2: [], vnoise: ['hash'], grad2: ['TAU', 'hash'], gnoise: ['grad2'], fbm: ['vnoise'], voronoi: ['hash2'] };
/** Commented definitions of the named prelude helpers plus everything they depend on,
 *  each once, dependencies first. decl('fbm', 'sdCircle') */
export function decl(...names) {
  const seen = new Set(), out = [];
  const add = (n) => { if (seen.has(n)) return; seen.add(n); (DECL_DEPS[n] || []).forEach(add); if (!DECL[n]) throw new Error('decl: unknown ' + n); out.push(DECL[n]); };
  names.forEach(add);
  return out.join('\n\n');
}
