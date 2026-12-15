// Topic — Unreal Insights: capturing traces and using them to debug real performance problems.
// Visuals are simplified mock-ups of the Insights Timing view and Frames panel, drawn on canvas.
import { tf, q, n, h, canvas2d } from './_kit.js';

// ================================================================ helpers
const r2 = (x) => +(+x).toFixed(2);
const COL = { game: '#7c6cff', render: '#ff9f43', rhi: '#ffd479', gpu: '#3ddc97', wait: '#33384a', hot: '#ff5c6c', worker: '#6bdfff' };

/**
 * Draw a mock Timing view.
 * spec: { ms, tracks: [{ name, ev: [{ s, d, t, depth?, c?, wait? }] }], step?, rowH? }
 * Returns geometry helpers so games can find where an event was drawn.
 */
function drawTimeline(ctx, W, H, spec) {
  const x0 = 74, top = 20, ms = spec.ms;
  const rowH = spec.rowH || (H - top - 6) / spec.tracks.length;
  const X = (t) => x0 + (t / ms) * (W - x0 - 6);
  ctx.fillStyle = '#0e0f15'; ctx.fillRect(0, 0, W, H);
  // ms axis
  const step = spec.step || (ms > 60 ? 20 : ms > 30 ? 10 : 5);
  ctx.font = '10px sans-serif'; ctx.fillStyle = '#8a90a6'; ctx.strokeStyle = '#1f2230'; ctx.lineWidth = 1;
  for (let t = 0; t <= ms + 1e-9; t += step) {
    const x = X(t); ctx.beginPath(); ctx.moveTo(x, top - 4); ctx.lineTo(x, H); ctx.stroke();
    if (x < W - 34) ctx.fillText(t + ' ms', Math.max(x - 8, x0 - 8), 11);
  }
  (spec.marks || []).forEach((m) => { const x = X(m.t); ctx.strokeStyle = m.c || '#ff7ab2'; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(x, top - 4); ctx.lineTo(x, H); ctx.stroke(); ctx.setLineDash([]); if (m.label) { ctx.fillStyle = m.c || '#ff7ab2'; ctx.fillText(m.label, x + 3, top + 6); } });
  const rects = [];
  spec.tracks.forEach((tr, i) => {
    const y = top + i * rowH;
    ctx.fillStyle = i % 2 ? '#12141c' : '#151823'; ctx.fillRect(0, y, W, rowH - 2);
    ctx.fillStyle = '#c9cde0'; ctx.font = 'bold 10px sans-serif'; ctx.fillText(tr.name, 4, y + 15);
    tr.ev.forEach((e) => {
      if (!e) return;
      const ex = X(e.s), ew = Math.max(1.5, X(e.s + e.d) - ex), ey = y + 4 + (e.depth || 0) * 15, eh = 13;
      ctx.fillStyle = e.c || (e.wait ? COL.wait : tr.c || COL.game);
      ctx.fillRect(ex, ey, ew, eh);
      ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.strokeRect(ex + 0.5, ey + 0.5, ew - 1, eh - 1);
      const label = e.t + (e.showMs ? ` ${n(e.d, 1)}` : '');
      ctx.font = '10px sans-serif';
      if (ew > ctx.measureText(label).width + 6) { ctx.fillStyle = e.wait ? '#8a90a6' : '#0b0c10'; ctx.fillText(label, ex + 3, ey + 10); }
      rects.push({ e, track: i, x: ex, y: ey, w: ew, h: eh });
    });
  });
  return { X, rects };
}
const timeline = (spec, W = 320, H) => (el) => {
  const hh = H || 26 + spec.tracks.length * (spec.rowH || 34);
  const c = canvas2d(W, hh); drawTimeline(c.ctx, W, hh, { ...spec, rowH: spec.rowH || 34 }); el.append(c.el);
};

/** Mock Frames panel: one bar per frame, red when over budget. */
function drawFrames(ctx, W, H, frames, budget = 16.7) {
  ctx.fillStyle = '#0e0f15'; ctx.fillRect(0, 0, W, H);
  const max = Math.max(...frames, budget) * 1.12, x0 = 28, bot = H - 14;
  const Y = (v) => bot - (v / max) * (bot - 10);
  const bw = (W - x0 - 4) / frames.length;
  frames.forEach((f, i) => {
    ctx.fillStyle = f > budget * 1.05 ? COL.hot : '#7c6cff';
    ctx.fillRect(x0 + i * bw + 1, Y(f), bw - 2, bot - Y(f));
  });
  ctx.strokeStyle = '#ffd479'; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(x0, Y(budget)); ctx.lineTo(W, Y(budget)); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = '#ffd479'; ctx.font = '10px sans-serif'; ctx.fillText(n(budget, 1), 2, Y(budget) + 3);
  ctx.fillStyle = '#8a90a6'; ctx.fillText('0', 14, bot + 3); ctx.fillText(n(max / 1.12, 0), 2, Y(max / 1.12) + 3);
  ctx.fillText('frames →', W - 52, H - 3);
  return { colOf: (u) => Math.floor((u * W - x0) / bw), centre: (i) => (x0 + (i + 0.5) * bw) / W, top: (i) => 1 - Y(frames[i]) / H };
}

/** Three-stage pipeline over 3 frames: game, render, GPU each work `g, r, p` ms; frame time = slowest. */
function pipelineSpec(g, r, p, opts = {}) {
  const F = Math.max(g, r, p) + 0.4;
  const row = (name, d, c, lag, gpu) => ({
    name, c,
    ev: [0, 1, 2].flatMap((k) => [
      { s: k * F, d, t: `F${k + 3 - lag}`, showMs: opts.showMs },
      !gpu && d < F - 0.3 ? { s: k * F + d, d: F - d, t: 'wait', wait: true } : null,
    ]),
  });
  return {
    ms: Math.ceil((3 * F) / 10) * 10,
    tracks: [row('GameThread', g, COL.game, 0), row('RenderThread', r, COL.render, 1), row('GPU', p, COL.gpu, 2, true)],
    marks: [1, 2].map((k) => ({ t: k * F, c: '#5a6075' })),
  };
}
const STAGE = ['Game thread', 'Render thread', 'GPU'];

