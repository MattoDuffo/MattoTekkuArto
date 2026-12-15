// Topic — Tangent space: what it really is, how the TBN frame is built, converting
// between spaces, tangent vs object-space maps, and debugging tangent-space bugs.
import { tf, q, f, v, n, nv, G, h, canvas2d, vectorPlane, arrow, FRAG_TOP, MAIN_START, MAIN_END, uniform, decl } from './_kit.js';

// ================================================================ helpers
const rad = (d) => (d * Math.PI) / 180;
const r3 = (x) => +(+x).toFixed(3);
const vadd = (a, b) => a.map((x, i) => x + b[i]);
const vmul = (a, s) => a.map((x) => x * s);
const vdot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const clean = (a) => a.map((x) => r3(Math.abs(x) < 1e-9 ? 0 : x));
/** Light direction from a screen angle (0 = from the right, 90 = from the top) plus a "toward you" z. */
const ldir = (deg, z = 0.6) => G.normalize([Math.cos(rad(deg)), Math.sin(rad(deg)), z]).map(r3);
const DIR8 = ['→ right', '↗ up-right', '↑ up', '↖ up-left', '← left', '↙ down-left', '↓ down', '↘ down-right'];
const dirIdx = (deg) => Math.round((((deg % 360) + 360) % 360) / 45) % 8;

/**
 * Per-pixel TBN frame built from screen-space derivatives of position and uv
 * ("cotangent frame"). It is exactly the definition: T = the surface direction in
 * which u grows, B = the direction in which v grows, N = out of the surface.
 */
const COT = `mat3 cotFrame(vec3 Nn, vec3 p, vec2 st){
  vec3 dp1 = dFdx(p); vec3 dp2 = dFdy(p);
  vec2 du1 = dFdx(st); vec2 du2 = dFdy(st);
  vec3 dp2perp = cross(dp2, Nn); vec3 dp1perp = cross(Nn, dp1);
  vec3 T = dp2perp * du1.x + dp1perp * du2.x;
  vec3 B = dp2perp * du1.y + dp1perp * du2.y;
  float im = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-12));
  return mat3(T * im, B * im, Nn);
}`;

/** A 3D mesh spec. Camera looks from the front and slightly above. */
const mesh3d = (frag, mesh = 'torus', extra = {}) => {
  const { camera, defs = '', ...rest } = extra;
  return { mesh, defs: COT + '\n' + defs, frag: `vec3 V = normalize(uCamPos - P);\n${frag}`, ...rest, camera: { yaw: 0.3, pitch: 0.5, dist: mesh === 'torus' ? 2.9 : 3.2, spin: 0, ...(camera || {}) } };
};
const ALB = 'vec3(0.85, 0.75, 0.6)';

// ---------------------------------------------------------------- display-only snippet context
// (never fed to a shader: these build the complete, commented snippets shown in lessons)
const TBN_TOP = `// ── at the top of the fragment shader ──
// the surface normal, sent by the vertex shader
varying vec3 vNormal;
// this pixel's position in the world, sent by the vertex shader
varying vec3 vWorld;
// texture coordinates, sent by the vertex shader
varying vec2 vUv;
// the mesh's stored tangent: xyz = direction u grows,
// w = +1 or −1 (−1 where the UVs are mirrored)
varying vec4 vTangent;`;
const TBN_START = `// ── inside main() ──
// N: unit normal, straight out of the surface
vec3 N = normalize(vNormal);
// short name for this pixel's world position
vec3 P = vWorld;
// short name for the texture coordinates
vec2 uv = vUv;
// T: unit tangent, flat on the surface, the way u grows
vec3 T = normalize(vTangent.xyz);
// B: bitangent, the way v grows (w fixes mirrored UVs)
vec3 B = cross(N, T) * vTangent.w;
// the colour this pixel will show; starts black
vec3 col = vec3(0.0);`;
const CTX = {
  L: [uniform('vec3', 'uLightDir', 'direction TOWARD the light (set by the app)'),
    '// unit arrow from this point TOWARD the light\nvec3 L = normalize(uLightDir);'],
  V: [uniform('vec3', 'uCamPos', 'camera position in the world (set by the app)'),
    '// unit arrow from this point TOWARD the camera\nvec3 V = normalize(uCamPos - P);'],
  nm: [uniform('sampler2D', 'uNormalMap', 'the normal map texture (a material setting)'), ''],
  albedo: ['', "// the surface's own colour (albedo): sandy beige\nvec3 albedo = vec3(0.85, 0.75, 0.6);"],
};
/**
 * Display-only: wrap `body` in a complete, commented mesh fragment shader with the TBN frame.
 * need: space-separated subset of 'L V nm albedo'; top: extra globals.
 */
const tbn = (body, need = '', top = '') => {
  const ks = ['L', 'V', 'nm', 'albedo'].filter((k) => need.split(' ').includes(k));
  const g = [TBN_TOP, ...ks.map((k) => CTX[k][0]), top].filter(Boolean);
  const m = [TBN_START, ...ks.map((k) => CTX[k][1])].filter(Boolean);
  return `${g.join('\n')}\n\n${m.join('\n')}\n${body}\n${MAIN_END}`;
};

/** Lit, normal-mapped quad (flat, facing you) with an explicit T and B (GLSL expressions). */
const flatNm = (st, T, B, L, extra = '') => ({
  frag: `vec2 st = ${st};\nvec3 T = ${T};\nvec3 B = ${B};\nvec3 Nf = vec3(0.0, 0.0, 1.0);\n${extra}vec3 nt = texture2D(uNm, st).xyz * 2.0 - 1.0;\nvec3 Nm = normalize(T * nt.x + B * nt.y + Nf * nt.z);\ncol = ${ALB} * (0.1 + max(dot(Nm, uL), 0.0));`,
  uniforms: { uL: L }, textures: { uNm: 'normalmap' },
});

// ---- 2D visuals
/** Vector plane with a rotated frame X', Y' and a world arrow a; shows both sets of numbers. */
function frameVisual(a, th, opts = {}) {
  return (el) => {
    const P = vectorPlane(2, 300);
    P.clear({ unitCircle: false });
    const X = [Math.cos(rad(th)), Math.sin(rad(th))], Y = [-Math.sin(rad(th)), Math.cos(rad(th))];
    const lx = vdot(a, X), ly = vdot(a, Y);
    if (opts.proj) {
      P.ctx.setLineDash([4, 4]);
      P.arrow(vmul(X, lx), 'rgba(255,122,122,0.55)', null, [0, 0], 2);
      P.arrow(vmul(Y, ly), 'rgba(107,223,127,0.55)', null, vmul(X, lx), 2);
      P.ctx.setLineDash([]);
    }
    P.arrow(vmul(X, 1.6), '#ff7a7a', "x′", [0, 0], 2.5);
    P.arrow(vmul(Y, 1.6), '#6bdf7f', "y′", [0, 0], 2.5);
    P.arrow(a, '#ffd479', 'a', [0, 0], 3.5);
    el.append(P.el);
    if (opts.readout !== false) el.append(h('div.small.center.mono', { html: `world: a = (${n(a[0])}, ${n(a[1])})  ·  in the x′y′ frame: (${n(lx)}, ${n(ly)})` }));
  };
}

