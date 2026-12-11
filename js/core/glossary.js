// Plain-language explanations for every token in a code snippet.
// explainToken(tokens, index) → { word, kind, html, ex? }
//   tokens: [{ t: 'text', c: 'class' }] for the whole snippet (whitespace excluded)
//
// Lookup order for a name:
//   1. what THIS snippet says about it (declaration, its value, a comment on that line)
//   2. the dictionary below (GLSL built-ins, this app's helpers, common names)
//   3. naming conventions (uName → uniform, vName → varying, …) + the name split into words

// ------------------------------------------------------------------ types
const TYPES = {
  float: ['one decimal number', 'Like 0.5, 1.0 or -3.2. The everyday number type in shaders.', 'float brightness = 0.8;'],
  int: ['one whole number', 'Like 0, 1, 42 (no decimals). Mostly used to count in loops.', 'for (int i = 0; i < 4; i++) { … }'],
  uint: ['one whole number that can\'t be negative', 'An unsigned int: 0, 1, 2, …'],
  bool: ['true or false', 'A yes/no value.', 'bool inside = d < 0.0;'],
  vec2: ['2 numbers packed together', 'Read them with .x .y (or .r .g). Used for uv coordinates, 2D positions and directions.', 'vec2 p = vec2(0.5, 0.25);'],
  vec3: ['3 numbers packed together', 'Read them with .x .y .z or .r .g .b. Used for colours (red, green, blue), 3D positions, directions and normals.', 'vec3 orange = vec3(1.0, 0.5, 0.0);'],
  vec4: ['4 numbers packed together', 'Read them with .x .y .z .w or .r .g .b .a. Usually a colour with alpha (opacity), or a 3D position with an extra w.', 'vec4 c = vec4(col, 1.0);'],
  ivec2: ['2 whole numbers', 'Like vec2, but with ints. Handy for pixel or grid coordinates.'],
  ivec3: ['3 whole numbers', 'Like vec3, but with ints.'],
  ivec4: ['4 whole numbers', 'Like vec4, but with ints.'],
  bvec2: ['2 true/false values', 'A pair of bools, e.g. the result of comparing two vec2s part by part.'],
  bvec3: ['3 true/false values', 'Three bools.'],
  mat2: ['a 2×2 grid of numbers (a matrix)', 'Multiplying a vec2 by it transforms the point, usually rotating or scaling it in 2D.', 'p = rot(0.5) * p;  // rotate p'],
  mat3: ['a 3×3 grid of numbers (a matrix)', 'Transforms a vec3: rotation/scale in 3D, or converting a direction from one space to another (e.g. the TBN matrix for normal maps).'],
  mat4: ['a 4×4 grid of numbers (a matrix)', 'The classic 3D transform: it can move, rotate, scale and project a position. Model, view and projection matrices are mat4s.'],
  sampler2D: ['a texture', 'A handle to an image the shader can read pixels from with texture2D(tex, uv).', 'uniform sampler2D uTex;'],
  samplerCube: ['a cube-map texture', '6 square images forming a box around you, read with a 3D direction. Used for skies and reflections.'],
  void: ['"nothing"', 'Used as the return type of a function that gives nothing back, like main().'],
  // HLSL / Unity / Unreal spellings
  half: ['one number, lower precision (HLSL)', 'Like float but 16-bit: faster on mobile, less precise. Fine for colours.'],
  half2: ['2 low-precision numbers (HLSL)', 'Same as a vec2, but with half precision.'],
  half3: ['3 low-precision numbers (HLSL)', 'Same as a vec3, but with half precision. Common for colours in Unity shaders.'],
  half4: ['4 low-precision numbers (HLSL)', 'Same as a vec4, but with half precision.'],
  float2: ['2 numbers (HLSL name for vec2)', 'HLSL (Unity, Unreal) calls vec2 "float2". Same thing.'],
  float3: ['3 numbers (HLSL name for vec3)', 'HLSL (Unity, Unreal) calls vec3 "float3". Same thing.'],
  float4: ['4 numbers (HLSL name for vec4)', 'HLSL (Unity, Unreal) calls vec4 "float4". Same thing.'],
  int2: ['2 whole numbers (HLSL name for ivec2)', 'HLSL spelling of ivec2.'],
  float3x3: ['a 3×3 matrix (HLSL name for mat3)', 'HLSL spelling of mat3.'],
  float4x4: ['a 4×4 matrix (HLSL name for mat4)', 'HLSL spelling of mat4.'],
  Texture2D: ['a texture (HLSL)', 'In HLSL the image and the way it is read (the sampler) are two separate objects. This is the image.'],
  SamplerState: ['texture reading settings (HLSL)', 'Says how to read a texture: filtering (blurry or pixelated) and wrapping (repeat or clamp).'],
};

// ------------------------------------------------------------------ keywords
const KEYWORDS = {
  if: ['Run the next block only when the condition in ( ) is true.', 'if (d < 0.0) col = red;'],
  else: ['The "otherwise" part of an if: runs when the condition was false.', 'if (x > 0.5) col = a; else col = b;'],
  for: ['A loop: repeats the block a number of times. Shape: for (start; keep going while…; step).', 'for (int i = 0; i < 4; i++) { … }'],
  while: ['A loop that repeats as long as the condition stays true.'],
  do: ['Start of a do { … } while (…) loop, which always runs at least once.'],
  return: ['Ends the function and hands this value back to whoever called it.', 'float sq(float x) { return x * x; }'],
  break: ['Leave the loop right now.'],
  continue: ['Skip the rest of this loop round and go to the next one.'],
  discard: ['Throw this pixel away: nothing is drawn here, as if the surface had a hole. Only works in the fragment shader.', 'if (alpha < 0.5) discard;'],
  uniform: ['Marks a value that comes from outside the shader (from the game / material). It is the same for every pixel in one draw: think "material parameter".', 'uniform float uSpeed;'],
  varying: ['Marks a value passed from the vertex shader to the fragment shader. The GPU blends (interpolates) it smoothly across each triangle.', 'varying vec2 vUv;'],
  attribute: ['Marks per-vertex data that comes from the mesh: position, normal, uv, colour… Each vertex has its own value.', 'attribute vec3 aPos;'],
  in: ['Input. On a function parameter: a value given to the function. In newer GLSL it also replaces "attribute"/"varying" for shader inputs.'],
  out: ['Output. On a function parameter: the function writes a result into it. In newer GLSL it marks values a shader sends on.'],
  inout: ['A function parameter that is read AND changed by the function.'],
  const: ['Marks a value that never changes. Lets the compiler bake it in.', 'const float PI = 3.14159;'],
  true: ['The "yes" value of a bool.'],
  false: ['The "no" value of a bool.'],
  precision: ['Sets the default number precision (how many bits) for a type. Required at the top of WebGL fragment shaders.', 'precision mediump float;'],
  highp: ['High precision: 32-bit numbers. Safest for positions and time.'],
  mediump: ['Medium precision: about 16-bit. Faster on mobile, fine for colours.'],
  lowp: ['Low precision: very cheap, only good for simple colours.'],
  struct: ['Defines your own type that groups several values together, e.g. a Light with a direction and a colour.'],
  main: ['The entry point: the GPU runs main() once per pixel (fragment shader) or once per vertex (vertex shader).'],
  '#define': ['A text replacement done before compiling: every time the name appears, it is swapped for the value.', '#define PI 3.14159'],
  '#include': ['Pastes the contents of another file here before compiling.'],
  '#version': ['Says which version of the shading language this shader is written in.'],
  '#ifdef': ['Compile the following lines only if this name was #defined. Used to make shader variants.'],
  '#if': ['Compile the following lines only if the condition is true. Used to make shader variants.'],
  '#endif': ['Ends an #if / #ifdef block.'],
  '#else': ['The "otherwise" part of #if: these lines compile when the condition is false.'],
};