// ================================================================ topic
export default {
  id: 'insights',
  title: 'Unreal Insights',
  icon: '🔬',
  blurb: 'Capture a trace, read the timeline, and find out exactly why a frame is slow or hitches.',
  cheatsheet: `
<p><b>Capture</b> (packaged Development/Test build if you can — editor numbers are inflated):</p>
<pre class="code" data-lang="Command line · launch options · // lines are notes, don't type them">// record the default channels + memory + loading, with named events
MyGame.exe -trace=default,memory,loadtime -statnamedevents
// stream the trace from a device (phone, console) to your PC
MyGame.exe -trace=default -tracehost=&lt;your PC's IP&gt;</pre>
<pre class="code" data-lang="Unreal console · // lines are notes, don't type them">// start streaming to Insights on this PC
Trace.Send localhost
// or record into a .utrace file instead
Trace.File
// stop recording
Trace.Stop
// drop a named marker you can jump to later
Trace.Bookmark &lt;name&gt;</pre>
<p>Editor: status-bar <b>Trace</b> menu (start/stop, channels, bookmark, screenshot). Open with <b>Unreal Insights</b> (Session Browser).</p>
<p><b>Read</b>: Frames panel → click the tall bar → Timing view (one row per thread) → select the range → Timers (sort by <b>Exclusive</b>) → Callers/Callees.</p>
<p><b>Bound?</b> Frame time ≈ the slowest of Game thread, Render thread, GPU. The busy row is the bottleneck; the others show waits. GPU-bound + <code>r.ScreenPercentage 50</code> helps a lot → pixel cost.</p>
<p><b>Hitches</b>: PSO/shader creation (render/RHI thread, first time something appears), garbage collection (game thread), synchronous loads (game thread), spawning / initialising systems.</p>
<pre class="code" data-lang="C++ · Unreal">// time this function: shows up as a named bar in the Timing view
TRACE_CPUPROFILER_EVENT_SCOPE(MyFunction);
// a marker at this moment in time
TRACE_BOOKMARK(TEXT("Boss spawned"));
// declare a counter (once, at file scope): a graph track named Game/Enemies
TRACE_DECLARE_INT_COUNTER(Enemies, TEXT("Game/Enemies"));
// set the counter's value (e.g. every frame)
TRACE_COUNTER_SET(Enemies, Num);</pre>
<p class="small dim">Menus and event names move a little between engine versions; the workflow stays the same.</p>`,
  concepts: [
    // ================================================================== 1. CAPTURE
    {
      id: 'insights.capture',
      title: 'What Insights is & capturing a trace',
      blurb: 'A flight recorder for your game: what it records and how to record it well.',
      lesson: [
        {
          title: 'A flight recorder for your game',
          body: `<p>While the game runs, Unreal's <b>Trace</b> system writes tiny timestamped events: "the game thread started <i>Tick</i> at 3.21 ms and finished at 4.02 ms", "the GPU drew the base pass from … to …". <b>Unreal Insights</b> is the app that opens that recording and draws it as a <b>timeline</b>, one row per thread.</p>
<div class="analogy">✈️ <b>Analogy:</b> <code>stat unit</code> is the speedometer — a live average. Insights is the flight recorder: every frame, every thread, so you can rewind to the <b>exact frame</b> that stuttered and see what was running.</div>`,
          visual: timeline({ ms: 20, tracks: [
            { name: 'GameThread', c: COL.game, ev: [{ s: 0.3, d: 9.5, t: 'FEngineLoop::Tick' }, { s: 0.8, d: 3.2, t: 'World Tick', depth: 1 }, { s: 4.4, d: 4.1, t: 'Blueprint', depth: 1 }, { s: 10, d: 6.4, t: 'wait', wait: true }] },
            { name: 'RenderThread', c: COL.render, ev: [{ s: 1.2, d: 7.8, t: 'Render frame' }, { s: 1.4, d: 2.5, t: 'InitViews', depth: 1 }, { s: 4.2, d: 4.2, t: 'BasePass cmds', depth: 1 }] },
            { name: 'GPU', c: COL.gpu, ev: [{ s: 0.5, d: 2.1, t: 'PrePass' }, { s: 2.7, d: 6.2, t: 'BasePass' }, { s: 9.1, d: 2.6, t: 'Lights' }, { s: 11.9, d: 3.3, t: 'PostFX' }] },
          ] }),
          after: '<div class="note">Each coloured bar = one <b>event</b> (a timed scope). Bars <b>below</b> another bar are the things it called (children).</div>',
        },
        {
          title: 'Recording from the editor',
          body: `<ul>
<li>In recent UE5 versions there's a <b>Trace</b> menu in the editor's bottom-right status bar: pick channels, <b>Start Trace</b> / <b>Stop Trace</b>, add a <b>Bookmark</b> or a <b>Screenshot</b>.</li>
<li>Open the app: <b>Tools → Unreal Insights</b> (or <code>Engine/Binaries/Win64/UnrealInsights.exe</code>). Its <b>Session Browser</b> lists live and recorded traces (stored by the background <i>Unreal Trace Server</i>).</li>
<li>Double-click a trace to open it. A live trace keeps updating while you play.</li>
</ul>
<div class="tip">💡 Editor and PIE traces are fine for "what is happening", but the editor itself costs a lot of time — don't trust the absolute ms.</div>`,
        },
        {
          title: 'Recording a build: the honest numbers',
          body: `<p>For real numbers, profile a <b>packaged Development or Test build</b> (Shipping strips tracing by default). Launch it with command-line switches:</p>
<pre class="code" data-lang="Command line · launch options · // lines are notes, don't type them">// record the default channels + memory, with named events
MyGame.exe -trace=default,memory -statnamedevents
// stream to your PC at this IP address (consoles, phones)
MyGame.exe -trace=default -tracehost=192.168.1.20
// save the trace to a file of your choice
MyGame.exe -trace=default -tracefile=C:/Traces/boss.utrace</pre>
<p>Or from the in-game console:</p>
<pre class="code" data-lang="Unreal console · // lines are notes, don't type them">// start streaming to Insights on this PC
Trace.Send localhost
// drop a marker you can find later
Trace.Bookmark BossFight
// stop recording
Trace.Stop</pre>`,
          after: '<div class="note">Record <b>short</b> traces (10–60 s) that contain the problem, and drop a bookmark just before it happens. Huge traces are slow to open and hard to read.</div>',
        },
        {
          title: 'Channels: record what you need',
          body: `<p>Trace data is grouped in <b>channels</b>. More channels = more detail, more overhead, bigger files.</p>
<ul>
<li><b>default</b> — CPU scopes, GPU, frames, log, bookmarks (the usual set).</li>
<li><b>gpu</b> — GPU pass timings (part of default).</li>
<li><b>memory</b> — every allocation, for Memory Insights. Must be on <b>from launch</b>.</li>
<li><b>loadtime</b>, <b>assetloadtime</b> — asset loading (Asset Loading Insights).</li>
<li><b>net</b> — replication (Networking Insights). <b>task</b> — Task Graph details.</li>
<li><code>-statnamedevents</code> — many more named CPU events (very detailed, noticeably more overhead).</li>
</ul>`,
          quiz: { q: 'You want to find what\'s eating 800 MB of RAM in a level. Which switch do you add?', options: ['-trace=default,memory (from launch)', '-statnamedevents', '-trace=net'], answer: 0, explain: 'Memory Insights needs the memory channel enabled when the process starts.' },
        },
      ],
      games: [
        {
          id: 'capture-order', title: 'Capture like a pro', engine: 'order', rounds: 2,
          blurb: 'Order the steps of a clean capture.',
          hint: 'Build and launch first, reproduce the problem with a bookmark, then stop and analyse.',
          questions: [
            { prompt: 'Profiling a stutter in a packaged build:', items: ['Package a Development build', 'Launch it with -trace=default', 'Open Unreal Insights and the live session', 'Play to the problem spot and drop a bookmark', 'Stop the trace', 'Find the tall bar in the Frames panel', 'Select that frame and sort Timers by exclusive time'] },
            { prompt: 'Capturing from a phone or console:', items: ['Note your PC\'s IP address', 'Start Unreal Insights on the PC', 'Launch the game on the device with -trace=default -tracehost=<PC IP>', 'Reproduce the problem', 'Stop and open the session on the PC'] },
          ],
        },
        {
          id: 'channel-pick', title: 'Pick the channel', engine: 'mcq', rounds: 6,
          blurb: 'Which trace switch answers which question?',
          hint: 'Memory problems need memory; loading problems need loadtime; network problems need net; "I need more detail on the CPU" needs -statnamedevents.',
          questions: [
            q('"The level takes 40 s to load."', ['-trace=default,loadtime,assetloadtime', '-trace=default,memory', '-trace=net'], 'Asset Loading Insights needs the loadtime channels.'),
            q('"Memory keeps growing every time we restart the match."', ['-trace=default,memory (enabled at launch)', '-trace=gpu', '-statnamedevents'], 'Memory Insights can compare two moments to show what grew.'),
            q('"Replicated actors are using too much bandwidth."', ['-trace=default,net', '-trace=memory', '-trace=loadtime'], 'Networking Insights uses the net channel.'),
            q('"The game thread is slow but the timeline only shows big generic blocks."', ['Add -statnamedevents for more detailed CPU events', 'Add -trace=net', 'Add -trace=memory'], 'More named events = more detail (and more overhead).'),
            q('"We just want to know if we\'re CPU- or GPU-bound."', ['-trace=default', '-trace=memory,net,loadtime', '-statnamedevents'], 'default already has CPU, GPU and frame data.'),
            q('"Profile on the target phone, view on my PC."', ['-tracehost=<PC IP>', '-tracefile=phone.utrace only', 'Run Insights on the phone'], 'Stream the trace over the network to Insights.', { level: 2 }),
          ],
        },
        {
          id: 'capture-cmd', title: 'Finish the command line', engine: 'codefill', rounds: 4,
          blurb: 'Fill in the right switch for the job.',
          gen: (rng) => {
            const jobs = [
              { goal: 'find a memory leak', tpl: 'MyGame.exe -trace=default,[[0]]', a: 'memory' },
              { goal: 'investigate slow level loading', tpl: 'MyGame.exe -trace=default,[[0]]', a: 'loadtime' },
              { goal: 'check replication bandwidth', tpl: 'MyGame.exe -trace=default,[[0]]', a: 'net' },
              { goal: 'get much more detailed CPU events', tpl: 'MyGame.exe -trace=default [[0]]', a: '-statnamedevents' },
              { goal: 'stream the trace from a console to your PC', tpl: 'MyGame.exe -trace=default [[0]]=192.168.1.20', a: '-tracehost' },
              { goal: 'save the trace straight to a file', tpl: 'MyGame.exe -trace=default [[0]]=D:/boss.utrace', a: '-tracefile' },
            ];
            const j = rng.pick(jobs);
            const pool = j.tpl.includes('trace=default,') ? ['memory', 'loadtime', 'net', 'gpu', 'bookmark'] : ['-statnamedevents', '-tracehost', '-tracefile', '-log', '-nosound'];
            return {
              prompt: `You want to <b>${j.goal}</b>. Complete the launch command:`,
              template: j.tpl, noTarget: true,
              slots: [{ options: pool, answer: j.a }],
              explain: `<p><code>${j.tpl.replace('[[0]]', j.a)}</code></p>`,
            };
          },
        },
        {
          id: 'capture-facts', title: 'Trace truths', engine: 'mcq', rounds: 7,
          blurb: 'Concept checks about capturing.',
          questions: [
            tf('Insights shows every frame, while stat unit shows live averages.', true, 'That\'s why Insights can find a single bad frame.'),
            tf('Timings captured in the editor are as reliable as in a packaged build.', false, 'The editor adds lots of overhead; use Development/Test builds for real numbers.'),
            tf('Shipping builds include tracing by default.', false, 'Shipping strips it; profile Development or Test.'),
            tf('The memory channel can be switched on halfway through a session.', false, 'It must be enabled from launch to track every allocation.', 2),
            tf('A bookmark is a named marker you can jump to in the timeline.', true, 'Trace.Bookmark name, or TRACE_BOOKMARK in code.'),
            tf('More channels and -statnamedevents add overhead.', true, 'Record only what you need, especially when measuring ms.'),
            q('Why keep traces short (10–60 s)?', ['They open faster and the problem is easier to find', 'Long traces are illegal', 'Insights can only show 60 s'], 'Reproduce, bookmark, stop.'),
          ],
        },
      ],
    },

    // ================================================================== 2. TIMING VIEW
    {
      id: 'insights.timing',
      title: 'Reading the Timing view',
      blurb: 'Frames panel, thread tracks, nested events, inclusive vs exclusive time.',
      lesson: [
        {
          title: 'Frames panel: find the bad frame',
          body: `<p>The <b>Frames</b> panel draws one bar per frame — its height is how long the frame took. The dashed line is your budget (16.7 ms for 60 fps).</p>
<p><b>Tall red bar = hitch.</b> Click it and the Timing view jumps to that frame.</p>`,
          controls: [{ name: 'fps', label: 'target fps', min: 30, max: 120, step: 30, value: 60 }],
          visual: (el, vv) => {
            const fr = [15.2, 15.8, 16.1, 15.5, 15.9, 16.3, 15.4, 15.7, 48.2, 16.0, 15.6, 15.9, 16.2, 15.3, 15.8, 22.1, 15.7, 15.5, 16.0, 15.6];
            const c = canvas2d(320, 170); drawFrames(c.ctx, 320, 170, fr, 1000 / vv.fps); el.append(c.el);
            el.append(h('div.small.center.dim', `Budget at ${vv.fps} fps = 1000 / ${vv.fps} = ${n(1000 / vv.fps, 1)} ms`));
          },
          after: '<div class="note">A smooth game needs <b>every</b> frame under budget. One 48 ms frame is a visible stutter even if the average looks fine.</div>',
        },
        {
          title: 'Tracks: one row per thread',
          body: `<ul>
<li><b>GameThread</b> — gameplay: ticking actors, Blueprints, physics results, animation, UI.</li>
<li><b>RenderThread</b> — prepares rendering: visibility/culling, building draw commands.</li>
<li><b>RHIThread</b> — submits those commands to the graphics API (DX12, Vulkan, Metal).</li>
<li><b>GPU</b> — the actual drawing, pass by pass.</li>
<li><b>Worker threads</b> — parallel jobs (animation, physics, streaming, particles…).</li>
</ul>
<p>Zoom with the mouse wheel, pan by dragging, hover a bar for its name and duration.</p>`,
          visual: timeline({ ms: 16, tracks: [
            { name: 'GameThread', c: COL.game, ev: [{ s: 0.2, d: 9, t: 'Tick' }, { s: 9.4, d: 6.4, t: 'wait', wait: true }] },
            { name: 'RenderThread', c: COL.render, ev: [{ s: 0.5, d: 7.2, t: 'Render' }] },
            { name: 'RHIThread', c: COL.rhi, ev: [{ s: 3, d: 6.5, t: 'Submit' }] },
            { name: 'GPU', c: COL.gpu, ev: [{ s: 1, d: 12.5, t: 'GPU frame' }] },
            { name: 'Worker 0', c: COL.worker, ev: [{ s: 1.5, d: 2.2, t: 'Anim' }, { s: 6, d: 1.6, t: 'Phys' }] },
          ] }),
        },
        {
          title: 'Nested events: inclusive vs exclusive',
          body: `<p><b>Inclusive</b> time = the whole bar, <i>including</i> everything it called. <b>Exclusive</b> time = only the time spent in the function itself, <i>excluding</i> its children.</p>
<p>Here <code>UpdateEnemies</code> is 9 ms inclusive. Its children take 4 + 3 = 7 ms, so its exclusive time is only <b>2 ms</b>.</p>`,
          visual: timeline({ ms: 12, step: 2, rowH: 60, tracks: [
            { name: 'GameThread', c: COL.game, ev: [{ s: 1, d: 9, t: 'UpdateEnemies', showMs: true }, { s: 1.5, d: 4, t: 'Pathfinding', depth: 1, showMs: true, c: '#a597ff' }, { s: 6, d: 3, t: 'Anim', depth: 1, showMs: true, c: '#a597ff' }] },
          ] }),
          after: '<div class="note">Sort the <b>Timers</b> table by <b>Exclusive</b> to find the code that is <i>itself</i> slow. Sort by <b>Inclusive</b> to find the big systems.</div>',
          quiz: { q: 'Tick = 10 ms inclusive. Its children: Physics 3 ms, AI 5 ms. Exclusive time of Tick?', options: ['2 ms', '10 ms', '8 ms'], answer: 0, explain: '10 − 3 − 5 = 2 ms spent in Tick itself.' },
        },
        {
          title: 'Select a range → Timers, Callers, Callees',
          body: `<ul>
<li><b>Drag</b> across the timeline (or double-click a frame in the Frames panel) to select a time range.</li>
<li>The <b>Timers</b> panel now lists every event in that range with <b>Count</b> (how many times), <b>Inclusive</b> and <b>Exclusive</b> totals and averages.</li>
<li>Pick a timer and look at <b>Callers</b> (who calls it) and <b>Callees</b> (what it calls) to find <i>which</i> actor or system is responsible.</li>
<li>Use the search box to highlight all instances of one timer across the timeline.</li>
</ul>
<div class="tip">💡 A cheap function called 3,000 times per frame (high Count) is just as bad as one slow call. Count is your friend.</div>`,
        },
      ],
      games: [
        {
          id: 'incl-excl', title: 'Inclusive or exclusive?', engine: 'numeric', rounds: 5,
          blurb: 'Read nested events like the Timers panel does.',
          hint: 'Exclusive = the bar\'s own length minus the lengths of the bars directly underneath it.',
          gen: (rng, level) => {
            const P = rng.step(6, 14, level === 1 ? 1 : 0.5);
            const c1 = rng.step(1, P * 0.45, level === 1 ? 1 : 0.5), c2 = rng.step(0.5, P - c1 - 0.5, level === 1 ? 1 : 0.5);
            const g = level === 3 ? rng.step(0.5, Math.max(0.5, c1 - 0.5), 0.5) : 0;
            const names = rng.pick([['UpdateEnemies', 'Pathfinding', 'Animation', 'RayCast'], ['Tick', 'Physics', 'Blueprint', 'Overlap'], ['UpdateUI', 'Layout', 'Paint', 'Text']]);
            const ev = [{ s: 0.5, d: P, t: names[0], showMs: true }, { s: 0.8, d: c1, t: names[1], depth: 1, showMs: true, c: '#a597ff' }, { s: 0.9 + c1, d: c2, t: names[2], depth: 1, showMs: true, c: '#a597ff' }];
            if (g) ev.push({ s: 1, d: g, t: names[3], depth: 2, showMs: true, c: '#c7b8ff' });
            const askChild = level === 3 && rng.chance(0.5);
            const ans = askChild ? r2(c1 - g) : r2(P - c1 - c2);
            return {
              prompt: `What is the <b>exclusive</b> time of <b>${askChild ? names[1] : names[0]}</b>?`,
              visual: timeline({ ms: Math.ceil(P + 1), step: 2, rowH: 76, tracks: [{ name: 'GameThread', c: COL.game, ev }] }),
              answer: ans, tolerance: 0.051,
              explain: askChild
                ? `<p>${names[1]} = ${n(c1)} ms inclusive, minus its child ${names[3]} (${n(g)} ms) = <b>${n(ans)} ms</b>.</p>`
                : `<p>${names[0]} = ${n(P)} ms inclusive, minus its children ${n(c1)} + ${n(c2)} = <b>${n(ans)} ms</b>.${g ? ' (Grandchildren are already inside the children.)' : ''}</p>`,
            };
          },
        },
        {
          id: 'find-hitch', title: 'Find the hitch', engine: 'tap', rounds: 5,
          blurb: 'Tap the worst frame in the Frames panel.',
          hint: 'Look for the tallest bar — not the reddest area. Small spikes and tall spikes are both red.',
          gen: (rng, level) => {
            const N = level === 1 ? 16 : 24, base = level === 3 ? 12 : 14;
            const frames = Array.from({ length: N }, () => r2(base + rng.float(0, level === 1 ? 2 : 6)));
            const k = rng.int(2, N - 3);
            frames[k] = r2(level === 1 ? rng.float(45, 80) : level === 2 ? rng.float(28, 40) : rng.float(24, 30));
            if (level >= 2) { let j; do { j = rng.int(1, N - 2); } while (Math.abs(j - k) < 2); frames[j] = r2(frames[k] - (level === 2 ? 7 : 3)); }
            let geo;
            const draw = (ctx, w, hh) => { geo = drawFrames(ctx, w, hh, frames, 16.7); };
            const tmp = document.createElement('canvas').getContext('2d'); geo = drawFrames(tmp, 300, 300, frames, 16.7);
            return {
              prompt: '<b>Tap the worst frame.</b>',
              sub: 'Bar height = frame time. Dashed line = 16.7 ms budget.',
              draw,
              targets: [[geo.centre(k), geo.top(k)]],
              score: (u) => (geo.colOf(u) === k ? 1 : 0),
              explain: `<p>The worst frame took <b>${n(frames[k], 1)} ms</b> — ${n(frames[k] / 16.7, 1)}× the budget. Next step in Insights: click it, then look at which thread's bar is long in that frame.</p>`,
            };
          },
        },
        {
          id: 'timing-quiz', title: 'Timeline literacy', engine: 'mcq', rounds: 7,
          blurb: 'Concept checks about reading the Timing view.',
          questions: [
            tf('Inclusive time includes the time of everything the event called.', true, 'Exclusive is just the event\'s own time.'),
            tf('The tallest bar in the Frames panel is the slowest frame.', true, 'Click it to jump there in the Timing view.'),
            tf('The RHI thread runs your gameplay Blueprints.', false, 'Gameplay runs on the GameThread. The RHI thread submits GPU commands.'),
            tf('A timer with a tiny average but a Count of 5,000 can still be a big cost.', true, 'Total = average × count.'),
            q('Which column finds the function that is itself slow (not just its children)?', ['Exclusive time', 'Inclusive time', 'Count'], 'Exclusive excludes children.'),
            q('Where do you see who calls an expensive timer?', ['Callers panel', 'Log panel', 'Frames panel'], 'Callers = up the tree, Callees = down the tree.'),
            q('Budget per frame at 30 fps?', ['33.3 ms', '16.7 ms', '30 ms'], '1000 / 30.'),
            q('Grey "wait" blocks on a thread usually mean…', ['It finished its work and is waiting for another thread or the GPU', 'It\'s the slowest thread', 'A crash'], 'The thread with no waits is usually the bottleneck.', { level: 2 }),
          ],
        },
      ],
    },

    // ================================================================== 3. BOTTLENECK
    {
      id: 'insights.bound',
      title: 'Who sets the frame time: Game, Render or GPU?',
      blurb: 'Find the bottleneck before you optimise anything.',
      lesson: [
        {
          title: 'Three workers on an assembly line',
          body: `<p>While the <b>GPU</b> draws frame 1, the <b>render thread</b> prepares frame 2 and the <b>game thread</b> simulates frame 3. They overlap, so the frame time is set by the <b>slowest stage</b>.</p>
<div class="analogy">🏭 <b>Analogy:</b> an assembly line moves at the speed of its slowest worker. Making the fast workers faster changes nothing.</div>
<p>Change each stage's cost and watch the frame time (the dashed lines).</p>`,
          controls: [
            { name: 'g', label: 'Game thread work (ms)', min: 4, max: 30, step: 1, value: 9 },
            { name: 'r', label: 'Render thread work (ms)', min: 4, max: 30, step: 1, value: 7 },
            { name: 'p', label: 'GPU work (ms)', min: 4, max: 30, step: 1, value: 14 },
          ],
          visual: (el, vv) => {
            timeline(pipelineSpec(vv.g, vv.r, vv.p))(el);
            const F = Math.max(vv.g, vv.r, vv.p);
            el.append(h('div.small.center', { html: `Frame time ≈ <b>${F} ms</b> (${n(1000 / F, 0)} fps) — bound by the <b>${STAGE[[vv.g, vv.r, vv.p].indexOf(F)]}</b>.` }));
          },
          after: '<div class="note">Rule #1 of optimisation: <b>find the bottleneck first.</b> A 5 ms material saving does nothing if the game thread is the slow one.</div>',
        },
        {
          title: 'Spot it: who is busy, who waits',
          body: `<ul>
<li>The bottleneck's row is <b>full</b>: no gaps.</li>
<li>The other CPU threads finish early and show <b>wait / sync events</b> (they're waiting for the slow stage).</li>
<li>GPU-bound: the GPU row is solid, the game thread waits on the render thread, the render thread waits on the GPU.</li>
</ul>
<p>Cross-check live with <code>stat unit</code>: <b>Game</b>, <b>Draw</b> (render thread), <b>RHIT</b>, <b>GPU</b>. The one closest to <b>Frame</b> is your bottleneck.</p>`,
          visual: timeline(pipelineSpec(7, 6, 15)),
          quiz: { q: 'stat unit: Frame 33 ms, Game 31 ms, Draw 9 ms, GPU 12 ms. Bound by?', options: ['Game thread', 'GPU', 'Render thread'], answer: 0, explain: 'Game ≈ Frame. Optimising materials won\'t help here.' },
        },
        {
          title: 'GPU-bound? Ask the resolution',
          body: `<p>If the GPU is the bottleneck, run <code>r.ScreenPercentage 50</code> (a quarter of the pixels):</p>
<ul><li>Frame time <b>drops a lot</b> → you're paying <b>per pixel</b>: material complexity, overdraw, translucency, post-processing.</li>
<li>Frame time <b>barely changes</b> → the cost is elsewhere: vertices, shadow depth passes, too many draws, compute work.</li></ul>
<div class="tip">💡 This is the same idea as the "Cost per pixel × pixels" lesson in the GPU performance topic. Insights' GPU track then tells you which pass shrank.</div>`,
        },
        {
          title: 'What to fix for each bottleneck',
          body: `<ul>
<li><b>Game thread</b>: too many ticking actors/components (disable tick, lower tick interval), heavy Blueprint loops, physics/overlap queries, animation, spawning. Timers sorted by exclusive point at the actor class.</li>
<li><b>Render thread</b>: too many draw calls / primitives (instancing, HISM, merging, culling distances, Nanite), lots of dynamic shadows casters, many unique materials.</li>
<li><b>GPU</b>: per-pixel material cost, overdraw and translucency, shadow resolution and count, post-process, Lumen / reflection settings, resolution.</li>
</ul>`,
        },
      ],
      games: [
        {
          id: 'who-bound', title: 'Who is the bottleneck?', engine: 'mcq', rounds: 7,
          blurb: 'Read a timeline and name the stage that sets the frame time.',
          hint: 'Find the row with no grey "wait" blocks — the one that is busy all the time.',
          gen: (rng, level) => {
            const b = rng.int(0, 2);
            const hi = level === 1 ? rng.int(22, 28) : level === 2 ? rng.int(16, 20) : rng.int(15, 17);
            const lo = () => (level === 1 ? rng.int(5, 9) : level === 2 ? rng.int(8, 13) : rng.int(11, 14));
            const ms = [lo(), lo(), lo()]; ms[b] = hi;
            return {
              prompt: 'Which stage is the bottleneck?',
              sub: level < 3 ? 'Three frames. Dashed lines = frame boundaries.' : 'Look carefully — the stages are close.',
              visual: timeline(pipelineSpec(ms[0], ms[1], ms[2], { showMs: level === 1 })),
              options: [STAGE[b], ...STAGE.filter((_, i) => i !== b), 'None — it\'s balanced'],
              explain: `<p>The <b>${STAGE[b]}</b> works ${hi} ms per frame with no gaps; the others (${ms.filter((_, i) => i !== b).join(' and ')} ms) finish early and wait. Frame time ≈ ${hi} ms.</p>`,
            };
          },
        },
        {
          id: 'ms-fps', title: 'Budget maths', engine: 'numeric', rounds: 5,
          blurb: 'Convert between fps and milliseconds, and find your headroom.',
          hint: 'ms = 1000 / fps, and fps = 1000 / ms.',
          gen: (rng, level) => {
            if (level === 1) {
              const fps = rng.pick([30, 60, 90, 120, 144]);
              return { prompt: `Frame budget at <b>${fps} fps</b>, in ms?`, answer: r2(1000 / fps), tolerance: 0.051, explain: `<p>1000 / ${fps} = <b>${n(1000 / fps, 2)} ms</b>.</p>` };
            }
            if (level === 2) {
              const ms = rng.pick([20, 25, 40, 12.5, 50, 10]);
              return { prompt: `A frame takes <b>${ms} ms</b>. How many fps is that?`, answer: r2(1000 / ms), tolerance: 0.051, explain: `<p>1000 / ${ms} = <b>${n(1000 / ms, 1)} fps</b>.</p>` };
            }
            const fps = rng.pick([60, 30, 90]), gpu = r2(rng.float(8, 1000 / fps - 0.5));
            const head = r2(1000 / fps - gpu);
            return { prompt: `Target <b>${fps} fps</b>. The GPU track averages <b>${n(gpu, 2)} ms</b>. How many ms of GPU headroom are left?`, answer: head, tolerance: 0.051, explain: `<p>Budget ${n(1000 / fps, 2)} − ${n(gpu, 2)} = <b>${n(head, 2)} ms</b> to spend on new effects.</p>` };
          },
        },
        {
          id: 'fix-for-bound', title: 'Which fix helps?', engine: 'buckets', rounds: 2,
          blurb: 'Sort each optimisation by the bottleneck it helps.',
          hint: 'Gameplay logic → Game thread. Number of things to draw → Render thread. Per-pixel / per-pass cost → GPU.',
          questions: [{
            prompt: 'This optimisation mainly helps when you are bound by…',
            buckets: ['Game thread', 'Render thread', 'GPU'],
            items: [
              { text: 'Disabling Tick on 2,000 props', bucket: 0 },
              { text: 'Using instanced static meshes for foliage', bucket: 1, why: 'Fewer draw calls to prepare.' },
              { text: 'Simplifying a full-screen post-process material', bucket: 2 },
              { text: 'Replacing a Blueprint ForEach over all actors with an event', bucket: 0 },
              { text: 'Merging 300 small meshes into a few', bucket: 1 },
              { text: 'Reducing translucent smoke overdraw', bucket: 2 },
              { text: 'Lowering shadow map resolution', bucket: 2 },
              { text: 'Fewer per-frame overlap queries', bucket: 0 },
              { text: 'Tighter cull distances on small props', bucket: 1, why: 'Fewer primitives to process and submit.' },
              { text: 'Lowering r.ScreenPercentage', bucket: 2 },
            ],
          }],
        },
      ],
    },

    // ================================================================== 4. GPU / MATERIALS
    {
      id: 'insights.gpu',
      title: 'Measuring your materials & effects on the GPU',
      blurb: 'GPU passes, ProfileGPU, A/B testing and view modes.',
      lesson: [
        {
          title: 'The GPU track: one bar per pass',
          body: `<p>With GPU tracing on, the GPU row shows each <b>render pass</b> and its duration. The usual suspects in the deferred renderer:</p>
<ul>
<li><b>PrePass</b> — depth only (cheap, helps early-z).</li>
<li><b>BasePass</b> — your <b>opaque materials</b> write the G-buffer. Heavy materials show up here.</li>
<li><b>ShadowDepths</b> — rendering the scene again from each shadow-casting light.</li>
<li><b>Lights / Lumen</b> — lighting and global illumination.</li>
<li><b>Translucency</b> — transparent materials, particles (overdraw!).</li>
<li><b>PostProcessing</b> — bloom, DOF, tonemapping, your post materials.</li>
</ul>`,
          visual: timeline({ ms: 16, step: 4, tracks: [{ name: 'GPU', c: COL.gpu, ev: [{ s: 0.2, d: 1.1, t: 'Pre' }, { s: 1.4, d: 4.6, t: 'BasePass', showMs: true }, { s: 6.1, d: 2.4, t: 'Shadows' }, { s: 8.6, d: 2.8, t: 'Lumen' }, { s: 11.5, d: 2.2, t: 'Transl.', c: COL.hot }, { s: 13.8, d: 1.8, t: 'Post' }] }] }, 320, 70),
          after: '<div class="note">Insights shows you <b>how many ms</b> each pass costs, frame after frame. That\'s your scoreboard for material and effect work.</div>',
        },
        {
          title: 'One frame in detail: ProfileGPU & stat gpu',
          body: `<ul>
<li><code>stat gpu</code> — live per-pass averages on screen. Quick sanity check.</li>
<li><code>ProfileGPU</code> (or <b>Ctrl+Shift+,</b>) — captures <b>one frame</b> and opens the <b>GPU Visualizer</b>: a tree of passes and draws with their ms.</li>
<li><b>Insights</b> — the same passes over <b>time</b>: great for spikes and for averaging many frames.</li>
<li><b>RenderDoc / PIX</b> — when you need to see one draw call's shader, textures and state.</li>
</ul>
<div class="tip">💡 Typical flow: Insights says "Translucency doubled in this area" → ProfileGPU there shows which emitter → RenderDoc shows why its material is so expensive.</div>`,
        },
        {
          title: 'A/B test a material change (properly)',
          body: `<ol>
<li>Stand at a <b>fixed spot</b> (same camera, same effects playing — a bookmark or a test map helps).</li>
<li>Capture a <b>baseline</b> trace.</li>
<li>Change <b>one</b> thing (the material, a quality switch, a console variable).</li>
<li>Capture again at the same spot.</li>
<li>Compare the <b>same pass</b>, <b>averaged over many frames</b> (select a range, read the Timers average) — never a single frame.</li>
</ol>`,
          controls: [{ name: 'a', label: 'new BasePass (ms)', min: 2, max: 7, step: 0.1, value: 3.6 }],
          visual: (el, vv) => {
            const c = canvas2d(320, 80); const { ctx } = c;
            ctx.fillStyle = '#0e0f15'; ctx.fillRect(0, 0, 320, 80);
            const bar = (y, ms, label, col) => { ctx.fillStyle = col; ctx.fillRect(90, y, ms / 8 * 220, 22); ctx.fillStyle = '#c9cde0'; ctx.font = '11px sans-serif'; ctx.fillText(label, 6, y + 15); ctx.fillStyle = '#0b0c10'; ctx.fillText(n(ms, 1) + ' ms', 94, y + 15); };
            bar(10, 4.6, 'before', '#7c6cff'); bar(44, vv.a, 'after', vv.a < 4.6 ? '#3ddc97' : '#ff5c6c');
            el.append(c.el, h('div.small.center', { html: `Saving: <b>${n(4.6 - vv.a, 1)} ms</b> = ${n(((4.6 - vv.a) / 16.7) * 100, 0)}% of a 60 fps frame.` }));
          },
          after: '<div class="tip">💡 Isolate with show flags / cvars: <code>ShowFlag.Translucency 0</code>, <code>ShowFlag.PostProcessing 0</code>, <code>r.ScreenPercentage 50</code>. If the pass shrinks, you found who pays.</div>',
        },
        {
          title: 'View modes say where, Insights says how much',
          body: `<ul>
<li><b>Shader Complexity</b> — instruction cost per pixel (incl. overdraw). Red/white areas are expensive.</li>
<li><b>Quad Overdraw</b> — tiny or thin triangles waste the GPU's 2×2 pixel quads (LODs, Nanite help).</li>
<li><b>Light Complexity</b> — how many lights touch each pixel.</li>
<li><b>Shadow / Lumen visualisations</b> — what's casting and how GI is computed.</li>
</ul>
<p>Use them to find <b>where</b> on screen the cost is, then Insights to confirm <b>how many ms</b> you won.</p>`,
          quiz: { q: 'Shader Complexity shows a big white area where three translucent smoke emitters overlap. Which GPU pass should shrink after you fix it?', options: ['Translucency', 'ShadowDepths', 'PrePass'], answer: 0, explain: 'Transparent particles render in the translucency pass, and overlapping layers multiply the cost.' },
        },
      ],
      games: [
        {
          id: 'pass-for-problem', title: 'Which pass pays?', engine: 'mcq', rounds: 7,
          blurb: 'Match a visual problem to the GPU pass where its cost shows up.',
          hint: 'Opaque materials → BasePass. Transparent stuff → Translucency. Lights casting shadows → ShadowDepths. Screen-wide effects → PostProcessing.',
          questions: [
            q('A new rock material with 12 texture samples and parallax, used everywhere.', ['BasePass', 'PostProcessing', 'Translucency'], 'Opaque materials write the G-buffer in the base pass.'),
            q('Thick layers of translucent smoke filling the screen.', ['Translucency', 'BasePass', 'ShadowDepths'], 'Every layer of transparent pixels is shaded again.'),
            q('Twenty point lights that all cast dynamic shadows.', ['ShadowDepths', 'PostProcessing', 'PrePass'], 'Each shadow-casting light renders the scene depth again.'),
            q('A custom full-screen post-process material with a 25-tap blur.', ['PostProcessing', 'BasePass', 'Translucency'], 'Runs once per screen pixel after the scene.'),
            q('Depth of field and bloom set to cinematic quality.', ['PostProcessing', 'ShadowDepths', 'BasePass'], 'Both are post-process passes.'),
            q('Dense high-poly foliage with masked (alpha-tested) leaves.', ['BasePass (and PrePass/shadows: masked materials are costly in depth passes too)', 'Translucency', 'PostProcessing'], 'Masked materials run their opacity code in every depth-like pass.', { level: 2 }),
            q('Setting global illumination to the highest quality.', ['Lumen / lighting passes', 'PrePass', 'Translucency'], 'GI cost lands in the Lumen passes.', { level: 2 }),
          ],
        },
        {
          id: 'ab-math', title: 'Was it worth it?', engine: 'numeric', rounds: 5,
          blurb: 'Read A/B captures and compute the gain.',
          gen: (rng, level) => {
            const before = r2(rng.float(3, 7)), after = r2(before - rng.float(0.4, 2.5));
            if (level === 1) {
              return { prompt: `BasePass averaged <b>${n(before, 2)} ms</b> before and <b>${n(after, 2)} ms</b> after your material change. How many ms did you save?`, answer: r2(before - after), tolerance: 0.051, hint: 'Before minus after.', explain: `<p>${n(before, 2)} − ${n(after, 2)} = <b>${n(before - after, 2)} ms</b>.</p>` };
            }
            if (level === 2) {
              const pct = r2(((before - after) / 16.67) * 100);
              return { prompt: `Saving ${n(before, 2)} → ${n(after, 2)} ms on the GPU. What <b>percentage of a 60 fps frame</b> (16.67 ms) is that?`, answer: pct, tolerance: 0.6, hint: 'Saving ÷ 16.67 × 100.', explain: `<p>(${n(before, 2)} − ${n(after, 2)}) / 16.67 × 100 ≈ <b>${n(pct, 1)}%</b>.</p>` };
            }
            const frame = r2(rng.float(17.5, 20)), gain = r2(frame - 16.67 + rng.float(0.1, 0.8));
            const fps = r2(1000 / (frame - gain));
            return { prompt: `GPU-bound at <b>${n(frame, 2)} ms</b>. Your optimisation saves <b>${n(gain, 2)} ms</b> of GPU time. New fps?`, answer: fps, tolerance: 0.15, hint: 'New frame time = old − saving (the GPU is the bottleneck). fps = 1000 / that.', explain: `<p>${n(frame, 2)} − ${n(gain, 2)} = ${n(frame - gain, 2)} ms → 1000 / that = <b>${n(fps, 1)} fps</b>. (This only works because the GPU was the bottleneck!)</p>` };
          },
        },
        {
          id: 'ab-order', title: 'A fair test', engine: 'order', rounds: 2,
          blurb: 'Order the steps of a trustworthy A/B measurement.',
          hint: 'Same spot, baseline first, one change, same spot again, compare averages.',
          questions: [
            { prompt: 'Measuring whether your new material is cheaper:', items: ['Pick a fixed camera spot / test map', 'Capture a baseline trace', 'Change one thing only', 'Capture again at the same spot', 'Compare the same pass, averaged over many frames'] },
            { prompt: 'Finding which effect makes the GPU slow in one area:', items: ['Confirm you are GPU-bound (stat unit / Insights)', 'Find the pass that grew on the GPU track', 'Toggle show flags to isolate it', 'ProfileGPU there to find the draw / emitter', 'Fix it and A/B the pass again'] },
          ],
        },
      ],
    },

    // ================================================================== 5. HITCHES
    {
      id: 'insights.hitches',
      title: 'Hunting hitches',
      blurb: 'One bad frame at a time: shader compiles, garbage collection, loading, spawning.',
      lesson: [
        {
          title: 'The average is fine, but it stutters',
          body: `<p>A <b>hitch</b> is a single long frame. 59 frames at 15 ms and one at 90 ms averages to ~16 ms — "60 fps" — but everyone feels the stutter.</p>
<p>Workflow: Frames panel → click the spike → look which <b>thread</b> has the long bar in that frame → open the biggest event → Timers / Callers to see who started it.</p>`,
          visual: (el) => { const fr = Array.from({ length: 30 }, (_, i) => (i === 19 ? 90 : 15 + ((i * 7) % 5) * 0.3)); const c = canvas2d(320, 150); drawFrames(c.ctx, 320, 150, fr, 16.7); el.append(c.el); },
        },
        {
          title: 'Read the spike\'s fingerprint',
          body: `<ul>
<li><b>Shader / PSO creation</b> — long events on the <b>render or RHI thread</b> (pipeline state / shader creation), the <b>first time</b> a material or effect appears. Fix: PSO precaching (UE 5.1+) and a bundled PSO cache, warm up effects in loading screens.</li>
<li><b>Garbage collection</b> — a big GC event on the <b>game thread</b> (e.g. <i>CollectGarbage</i>), often at regular intervals. Fix: create/destroy fewer UObjects (pool actors), tune GC settings.</li>
<li><b>Synchronous loading</b> — <i>LoadObject</i> / <i>FlushAsyncLoading</i>-style events on the <b>game thread</b>. Fix: async loading, soft references, preload. Use the <b>loadtime</b> channel and Asset Loading Insights.</li>
<li><b>Spawning / initialising</b> — <i>SpawnActor</i>, construction scripts, a Niagara system activating for the first time. Fix: pooling, pre-warming.</li>
</ul>
<p class="small dim">Exact event names vary by engine version and RHI; the thread + "first time only" + "regular interval" pattern is what matters.</p>`,
          visual: timeline({ ms: 60, step: 10, tracks: [
            { name: 'GameThread', c: COL.game, ev: [{ s: 0.5, d: 9, t: 'Tick' }, { s: 9.7, d: 49, t: 'wait', wait: true }] },
            { name: 'RenderThread', c: COL.render, ev: [{ s: 1, d: 4, t: 'Render' }, { s: 5.2, d: 46, t: 'Create PSO (new material)', c: COL.hot }] },
            { name: 'GPU', c: COL.gpu, ev: [{ s: 2, d: 6, t: 'GPU' }, { s: 52, d: 6, t: 'GPU' }] },
          ] }),
          after: '<div class="note">Above: the render thread is stuck creating a pipeline state the first time a new material is drawn, so the whole frame waits. Classic "first-time" hitch.</div>',
        },
        {
          title: 'Memory Insights in one minute',
          body: `<p>Launch with <code>-trace=default,memory</code>. Memory Insights shows memory over time, split by <b>LLM tags</b> (Textures, Meshes, Audio, Animation, UObjects…).</p>
<ul><li>A tag that only ever <b>goes up</b> across level loads = something isn't being unloaded (a leak or a hard reference).</li>
<li>Compare two moments (A/B): which allocations are alive at B but weren't at A — and which callstack made them.</li>
<li>Pair with <code>memreport -full</code> for a snapshot list of the biggest textures and assets.</li></ul>`,
        },
        {
          title: 'Bookmarks make hitches easy to find',
          body: `<p>Drop markers at gameplay moments so you can jump straight to them:</p>
<pre class="code" data-lang="C++ · Unreal">// from code: a marker whose name includes the boss phase number
TRACE_BOOKMARK(TEXT("Boss phase %d"), Phase);</pre>
<pre class="code" data-lang="Unreal console · // lines are notes, don't type them">// from the console: a marker named DoorOpened
Trace.Bookmark DoorOpened</pre>
<p>"The hitch happens right after the <i>DoorOpened</i> bookmark" turns an hour of scrolling into one click. Trace screenshots help testers show what was on screen.</p>`,
        },
      ],
      games: [
        {
          id: 'hitch-cause', title: 'Name that hitch', engine: 'mcq', rounds: 7,
          blurb: 'Match a spike\'s fingerprint to its cause.',
          hint: 'Which thread is long? Does it happen only the first time, at regular intervals, or when something new loads/spawns?',
          questions: [
            q('A 60 ms spike only the <b>first</b> time a fire effect plays; the long bar is on the render thread.', ['Shader / PSO creation', 'Garbage collection', 'Physics'], 'First-time-only + render/RHI thread = pipeline state creation. Precache / warm up.'),
            q('A 35 ms spike on the game thread roughly every 60 seconds.', ['Garbage collection', 'Shader compilation', 'Texture streaming on the GPU'], 'Regular interval + game thread = GC. Reduce UObject churn, pool actors.'),
            q('Opening a menu freezes for 200 ms; the game thread is inside a load call.', ['Synchronous asset loading', 'GC', 'GPU overdraw'], 'A hard/sync load on the game thread. Load async or preload.'),
            q('Each wave spawn causes a 25 ms spike in SpawnActor and construction scripts.', ['Spawning cost — pool and reuse actors', 'PSO creation', 'Memory leak'], 'Pool enemies and reset them instead of spawning fresh ones.'),
            q('After a level transition, memory never goes back down.', ['Something is still referenced — check Memory Insights / memreport', 'Too many lights', 'GPU-bound'], 'A tag that only grows = assets not unloaded.'),
            q('The spike frame shows the GPU row very long, CPU threads waiting, only when a huge explosion fills the screen.', ['GPU cost of the effect (overdraw / translucency)', 'Garbage collection', 'Sync loading'], 'It\'s a GPU-bound frame: check Translucency on the GPU track.', { level: 2 }),
            q('Which channel helps diagnose loading hitches?', ['loadtime / assetloadtime', 'net', 'gpu'], 'Asset Loading Insights.', { level: 2 }),
          ],
        },
        {
          id: 'tap-culprit', title: 'Tap the culprit', engine: 'tap', rounds: 5,
          blurb: 'Find the event that made the frame long.',
          hint: 'Ignore grey "wait" blocks — they are a symptom. Find the long coloured bar on the thread everyone else is waiting for.',
          gen: (rng, level) => {
            const kinds = [
              { track: 0, t: 'CollectGarbage', why: 'Garbage collection on the game thread. Pool actors / reduce UObject churn.' },
              { track: 0, t: 'LoadObject (sync)', why: 'A synchronous load blocks the game thread. Load it asynchronously or preload.' },
              { track: 0, t: 'SpawnActor', why: 'Spawning and construction scripts. Pool and reuse.' },
              { track: 1, t: 'Create PSO', why: 'Pipeline state creation the first time something is drawn. PSO precaching / warm-up.' },
              { track: 2, t: 'Translucency', why: 'A GPU-heavy pass (overdraw). Reduce layers / particle size.' },
            ];
            const k = rng.pick(kinds);
            const big = level === 1 ? rng.float(32, 40) : rng.float(22, 32);
            const start = rng.float(4, 10);
            const end = start + big;
            const total = Math.ceil((end + 4) / 10) * 10;
            const mk = (i) => {
              if (i === k.track) {
                const ev = [{ s: 0.5, d: start - 0.7, t: ['Tick', 'Render', 'GPU'][i] }, { s: start, d: big, t: k.t, c: COL.hot, culprit: true }];
                return ev;
              }
              const busy = rng.float(4, 8);
              const ev = [{ s: 0.5, d: busy, t: ['Tick', 'Render', 'Base'][i] }];
              if (i < 2) ev.push({ s: busy + 0.8, d: end - busy - 0.8, t: 'wait', wait: true });
              if (level >= 2 && i !== k.track) ev.push({ s: busy + 1, d: rng.float(2, 4), t: 'small', depth: 1 });
              return ev;
            };
            const spec = { ms: total, step: 10, rowH: 90, tracks: [{ name: 'GameThread', c: COL.game, ev: mk(0) }, { name: 'RenderThread', c: COL.render, ev: mk(1) }, { name: 'GPU', c: COL.gpu, ev: mk(2) }] };
            if (level === 3) spec.tracks.forEach((tr) => tr.ev.forEach((e) => { if (e && !e.wait) e.c = '#8f86d9'; }));
            let rect = null;
            const draw = (ctx, w, hh) => { const g = drawTimeline(ctx, w, hh, spec); rect = g.rects.find((r) => r.e.culprit); };
            draw(document.createElement('canvas').getContext('2d'), 300, 300);
            const uvRect = { u0: rect.x / 300, u1: (rect.x + rect.w) / 300, v0: 1 - (rect.y + rect.h + 6) / 300, v1: 1 - (rect.y - 6) / 300 };
            const cx = (uvRect.u0 + uvRect.u1) / 2, cy = (uvRect.v0 + uvRect.v1) / 2;
            return {
              prompt: '<b>Tap the event that caused this long frame.</b>',
              sub: level === 3 ? 'All bars look alike here — read the names.' : 'Grey = waiting.',
              draw,
              targets: [[cx, cy]],
              score: (u, vv) => (u >= uvRect.u0 && u <= uvRect.u1 && vv >= uvRect.v0 && vv <= uvRect.v1 ? 1 : 0),
              explain: `<p><b>${k.t}</b> (${n(big, 0)} ms on the ${['game thread', 'render thread', 'GPU'][k.track]}). ${k.why}</p>`,
            };
          },
        },
        {
          id: 'hitch-facts', title: 'Hitch hunter', engine: 'mcq', rounds: 6,
          blurb: 'Concept checks on hitches and memory.',
          questions: [
            tf('A game averaging 60 fps can still stutter badly.', true, 'Averages hide single long frames.'),
            tf('Grey wait blocks are the cause of a hitch.', false, 'They are a symptom; find what the waiting thread is waiting for.'),
            tf('PSO hitches typically happen only the first time something is drawn.', true, 'After the pipeline state exists, it\'s reused.'),
            tf('Garbage collection runs on the GPU.', false, 'It runs on the game thread (with some work on workers).'),
            tf('Memory Insights needs the memory channel enabled at launch.', true, 'Otherwise early allocations are missing.', 2),
            q('Best fix for frequent spawn hitches of projectiles:', ['Pool and reuse them', 'Lower texture resolution', 'Disable bloom'], 'Avoid constructing new actors in gameplay.'),
          ],
        },
      ],
    },

    // ================================================================== 6. INSTRUMENT
    {
      id: 'insights.instrument',
      title: 'Add your own markers',
      blurb: 'If it isn\'t in the trace, you can\'t see it: scopes, bookmarks and counters.',
      lesson: [
        {
          title: 'CPU scopes: make your code show up',
          body: `<p>By default you see engine events. Wrap your own code in a <b>scope</b> and it appears as a named bar (with children, inclusive/exclusive time and counts):</p>
<pre class="code" data-lang="C++ · Unreal">// the header that defines the trace scope macros
#include "ProfilingDebugging/CpuProfilerTrace.h"

// the function we want to measure
void AEnemySpawner::SpawnWave()
{
    // start a named bar here; it ends at the closing }
    TRACE_CPUPROFILER_EVENT_SCOPE(AEnemySpawner::SpawnWave);
    // … the function's work …
}

// a scope whose name is a string (e.g. built at runtime)
TRACE_CPUPROFILER_EVENT_SCOPE_STR("Spawner: heavy path");

// also visible to other profilers (PIX, Razor...), with a colour
SCOPED_NAMED_EVENT(SpawnWave, FColor::Orange);</pre>`,
          after: '<div class="note">The scope ends automatically at the closing <code>}</code>. Put it at the top of the function you want to measure.</div>',
        },
        {
          title: 'Bookmarks and counters',
          body: `<pre class="code" data-lang="C++ · Unreal">// a marker at a moment in time (with the wave number in its name)
TRACE_BOOKMARK(TEXT("Wave %d started"), WaveIndex);

// declare a value drawn as a graph track in the Timing view (once, at file scope)
TRACE_DECLARE_INT_COUNTER(EnemiesAlive, TEXT("Game/EnemiesAlive"));
// update it with the current number of enemies (e.g. every frame)
TRACE_COUNTER_SET(EnemiesAlive, Enemies.Num());</pre>
<p>Counters answer "the frame got slow <b>when</b> what got big?" — enemies alive, active particles, projectiles. You see the graph right next to the threads.</p>`,
          visual: (el) => {
            const c = canvas2d(320, 110); const { ctx } = c;
            ctx.fillStyle = '#0e0f15'; ctx.fillRect(0, 0, 320, 110);
            ctx.fillStyle = '#c9cde0'; ctx.font = 'bold 10px sans-serif'; ctx.fillText('EnemiesAlive', 4, 14); ctx.fillText('Frame ms', 4, 70);
            ctx.strokeStyle = '#ffd479'; ctx.lineWidth = 2; ctx.beginPath();
            for (let i = 0; i <= 60; i++) { const v = i < 30 ? 10 : 10 + (i - 30) * 1.6; const x = 74 + i * 4, y = 50 - v * 0.6; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.stroke();
            ctx.strokeStyle = '#ff5c6c'; ctx.beginPath();
            for (let i = 0; i <= 60; i++) { const v = i < 30 ? 14 : 14 + (i - 30) * 0.5; const x = 74 + i * 4, y = 104 - v * 1.2; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.stroke();
            ctx.strokeStyle = '#ff7ab2'; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(194, 4); ctx.lineTo(194, 108); ctx.stroke(); ctx.setLineDash([]);
            ctx.fillStyle = '#ff7ab2'; ctx.font = '10px sans-serif'; ctx.fillText('bookmark: Wave 3 started', 198, 14);
            el.append(c.el);
          },
        },
        {
          title: 'GPU scopes (for render code)',
          body: `<p>Your own render passes (in C++, e.g. a custom scene view extension) can show up on the GPU track and in ProfileGPU:</p>
<pre class="code" data-lang="C++ · Unreal">// name the GPU work that follows (shows in the GPU track and ProfileGPU)
RDG_EVENT_SCOPE(GraphBuilder, "MyOutlinePass");
// also time it as a GPU stat (needs DECLARE_GPU_STAT(MyOutlinePass) at file scope)
RDG_GPU_STAT_SCOPE(GraphBuilder, MyOutlinePass);</pre>
<p>You can't put a scope around a single <b>material</b> — materials run inside the engine's passes. For materials, measure the pass and A/B test.</p>`,
        },
        {
          title: 'Keep the measurement honest',
          body: `<ul>
<li>Scopes are cheap, but not free: don't put one inside a loop that runs 10,000 times per frame — scope the loop instead.</li>
<li>Name scopes so you can search for them (<code>Team_System_Function</code>).</li>
<li>Remove or compile out noisy debug scopes once the investigation is over.</li>
<li>Always compare traces captured the same way (same build, same channels, same spot).</li>
</ul>`,
          quiz: { q: 'You want to see, on the timeline, how long your ApplyDamage() function takes. What do you add?', options: ['TRACE_CPUPROFILER_EVENT_SCOPE(ApplyDamage) at the top of the function', 'TRACE_BOOKMARK in the function', 'A counter'], answer: 0, explain: 'A scope measures a duration; a bookmark marks an instant; a counter graphs a value.' },
        },
      ],
      games: [
        {
          id: 'macro-pick', title: 'Pick the marker', engine: 'mcq', rounds: 6,
          blurb: 'Scope, bookmark or counter?',
          hint: 'Duration → scope. A moment in time → bookmark. A number that changes over time → counter.',
          questions: [
            q('Measure how long UpdateInventory() takes.', ['TRACE_CPUPROFILER_EVENT_SCOPE', 'TRACE_BOOKMARK', 'TRACE_COUNTER_SET'], 'Scopes measure durations.'),
            q('Mark the moment the player enters the arena.', ['TRACE_BOOKMARK', 'TRACE_CPUPROFILER_EVENT_SCOPE', 'TRACE_DECLARE_INT_COUNTER'], 'A bookmark is an instant marker.'),
            q('Graph the number of active projectiles over time.', ['TRACE_DECLARE_INT_COUNTER + TRACE_COUNTER_SET', 'TRACE_BOOKMARK', 'UE_LOG every frame'], 'Counters become a graph track.'),
            q('A scope whose name is built at runtime ("Spawner " + name).', ['TRACE_CPUPROFILER_EVENT_SCOPE_STR', 'TRACE_BOOKMARK', 'DECLARE_GPU_STAT'], 'The _STR variant takes a string.', { level: 2 }),
            q('Time your custom render pass on the GPU.', ['RDG_EVENT_SCOPE / RDG_GPU_STAT_SCOPE', 'TRACE_BOOKMARK', 'TRACE_COUNTER_SET'], 'GPU work needs GPU scopes.', { level: 2 }),
            q('Make a scope visible to PIX and other external profilers too.', ['SCOPED_NAMED_EVENT', 'TRACE_COUNTER_SET', 'TRACE_BOOKMARK'], 'Named events go to platform profilers as well.', { level: 3 }),
          ],
        },
        {
          id: 'instrument-fill', title: 'Instrument the spawner', engine: 'codefill', rounds: 3,
          blurb: 'Fill in the right trace macros.',
          hint: 'The first line measures the whole function (a duration). The second marks a moment. The third sets a number.',
          questions: [{
            prompt: 'Make SpawnWave visible in Insights: a timed scope, a bookmark, and a counter update.',
            template: 'void AEnemySpawner::SpawnWave()\n{\n    [[0]](AEnemySpawner::SpawnWave);\n    [[1]](TEXT("Wave %d"), Wave);\n    ...\n    [[2]](EnemiesAlive, Enemies.Num());\n}',
            noTarget: true,
            slots: [
              { options: ['TRACE_CPUPROFILER_EVENT_SCOPE', 'TRACE_BOOKMARK', 'TRACE_COUNTER_SET', 'UE_LOG'], answer: 'TRACE_CPUPROFILER_EVENT_SCOPE' },
              { options: ['TRACE_BOOKMARK', 'TRACE_CPUPROFILER_EVENT_SCOPE', 'TRACE_COUNTER_SET', 'DECLARE_GPU_STAT'], answer: 'TRACE_BOOKMARK' },
              { options: ['TRACE_COUNTER_SET', 'TRACE_BOOKMARK', 'TRACE_CPUPROFILER_EVENT_SCOPE', 'SCOPED_NAMED_EVENT'], answer: 'TRACE_COUNTER_SET' },
            ],
            explain: '<p>Scope = duration of the function. Bookmark = the moment the wave starts. Counter = how many enemies are alive (declared once with TRACE_DECLARE_INT_COUNTER).</p>',
          }],
        },
        {
          id: 'instrument-facts', title: 'Marker myths', engine: 'mcq', rounds: 6,
          blurb: 'Concept checks on instrumenting code.',
          questions: [
            tf('A CPU scope ends automatically when the enclosing { } block ends.', true, 'It\'s an RAII object.'),
            tf('You can wrap a single material in a GPU scope.', false, 'Materials run inside engine passes; measure the pass and A/B test.'),
            tf('Putting a scope inside a loop that runs 10,000 times per frame is free.', false, 'Each scope adds a little overhead and a lot of data. Scope the whole loop.'),
            tf('Counters appear as graph tracks in the Timing view.', true, 'Great for correlating "slow" with "how many".'),
            tf('A bookmark measures how long something took.', false, 'It marks an instant. Use a scope for durations.'),
            q('Why name scopes consistently (e.g. Team_System_Function)?', ['So you can search and compare them across traces', 'Insights requires it', 'It makes them faster'], 'Searchable names save time.'),
          ],
        },
      ],
    },
  ],
};