/** A 1D curved "surface" with uv ticks along it; draws T and N at parameter p (0..1). */
function curveFrame(el, vv) {
  const c = canvas2d(300, 210); const { ctx } = c;
  ctx.fillStyle = '#0e0f15'; ctx.fillRect(0, 0, 300, 210);
  const pt = (t) => [30 + t * 240, 125 - Math.sin(t * Math.PI * 1.3 + 0.2) * 55];
  ctx.strokeStyle = '#9aa0b4'; ctx.lineWidth = 3; ctx.beginPath();
  for (let i = 0; i <= 60; i++) { const [x, y] = pt(i / 60); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
  ctx.stroke();
  ctx.fillStyle = '#c9cde0'; ctx.font = '11px sans-serif';
  for (let i = 0; i <= 5; i++) { const [x, y] = pt(i / 5); ctx.beginPath(); ctx.arc(x, y, 3, 0, 7); ctx.fill(); ctx.fillText('u=' + n(i / 5), x - 12, y + 18); }
  const p = vv.p;
  const [x0, y0] = pt(p), [x1, y1] = pt(Math.min(1, p + 0.002)), [xm, ym] = pt(Math.max(0, p - 0.002));
  let tx = x1 - xm, ty = y1 - ym; const l = Math.hypot(tx, ty); tx /= l; ty /= l;
  arrow(ctx, x0, y0, x0 + tx * 55, y0 + ty * 55, '#ff7a7a', 3.5);
  arrow(ctx, x0, y0, x0 + ty * 55, y0 - tx * 55, '#6bb8ff', 3.5);
  ctx.font = 'bold 13px sans-serif';
  ctx.fillStyle = '#ff7a7a'; ctx.fillText('T', x0 + tx * 60, y0 + ty * 60);
  ctx.fillStyle = '#6bb8ff'; ctx.fillText('N', x0 + ty * 62, y0 - tx * 62);
  el.append(c.el);
}

/** Gram–Schmidt picture: N fixed up, T tilted by `tilt` degrees, show the fixed-up T. */
function gramVisual(el, vv) {
  const P = vectorPlane(1.6, 300);
  P.clear({ unitCircle: true });
  const N = [0, 1], T = [Math.cos(rad(vv.t)), Math.sin(rad(vv.t))];
  const d = vdot(N, T);
  const Tp = G.normalize([T[0] - N[0] * d, T[1] - N[1] * d]);
  P.arrow(N, '#6bb8ff', 'N');
  P.ctx.setLineDash([4, 4]); P.arrow(vmul(N, d), 'rgba(107,184,255,0.6)', null, [T[0] - N[0] * d, 0], 2); P.ctx.setLineDash([]);
  P.arrow(Tp, '#3ddc97', null, [0, 0], 3.5);
  P.arrow(T, '#ff9f43', 'T', [0, 0], 3);
  P.ctx.fillStyle = '#3ddc97'; P.ctx.font = 'bold 13px sans-serif'; P.ctx.fillText('T fixed', P.toPx([0.55, 0])[0], P.toPx([0, d >= 0 ? -0.12 : 0.08])[1]);
  el.append(P.el, h('div.small.center', { html: '<span style="color:#ff9f43">orange = interpolated T</span> · dashed = the part along N · <span style="color:#3ddc97">green = fixed T</span>' }), h('div.small.center.mono', { html: `dot(N, T) = ${n(d, 2)} → T − N·${n(d, 2)} = (${n(T[0], 2)}, 0) → normalize → (${n(Tp[0], 2)}, 0)` }));
}

// ---- frames for the conversion games (B = cross(N, T))
const FRAMES = [
  { name: 'flat ground (facing up)', T: [1, 0, 0], N: [0, 1, 0] },
  { name: 'a wall facing +z (toward you)', T: [1, 0, 0], N: [0, 0, 1] },
  { name: 'a wall facing +x', T: [0, 0, -1], N: [1, 0, 0] },
  { name: 'a wall facing −z', T: [-1, 0, 0], N: [0, 0, -1] },
  { name: 'a ceiling (facing down)', T: [1, 0, 0], N: [0, -1, 0] },
].map((fr) => ({ ...fr, B: clean(vcross(fr.N, fr.T)) }));
const TS_NORMALS = [[0, 0, 1], [0.6, 0, 0.8], [0, 0.6, 0.8], [-0.6, 0, 0.8], [0, -0.6, 0.8], [0.36, 0.48, 0.8], [0.8, 0, 0.6]];
const vs = (a) => `vec3(${a.map((x) => n(x)).join(', ')})`;

// ================================================================ topic
export default {
  id: 'tangent',
  title: 'Tangent space',
  icon: '🧭',
  blurb: 'What "tangent space" really means: the TBN frame, converting spaces, and fixing seams and flips.',
  cheatsheet: `
<p><b>Tangent space</b> = a little frame glued to each point of a surface: <b>T</b> (tangent) = the direction <b>u grows</b>, <b>B</b> (bitangent) = the direction <b>v grows</b>, <b>N</b> = out of the surface.</p>
<pre class="code">${tbn(`// tangent → world (normal maps): unpack 0..1 → −1..1
vec3 n = texture2D(uNormalMap, uv).xyz * 2.0 - 1.0;
// x along T, y along B, z along N  (= mat3(T, B, N) * n)
vec3 Nw = normalize(T * n.x + B * n.y + N * n.z);

// world → tangent (parallax, flow, view vectors):
// how far V goes along T, along B, along N
vec3 Vt = vec3(dot(V, T), dot(V, B), dot(V, N));

// tidy up the interpolated tangent (Gram–Schmidt):
// remove the part along N, then make it length 1 again
vec3 Tfix = normalize(T - N * dot(N, T));`, 'V nm')}</pre>
<p><b>HLSL</b> with <code>float3x3 TBN = float3x3(T, B, N)</code> (rows): <code>mul(n, TBN)</code> = tangent→world, <code>mul(TBN, v)</code> = world→tangent.</p>
<p><b>Bugs:</b> seam on mirrored UVs → handedness w ignored / tangents not matching the baker (use MikkTSpace everywhere). Lit from the wrong side → green channel convention (Unreal = DirectX Y−, Unity = OpenGL Y+). Everything tilted → imported as sRGB.</p>`,
  concepts: [
    // ================================================================== 1. SPACES
    {
      id: 'tangent.spaces',
      title: 'Spaces: same arrow, different numbers',
      blurb: 'A "space" is just a set of axes you measure along.',
      lesson: [
        {
          title: 'An arrow has no numbers — a frame gives it numbers',
          body: `<p>The yellow arrow <b>a</b> never moves. But its numbers depend on <b>which axes you measure it along</b>.</p>
<div class="analogy">🧍 <b>Analogy:</b> "Go 3 steps north" and "go 3 steps forward" can be the same walk. North is a <i>world</i> direction; forward is a direction relative to <i>you</i>. Same arrow, two descriptions.</div>
<p>Rotate the red/green frame. The world numbers stay the same; the numbers <b>in the frame</b> change.</p>`,
          controls: [{ name: 'th', label: 'frame rotation (°)', min: 0, max: 360, step: 5, value: 30 }],
          visual: (el, vv) => frameVisual([1.2, 0.8], vv.th)(el),
          after: '<div class="note">A <b>space</b> is just a set of axes. "Converting to a space" means: describe the same arrow with that space\'s axes.</div>',
        },
        {
          title: 'The spaces you\'ll meet',
          body: `<ul>
<li><b>Object (local) space</b> — axes of the model itself. "Up" = the model's up, even if it's lying on its side.</li>
<li><b>World space</b> — the level's axes. "Up" = the sky.</li>
<li><b>View (camera) space</b> — axes of the camera. "Forward" = where the camera looks.</li>
<li><b>Tangent space</b> — a tiny frame <b>glued to each point of the surface</b>: x and y lie <i>flat on the surface</i> (along the texture's u and v), z sticks <i>straight out</i>.</li>
</ul>
<div class="note">Tangent space is different from the others: it's <b>not one frame for the whole object</b>. Every pixel of the surface has its own, because the surface curves.</div>`,
        },
        {
          title: 'Reading numbers in another frame = dot products',
          body: `<p>How far does <b>a</b> go along x′? Project it: <code>dot(a, x′)</code>. Same for y′. The dashed lines show the two projections.</p>
<pre class="code">// the arrow to convert (the yellow arrow a)
vec2 a = vec2(1.2, 0.8);
// the frame's x′ axis: unit length, here turned 45°
vec2 X = vec2(0.71, 0.71);
// the frame's y′ axis: unit length, at 90° to x′
vec2 Y = vec2(-0.71, 0.71);
// world → frame: how far a goes along each axis
vec2 local = vec2(dot(a, X), dot(a, Y));
// frame → world: walk local.x along X, then local.y along Y
vec2 world = X * local.x + Y * local.y;</pre>`,
          controls: [{ name: 'th', label: 'frame rotation (°)', min: 0, max: 360, step: 5, value: 45 }],
          visual: (el, vv) => frameVisual([1.2, 0.8], vv.th, { proj: true })(el),
          after: '<div class="note">This works because the axes are <b>unit length and at 90°</b> to each other (orthonormal). Remember that — it matters for the TBN frame later.</div>',
          quiz: { q: 'The frame is rotated 90° (x′ points up, y′ points left). Arrow a = (1, 0) points right. What is a in the x′y′ frame?', options: ['(0, −1)', '(1, 0)', '(0, 1)'], answer: 0, explain: 'dot(a, x′) = dot((1,0),(0,1)) = 0. dot(a, y′) = dot((1,0),(−1,0)) = −1. So (0, −1): "go backwards along y′".' },
        },
      ],
      games: [
        {
          id: 'frame-read', title: 'Read it in the frame', engine: 'numeric', rounds: 5,
          blurb: 'Express a world arrow in a rotated frame.',
          hint: 'x′ = dot(a, x′ axis), y′ = dot(a, y′ axis). Ask: how far does the arrow go along red? Along green?',
          gen: (rng, level) => {
            const th = level === 3 ? rng.pick([45, 135, 225, 315]) : rng.pick([90, 180, 270]);
            const st = level === 1 ? 1 : 0.5;
            let a;
            do { a = [rng.step(-1.5, 1.5, st), rng.step(-1.5, 1.5, st)]; } while (Math.hypot(...a) < 0.6);
            const X = [Math.cos(rad(th)), Math.sin(rad(th))], Y = [-Math.sin(rad(th)), Math.cos(rad(th))];
            const ans = [r3(vdot(a, X)), r3(vdot(a, Y))];
            return {
              prompt: `The frame x′y′ is rotated <b>${th}°</b>. Arrow <b>a = (${n(a[0])}, ${n(a[1])})</b> in world space. What is it in the x′y′ frame?`,
              visual: frameVisual(a, th, { readout: false }),
              answer: ans, labels: ['x′', 'y′'], wrap: 'vec2', tolerance: level === 3 ? 0.02 : 0.011,
              explain: `<p>x′ axis = (${n(X[0], 2)}, ${n(X[1], 2)}), y′ axis = (${n(Y[0], 2)}, ${n(Y[1], 2)}).</p><p>dot(a, x′) = <b>${n(ans[0])}</b>, dot(a, y′) = <b>${n(ans[1])}</b>.</p>`,
              help: `<p>Project the yellow arrow onto each axis:</p><p>x′ = a.x·${n(X[0], 2)} + a.y·${n(X[1], 2)} = <b>${n(ans[0])}</b><br>y′ = a.x·${n(Y[0], 2)} + a.y·${n(Y[1], 2)} = <b>${n(ans[1])}</b></p>`,
            };
          },
        },
        {
          id: 'which-space', title: 'Which space?', engine: 'buckets', rounds: 2,
          blurb: 'Sort each direction by the space it is naturally described in.',
          hint: 'Ask: relative to what? The model, the level, the camera — or this exact spot on the surface?',
          questions: [{
            prompt: 'In which space is this direction most naturally described?',
            buckets: ['Object', 'World', 'View', 'Tangent'],
            items: [
              { text: 'The sun\'s direction in the level', bucket: 1, why: 'The sun is the same for every object: world.' },
              { text: 'A pixel of a normal map', bucket: 3, why: 'Normal maps store tilts relative to the surface.' },
              { text: '"Toward the screen" for a UI-facing effect', bucket: 2, why: 'Relative to the camera: view space.' },
              { text: 'The model\'s own "up" (its head direction)', bucket: 0, why: 'Relative to the mesh itself.' },
              { text: 'Gravity', bucket: 1, why: 'Always down in the level.' },
              { text: 'A direction painted into a texture on a river mesh (which way the water runs)', bucket: 3, why: 'It\'s painted in uv, so relative to the surface.' },
              { text: 'A vertex position as exported from Blender', bucket: 0, why: 'Mesh data is stored relative to the model\'s pivot.' },
              { text: 'Depth from the camera', bucket: 2, why: 'View-space z.' },
              { text: 'The way the rows of a brick texture run across a wall', bucket: 3, why: 'Along u on the surface: that\'s the tangent T.' },
            ],
            explain: '<p>World = the level, object = the model, view = the camera, tangent = this spot on the surface (along u, along v, out).</p>',
          }],
        },
        {
          id: 'spaces-quiz', title: 'Space cadet', engine: 'mcq', rounds: 7,
          blurb: 'Concept checks about spaces and frames.',
          questions: [
            tf('Converting a vector to another space changes the arrow itself.', false, 'The arrow stays the same; only its numbers change.'),
            tf('Tangent space is one frame for the whole mesh.', false, 'Each point of the surface has its own tangent frame, because the surface curves.'),
            tf('In tangent space, z points straight out of the surface.', true, 'x = along u, y = along v, z = the surface normal.'),
            tf('Projecting onto unit axes at 90° is done with dot products.', true, 'local = (dot(a, X), dot(a, Y)) for an orthonormal frame.'),
            tf('A model lying on its side has the same object-space "up" as when it\'s standing.', true, 'Object space moves with the model; world space doesn\'t.', 2),
            q('What does "tangent" literally mean?', ['Touching (the frame lies flat on the surface)', 'Angled', 'Texture'], 'From Latin tangere, "to touch". T and B touch the surface; N sticks out.'),
            q('Which two directions span the flat part of tangent space?', ['The directions u and v grow along the surface', 'World x and world z', 'Toward the light and toward the camera'], 'T follows u, B follows v.'),
            q('The frame is rotated 180°. A world arrow (1, 2) becomes…', ['(−1, −2)', '(1, 2)', '(2, 1)'], 'Both axes point backwards, so both numbers flip sign.', { level: 2 }),
            q('Why do the dot-product formulas need the axes to be orthonormal?', ['Otherwise the projections overlap/stretch and the numbers are wrong', 'GLSL requires it', 'It makes the shader faster'], 'Projections only reconstruct the arrow exactly when the axes are unit length and perpendicular.', { level: 3 }),
          ],
        },
      ],
    },

    // ================================================================== 2. THE TBN FRAME
    {
      id: 'tangent.frame',
      title: 'The TBN frame: T follows u, B follows v',
      blurb: 'Where the tangent comes from, and why the UVs decide it.',
      lesson: [
        {
          title: 'Glue a frame onto the surface',
          body: `<p>Here's a curved surface seen from the side, with the texture coordinate <b>u</b> running along it.</p>
<ul><li><b style="color:#ff7a7a">T</b> (tangent) lies <b>flat on the surface</b>, pointing the way <b>u grows</b>.</li>
<li><b style="color:#6bb8ff">N</b> (normal) sticks <b>straight out</b>.</li></ul>
<div class="analogy">📝 <b>Analogy:</b> stick a sticky note on a ball. Its x and y edges lie flat on the skin (T and B), and a pin through it points straight out (N). Move the note and its frame tilts with the ball.</div>`,
          controls: [{ name: 'p', label: 'position along the surface', min: 0.02, max: 0.98, step: 0.01, value: 0.3 }],
          visual: curveFrame,
          after: '<div class="note">In 3D there\'s a second flat direction: <b>B</b> (bitangent, sometimes called "binormal") = the way <b>v grows</b>. T, B, N together = the <b>TBN frame</b>.</div>',
        },
        {
          title: 'See T, B and N on a mesh',
          body: `<p>A common debug view: show each vector as a colour with <code>× 0.5 + 0.5</code> (like a normal map). Switch views with the slider. View 3 shows the uv grid (red grows with u, green with v).</p>
<p>Notice: <b>T always runs the way the grid gets redder</b>, B the way it gets greener — all around the ring.</p>`,
          controls: [{ name: 'm', label: 'view: 0 T · 1 B · 2 N · 3 uv grid', min: 0, max: 3, step: 1, value: 0 }],
          shader: (vv) => mesh3d('mat3 F = cotFrame(N, P, uv);\nvec3 c = uM < 0.5 ? F[0] : uM < 1.5 ? F[1] : F[2];\ncol = uM < 2.5 ? c * 0.5 + 0.5 : texture2D(uG, uv).rgb;', 'torus', { uniforms: { uM: vv.m }, textures: { uG: 'uvgrid' } }),
          code: (vv) => tbn([
            '// tangent (where u grows) as colour: −1..1 squashed into 0..1\ncol = T * 0.5 + 0.5;',
            '// bitangent (where v grows) as colour: −1..1 squashed into 0..1\ncol = B * 0.5 + 0.5;',
            '// normal (out of the surface) as colour: −1..1 squashed into 0..1\ncol = N * 0.5 + 0.5;',
            '// the uv grid texture: red grows with u, green with v\ncol = texture2D(uUvGrid, uv).rgb;'][vv.m], '',
          vv.m === 3 ? uniform('sampler2D', 'uUvGrid', 'a debug texture showing the uv grid') : ''),
          after: '<div class="tip">💡 Unreal: plug <code>VertexTangentWS * 0.5 + 0.5</code> into Emissive on an unlit debug material. Unity Shader Graph: Tangent Vector node (World) → Remap → Base Color.</div>',
        },
        {
          title: 'Why the UVs decide where T points',
          body: `<p>A normal map is <b>painted in texture space</b>: red means "tilt toward +u", green means "tilt toward +v". So the shader must know <b>where +u and +v point on the surface</b> — that's exactly T and B.</p>
<p>Rotate the UVs. Left: T and B rotate with the UVs ✅. Right: T and B ignore the UV rotation, so the bumps get lit from the wrong side ❌. (Light comes from the top.)</p>`,
          controls: [{ name: 'a', label: 'UV rotation (°)', min: 0, max: 360, step: 15, value: 90 }],
          shaders: [
            { spec: (vv) => ({ ...flatNm('rot(uA) * (uv - 0.5) * 2.0 + 0.5', 'vec3(cos(uA), -sin(uA), 0.0)', 'vec3(sin(uA), cos(uA), 0.0)', ldir(90)), uniforms: { uL: ldir(90), uA: rad(vv.a) } }), label: 'T, B follow the UVs ✅' },
            { spec: (vv) => ({ ...flatNm('rot(uA) * (uv - 0.5) * 2.0 + 0.5', 'vec3(1.0, 0.0, 0.0)', 'vec3(0.0, 1.0, 0.0)', ldir(90)), uniforms: { uL: ldir(90), uA: rad(vv.a) } }), label: 'T, B ignore the UVs ❌' },
          ],
          code: (vv) => `${FRAG_TOP}

${decl('rot')}

${MAIN_START}
// the UV rotation from the slider, in radians
float a = ${f(rad(vv.a), 2)};
// rotated texture coordinates (around the centre, 2 tiles)
vec2 st = rot(a) * (uv - 0.5) * 2.0 + 0.5;
// T: the direction in which st.x (u) grows on the quad
vec3 T = vec3(cos(a), -sin(a), 0.0);
// B: the direction in which st.y (v) grows on the quad
vec3 B = vec3(sin(a), cos(a), 0.0);
// … then read the normal map at st and light it with T, B
${MAIN_END}`,
          after: '<div class="note">That\'s the whole definition: <b>T = d(position)/du, B = d(position)/dv</b> — how the surface moves when you step along u or v. Engines compute it from the mesh\'s positions and UVs at import.</div>',
        },
        {
          title: 'Stored per vertex, then tidied up',
          body: `<p>The tangent is computed per vertex at import and stored next to the normal. The GPU then <b>interpolates</b> T and N across each triangle — and the interpolated T is usually <b>no longer exactly at 90°</b> to N.</p>
<p>The fix (Gram–Schmidt): remove the part of T that points along N, then re-normalize. Tilt T and watch the green "fixed" T stay flat.</p>
<pre class="math">T = normalize(T − N × dot(N, T))
B = cross(N, T) × w</pre>`,
          controls: [{ name: 't', label: 'how much T leans toward N (°)', min: -60, max: 60, step: 5, value: 25 }],
          visual: gramVisual,
          after: '<div class="note">Usually only T and N are stored; <b>B is rebuilt</b> with a cross product. That saves memory — but needs one extra number, <code>w</code> (next slide).</div>',
        },
        {
          title: 'Mirrored UVs and the sign w',
          body: `<p>Artists often <b>mirror UVs</b> (left half of a face reuses the right half's texture). On the mirrored half, u runs <b>backwards</b>, so T flips — but v doesn't, so B must <b>not</b> flip.</p>
<p><code>cross(N, T)</code> would flip B too. So tangents are stored as <b>float4</b>: <code>w = +1</code> normally, <code>w = −1</code> on mirrored parts, and <code>B = cross(N, T) * w</code>.</p>
<p>Light from the top. Left: w used ✅. Right: w ignored ❌ — the mirrored half is lit from below, with a hard seam in the middle.</p>`,
          shaders: [
            { spec: flatNm('vec2(abs(uv.x - 0.5) * 1.5, uv.y * 1.5)', 'vec3(sign(uv.x - 0.5), 0.0, 0.0)', 'cross(vec3(0.0, 0.0, 1.0), T) * sign(uv.x - 0.5)', ldir(90), ''), label: '<code>B = cross(N,T) * w</code> ✅' },
            { spec: flatNm('vec2(abs(uv.x - 0.5) * 1.5, uv.y * 1.5)', 'vec3(sign(uv.x - 0.5), 0.0, 0.0)', 'cross(vec3(0.0, 0.0, 1.0), T)', ldir(90), ''), label: '<code>B = cross(N,T)</code> ❌' },
          ],
          after: '<div class="tip">💡 This sign is the "binormal sign" / "tangent W" you see in mesh data. In Unreal and Unity it\'s handled for you — as long as the mesh tangents are imported or built correctly.</div>',
          quiz: { q: 'On a mirrored UV half, which vector flips direction?', options: ['T (because u runs backwards)', 'N', 'Both T and B'], answer: 0, explain: 'Only u is mirrored, so only T flips. B must stay — that\'s why B = cross(N, T) needs × w = −1 there.' },
        },
      ],
      games: [
        {
          id: 'find-t', title: 'Which way is T?', engine: 'mcq', rounds: 7,
          blurb: 'Read the tangent (or bitangent) direction from rotated UVs.',
          hint: 'T points the way the grid gets <b>more red</b> (u grows). B points the way it gets <b>more green</b> (v grows).',
          gen: (rng, level) => {
            const a = level === 1 ? rng.pick([0, 90, 180, 270]) : rng.step(0, 315, 45);
            const mirror = level === 3 && rng.chance(0.5);
            const askB = level >= 2 && rng.chance(0.35);
            // st = R(a)(uv - .5): st.x grows along (cos a, -sin a) = angle -a; st.y along angle 90 - a
            const ang = askB ? 90 - a : -a + (mirror ? 180 : 0);
            const correct = dirIdx(ang);
            const pool = level === 1 ? [0, 2, 4, 6] : [0, 1, 2, 3, 4, 5, 6, 7];
            const wrong = rng.shuffle(pool.filter((k) => k !== correct)).slice(0, 3);
            const stx = mirror ? '1.0 - st.x' : 'st.x';
            return {
              prompt: `Which way does <b>${askB ? 'B (bitangent)' : 'T (tangent)'}</b> point on this quad?`,
              sub: `The quad shows the uv grid with ${mirror ? 'rotated <b>and mirrored</b>' : 'rotated'} UVs. Red grows with u, green with v.`,
              shader: { frag: `vec2 st = rot(uA) * (uv - 0.5) + 0.5;\nst.x = ${stx};\ncol = texture2D(uG, st).rgb;`, uniforms: { uA: rad(a) }, textures: { uG: 'uvgrid' } },
              size: 200,
              options: [correct, ...wrong].map((k) => DIR8[k]),
              explain: `<p>${askB ? 'B follows v: the direction the grid gets greener' : 'T follows u: the direction the grid gets redder'} — here <b>${DIR8[correct]}</b>.${mirror ? ' Mirroring u flips T (but not B).' : ''}</p>`,
            };
          },
        },
        {
          id: 'gram', title: 'Tidy the frame', engine: 'numeric', rounds: 5,
          blurb: 'Gram–Schmidt and the bitangent, by hand.',
          gen: (rng, level) => {
            if (level === 1) {
              const b = rng.pick([0.1, 0.2, 0.25, 0.3, 0.4]);
              const T = [r3(Math.sqrt(1 - b * b)), b, 0];
              return {
                prompt: `N = (0, 1, 0). The interpolated tangent is T = ${vs(T)}. How much of T points along N? (<code>dot(N, T)</code>)`,
                answer: b,
                hint: 'dot((0,1,0), T) just picks out one component of T. Which one?',
                explain: `<p>dot((0,1,0), T) = T.y = <b>${n(b)}</b>. That's the "leak" Gram–Schmidt removes.</p>`,
              };
            }
            if (level === 2) {
              const axis = rng.pick([0, 1, 2]);
              const N = [0, 0, 0]; N[axis] = 1;
              const T = [0, 0, 0].map(() => rng.step(-0.8, 0.8, 0.1)).map(r3);
              T[(axis + 1) % 3] = rng.pick([0.7, 0.8, 0.9]);
              const ans = clean(vadd(T, vmul(N, -vdot(N, T))));
              return {
                prompt: `N = ${vs(N)}, T = ${vs(T)}. Compute <code>T − N * dot(N, T)</code> (before normalizing).`,
                code: 'T = T - N * dot(N, T);',
                answer: ans, labels: ['x', 'y', 'z'], wrap: 'vec3',
                hint: 'N is an axis, so dot(N, T) is just one component of T. Subtracting N × that component sets that component to 0.',
                explain: `<p>dot(N, T) = ${n(vdot(N, T))}. Removing it zeroes the ${'xyz'[axis]} component: <b>${vs(ans)}</b>. Now T is perpendicular to N.</p>`,
              };
            }
            const fr = rng.pick(FRAMES);
            const w = rng.pick([1, -1]);
            const ans = clean(vmul(vcross(fr.N, fr.T), w));
            return {
              prompt: `N = ${vs(fr.N)}, T = ${vs(fr.T)}, tangent.w = <b>${w > 0 ? '+1' : '−1'}</b>. What is <code>B = cross(N, T) * w</code>?`,
              answer: ans, labels: ['x', 'y', 'z'], wrap: 'vec3',
              hint: 'cross(a, b) = (a.y·b.z − a.z·b.y, a.z·b.x − a.x·b.z, a.x·b.y − a.y·b.x). Then multiply by w.',
              explain: `<p>cross(N, T) = ${vs(clean(vcross(fr.N, fr.T)))}${w < 0 ? ', × −1 (mirrored)' : ''} = <b>${vs(ans)}</b>.</p>`,
            };
          },
        },
        {
          id: 'tbn-facts', title: 'TBN facts', engine: 'mcq', rounds: 8,
          blurb: 'Concept checks about the tangent frame.',
          questions: [
            tf('The tangent T points in the direction the texture coordinate u increases.', true, 'T = d(position)/du.'),
            tf('If you rotate a mesh\'s UVs, its tangents change.', true, 'T and B follow the UVs, so the engine must recompute them.'),
            tf('The tangent is computed per pixel by the GPU from nothing.', false, 'It\'s computed per vertex at import (from positions + UVs) and interpolated. Some shaders rebuild it per pixel instead.'),
            tf('After interpolation, T may not be exactly perpendicular to N.', true, 'That\'s why we re-orthogonalize: T = normalize(T − N·dot(N,T)).'),
            tf('B can be rebuilt from N and T with a cross product.', true, 'B = cross(N, T) × w.'),
            tf('Mirrored UVs flip B but not T.', false, 'Mirroring u flips T; v is unchanged so B must not flip. The w sign fixes the cross product.', 2),
            q('What is tangent.w for?', ['Handedness: ±1 to flip B on mirrored UVs', 'The tangent\'s length', 'A weight for skinning'], 'B = cross(N, T) * w.'),
            q('Another name you\'ll see for the bitangent:', ['Binormal', 'Cotangent', 'Subnormal'], 'Older docs and many engines say "binormal".'),
            q('Why store T but not B?', ['B can be rebuilt with cross(N, T) × w, saving memory', 'B is always (0, 1, 0)', 'GPUs can\'t read B'], 'One float4 instead of two float3s.', { level: 2 }),
            q('Which mesh data is needed to compute tangents?', ['Positions, normals and UVs', 'Only normals', 'Only vertex colours'], 'T and B come from how positions change with uv.', { level: 2 }),
            q('A normal map looks correct until you rotate the texture in the material (UV rotate node). Why can bumps then look lit wrong?', ['The mesh tangents still follow the original UVs, not the rotated ones', 'Rotation makes the texture blurrier', 'Rotation changes N'], 'Rotating UVs in the shader also rotates tangent space; rotate the unpacked normal\'s xy by the same angle to compensate.', { level: 3 }),
          ],
        },
      ],
    },

    // ================================================================== 3. CONVERTING
    {
      id: 'tangent.convert',
      title: 'Tangent → world, and back',
      blurb: 'Rotating normal-map normals into the world, and world vectors into tangent space.',
      lesson: [
        {
          title: 'Tangent → world: build it from the frame',
          body: `<p>A normal-map texel says "tilt this much along T, this much along B, this much out along N". So the world normal is just that recipe:</p>
<pre class="math">n  = (map colour) × 2 − 1
Nw = normalize(T × n.x + B × n.y + N × n.z)
   = mat3(T, B, N) × n          (the same thing, as a matrix)</pre>
<p>Move the light around the ring. Every bump is lit correctly, even though the surface faces a different way at each point.</p>`,
          controls: [
            { name: 'a', label: 'light angle (°)', min: 0, max: 360, step: 10, value: 60 },
            { name: 'k', label: 'bump strength', min: 0, max: 2, step: 0.1, value: 1 },
          ],
          shader: (vv) => mesh3d(`vec3 nt = texture2D(uNm, uv * vec2(8.0, 2.0)).xyz * 2.0 - 1.0;\nnt.xy *= uK;\nmat3 F = cotFrame(N, P, uv * vec2(8.0, 2.0));\nvec3 Nw = normalize(F * nt);\ncol = ${ALB} * (0.08 + max(dot(Nw, uL), 0.0));`, 'torus', { uniforms: { uL: ldir(vv.a, 0.5), uK: vv.k }, textures: { uNm: 'normalmap' } }),
          code: (vv) => tbn(`// unpack the map: 0..1 colour → −1..1 tangent-space normal
vec3 n = texture2D(uNormalMap, uv).xyz * 2.0 - 1.0;
// bump strength (slider): tilt more / less
n.xy *= ${f(vv.k, 1)};
// into the world: n.x along T, n.y along B, n.z along N
vec3 Nw = normalize(T * n.x + B * n.y + N * n.z);
// light with the bumpy world normal
col = albedo * max(dot(Nw, L), 0.0);`, 'L nm albedo'),
        },
        {
          title: 'Same map, any surface, any rotation',
          body: `<p>Because the map stores tilts <b>relative to the surface</b>, the same texture works on the ring, a sphere or a cube, and keeps working when the object spins or deforms (skinned characters!).</p>
<p>Switch the mesh. It's the same normal map and the same shader every time.</p>`,
          controls: [{ name: 'm', label: 'mesh: 0 torus · 1 sphere · 2 cube', min: 0, max: 2, step: 1, value: 1 }],
          shader: (vv) => mesh3d(`vec2 st = uv * uS;\nvec3 nt = texture2D(uNm, st).xyz * 2.0 - 1.0;\nmat3 F = cotFrame(N, P, st);\nvec3 Nw = normalize(F * nt);\ncol = ${ALB} * (0.08 + max(dot(Nw, uL), 0.0));`, ['torus', 'sphere', 'cube'][vv.m], { uniforms: { uL: ldir(50, 0.6), uS: [[8, 2], [8, 4], [2, 2]][vv.m] }, textures: { uNm: 'normalmap' }, camera: { spin: 0.4 } }),
          after: '<div class="note">This is <b>the</b> reason tangent space exists: a normal map that doesn\'t care how the surface is oriented.</div>',
        },
        {
          title: 'World → tangent: dot with each axis',
          body: `<p>Sometimes you need the opposite: take a world vector (the view direction, a light, wind) and ask "what is it <b>relative to this spot of surface</b>?"</p>
<pre class="math">vt = ( dot(v, T),  dot(v, B),  dot(v, N) )</pre>
<p>Same trick as the 2D frame: project onto each axis. It works because T, B, N are orthonormal (that's why we tidied them up!). In matrix terms it's the <b>transpose</b> of the TBN matrix.</p>
<div class="tip">💡 GLSL ES 1.00 has no <code>transpose()</code> — just write the three dots. In HLSL with <code>float3x3 TBN = float3x3(T, B, N)</code> (rows): <code>mul(TBN, v)</code> = world→tangent and <code>mul(n, TBN)</code> = tangent→world. Swapping those is a classic bug.</div>`,
          quiz: { q: 'On flat ground, T = (1,0,0), B = (0,0,−1), N = (0,1,0). The sun direction is (0, 1, 0). In tangent space it is…', options: ['(0, 0, 1)', '(0, 1, 0)', '(1, 0, 0)'], answer: 0, explain: 'dot with T = 0, with B = 0, with N = 1. The sun is straight "out of the surface" → tangent-space z.' },
        },
        {
          title: 'Use it: parallax mapping',
          body: `<p>Parallax mapping shifts the uv to fake depth: raised bricks slide toward you as you look across them. The shift depends on the <b>view direction in tangent space</b> — how much the camera looks along u and v.</p>`,
          controls: [{ name: 'k', label: 'parallax depth', min: 0, max: 0.12, step: 0.01, value: 0.06 }],
          shader: (vv) => mesh3d(`vec2 st = uv * 2.0;\nmat3 F = cotFrame(N, P, st);\nvec3 Vt = vec3(dot(V, F[0]), dot(V, F[1]), dot(V, F[2]));\nfloat hgt = luma(texture2D(uBr, st).rgb);\nst += Vt.xy / max(Vt.z, 0.2) * (hgt - 0.5) * uK;\ncol = texture2D(uBr, st).rgb * (0.35 + 0.65 * max(dot(N, normalize(vec3(0.4, 1.0, 0.3))), 0.0));`, 'plane', { uniforms: { uK: vv.k }, textures: { uBr: 'brick' }, camera: { yaw: 0.4, pitch: 0.45, dist: 2.4 } }),
          code: (vv) => tbn(`// the view direction in tangent space (along u, along v, out)
vec3 Vt = vec3(dot(V, T), dot(V, B), dot(V, N));
// how raised this texel is, 0..1
float h = texture2D(uHeightMap, uv).r;
// slide the uv along the view: raised parts shift toward you
// (depth slider; max() avoids dividing by ~0 at grazing angles)
uv += Vt.xy / max(Vt.z, 0.2) * (h - 0.5) * ${f(vv.k, 2)};
// read the colour texture at the shifted uv
col = texture2D(uColorMap, uv).rgb;`, 'V', [
  uniform('sampler2D', 'uHeightMap', 'height texture: white = raised (a material setting)'),
  uniform('sampler2D', 'uColorMap', 'the colour texture (a material setting)')].join('\n')),
          after: '<div class="note">Other "world → tangent" uses: flow maps and anisotropic highlights (they compare world vectors with the surface directions), and tangent-space lighting on old mobile GPUs.</div>',
        },
        {
          title: 'In Unreal and Unity',
          body: `<ul>
<li><b>Unreal</b>: the material <b>Normal</b> pin expects a <b>tangent-space</b> normal by default (Material Details → <i>Tangent Space Normal</i> ✔). Untick it to feed a world-space normal instead. Convert with the <b>Transform Vector</b> node (Tangent → World, World → Tangent). <code>PixelNormalWS</code> gives the final world normal.</li>
<li><b>Unity Shader Graph</b>: the Fragment <b>Normal</b> output is tangent space by default (Graph Settings → <i>Fragment Normal Space</i>). Use the <b>Transform</b> node to convert, <b>Normal Strength</b> / <b>Normal Blend</b> for maps.</li>
<li><b>HLSL by hand</b>: build <code>float3x3(T, B, N)</code> and mind the <code>mul</code> order.</li>
</ul>`,
          quiz: { q: 'In Unreal you compute a world-space normal and plug it into the Normal pin. Lighting looks scrambled. Fix?', options: ['Untick "Tangent Space Normal" (or Transform Vector World → Tangent first)', 'Flip the green channel', 'Set the texture to sRGB'], answer: 0, explain: 'The pin assumes tangent space, so it rotates your already-world normal again.' },
        },
      ],
      games: [
        {
          id: 'to-world', title: 'Tangent → world', engine: 'numeric', rounds: 5,
          blurb: 'Rotate a normal-map normal into world space.',
          hint: 'World = T × n.x + B × n.y + N × n.z. Do it one axis at a time.',
          gen: (rng, level) => {
            const fr = level === 1 ? rng.pick(FRAMES.slice(0, 2)) : rng.pick(FRAMES);
            const nt = level === 1 ? rng.pick(TS_NORMALS.slice(0, 3)) : rng.pick(TS_NORMALS);
            const ans = clean(vadd(vadd(vmul(fr.T, nt[0]), vmul(fr.B, nt[1])), vmul(fr.N, nt[2])));
            return {
              prompt: `The surface is <b>${fr.name}</b>: T = ${vs(fr.T)}, B = ${vs(fr.B)}, N = ${vs(fr.N)}. The normal map gives n = ${vs(nt)}. What is the <b>world</b> normal?`,
              code: 'vec3 Nw = T * n.x + B * n.y + N * n.z;',
              answer: ans, labels: ['x', 'y', 'z'], wrap: 'vec3',
              explain: `<p>${n(nt[0])}·T + ${n(nt[1])}·B + ${n(nt[2])}·N = <b>${vs(ans)}</b>.</p>${nt[0] === 0 && nt[1] === 0 ? '<p>n = (0,0,1) means "no tilt", so the world normal is just N.</p>' : ''}`,
            };
          },
        },
        {
          id: 'to-tangent', title: 'World → tangent', engine: 'numeric', rounds: 5,
          blurb: 'Express a world vector in a surface\'s tangent frame.',
          hint: 'Tangent space = (dot(v, T), dot(v, B), dot(v, N)). With axis-aligned frames each dot just picks (or negates) one component.',
          gen: (rng, level) => {
            const fr = level === 1 ? FRAMES[rng.pick([0, 1])] : rng.pick(FRAMES);
            const pool = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0.6, 0.8, 0], [0, 0.6, 0.8], [0.8, 0, 0.6], [-0.6, 0.8, 0], [0.48, 0.6, 0.64]];
            const w = level === 1 ? rng.pick(pool.slice(0, 3)) : rng.pick(pool);
            const ans = clean([vdot(w, fr.T), vdot(w, fr.B), vdot(w, fr.N)]);
            return {
              prompt: `Surface: <b>${fr.name}</b> — T = ${vs(fr.T)}, B = ${vs(fr.B)}, N = ${vs(fr.N)}. World vector v = ${vs(w)}. What is v in tangent space?`,
              code: 'vec3 vt = vec3(dot(v, T), dot(v, B), dot(v, N));',
              answer: ans, labels: ['T', 'B', 'N'], wrap: 'vec3',
              explain: `<p>dot(v,T) = ${n(ans[0])}, dot(v,B) = ${n(ans[1])}, dot(v,N) = ${n(ans[2])} → <b>${vs(ans)}</b>.</p>${ans[2] > 0.7 ? '<p>Big z: v points mostly out of the surface.</p>' : ''}`,
            };
          },
        },
        {
          id: 'convert-code', title: 'Which line converts?', engine: 'mcq', rounds: 6,
          blurb: 'Pick the correct conversion code.',
          questions: [
            q('Tangent-space normal <code>n</code> → world:', [{ code: 'normalize(T * n.x + B * n.y + N * n.z)' }, { code: 'vec3(dot(n, T), dot(n, B), dot(n, N))' }, { code: 'normalize(n + N)' }, { code: 'n * 2.0 - 1.0' }], 'Combine the frame axes with the map\'s numbers.'),
            q('World view vector <code>V</code> → tangent space:', [{ code: 'vec3(dot(V, T), dot(V, B), dot(V, N))' }, { code: 'T * V.x + B * V.y + N * V.z' }, { code: 'cross(V, N)' }, { code: 'normalize(V * N)' }], 'Project onto each axis.'),
            q('Rebuild the bitangent:', [{ code: 'cross(N, T) * tangent.w' }, { code: 'cross(N, T)' }, { code: 'N - T' }, { code: 'normalize(N + T)' }], 'Without w, mirrored UVs get the wrong B.'),
            q('Make the interpolated tangent perpendicular to N:', [{ code: 'normalize(T - N * dot(N, T))' }, { code: 'normalize(T + N)' }, { code: 'cross(T, T)' }, { code: 'T * dot(N, T)' }], 'Gram–Schmidt: remove the part along N.', { level: 2 }),
            q('HLSL, <code>float3x3 TBN = float3x3(T, B, N)</code>. Tangent → world:', [{ code: 'mul(n, TBN)' }, { code: 'mul(TBN, n)' }, { code: 'TBN + n' }, { code: 'dot(TBN, n)' }], 'Rows are T, B, N; row-vector × matrix sums the rows weighted by n.', { level: 3 }),
            q('HLSL, <code>float3x3 TBN = float3x3(T, B, N)</code>. World → tangent:', [{ code: 'mul(TBN, v)' }, { code: 'mul(v, TBN)' }, { code: 'transpose(v)' }, { code: 'mul(TBN, TBN)' }], 'Matrix × column vector = three dot products with the rows.', { level: 3 }),
            q('Unreal: which node converts a vector from tangent to world space?', ['Transform Vector', 'Normalize', 'Append'], 'Transform Vector (Source: Tangent, Destination: World).', { level: 2 }),
          ],
        },
      ],
    },

    // ================================================================== 4. MAP TYPES & OTHER USES
    {
      id: 'tangent.maps',
      title: 'Tangent vs object-space maps',
      blurb: 'Why most normal maps are blue, when to bake object space, and other tangent-space tricks.',
      lesson: [
        {
          title: 'Why tangent-space maps are mostly blue',
          body: `<p>In tangent space, "no tilt" is always <code>(0, 0, 1)</code> → colour (0.5, 0.5, 1): lavender blue. Only the bumps add some red/green.</p>
<p>An <b>object-space</b> map stores the <b>absolute</b> direction of every pixel, so it's a rainbow: it already contains the shape of the model.</p>`,
          shaders: [
            { spec: mesh3d('vec2 st = uv * vec2(8.0, 4.0);\nvec3 nt = texture2D(uNm, st).xyz * 2.0 - 1.0;\ncol = nt * 0.5 + 0.5;', 'sphere', { textures: { uNm: 'normalmap' } }), label: 'tangent-space map' },
            { spec: mesh3d('vec2 st = uv * vec2(8.0, 4.0);\nvec3 nt = texture2D(uNm, st).xyz * 2.0 - 1.0;\nvec3 No = normalize(cotFrame(N, P, st) * nt);\ncol = No * 0.5 + 0.5;', 'sphere', { textures: { uNm: 'normalmap' } }), label: 'object-space map (same bumps)' },
          ],
          after: '<div class="note">Both describe the same bumpy sphere. The tangent one only stores the <i>difference</i> from the surface; the object one stores everything.</div>',
        },
        {
          title: 'Pros and cons',
          body: `<p><b>Tangent space</b> (the default):</p>
<ul><li>✅ Reusable on any mesh, tiles, works with mirrored UVs and <b>deforming / skinned</b> meshes.</li>
<li>✅ Compresses well: z is always ≥ 0, so only x and y are stored (BC5 / "Normalmap" compression).</li>
<li>⚠️ Needs correct tangents, and the baker and the engine must agree on them.</li></ul>
<p><b>Object space</b>:</p>
<ul><li>✅ No tangents needed, no tangent seams; great for unique, static props (and baking LODs).</li>
<li>❌ Breaks when the mesh deforms, can't tile or be reused, can't mirror UVs.</li></ul>`,
          quiz: { q: 'A character\'s face (skinned, mirrored UVs). Which normal map type?', options: ['Tangent space', 'Object space', 'World space'], answer: 0, explain: 'Skinning and mirroring both need maps relative to the surface.' },
        },
        {
          title: 'Two channels are enough',
          body: `<p>A tangent-space normal has length 1 and never points <i>into</i> the surface, so z is always positive. Store x and y, rebuild z (code below).</p>
<p>Left: the full map. Right: z thrown away and rebuilt — identical.</p>`,
          code: `${FRAG_TOP}
${uniform('sampler2D', 'uNormalMap', 'the normal map texture (a material setting)')}

${MAIN_START}
// only red and green are stored: unpack them to −1..1
vec2 xy = texture2D(uNormalMap, uv).rg * 2.0 - 1.0;
// length 1 means x² + y² + z² = 1, and z is never negative
// (max() guards against tiny rounding errors)
float z = sqrt(max(0.0, 1.0 - dot(xy, xy)));
// pack the rebuilt normal back into a colour to show it
col = vec3(xy, z) * 0.5 + 0.5;
${MAIN_END}`,
          shaders: [
            { spec: { frag: 'col = texture2D(uNm, uv).rgb;', textures: { uNm: 'normalmap' } }, label: 'stored rgb' },
            { spec: { frag: 'vec2 xy = texture2D(uNm, uv).rg * 2.0 - 1.0;\nfloat z = sqrt(max(0.0, 1.0 - dot(xy, xy)));\ncol = vec3(xy, z) * 0.5 + 0.5;', textures: { uNm: 'normalmap' } }, label: 'rg only, z rebuilt' },
          ],
          after: '<div class="tip">💡 That\'s why Unreal\'s "Normalmap" compression (BC5) keeps only two channels, and why you can\'t pack a mask into a normal map\'s blue channel there.</div>',
        },
        {
          title: 'Beyond normal maps: anisotropic highlights',
          body: `<p>Brushed metal and hair have a highlight stretched <b>across</b> the grooves. The grooves run along the surface — so the shader uses the <b>tangent</b> instead of the normal (code below, Kajiya–Kay style).</p>
<p>Rotate the groove direction inside the tangent plane (mixing T and B).</p>`,
          controls: [{ name: 'a', label: 'groove direction (° from T toward B)', min: 0, max: 180, step: 5, value: 0 }],
          code: (vv) => tbn(`// groove direction: T turned ${vv.a}° toward B, in the surface
vec3 Ta = normalize(cos(${f(rad(vv.a), 2)}) * T + sin(${f(rad(vv.a), 2)}) * B);
// the direction halfway between light and eye
vec3 H = normalize(L + V);
// cos of the angle between the groove and H
float th = dot(Ta, H);
// sin of that angle: 1 when H is across the groove;
// the power (60) makes the highlight a thin streak
float spec = pow(sqrt(max(0.0, 1.0 - th * th)), 60.0);
// dark metal, lit a little + the white streak
col = vec3(0.25, 0.27, 0.3) * (0.2 + max(dot(N, L), 0.0)) + vec3(0.9) * spec;`, 'L V'),
          shader: (vv) => mesh3d('mat3 F = cotFrame(N, P, uv);\nvec3 Ta = normalize(cos(uA) * F[0] + sin(uA) * F[1]);\nvec3 L = normalize(vec3(0.5, 0.8, 0.6));\nvec3 H = normalize(L + V);\nfloat th = dot(Ta, H);\nfloat sp = pow(sqrt(max(0.0, 1.0 - th * th)), 60.0);\ncol = vec3(0.25, 0.27, 0.3) * (0.2 + max(dot(N, L), 0.0)) + vec3(0.9) * sp;', 'torus', { uniforms: { uA: rad(vv.a) } }),
          after: '<div class="note">Hair cards in Unreal and Unity use the same idea: the tangent tells the shader which way the strands run. A <b>flow/tangent map</b> can bend that direction per pixel.</div>',
        },
      ],
      games: [
        {
          id: 'map-type', title: 'Tangent or object?', engine: 'buckets', rounds: 2,
          blurb: 'Sort properties by normal map type.',
          hint: 'Tangent space = relative to the surface (so it follows deformation and tiling). Object space = absolute directions of the model.',
          questions: [{
            prompt: 'Which normal-map type does this describe?',
            buckets: ['Tangent space', 'Object space'],
            items: [
              { text: 'Mostly light blue', bucket: 0, why: 'Flat = (0.5, 0.5, 1).' },
              { text: 'Rainbow-coloured, shows the model\'s shape', bucket: 1, why: 'Absolute directions vary over the model.' },
              { text: 'Works on a skinned, animated character', bucket: 0, why: 'It moves with the surface.' },
              { text: 'Needs no mesh tangents', bucket: 1, why: 'The direction is already final (just rotate by the object transform).' },
              { text: 'Can tile across a wall', bucket: 0 },
              { text: 'Can\'t be reused on a different mesh', bucket: 1 },
              { text: 'Can be stored in 2 channels (BC5)', bucket: 0, why: 'z ≥ 0 so it\'s rebuilt.' },
              { text: 'Never shows tangent seams', bucket: 1, why: 'No tangents involved.' },
              { text: 'Supports mirrored UVs', bucket: 0, why: 'With the tangent w sign.' },
            ],
          }],
        },
        {
          id: 'rebuild-z', title: 'Rebuild z', engine: 'numeric', rounds: 5,
          blurb: 'Reconstruct the blue channel from red and green.',
          hint: 'The normal has length 1: z = √(1 − x² − y²). If you were given colours, unpack them first (× 2 − 1).',
          gen: (rng, level) => {
            const xy = rng.pick([[0.6, 0], [0, 0.6], [0.36, 0.48], [0.48, 0.36], [0, 0.8], [0.8, 0], [0.48, 0.6], [0, 0]]).map((x) => x * (rng.chance(0.5) ? -1 : 1));
            const z = r3(Math.sqrt(Math.max(0, 1 - xy[0] ** 2 - xy[1] ** 2)));
            if (level === 1) {
              return {
                prompt: `A tangent-space normal has <b>x = ${n(xy[0])}</b>, <b>y = ${n(xy[1])}</b>. What is z?`,
                code: 'float z = sqrt(1.0 - x*x - y*y);',
                answer: z,
                explain: `<p>√(1 − ${n(xy[0] ** 2)} − ${n(xy[1] ** 2)}) = <b>${n(z)}</b>.</p>`,
              };
            }
            const c = xy.map((x) => r3(x * 0.5 + 0.5));
            if (level === 2) {
              return {
                prompt: `A BC5 normal map texel has <b>r = ${n(c[0])}</b>, <b>g = ${n(c[1])}</b>. What is the unpacked z?`,
                code: 'vec2 xy = tex.rg * 2.0 - 1.0;\nfloat z = sqrt(1.0 - dot(xy, xy));',
                answer: z,
                explain: `<p>Unpack: x = ${n(xy[0])}, y = ${n(xy[1])}. z = √(1 − ${n(xy[0] ** 2)} − ${n(xy[1] ** 2)}) = <b>${n(z)}</b>.</p>`,
              };
            }
            const bz = r3(z * 0.5 + 0.5);
            return {
              prompt: `r = ${n(c[0])}, g = ${n(c[1])}. Rebuild z and <b>re-encode it as a blue colour</b> (0..1).`,
              answer: bz,
              explain: `<p>x = ${n(xy[0])}, y = ${n(xy[1])} → z = ${n(z)} → blue = z × 0.5 + 0.5 = <b>${n(bz)}</b>.</p>`,
            };
          },
        },
        {
          id: 'maps-quiz', title: 'Map wisdom', engine: 'mcq', rounds: 7,
          blurb: 'Concept checks on map types and tangent-space tricks.',
          questions: [
            tf('A flat area of a tangent-space normal map is (0.5, 0.5, 1).', true, 'That\'s (0,0,1) encoded.'),
            tf('Object-space normal maps work well on skinned characters.', false, 'They store absolute directions, which go wrong when the mesh bends.'),
            tf('Tangent-space normals always have z ≥ 0.', true, 'They never point into the surface — which is why z can be rebuilt.'),
            tf('Anisotropic highlights use the tangent direction.', true, 'The highlight stretches across the grooves, which run along T (or a rotated T).'),
            tf('Parallax mapping needs the view direction in tangent space.', true, 'It shifts uv along the view\'s u/v components.', 2),
            q('Why does BC5 compression suit tangent-space normal maps?', ['It stores 2 high-quality channels; z is rebuilt', 'It keeps the alpha channel', 'It stores full colour'], 'Only two channels to store, so each one keeps more detail.'),
            q('Best case for an object-space normal map:', ['A unique, static prop baked from a high-poly sculpt', 'A tiling brick wall', 'A skinned face'], 'Unique UVs, no deformation.', { level: 2 }),
            q('Which vector tells a hair shader which way the strands run?', ['The tangent T', 'The light direction', 'The view direction'], 'Hair cards orient UVs along the strands so T follows them.', { level: 2 }),
          ],
        },
      ],
    },

    // ================================================================== 5. DEBUGGING
    {
      id: 'tangent.debug',
      title: 'Debugging tangent-space problems',
      blurb: 'Seams, flipped lighting and wobbly shading: what causes them and how to fix them.',
      lesson: [
        {
          title: 'Look at the frame, not the result',
          body: `<p>When a normal map looks wrong, first <b>look at the inputs as colours</b>: the normal, the tangent, and the handedness sign <code>w</code>.</p>
<p>This ring has <b>mirrored UVs</b> (each half reuses the other's texture). View 3 shows w: green = +1, red = −1. The tangent flips exactly where the mirroring happens.</p>`,
          controls: [{ name: 'm', label: 'view: 0 N · 1 T · 2 B · 3 sign w', min: 0, max: 3, step: 1, value: 3 }],
          shader: (vv) => mesh3d('vec2 st = vec2(abs(uv.x * 2.0 - 1.0), uv.y);\nmat3 F = cotFrame(N, P, st);\nfloat w = sign(dot(cross(F[2], F[0]), F[1]));\nvec3 c = uM < 0.5 ? F[2] : uM < 1.5 ? F[0] : F[1];\ncol = uM < 2.5 ? c * 0.5 + 0.5 : (w > 0.0 ? vec3(0.2, 0.85, 0.4) : vec3(0.95, 0.3, 0.3));', 'torus', { uniforms: { uM: vv.m }, camera: { yaw: 1.2 } }),
          after: '<div class="tip">💡 Unreal: <i>Buffer Visualization → World Normal</i> shows the final normals; for tangents use a debug material (<code>VertexTangentWS</code> → Emissive). Unity: Rendering Debugger → Material → Vertex attributes / Normal.</div>',
        },
        {
          title: 'Symptom: a hard seam down the middle',
          body: `<p>Lit from the top: the left half is lit from below and there's a sharp line where the UVs mirror.</p>
<ul><li><b>Cause 1</b>: the handedness <code>w</code> is ignored (custom shader building <code>B = cross(N, T)</code> without <code>* w</code>).</li>
<li><b>Cause 2</b>: the <b>baker and the engine computed different tangents</b>. The map was baked for one T/B, the engine uses another.</li></ul>
<p><b>Fix</b>: use <b>MikkTSpace</b> everywhere (Blender, Substance, Marmoset, xNormal, Unreal and Unity all support it), and bake on the same, already-triangulated mesh you export.</p>`,
          shader: flatNm('vec2(abs(uv.x - 0.5) * 1.5, uv.y * 1.5)', 'vec3(sign(uv.x - 0.5), 0.0, 0.0)', 'cross(vec3(0.0, 0.0, 1.0), T)', ldir(90)),
          after: '<div class="tip">💡 Unreal Static Mesh Editor → Build Settings: <i>Use MikkTSpace Tangent Space</i>, and at import <i>Normal Import Method</i> = "Import Normals and Tangents" if your DCC exported MikkTSpace tangents. Unity model importer: Tangents = "Calculate Mikktspace" or "Import".</div>',
        },
        {
          title: 'Symptom: bumps look like dents',
          body: `<p>The whole surface is lit as if from the opposite vertical side — domes look like holes. That's the <b>green channel convention</b>:</p>
<ul><li><b>OpenGL / Y+</b> (green = up): Unity, Blender, Maya.</li>
<li><b>DirectX / Y−</b> (green = down): Unreal, 3ds Max.</li></ul>
<p><b>Fix</b>: export the right one from your baker, or flip the green channel (Unreal texture: <i>Flip Green Channel</i>; Unity Shader Graph: Normal Unpack + flip; code: <code>n.y = -n.y</code>).</p>`,
          shaders: [
            { spec: flatNm('uv * 2.0', 'vec3(1.0, 0.0, 0.0)', 'vec3(0.0, 1.0, 0.0)', ldir(90)), label: 'correct' },
            { spec: flatNm('uv * 2.0', 'vec3(1.0, 0.0, 0.0)', 'vec3(0.0, -1.0, 0.0)', ldir(90)), label: 'green flipped → dents' },
          ],
          after: '<div class="note">Seam = only <i>part</i> of the mesh is wrong (tangent problem). Everything inverted the same way = the <i>map</i> (green convention).</div>',
        },
        {
          title: 'Symptom: wobbly or faceted shading on a low-poly mesh',
          body: `<p>A tangent-space map is baked to <b>correct the low-poly mesh's own smooth normals</b> toward the high-poly. So it only works with <b>exactly the same</b> normals, tangents and triangulation as in the bake.</p>
<ul><li>Changed smoothing groups / hard edges after baking → waves and gradients across faces.</li>
<li><b>Hard edge? Split the UVs there</b> (and give the bake padding), otherwise you get a dark/bright line along the edge.</li>
<li>Engine triangulated a quad differently than the baker → zig-zag shading. <b>Triangulate before baking</b> and export triangles.</li>
<li>Non-uniform scale: normals must be transformed with the inverse-transpose matrix (engines do this; custom vertex shaders sometimes don't).</li></ul>`,
        },
        {
          title: 'Symptom: everything slightly tilted and too dark',
          body: `<p>The normal map was imported as a <b>colour (sRGB)</b> texture. sRGB decoding turns 0.5 into ~0.22, so every "flat" normal leans toward −x −y.</p>
<p><b>Fix</b>: Unreal: Compression Settings = <i>Normalmap</i> (turns sRGB off). Unity: Texture Type = <i>Normal map</i>. Also <b>normalize</b> after unpacking and after blending two normal maps (use a proper blend such as Unreal's <i>BlendAngleCorrectedNormals</i> or Unity's <i>Normal Blend</i>, not a lerp).</p>`,
          shaders: [
            { spec: flatNm('uv * 2.0', 'vec3(1.0, 0.0, 0.0)', 'vec3(0.0, 1.0, 0.0)', ldir(90)), label: 'linear ✅' },
            { spec: { ...flatNm('uv * 2.0', 'vec3(1.0, 0.0, 0.0)', 'vec3(0.0, 1.0, 0.0)', ldir(90)), frag: flatNm('uv * 2.0', 'vec3(1.0, 0.0, 0.0)', 'vec3(0.0, 1.0, 0.0)', ldir(90)).frag.replace('texture2D(uNm, st).xyz', 'pow(texture2D(uNm, st).xyz, vec3(2.2))') }, label: 'imported as sRGB ❌' },
          ],
          quiz: { q: 'Half a symmetric character\'s face has an inverted-looking normal map, the other half is fine. Most likely?', options: ['Tangent handedness / tangent basis mismatch on the mirrored half', 'Normal map imported as sRGB', 'Wrong green convention'], answer: 0, explain: 'sRGB or the green convention would affect both halves equally. Only the mirrored half → tangents.' },
        },
      ],
      games: [
        {
          id: 'symptom', title: 'Symptom → cause', engine: 'mcq', rounds: 7,
          blurb: 'Diagnose tangent-space bugs from how they look.',
          hint: 'Ask: is the WHOLE surface wrong in the same way (texture/import issue) or only PART of it (tangents, mirroring, smoothing)?',
          questions: [
            q('All bumps look like dents, everywhere, lit from above.', ['Green channel convention (OpenGL vs DirectX)', 'Mirrored UVs', 'Missing tangents on one small part of the mesh'], 'The whole map is flipped vertically → flip green.'),
            q('Only the mirrored half of the model is lit upside down, with a hard seam.', ['Tangent handedness (w) ignored or tangent basis mismatch', 'sRGB texture', 'Too much bump strength'], 'Mirroring flips T; B must use × w.'),
            q('Every surface looks slightly darker and leans the same way.', ['Normal map imported as sRGB', 'Mirrored UVs', 'Wrong triangulation'], '0.5 becomes ~0.22, tilting everything toward −x −y.'),
            q('Zig-zag shading across some quads of a low-poly prop.', ['The engine triangulated differently than the baker', 'Green flipped', 'Texture too small'], 'Triangulate before baking.'),
            q('A bright/dark line along a hard edge of the low-poly.', ['Hard edge without a UV split / not enough padding', 'Wrong mipmaps', 'Gram–Schmidt missing'], 'Split UVs on hard edges and add padding.'),
            q('Lighting is scrambled after you plugged a world-space normal into Unreal\'s Normal pin.', ['"Tangent Space Normal" is still on', 'Green flipped', 'Texture sRGB'], 'Untick it or transform world → tangent.', { level: 2 }),
            q('Bumps look correct until the texture is rotated with a Rotator node.', ['Tangent space no longer matches the rotated UVs', 'The texture was compressed', 'Missing mip levels'], 'Rotate the unpacked normal\'s xy by the same angle.', { level: 2 }),
            q('Fine in Substance Painter, wavy in the engine, no mirroring involved.', ['Baker and engine use different tangent bases / normals', 'sRGB', 'Wrong green'], 'Use MikkTSpace in both and import the same normals.', { level: 3 }),
            q('Seam only on a custom vertex-animated shader, not on the default material.', ['The custom shader rebuilds B without × tangent.w', 'Wrong compression', 'Wrong UV channel in the texture'], 'Default materials handle w for you; custom code must too.', { level: 3 }),
          ],
        },
        {
          id: 'find-seam', title: 'Find the seam', engine: 'tap', rounds: 5,
          blurb: 'Tap the line where the tangent handedness goes wrong.',
          hint: 'Light comes from the top. On one side the domes are lit on top (correct), on the other they\'re lit on the bottom. The seam is where that switches.',
          gen: (rng, level) => {
            const m = r3(rng.float(0.25, 0.75));
            const fl = rng.chance(0.5) ? 1 : -1; // +1: left half mirrored, −1: right half mirrored
            const s = level === 1 ? 1.5 : level === 2 ? 2 : 2.5;
            const a = level === 3 ? rng.pick([60, 90, 120]) : 90;
            return {
              prompt: 'These UVs are mirrored somewhere and one side ignores the tangent sign w. <b>Tap the seam.</b>',
              sub: `Light from ${a === 90 ? 'the top' : a < 90 ? 'the top-right' : 'the top-left'}.`,
              // the mirrored half has T.x = −1; B = cross(N, T) without × w is wrong exactly there
              shader: flatNm(`vec2(${f(fl)} * abs(uv.x - ${f(m, 3)}) * ${f(s)}, uv.y * ${f(s)})`, `vec3(${f(fl)} * sign(uv.x - ${f(m, 3)}), 0.0, 0.0)`, 'cross(vec3(0.0, 0.0, 1.0), T)', ldir(a)),
              targets: [[m, 0.5]],
              score: (u) => { const d = Math.abs(u - m); return d <= 0.04 ? 1 : Math.max(0, 1 - (d - 0.04) / 0.12); },
              reveal: [[m, 0.25], [m, 0.5], [m, 0.75]],
              explain: `<p>The UVs mirror at x ≈ ${n(m, 2)}. On the mirrored (${fl > 0 ? 'left' : 'right'}) side B wasn't multiplied by w, so it points the wrong way and the domes are lit from the opposite side.</p>`,
            };
          },
        },
        {
          id: 'normal-journey', title: 'The journey of a normal', engine: 'order', rounds: 3,
          blurb: 'Put the steps from bake to lit pixel in order — every step is a place a bug can hide.',
          hint: 'Start in the DCC/baker, then the engine\'s import, then the shader (unpack → rotate → light).',
          questions: [
            { prompt: 'From high-poly sculpt to a lit pixel:', items: ['Baker computes the low-poly\'s tangents (MikkTSpace)', 'Baker writes the tangent-space normal map', 'Engine imports the texture as linear / Normalmap', 'Engine imports the mesh with matching normals and tangents', 'Shader unpacks: × 2 − 1 (and rebuilds z)', 'Shader rotates it to world with T, B, N', 'Lighting uses the world normal'], explain: '<p>A bug at any step shows up at the end. Debug from the top: texture settings, tangents, shader.</p>' },
            { prompt: 'Inside the pixel shader:', items: ['Sample the normal map', 'Unpack × 2 − 1', 'Apply strength (scale xy)', 'Normalize', 'Rebuild B = cross(N, T) × w', 'World normal = T·n.x + B·n.y + N·n.z', 'Use it in dot(N, L)'], explain: '<p>Unpack before scaling, normalize before use.</p>' },
            { prompt: 'Debugging a broken normal map, cheapest check first:', items: ['Texture settings: sRGB off / Normalmap compression', 'Green channel convention', 'Debug-view normals and tangents as colours', 'Inspect mirrored UVs and tangent w', 'Re-bake with matching tangents and triangulation'], explain: '<p>Settings take seconds; re-baking takes an hour. Check in that order.</p>' },
          ],
        },
      ],
    },
  ],
};