// ------------------------------------------------------------------ functions
// [what it does, example]
const FUNCS = {
  sin: ['Sine: a smooth wave that goes up and down between -1 and 1. Feed it a growing number (like time) to get a back-and-forth motion. One full wave every 2π (≈6.28).', 'float wave = sin(uTime);  // -1 → 1 → -1 …'],
  cos: ['Cosine: the same wave as sin, just shifted a quarter turn. cos(0) = 1. sin and cos together give a point on a circle.', 'vec2 onCircle = vec2(cos(a), sin(a));'],
  tan: ['Tangent: sin divided by cos. Rarely used in effects; it shoots to infinity at quarter turns.'],
  asin: ['Inverse sine: given a sine value (-1..1), gives back the angle.'],
  acos: ['Inverse cosine: given a cosine value (-1..1), gives back the angle. acos(dot(a, b)) is the angle between two unit vectors.'],
  atan: ['Arctangent: gives an angle. With two inputs, atan(y, x) gives the angle of the point (x, y) around the centre, from -π to π. Great for radial patterns.', 'float angle = atan(p.y, p.x);'],
  pow: ['Power: pow(x, n) multiplies x by itself n times. On 0..1 values, a big n pushes things toward 0 (tighter, sharper), a small n pushes toward 1.', 'float spec = pow(ndl, 32.0);  // tight highlight'],
  exp: ['e (≈2.718) to the power x. Used for smooth falloffs, e.g. fog: exp(-distance).'],
  exp2: ['2 to the power x. exp2(3.0) = 8.0.'],
  log: ['Natural logarithm: the opposite of exp.'],
  log2: ['Base-2 logarithm: the opposite of exp2. log2(8.0) = 3.0.'],
  sqrt: ['Square root: the number that, multiplied by itself, gives x. sqrt(9.0) = 3.0.'],
  inversesqrt: ['1 / sqrt(x). Fast on GPUs, used inside normalize.'],
  abs: ['Absolute value: removes the minus sign. abs(-0.3) = 0.3. On a centred coordinate, it mirrors one side onto the other.', 'p = abs(p);  // mirror into one corner'],
  sign: ['Gives -1 for negative numbers, 0 for zero, 1 for positive ones.'],
  floor: ['Rounds down to the whole number below. floor(2.7) = 2.0. floor(uv * 4.0) tells you which of 4 tiles you are in.', 'vec2 cell = floor(uv * 4.0);'],
  ceil: ['Rounds up to the whole number above. ceil(2.1) = 3.0.'],
  round: ['Rounds to the nearest whole number.'],
  trunc: ['Cuts off the decimals (towards zero).'],
  fract: ['Keeps only the part after the decimal point. fract(2.7) = 0.7. It makes things repeat: fract(uv * 4.0) gives 4 tiles, each going 0..1.', 'vec2 g = fract(uv * 4.0);  // 4×4 repeating tiles'],
  mod: ['Remainder after division: mod(x, y) wraps x back into 0..y. mod(7.0, 3.0) = 1.0. Like fract, it makes things repeat.', 'float stripe = mod(floor(uv.x * 8.0), 2.0);'],
  min: ['Gives the smaller of the two values. min(x, 1.0) never lets x go above 1. With two shape distances, min merges the shapes.'],
  max: ['Gives the bigger of the two values. max(x, 0.0) never lets x go below 0 (cuts off negatives, like in lighting).', 'float ndl = max(dot(N, L), 0.0);'],
  clamp: ['Keeps a value inside a range: clamp(x, lo, hi). Anything below lo becomes lo, anything above hi becomes hi.', 'float t = clamp(x, 0.0, 1.0);'],
  mix: ['Blends between two values: mix(a, b, t). t = 0 gives a, t = 1 gives b, t = 0.5 gives halfway. Called "lerp" in HLSL and Unreal.', 'col = mix(blue, orange, uv.x);'],
  step: ['A hard on/off switch: step(edge, x) is 0 when x is below edge, 1 when x is at or above it. Makes sharp edges.', 'float right = step(0.5, uv.x);  // 0 on the left, 1 on the right'],
  smoothstep: ['A soft on/off switch: smoothstep(a, b, x) is 0 below a, 1 above b, and fades smoothly in between. Makes soft edges.', 'float m = smoothstep(0.4, 0.5, d);'],
  length: ['The length of a vector: how far the point is from (0, 0). length(uv - 0.5) is the distance to the centre, the base of every circle.', 'float d = length(uv - 0.5);'],
  distance: ['The distance between two points. Same as length(a - b).'],
  dot: ['Dot product: multiplies two vectors part by part and adds the results. For two unit vectors it says how much they point the same way: 1 = same direction, 0 = at right angles, -1 = opposite. The heart of lighting.', 'float ndl = dot(N, L);'],
  cross: ['Cross product: gives a vector at right angles to both inputs (3D only). Used to build tangent frames.'],
  normalize: ['Keeps the direction but makes the length exactly 1 (a "unit vector"). Directions must be normalized before dot products mean anything.', 'vec3 L = normalize(lightPos - P);'],
  reflect: ['Bounces a direction off a surface like a mirror: reflect(I, N), with I the incoming direction and N the surface normal.', 'vec3 R = reflect(-L, N);'],
  refract: ['Bends a direction as it enters glass or water (refraction).'],
  faceforward: ['Flips a normal so it faces the viewer.'],
  texture2D: ['Reads a texture: gives the colour (vec4) of the image at position uv. uv (0,0) is the bottom-left of the image, (1,1) the top-right.', 'vec3 c = texture2D(uTex, uv).rgb;'],
  texture: ['Reads a texture (newer GLSL name for texture2D): gives the colour at position uv.'],
  textureCube: ['Reads a cube map with a 3D direction, e.g. the sky colour in a reflection direction.'],
  radians: ['Converts degrees to radians, the angle unit sin/cos/rot use. radians(180.0) = π ≈ 3.14.', 'p = rot(radians(45.0)) * p;'],
  degrees: ['Converts radians to degrees.'],
  fwidth: ['How much a value changes from one pixel to the next. Used to make edges exactly one pixel soft (anti-aliasing).'],
  dFdx: ['How much a value changes from this pixel to the one to its right. The GPU gets it for free by comparing 2×2 pixel groups.'],
  dFdy: ['How much a value changes from this pixel to the one above.'],
  transpose: ['Flips a matrix over its diagonal.'],
  inverse: ['The matrix that undoes this one.'],
  any: ['True if any part of a bool vector is true.'],
  all: ['True only if every part of a bool vector is true.'],
  // HLSL / engine spellings
  lerp: ['HLSL / Unreal name for mix: lerp(a, b, t) blends from a (t = 0) to b (t = 1).'],
  frac: ['HLSL name for fract: keeps only the part after the decimal point.'],
  tex2D: ['Old HLSL / Cg way to read a texture: tex2D(tex, uv). Same as texture2D.'],
  mul: ['HLSL matrix multiply: mul(M, v) transforms vector v by matrix M (GLSL just writes M * v).'],
  ddx: ['HLSL name for dFdx: change from this pixel to its right neighbour.'],
  ddy: ['HLSL name for dFdy: change from this pixel to the one above.'],
  rsqrt: ['HLSL name for inversesqrt: 1 / sqrt(x).'],
  fmod: ['HLSL remainder. Careful: unlike GLSL mod, it keeps the sign for negative numbers.'],
  atan2: ['HLSL name for two-input atan: atan2(y, x) gives the angle of the point (x, y).'],
  // this app's prelude (available in every shader here)
  saturate: ['Clamps between 0 and 1: saturate(x) = clamp(x, 0.0, 1.0). Built into HLSL/Unreal; this app adds it to GLSL too.', 'float ndl = saturate(dot(N, L));'],
  remap: ['Re-maps a value from one range to another: remap(x, a, b, c, d) turns a..b into c..d. (A helper this app provides.)', 'float t = remap(x, -1.0, 1.0, 0.0, 1.0);'],
  hash: ['A "random number" helper: gives a number between 0 and 1 that looks random but is always the same for the same input. Feed it a cell id to give each cell its own random value. (Helper this app provides.)', 'float r = hash(floor(uv * 8.0));'],
  hash2: ['Like hash, but gives 2 random numbers (a vec2) between 0 and 1, e.g. a random position inside a cell. (Helper this app provides.)'],
  grad2: ['Gives a random direction (a unit vec2) for a grid point. Used inside gradient noise. (Helper this app provides.)'],
  vnoise: ['Value noise: smooth random blobs, a number between 0 and 1 that changes gently as you move. Random values at grid corners, blended smoothly. (Helper this app provides.)', 'float n = vnoise(uv * 6.0);'],
  gnoise: ['Gradient (Perlin-style) noise: smooth random hills, between about 0 and 1. Looks more natural than value noise. (Helper this app provides.)', 'float n = gnoise(uv * 6.0);'],
  fbm: ['Fractal noise ("fractional Brownian motion"): several layers of noise stacked, each one smaller and fainter. Gives detailed, natural looks: clouds, rock, fire. (Helper this app provides.)', 'float n = fbm(uv * 4.0);'],
  voronoi: ['Cell noise: the distance to the nearest of many random points. Gives cells, cracks, scales, caustics. (Helper this app provides.)', 'float d = voronoi(uv * 5.0);'],
  rot: ['Makes a 2D rotation matrix for an angle in radians. Multiply a point by it to rotate the point around (0, 0). (Helper this app provides.)', 'p = rot(uTime) * p;'],
  sdCircle: ['Signed distance to a circle: negative inside, 0 on the edge, positive outside. sdCircle(p, r) = length(p) - r. (Helper this app provides.)', 'float d = sdCircle(p, 0.3);'],
  sdBox: ['Signed distance to a box (rectangle) centred at (0, 0) with half-size b: negative inside, 0 on the edge, positive outside. (Helper this app provides.)', 'float d = sdBox(p, vec2(0.3, 0.2));'],
  sdSegment: ['Signed distance to a line segment from a to b. Use it to draw lines and capsules. (Helper this app provides.)'],
  sphereNormal: ['Fakes a sphere on a flat quad: gives the normal of a ball (xyz) and a mask (w = 1 inside the ball). Lets 2D lessons light a 3D-looking ball. (Helper this app provides.)'],
  hsv2rgb: ['Converts a colour from HSV (hue, saturation, value) to RGB. Hue goes 0..1 around the colour wheel. (Helper this app provides.)', 'col = hsv2rgb(vec3(uv.x, 1.0, 1.0));  // rainbow'],
  rgb2hsv: ['Converts an RGB colour to HSV (hue, saturation, value).'],
  luma: ['Brightness of a colour as people see it: green counts most, blue least. Gives one number (grey value). (Helper this app provides.)', 'float grey = luma(col);'],
  checker: ['A checkerboard: 0 or 1 depending on which square uv is in, with n squares per side. (Helper this app provides.)'],
  smin: ['Smooth minimum: like min, but blends two shapes together with a soft, gooey join instead of a sharp crease.'],
  Sample: ['HLSL texture read: tex.Sample(sampler, uv) gives the colour at uv.'],
};

// ------------------------------------------------------------------ built-in / app-provided variables
const BUILTIN_VARS = {
  gl_FragColor: 'The output of a fragment shader: the final colour (vec4: r, g, b, alpha) of this pixel.',
  gl_FragCoord: 'The position of the current pixel on the screen, in pixels (bottom-left = 0,0). gl_FragCoord.xy / uRes gives 0..1 coordinates.',
  gl_Position: 'The output of a vertex shader: where this vertex lands on screen (in "clip space", a vec4).',
  gl_FrontFacing: 'True if we are looking at the front side of the triangle, false for the back (inside) side.',
  gl_PointSize: 'Size in pixels of a point when drawing points.',
  PI: 'The number π ≈ 3.14159: half a turn, in radians.',
  TAU: 'The number 2π ≈ 6.283: one full turn, in radians. sin(x * TAU) makes one wave per unit of x.',
};

// Variables this app's shader template gives you (see renderer.js)
const APP_VARS = {
  uv: 'The pixel\'s position on the surface, from (0, 0) at the bottom-left to (1, 1) at the top-right. uv.x goes left → right, uv.y goes bottom → top. The starting point of almost every effect.',
  col: 'The colour this pixel will get (r, g, b), each 0..1. It starts black; whatever you put in col is what you see.',
  alpha: 'The opacity of this pixel: 1 = solid, 0 = invisible. Used when blending.',
  N: 'The surface normal: a direction of length 1 that points straight out of the surface at this pixel. Lighting is all about comparing it with other directions.',
  P: 'The 3D position of this pixel in the world.',
  pos: 'The position of the vertex (in a vertex shader). Change it and the mesh changes shape.',
  normal: 'The normal of the vertex: the direction pointing straight out of the surface.',
  uTime: 'Time in seconds since the shader started. It keeps growing; plug it in to make things move.',
  uRes: 'The size of the canvas in pixels (width, height).',
  uMouse: 'Where the mouse / finger is, 0..1.',
  uTex: 'A texture (image) given to the shader, read with texture2D(uTex, uv).',
  uCamPos: 'The camera\'s position in the world.',
  uModel: 'The model matrix: moves, rotates and scales the object from its own space into the world.',
  uView: 'The view matrix: re-expresses world positions as seen from the camera.',
  uProj: 'The projection matrix: squashes the camera view onto the flat screen (adds perspective).',
  uMVP: 'Model × View × Projection in one matrix: takes a mesh position all the way to the screen.',
  vUv: 'The uv coordinates handed from the vertex shader to the fragment shader (a varying).',
  vNormal: 'The normal handed from the vertex shader to the fragment shader (a varying), blended across the triangle.',
  vWorld: 'The world position handed from the vertex shader to the fragment shader (a varying).',
  vColor: 'The vertex colour handed from the vertex shader to the fragment shader (a varying).',
  aPos: 'The vertex position, read from the mesh (an attribute).',
  aUv: 'The vertex uv coordinates, read from the mesh (an attribute).',
  // bottled-liquid series
  uFill: 'How full the bottle is: the height of the liquid line, measured from the bottle\'s pivot (a uniform set by the material).',
  uFill01: 'How full the bottle is, as 0 (empty) .. 1 (full) (a uniform).',
  vRel: 'The world position of this point minus the bottle\'s pivot: "where am I, relative to the bottle\'s centre?". Computed in the vertex shader and handed down (a varying).',
  vAbove: 'How far this point is above the liquid surface. Computed per vertex; positive means "above the liquid → discard".',
  vWob: 'The wobble (surface tilt along x and z) handed from the vertex shader to the fragment shader.',
  uWobble: 'The slosh: how much the liquid surface tilts along x and along z. A script updates it every frame from the bottle\'s motion.',
  uSquash: 'How much the bottle is squashed (the jelly jiggle).',
  uFoam: 'How thick the foam band on top of the liquid is.',
  uThickness: 'How thick the glass / rim is.',
  uRipple: 'How strong the small ripples on the liquid surface are.',
  uBoba: 'Settings for the boba pearls.',
  uRamp: 'A ramp texture: a strip of colours that a 0..1 value picks from.',
  uScene: 'The rendered scene as a texture (used by post-processing).',
  uNoise: 'A noise texture.',
  uPal: 'A palette texture: a strip of colours to pick from with a 0..1 value.',
  uMask: 'A mask texture: white where the effect should happen, black where it shouldn\'t.',
  uNormalMap: 'A normal map: a texture whose colours store tiny surface directions (bumps) for lighting.',
};

// Common names in the lessons. "Usually …" because a snippet may use them differently.
const COMMON = {
  p: 'a point / position, often uv re-centred so (0, 0) is the middle',
  d: 'a distance, e.g. how far the pixel is from a shape (negative = inside)',
  c: 'a colour, or the centre of a shape',
  t: 'a 0..1 blend amount (as in mix(a, b, t)), or a time value',
  n: 'a noise value, or a normal',
  a: 'the first of two values (a and b), or an angle',
  b: 'the second of two values (a and b)',
  L: 'the light direction: a unit vector pointing from the surface toward the light',
  V: 'the view direction: a unit vector pointing from the surface toward the camera (eye)',
  H: 'the half vector: halfway between L and V, used for Blinn-Phong highlights',
  R: 'a reflected direction (from reflect())',
  T: 'the tangent: a direction along the surface (follows the texture\'s u / x direction)',
  B: 'the bitangent: the other direction along the surface (follows the texture\'s v / y direction)',
  TBN: 'the tangent-space matrix built from T, B and N: converts a normal-map direction into a world direction',
  M: 'a matrix',
  w: 'a width, or a weight',
  s: 'a scale, a size, or a sine value',
  i: 'a loop counter, or the integer (cell) part of a position',
  k: 'a tuning constant (how strong / how soft)',
  m: 'a mask: 1 where something is, 0 where it isn\'t',
  q: 'a second, modified point (a moved / rotated copy of p)',
  g: 'a grid / tile-local coordinate (0..1 inside each tile)',
  id: 'which tile / cell this pixel is in (from floor), used to give each cell its own random value',
  cell: 'which tile / cell this pixel is in, or the local position inside it',
  x: 'a horizontal value, or a generic input',
  y: 'a vertical value, or a result',
  h: 'a height, or a random hash value',
  f: 'a fractional (0..1 repeating) part, or a result value',
  r: 'a radius, or a random value',
  e: 'a small offset (epsilon) or an edge value',
  o: 'an offset',
  u: 'a smoothed blend factor, or the horizontal texture coordinate',
  v: 'a value or the vertical texture coordinate',
  l: 'a length',
  dx: 'a small change along x (an offset to the neighbour on the right)',
  dy: 'a small change along y (an offset to the neighbour above)',
  dt: 'delta time: how many seconds passed since the last frame',
  dA: 'the distance to shape A',
  dB: 'the distance to shape B',
  d1: 'the distance to the first shape',
  d2: 'the distance to the second shape',
  F0: 'the reflectivity of the surface when looked at straight on (Fresnel)',
  F1: 'the distance to the closest point (cell noise)',
  F2: 'the distance to the second-closest point (cell noise)',
  rim: 'a rim / Fresnel glow: bright at the object\'s silhouette, where the surface turns away from the camera',
  albedo: 'the base colour of the surface (its colour without any lighting)',
  heat: 'a 0..1 "temperature" used to pick fire / glow colours',
  edge: 'an edge mask: bright on the border of something',
  surface: 'the height of the liquid surface at this point',
  keep: 'a mask: 1 = keep the pixel, 0 = throw it away',
  hdr: 'a colour in high dynamic range (values may go above 1)',
  ndl: 'N·L: dot(normal, light direction), how directly the light hits the surface (1 = head-on, 0 = grazing)',
  base: 'the base colour before effects are added',
  depth: 'a depth: how far away / how deep something is',
  band: 'a band (stripe) mask, or the index of a toon band',
  glow: 'an added glow amount or colour',
  lin: 'a colour in linear space (the space where light maths is correct)',
  off: 'an offset',
  offset: 'how far something is shifted',
  pivot: 'the pivot point: the object\'s centre / origin',
  dir: 'a direction (usually a unit vector)',
  rel: 'a position relative to some origin (e.g. the pivot)',
  frame: 'which frame of an animation / flipbook to show',
  spec: 'the specular highlight (the shiny spot)',
  hex: 'a hexagon distance or hex-grid coordinate',
  foam: 'a foam mask (white froth on the edge of liquid)',
  water: 'a water colour or water mask',
  vig: 'a vignette: darkening toward the edges of the screen',
  phase: 'where in its cycle a wave is (an offset added inside sin)',
  mask: 'a mask: 1 where something is, 0 where it isn\'t',
  lines: 'a mask of lines',
  flow: 'a flow direction / flow-map value that pushes uv around',
  above: 'how far the pixel is above the liquid surface (positive = above → discard)',
  side: 'which side of a line / surface we are on',
  pulse: 'a value going up and down over time',
  amount: 'how strong the effect is (0 = off, 1 = full)',
  tint: 'a colour multiplied on top to tint',
  ring: 'a ring mask',
  amb: 'ambient light: a little constant light so shadows aren\'t pitch black',
  ambient: 'ambient light: a little constant light so shadows aren\'t pitch black',
  diffuse: 'diffuse (matte) lighting: brightness from how directly light hits the surface',
  specular: 'the specular highlight (the shiny spot)',
  shininess: 'how tight the highlight is (bigger = smaller, sharper, shinier)',
  top: 'the top value / colour',
  bottom: 'the bottom value / colour',
  tex: 'a colour read from a texture',
  texel: 'one pixel of a texture, or the size of one (1 / texture size)',
  light: 'the light amount or light direction',
  lightCol: 'the colour of the light',
  tilt: 'the tilt of the liquid surface / object',
  height: 'a height value',
  scene: 'the colour of the rendered scene',
  local: 'a position in local (object) space',
  speed: 'how fast something moves',
  sky: 'the sky colour',
  amp: 'amplitude: how big a wave is (how far up and down it goes)',
  aspect: 'the aspect ratio: width / height',
  hsv: 'a colour in HSV (hue, saturation, value)',
  vel: 'a velocity (speed + direction)',
  velocity: 'a velocity (speed + direction)',
  acc: 'an acceleration (how fast the velocity changes)',
  srgb: 'a colour in sRGB (the gamma-encoded space images are stored in)',
  strength: 'how strong the effect is',
  wob: 'the wobble / slosh: how much the liquid surface tilts along x and z',
  damping: 'how quickly a motion dies down',
  stiffness: 'how strongly a spring pulls back',
  fill: 'how full the bottle is',
  slope: 'how much the surface rises per step',
  shadow: 'a shadow amount, or the shadow colour',
  lit: 'how lit the pixel is, or the lit colour',
  up: 'the "up" direction (0, 1, 0)',
  toCam: 'the direction from the surface to the camera',
  worldPos: 'the position in world space',
  position: 'a position',
  time: 'a time value',
  angle: 'an angle (in radians)',
  radius: 'a radius',
  center: 'the centre point',
  centre: 'the centre point',
  sum: 'a running total',
  weight: 'how much this sample counts',
  blur: 'a blurred colour',
  threshold: 'the cut-off value',
  exposure: 'how bright the image is made before tone mapping',
  bloom: 'the bloom (glow around bright areas)',
  noise: 'a noise value',
  warp: 'a warp offset that distorts coordinates',
  bend: 'how much something bends',
  crack: 'a crack mask',
  hgt: 'a height',
  cube: 'a cube shape / mask',
  surfN: 'the normal of the (fake) liquid surface',
  squash: 'how much the object is squashed',
  bubble: 'a bubble mask',
  pearl: 'a boba pearl mask',
  ripple: 'a small wave on the surface',
  liquid: 'the liquid colour or mask',
  colour: 'a colour', color: 'a colour',
  red: 'the colour red', green: 'the colour green', blue: 'the colour blue', yellow: 'the colour yellow',
  orange: 'the colour orange', white: 'the colour white', black: 'the colour black', cyan: 'the colour cyan',
  pink: 'the colour pink', purple: 'the colour purple', navy: 'the colour navy blue', brown: 'the colour brown',
  grey: 'a grey colour', gray: 'a grey colour', gold: 'the colour gold', warm: 'a warm colour', cool: 'a cool colour',
};

// Unreal / engine names that show up in the engine-side snippets
const ENGINE = {
  Lerp: 'Unreal material node: blends A and B by Alpha (same as mix / lerp).',
  Saturate: 'Unreal material node: clamps to 0..1.',
  Dot: 'Unreal material node: dot product.',
  Clamp: 'Clamps a value between a min and a max (Unreal node / Blueprint function).',
  Frac: 'Unreal material node: keeps the part after the decimal point (same as fract).',
  OneMinus: 'Unreal material node: 1 − x. Flips a 0..1 value (black ↔ white).',
  ComponentMask: 'Unreal material node: picks some channels (R, G, B, A) of a value, like a swizzle.',
  AppendVector: 'Unreal material node: glues values together into a bigger vector (two floats → a float2).',
  TexCoord: 'Unreal material node: the mesh\'s uv coordinates.',
  TextureSample: 'Unreal material node: reads a texture at a uv.',
  VertexInterpolator: 'Unreal material node: computes what goes into it per vertex and hands it to the pixel shader (a varying).',
  AbsoluteWorldPosition: 'Unreal material node: this pixel\'s position in the world.',
  ObjectPosition: 'Unreal material node: the object\'s pivot position in the world.',
  WPO: 'World Position Offset: Unreal\'s material input that moves vertices (a vertex shader in node form).',
  OpacityMask: 'Unreal material input: pixels where it is below the clip value are discarded (cut out).',
  VertexNormalWS: 'Unreal material node: the vertex normal in world space.',
  GraphBuilder: 'Unreal\'s Render Dependency Graph builder: you add render passes to it.',
  Tick: 'Unreal\'s per-frame update: Event Tick runs once every frame.',
  DeltaSeconds: 'Seconds since the last frame (dt).',
};
const ENGLISH = new Set(('the a an of and or to in on at by for from with without is are be it its this that these those then than when only not no yes per each every one two first second same many can may must will so as if all both different take pay they we you your our here there what which how why where also just more less most least very too into onto over under after before up down left right always never ' +
  'value number pixel pixels vertex vertices fragment shader shaders material runs times cost shaded area image average layers groups divergent branches bit platforms build hitches variant variants compiles runtime memory far near order opaque box correct blends stops soft cheaper bright result printed closest wins front separation fight rock world model matrix camera identity unchanged draw pass passes patch test match lower old differs negatives code node clamped field grading ratio row tangent count constant').split(' '));

// ------------------------------------------------------------------ operators & punctuation
const OPS = {
  '=': 'Assign: store the value on the right into the name on the left.',
  '+': 'Add. On vectors it adds part by part: (1, 2) + (3, 4) = (4, 6). On colours it brightens.',
  '-': 'Subtract (or, in front of a value, flip its sign). uv - 0.5 moves the origin to the centre.',
  '*': 'Multiply. On vectors it multiplies part by part. On a colour it darkens or tints; uv * 4.0 zooms out to 4 repeats. matrix * vector transforms the vector.',
  '/': 'Divide.',
  '%': 'Remainder (integers only in GLSL; use mod() for floats).',
  '+=': 'Add to it: x += 1.0 means x = x + 1.0.',
  '-=': 'Subtract from it: x -= 1.0 means x = x - 1.0.',
  '*=': 'Multiply it: x *= 2.0 means x = x * 2.0.',
  '/=': 'Divide it: x /= 2.0 means x = x / 2.0.',
  '++': 'Add 1. i++ means i = i + 1 (typical in loops).',
  '--': 'Subtract 1.',
  '==': 'Is equal? Gives true or false. (Risky with floats: tiny rounding errors make them rarely exactly equal.)',
  '!=': 'Is NOT equal? Gives true or false.',
  '<': 'Is less than? Gives true or false.',
  '>': 'Is greater than? Gives true or false.',
  '<=': 'Is less than or equal? Gives true or false.',
  '>=': 'Is greater than or equal? Gives true or false.',
  '&&': 'AND: true only if both sides are true.',
  '||': 'OR: true if at least one side is true.',
  '!': 'NOT: turns true into false and false into true.',
  '?': 'Part of "condition ? a : b": gives a if the condition is true, otherwise b. A one-line if.',
  ':': 'Part of "condition ? a : b": the value after it is used when the condition is false.',
  '.': 'Dot: reaches inside a value. On a vector, picks its parts (.x, .rgb, .xy …).',
  ',': 'Separates values in a list, e.g. the parts of vec3(1.0, 0.5, 0.0) or the inputs of a function.',
  ';': 'Ends a statement, like a full stop ends a sentence. Every instruction in GLSL ends with one.',
  '(': 'Opens a group: the inputs of a function call, or a part of a formula computed first.',
  ')': 'Closes a group opened by "(".',
  '{': 'Opens a block of code (the body of a function, an if or a loop).',
  '}': 'Closes a block of code opened by "{".',
  '[': 'Opens an index: picks one item of an array or one column of a matrix.',
  ']': 'Closes an index.',
  '×': 'Times (multiply), written the maths way.',
  '−': 'Minus, written the maths way.',
  '→': 'Arrow: "becomes" / "gives".',
  '·': 'Dot product (or multiply), written the maths way.',
  '<<': 'Shift bits left (integers).',
  '>>': 'Shift bits right (integers).',
  '->': 'C++: reach inside the object this pointer points to.',
  '::': 'C++: names something that lives inside a class or namespace.',
  '&': 'Bitwise AND (integers), or a reference in C++.',
  '|': 'Bitwise OR (integers).',
  '^': 'Bitwise XOR (integers).',
  '~': 'Bitwise NOT (integers).',
};

// ------------------------------------------------------------------ helpers
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const code = (s) => `<code>${esc(s)}</code>`;
const TYPE_RE = Object.keys(TYPES).filter((t) => t !== 'void').join('|');
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** "uFoamColour" → "foam colour", "lastVel" → "last vel", "TiltVelX" → "tilt vel x" */
function words(name) {
  return name
    .replace(/^[uva](?=[A-Z])/, '')
    .replace(/_/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .toLowerCase().trim();
}

function typeLine(type) {
  const t = TYPES[type];
  return t ? `It is ${/^[aeiou]/.test(type) ? 'an' : 'a'} ${code(type)}: ${t[0]}.` : `Its type is ${code(type)}.`;
}

const SWZ = /^([xyzw]{1,4}|[rgba]{1,4}|[stpq]{1,4})$/;
const PART = { x: 'x', y: 'y', z: 'z', w: 'w', r: 'red', g: 'green', b: 'blue', a: 'alpha', s: 's', t: 't', p: 'p', q: 'q' };
function swizzle(w) {
  const parts = [...w].map((ch) => PART[ch]);
  const n = parts.length;
  let what = n === 1 ? `one number: the <b>${parts[0]}</b> part` : `a vec${n} made of the parts <b>${parts.join(', ')}</b> (in that order)`;
  const set = /[rgba]/.test(w) ? 'colour (r g b a)' : /[stpq]/.test(w) ? 'texture (s t p q)' : 'position (x y z w)';
  let extra = '';
  if (n > 1 && new Set(w).size < n) extra = ' Letters can repeat: the same part is copied several times.';
  else if (n > 1 && w !== 'xyzw'.slice(0, n) && w !== 'rgba'.slice(0, n) && w !== 'stpq'.slice(0, n)) extra = ' The order is shuffled compared to the original, so parts swap places.';
  return `A <b>swizzle</b>: picks parts of the vector before the dot. ${code('.' + w)} gives ${what}. Uses the ${set} letters; x=r=s, y=g=t, z=b=p, w=a=q are the same slots.${extra}`;
}

/** Search the snippet for what it says about `name`. */
function context(name, src) {
  const n = reEsc(name);
  const lines = src.split('\n');
  const out = { };
  const lineOf = (re) => lines.find((l) => re.test(l.replace(/\/\/.*$/, '')));
  const commentOn = (line) => { const m = line && line.match(/\/\/\s*(.+)$/); return m ? m[1].trim() : null; };
  // function definition: "float name(…) {" (a prototype ending in ";" doesn't count)
  let m, line;
  if ((m = src.match(new RegExp(`\\b(${TYPE_RE}|void)\\s+${n}\\s*\\(([^)]*)\\)\\s*\\{`)))) {
    out.fn = { ret: m[1], params: m[2].trim() };
    out.comment = commentOn(lineOf(new RegExp(`\\b(?:${TYPE_RE}|void)\\s+${n}\\s*\\(`)));
    return out;
  }
  // qualified declaration: "uniform float name;"
  const qRe = new RegExp(`\\b(uniform|varying|attribute|const|in|out)\\s+(?:(?:highp|mediump|lowp)\\s+)?(${TYPE_RE})\\s+${n}\\b`);
  if ((line = lineOf(qRe))) {
    m = line.match(qRe);
    out.qual = m[1]; out.type = m[2]; out.comment = commentOn(line);
    const v = line.replace(/\/\/.*$/, '').match(new RegExp(`\\b${n}\\s*=\\s*([^;]+);`));
    if (v) out.value = v[1].trim();
    return out;
  }
  // #define NAME value
  if ((m = src.match(new RegExp(`#define\\s+${n}\\s+([^\\n]+)`)))) { out.define = m[1].replace(/\/\/.*$/, '').trim(); return out; }
  // parameter of a function: "(vec2 p, float r)"
  const pRe = new RegExp(`[(,]\\s*(?:in\\s+|out\\s+|inout\\s+)?(${TYPE_RE})\\s+${n}\\s*[,)]`);
  if ((line = lineOf(pRe)) && (m = line.match(pRe))) {
    const fm = line.match(new RegExp(`\\b(?:${TYPE_RE}|void)\\s+(\\w+)\\s*\\(`));
    out.param = { type: m[1], fn: fm ? fm[1] : null };
    out.comment = commentOn(line);
    return out;
  }
  // local declaration: "float name = …;" or "float a = …, name = …;" or "vec2 name;"
  const dRe = new RegExp(`\\b(${TYPE_RE})\\s+(?:(?:[^;{}()]|\\([^()]*\\))*?,\\s*)?${n}\\s*(=|;|,)`);
  if ((line = lineOf(dRe)) && (m = line.match(dRe))) {
    out.type = m[1]; out.comment = commentOn(line);
    const v = line.replace(/\/\/.*$/, '').match(new RegExp(`\\b${n}\\s*=\\s*((?:[^;,()]|\\((?:[^()]|\\([^()]*\\))*\\))+)`));
    if (v) out.value = v[1].trim();
    // for-loop counter
    if (/\bfor\s*\(/.test(line) && new RegExp(`for\\s*\\(\\s*(?:${TYPE_RE})\\s+${n}\\b`).test(line)) out.loop = true;
    return out;
  }
  // assigned without a declaration in this snippet: "name = …;" "name += …"
  const aRe = new RegExp(`(?:^|[;{}\\s])${n}(?:\\.[xyzwrgba]+)?\\s*([-+*/]?=)(?!=)\\s*([^;]+);`);
  if ((line = lineOf(aRe)) && (m = line.replace(/\/\/.*$/, '').match(aRe))) {
    out.assigned = { op: m[1], value: m[2].trim() }; out.comment = commentOn(line);
  }
  // a comment that mentions it ("// name: …")
  if (!out.comment) {
    const cm = lines.find((l) => new RegExp(`\\b${n}\\b[^/]*//`).test(l));
    if (cm) out.comment = commentOn(cm);
  }
  return out;
}

function conventionHint(name) {
  if (/^u[A-Z]/.test(name)) return `Names starting with <b>u</b> are <b>uniforms</b> by convention: values set from outside the shader (material parameters, sliders, the game), the same for every pixel. This one reads "${esc(words(name))}".`;
  if (/^v[A-Z]/.test(name)) return `Names starting with <b>v</b> are <b>varyings</b> by convention: values computed in the vertex shader and passed (smoothly blended across each triangle) to the fragment shader. This one reads "${esc(words(name))}".`;
  if (/^a[A-Z]/.test(name)) return `Names starting with <b>a</b> are <b>attributes</b> by convention: per-vertex data from the mesh. This one reads "${esc(words(name))}".`;
  if (/^[A-Z][A-Z0-9_]+$/.test(name) && name.length > 2) return 'Written in ALL CAPS: by convention a constant or a macro (a fixed value / text replacement).';
  return null;
}

// two bare words side by side only happen in prose, never in GLSL (types/keywords excluded)
const isWord = (t) => !!t && t.c === 'id' && !TYPES[t.t] && !KEYWORDS[t.t];

// ------------------------------------------------------------------ main entry
/**
 * @param {Array<{t:string,c:string}>} toks  all tokens of the snippet (no whitespace)
 * @param {number} i  index of the clicked token
 * @param {string} src  the full snippet text
 */
export function explainToken(toks, i, src) {
  const tok = toks[i];
  const w = tok.t;
  const prev = toks[i - 1], next = toks[i + 1];

  if (tok.c === 'com') {
    return { word: '//', kind: 'Comment', html: '<p>A <b>comment</b>: a note for humans. Everything after <code>//</code> on the line is ignored by the GPU.</p>' + (w.length > 3 ? `<p class="dim">This one says: ${esc(w.replace(/^\/\/\s*/, ''))}</p>` : '') };
  }
  if (tok.c === 'str') return { word: w, kind: 'Text (string)', html: '<p>A piece of <b>text</b> in quotes. Shaders don\'t use text; this is engine / script code (C++, C#, Blueprint…), where it is usually a name or a message.</p>' };
  if (tok.c === 'blank') return { word: '?', kind: 'Blank', html: '<p>A <b>blank</b> to fill in: pick a token below.</p>' };

  if (tok.c === 'num') {
    const isFloat = /[.e]/.test(w);
    let html = `<p>A <b>number</b>${isFloat ? ' (a float)' : ''}.</p>`;
    if (isFloat) html += '<p>The decimal point makes it a <b>float</b>. In GLSL, <code>1</code> and <code>1.0</code> are different types: write <code>1.0</code> when mixing with floats, or the compiler may complain.</p>';
    else if (prev && /^(<|<=|>|>=|=)$/.test(prev.t) && toks.slice(Math.max(0, i - 12), i).some((x) => x.t === 'for')) html += '<p>No decimal point: an <b>int</b> (whole number), here part of a loop count.</p>';
    else html += '<p>No decimal point: a whole number (<b>int</b>). In shader maths you usually want floats like <code>' + esc(w) + '.0</code>.</p>';
    const v = parseFloat(w);
    if (v === 0.5 && isFloat) html += '<p class="dim">0.5 is the middle of the 0..1 range (e.g. the centre of uv).</p>';
    if (Math.abs(v - 3.14159) < 0.001) html += '<p class="dim">That\'s π (pi), half a turn in radians.</p>';
    if (Math.abs(v - 6.28318) < 0.001) html += '<p class="dim">That\'s 2π (tau), a full turn in radians.</p>';
    if (Math.abs(v - 2.2) < 1e-6) html += '<p class="dim">2.2 is the classic gamma value used to convert between sRGB and linear colour.</p>';
    return { word: w, kind: 'Number', html };
  }

  if (tok.c === 'op') {
    let d = OPS[w];
    if (w === '.' && next && SWZ.test(next.t)) d = `Dot: reaches inside the vector before it. Here it picks ${code('.' + next.t)}.`;
    if (w === '-' && (!prev || /^[(=,+\-*/<>?:]$|^(return)$/.test(prev.t))) d = 'Minus sign in front of a value: flips its sign (positive ↔ negative). -L points the opposite way to L.';
    if (w === '*' && prev && /^(rot|M|TBN|uModel|uView|uProj|uMVP)$/.test(prev.t)) d = 'Matrix × vector: transforms the vector (rotates / scales / moves it).';
    return { word: w, kind: 'Symbol', html: `<p>${d || 'A symbol that is part of the code\'s grammar.'}</p>` };
  }
  if (tok.c === 'dir') {
    const k = KEYWORDS[w.replace(/\s+/g, '')];
    return { word: w, kind: 'Preprocessor', html: `<p>${k ? k[0] : 'A preprocessor instruction: handled before the shader is compiled.'}</p>`, ex: k && k[1] };
  }

  // ---- names
  // member after a dot: swizzle or property
  if (prev && prev.t === '.') {
    if (SWZ.test(w)) return { word: '.' + w, kind: 'Swizzle', html: `<p>${swizzle(w)}</p>`, ex: 'vec3 c = vec3(1.0, 0.5, 0.2);\nc.r    // 1.0\nc.gb   // vec2(0.5, 0.2)\nc.bgr  // vec3(0.2, 0.5, 1.0)' };
    const f = FUNCS[w];
    if (f) return { word: '.' + w, kind: 'Method', html: `<p>${f[0]}</p>` };
    return { word: '.' + w, kind: 'Member', html: `<p>A <b>member</b> of the thing before the dot: a value or function stored inside it. It reads "${esc(words(w))}".</p>` };
  }

  const ctx = context(w, src);
  const parts = [];
  let kind = 'Name';
  let ex = null;
  const calledHere = next && next.t === '(';

  if (TYPES[w]) {
    const t = TYPES[w];
    const isCtor = calledHere && w !== 'void';
    kind = 'Type';
    parts.push(`<p><b>${esc(w)}</b> is a type: ${t[0]}.</p>`, `<p>${t[1]}</p>`);
    if (isCtor) parts.push(`<p>Written with ( ) like here, it <b>builds</b> a ${esc(w)} from the values inside.${/^vec/.test(w) ? ` Give one value and it is copied into every part: ${code(w + '(0.5)')}.` : ''}</p>`);
    else if (toks[i + 1] && toks[i + 1].c === 'id') parts.push(`<p>Here it declares <b>${esc(toks[i + 1].t)}</b> as a ${esc(w)}.</p>`);
    ex = t[2];
    return { word: w, kind, html: parts.join(''), ex };
  }
  if (KEYWORDS[w]) {
    if (w === 'main') {
      kind = 'Function';
    } else kind = 'Keyword';
    return { word: w, kind, html: `<p>${KEYWORDS[w][0]}</p>`, ex: KEYWORDS[w][1] };
  }
  if (BUILTIN_VARS[w] && !ctx.type) return { word: w, kind: /^gl_/.test(w) ? 'Built-in variable' : 'Constant', html: `<p>${BUILTIN_VARS[w]}</p>` };

  // defined in this snippet as a function
  if (ctx.fn) {
    kind = 'Function (defined here)';
    parts.push(`<p><b>${esc(w)}</b> is a <b>function</b> written in this code: a reusable piece of maths.</p>`);
    parts.push(`<p>It takes ${ctx.fn.params ? code('(' + ctx.fn.params + ')') : 'no inputs'} and ${ctx.fn.ret === 'void' ? 'returns nothing' : `gives back a ${code(ctx.fn.ret)} (${(TYPES[ctx.fn.ret] || [''])[0]})`}.</p>`);
    if (ctx.comment) parts.push(`<p class="dim">Note in the code: ${esc(ctx.comment)}</p>`);
    if (FUNCS[w]) parts.push(`<p class="dim">${FUNCS[w][0]}</p>`);
    return { word: w, kind, html: parts.join('') };
  }
  if (FUNCS[w] && !ctx.type && !ctx.param) {
    kind = 'Built-in function';
    if (/Helper this app provides/.test(FUNCS[w][0])) kind = 'Helper function';
    else if (/HLSL|Unreal/.test(FUNCS[w][0])) kind = 'Function (HLSL)';
    return { word: w, kind, html: `<p>${FUNCS[w][0]}</p>`, ex: FUNCS[w][1] };
  }
  if (ctx.define) {
    return { word: w, kind: 'Constant (#define)', html: `<p><b>${esc(w)}</b> is defined at the top with <code>#define</code>: every time it appears, it is replaced by ${code(ctx.define)}.</p>` };
  }

  // a variable
  const known = APP_VARS[w];
  const common = COMMON[w];
  if (ctx.qual) {
    kind = { uniform: 'Uniform', varying: 'Varying', attribute: 'Attribute', const: 'Constant', in: 'Input', out: 'Output' }[ctx.qual];
    const what = {
      uniform: 'a <b>uniform</b>: a value set from outside the shader (a material parameter / slider), the same for every pixel',
      varying: 'a <b>varying</b>: computed per vertex in the vertex shader, then smoothly blended across the triangle and handed to the fragment shader',
      attribute: 'an <b>attribute</b>: per-vertex data that comes from the mesh',
      const: 'a <b>constant</b>: a fixed value that never changes',
      in: 'an <b>input</b> of this shader',
      out: 'an <b>output</b> of this shader',
    }[ctx.qual];
    parts.push(`<p><b>${esc(w)}</b> is ${what}.</p>`, `<p>${typeLine(ctx.type)}</p>`);
    if (ctx.value) parts.push(`<p>Its value: ${code(ctx.value)}</p>`);
  } else if (ctx.param) {
    kind = 'Function input';
    parts.push(`<p><b>${esc(w)}</b> is an <b>input</b> (parameter) of the function ${ctx.param.fn ? code(ctx.param.fn) : 'defined here'}: whoever calls the function chooses its value.</p>`, `<p>${typeLine(ctx.param.type)}</p>`);
  } else if (ctx.type) {
    kind = ctx.loop ? 'Loop counter' : 'Variable';
    if (ctx.loop) parts.push(`<p><b>${esc(w)}</b> is the <b>loop counter</b>: it counts the rounds of the for loop.</p>`);
    else parts.push(`<p><b>${esc(w)}</b> is a <b>variable</b> created in this code: a named box that holds a value.</p>`);
    parts.push(`<p>${typeLine(ctx.type)}</p>`);
    if (ctx.value && !ctx.loop) parts.push(`<p>It is set to: ${code(ctx.value)}</p>`);
  } else if (known) {
    kind = /^u[A-Z]/.test(w) ? 'Uniform' : /^v[A-Z]/.test(w) ? 'Varying' : /^a[A-Z]/.test(w) ? 'Attribute' : 'Given by the app';
    parts.push(`<p>${known}</p>`);
    if (!/^u[A-Z]/.test(w) && /^(uv|col|alpha|N|P|pos|normal)$/.test(w)) parts.push('<p class="dim">This app\'s shader template creates it for you, so lessons can skip the boilerplate.</p>');
  } else if (ENGINE[w]) {
    kind = 'Engine (Unreal)';
    parts.push(`<p>${ENGINE[w]}</p>`);
  } else if (/^(TRACE_|RDG_|SCOPED_)/.test(w)) {
    kind = 'Engine macro (Unreal)';
    parts.push('<p>An <b>Unreal Engine macro</b> for profiling: it marks a piece of work with a name so it shows up as a labelled block or counter in Unreal Insights / the GPU profiler.</p>');
  } else if (ENGLISH.has(w.toLowerCase()) && !COMMON[w] && (isWord(prev) || isWord(next))) {
    kind = 'Plain words';
    parts.push('<p>A plain English word: this block mixes code with a human-readable note, and this word is part of the note, not a code name.</p>');
  } else if (calledHere) {
    kind = 'Function';
    parts.push(`<p><b>${esc(w)}</b> is a <b>function</b> (it is followed by parentheses): a named piece of logic defined elsewhere. It reads "${esc(words(w))}".</p>`);
  } else {
    kind = /^u[A-Z]/.test(w) ? 'Uniform' : /^v[A-Z]/.test(w) ? 'Varying' : /^a[A-Z]/.test(w) ? 'Attribute' : 'Name';
    parts.push(`<p><b>${esc(w)}</b> is a name for a value (a variable). It isn't declared in this snippet: it comes from earlier code or from outside.</p>`);
  }

  if (ctx.assigned && !ctx.type) {
    parts.push(`<p>Here it is ${ctx.assigned.op === '=' ? 'set to' : `changed with ${code(ctx.assigned.op)}`}: ${code(ctx.assigned.value)}</p>`);
  }
  if (ctx.comment) parts.push(`<p class="dim">Note in the code: ${esc(ctx.comment)}</p>`);
  if (known && (ctx.type || ctx.qual)) parts.push(`<p class="dim">${known}</p>`);
  else if (common && !known) parts.push(`<p class="dim">In these lessons <b>${esc(w)}</b> usually means ${common}.</p>`);
  if (!common && !known && !ctx.comment && !ctx.qual) {
    const hint = conventionHint(w);
    if (hint) parts.push(`<p class="dim">${hint}</p>`);
    else if (w.length > 2 && words(w) !== w.toLowerCase()) parts.push(`<p class="dim">The name reads "${esc(words(w))}".</p>`);
  }
  return { word: w, kind, html: parts.join(''), ex };
}
