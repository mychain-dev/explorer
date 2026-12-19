// WebGL meshes and interactive camera adapted from the supplied block helix.
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
/* ----- canvas sizing ----- */
function fit(canvas) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (w === 0 || h === 0) return null;
  const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
  if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
  return { w, h, dpr };
}

/* ----- Helix (WebGL) ----- */
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm3 = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
const persp = (fovy, asp, n, f) => { const t = 1 / Math.tan(fovy / 2); return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]; };
const lookAt = (e, c, u) => { const z = norm3(sub3(e, c)); const x = norm3(cross3(u, z)); const y = cross3(z, x); return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot3(x, e), -dot3(y, e), -dot3(z, e), 1]; };
const modelMat = (tx, ty, tz, sx, sy, sz, ry) => { const c = Math.cos(ry), s = Math.sin(ry); return [c * sx, 0, -s * sx, 0, 0, sy, 0, 0, s * sz, 0, c * sz, 0, tx, ty, tz, 1]; };
const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
/** Helix camera and layout limits. Camera state lives at the edge (it changes every frame and is not app data). */
const HELIX_WINDOW = 45;              // blocks drawn either side of the focus
const HELIX_DIST = { min: 8, max: 60 }; // camera distance from the focus
const HELIX_SPACING = { min: 0.25, max: 1.6 }; // vertical distance between consecutive blocks
const HELIX_RADIUS = 5.2, HELIX_TURN = 0.45;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
function mulMat4(a, b) { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let sum = 0; for (let k = 0; k < 4; k++) sum += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = sum; } return o; }
function mulMat4Vec(m, v) { return [0, 1, 2, 3].map((r) => m[r] * v[0] + m[4 + r] * v[1] + m[8 + r] * v[2] + m[12 + r] * v[3]); }
const mix3 = (a, b, t) => a.map((x, i) => x * (1 - t) + b[i] * t);
/** Nearest drawn block under a screen point, nearest to the camera when several overlap; null when none. */
function pickBlock(picks, x, y) {
  let best = null;
  for (const p of picks) { const d = Math.hypot(p.x - x, p.y - y); if (d <= p.r + 4 && (best === null || p.depth < best.depth)) best = p; }
  return best === null ? null : best.height;
}
/* Block meshes, each built at its final size around the origin so the model matrix only scales uniformly. */
function meshOut(P, N) { return { pos: new Float32Array(P), nrm: new Float32Array(N), count: P.length / 3 }; }
function boxMesh(h) {
  const P = [], N = [];
  [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].forEach((n) => {
    const u = Math.abs(n[1]) === 1 ? [1, 0, 0] : [0, 1, 0]; const v = cross3(n, u);
    [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].forEach((q) => { for (let k = 0; k < 3; k++) P.push((n[k] + u[k] * q[0] + v[k] * q[1]) * h[k]); N.push(n[0], n[1], n[2]); });
  });
  return meshOut(P, N);
}
/** Box with rounded edges: a subdivided box whose points are pulled onto spheres of radius r around a shrunken core. */
function roundedBoxMesh(h, r, seg) {
  const P = [], N = []; const core = h.map((x) => x - r);
  const point = (a, sg, i, j) => {
    const u = (a + 1) % 3, v = (a + 2) % 3; const q = [0, 0, 0];
    q[a] = sg * h[a]; q[u] = (-1 + 2 * i / seg) * h[u]; q[v] = (-1 + 2 * j / seg) * h[v];
    const c = q.map((x, k) => clamp(x, -core[k], core[k])); const d = q.map((x, k) => x - c[k]); const len = Math.hypot(d[0], d[1], d[2]);
    const n = len < 1e-9 ? [a === 0 ? sg : 0, a === 1 ? sg : 0, a === 2 ? sg : 0] : d.map((x) => x / len);
    return { p: c.map((x, k) => x + n[k] * r), n };
  };
  for (let a = 0; a < 3; a++) for (const sg of [1, -1]) for (let i = 0; i < seg; i++) for (let j = 0; j < seg; j++) {
    const A = point(a, sg, i, j), B = point(a, sg, i + 1, j), C = point(a, sg, i + 1, j + 1), D = point(a, sg, i, j + 1);
    [A, B, C, A, C, D].forEach((m) => { P.push(...m.p); N.push(...m.n); });
  }
  return meshOut(P, N);
}
/** Vertical prism: smooth sides for a coin, flat faces for a hex prism. */
function cylinderMesh(radius, hh, segs, smooth) {
  const P = [], N = []; const at = (i) => (i / segs) * Math.PI * 2;
  for (let i = 0; i < segs; i++) {
    const a0 = at(i), a1 = at(i + 1), am = (a0 + a1) / 2;
    const p0 = [Math.cos(a0) * radius, Math.sin(a0) * radius], p1 = [Math.cos(a1) * radius, Math.sin(a1) * radius];
    const n0 = smooth ? [Math.cos(a0), 0, Math.sin(a0)] : [Math.cos(am), 0, Math.sin(am)], n1 = smooth ? [Math.cos(a1), 0, Math.sin(a1)] : n0;
    [[p0, -hh, n0], [p1, -hh, n1], [p1, hh, n1], [p0, -hh, n0], [p1, hh, n1], [p0, hh, n0]].forEach(([pt, y, n]) => { P.push(pt[0], y, pt[1]); N.push(...n); });
    [[0, hh, 1, p0, p1], [0, -hh, -1, p1, p0]].forEach(([_, y, ny, qa, qb]) => { [[0, 0], qa, qb].forEach((pt) => { P.push(pt[0], y, pt[1]); N.push(0, ny, 0); }); });
  }
  return meshOut(P, N);
}
function sphereMesh(r, rings, segs) {
  const P = [], N = []; const vert = (i, j) => { const th = (i / rings) * Math.PI, ph = (j / segs) * Math.PI * 2; return [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)]; };
  for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) {
    [vert(i, j), vert(i + 1, j), vert(i + 1, j + 1), vert(i, j), vert(i + 1, j + 1), vert(i, j + 1)].forEach((n) => { P.push(n[0] * r, n[1] * r, n[2] * r); N.push(...n); });
  }
  return meshOut(P, N);
}
/** Helix block styles. Each value is chosen in the helix settings; an unknown value is a bug. */
const SHAPES = {
  slab: () => boxMesh([0.8, 0.3, 0.5]), rounded: () => roundedBoxMesh([0.8, 0.3, 0.5], 0.14, 6), cube: () => boxMesh([0.42, 0.42, 0.42]),
  disc: () => cylinderMesh(0.62, 0.16, 32, true), hex: () => cylinderMesh(0.62, 0.26, 6, false), orb: () => sphereMesh(0.5, 14, 22)
};
const FINISH = { matte: 0, glossy: 1, toon: 2 };
const VS = 'attribute vec3 aP; attribute vec3 aN; uniform mat4 uP; uniform mat4 uV; uniform mat4 uM; varying vec3 vN; varying vec3 vW;' +
  'void main(){ vec4 w = uM * vec4(aP, 1.0); vW = w.xyz; vN = mat3(uM) * aN; gl_Position = uP * uV * w; }';
const FS = 'precision mediump float; varying vec3 vN; varying vec3 vW; uniform vec3 uC; uniform vec3 uBg; uniform vec3 uCam; uniform float uGlow; uniform float uFlat; uniform float uFogStart; uniform float uFogRange; uniform float uFinish;' +
  'void main(){ vec3 N = normalize(vN); vec3 Ld = normalize(vec3(0.35, 0.85, 0.4)); vec3 V = normalize(uCam - vW); float d = max(dot(N, Ld), 0.0); vec3 col;' +
  ' if (uFlat > 0.5) { col = uC; }' +
  ' else if (uFinish < 0.5) { col = uC * (0.38 + 0.62 * d) + uC * uGlow; }' +
  ' else if (uFinish < 1.5) { vec3 H = normalize(Ld + V); float sp = pow(max(dot(N, H), 0.0), 48.0); float fr = pow(1.0 - max(dot(N, V), 0.0), 3.0); col = uC * (0.30 + 0.60 * d) + vec3(sp * 0.6 + fr * 0.18) + uC * uGlow; }' +
  ' else { float band = d > 0.66 ? 1.0 : d > 0.25 ? 0.72 : 0.48; float rim = smoothstep(0.62, 0.8, 1.0 - max(dot(N, V), 0.0)); col = uC * band * (1.0 - 0.45 * rim) + uC * uGlow; }' +
  ' float f = clamp((length(vW - uCam) - uFogStart) / uFogRange, 0.0, 0.92); gl_FragColor = vec4(mix(col, uBg, f), 1.0); }';
export function makeHelix(canvas, select) {
  const root = canvas.getRootNode()
  const $ = (id) => { const el = root.getElementById(id); if (!el) throw new Error('bug: missing element #' + id); return el; };
  let state
  const gl = canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true }); // transparent, so the theme's page grid shows behind the helix
  if (!gl) return null
  const compile = (type, src) => { const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error('bug: shader compile failed: ' + gl.getShaderInfoLog(sh)); return sh; };
  const prog = gl.createProgram(); gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('bug: program link failed: ' + gl.getProgramInfoLog(prog));
  const meshes = {}; // shape -> uploaded buffers, built the first time the shape is shown
  const meshFor = (shape) => {
    if (meshes[shape]) return meshes[shape];
    const make = SHAPES[shape]; if (!make) throw new Error('bug: unknown shape ' + shape);
    const m = make(); const pos = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, pos); gl.bufferData(gl.ARRAY_BUFFER, m.pos, gl.STATIC_DRAW);
    const nrm = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, nrm); gl.bufferData(gl.ARRAY_BUFFER, m.nrm, gl.STATIC_DRAW);
    meshes[shape] = { pos, nrm, count: m.count }; return meshes[shape];
  };
  const lineBuf = gl.createBuffer();
  const L = Object.fromEntries(['uP', 'uV', 'uM', 'uC', 'uBg', 'uCam', 'uGlow', 'uFlat', 'uFogStart', 'uFogRange', 'uFinish'].map((n) => [n, gl.getUniformLocation(prog, n)]));
  const aP = gl.getAttribLocation(prog, 'aP'), aN = gl.getAttribLocation(prog, 'aN');

  /* camera: follow = stay on the newest block; focus = block height at the centre of the view */
  const cam = { zoomedTo: null, yawTarget: null, distTarget: 30, yaw: 0.6, pitch: 0.32, dist: 30, spacing: 0.55, follow: true, focus: 0, shown: null, lift: 1, spin: !matchMedia('(prefers-reduced-motion: reduce)').matches, hover: null, picks: [], last: null, oldest: 0, head: 0 };
  const shape = $('hShape'), finishControl = $('hFinish')
  const ui = { zoom: $('hZoom'), spacing: $('hSpacing'), spin: $('hSpin'), live: $('helixLive'), pos: $('helixPos'), tip: $('helixTip'), lastPos: '', lastSpinNote: '' };
  const zoomToDist = (z) => HELIX_DIST.max - (HELIX_DIST.max - HELIX_DIST.min) * (z / 100);
  const distToZoom = (d) => Math.round((HELIX_DIST.max - d) / (HELIX_DIST.max - HELIX_DIST.min) * 100);
  const spacingOf = (v) => HELIX_SPACING.min + (HELIX_SPACING.max - HELIX_SPACING.min) * (v / 100);
  const spacingToSlider = (sp) => Math.round((sp - HELIX_SPACING.min) / (HELIX_SPACING.max - HELIX_SPACING.min) * 100);
  ui.spin.checked = cam.spin; ui.zoom.value = String(distToZoom(cam.dist)); ui.spacing.value = String(spacingToSlider(cam.spacing));
  const setZoom = (d) => { cam.distTarget = clamp(d, HELIX_DIST.min, HELIX_DIST.max); ui.zoom.value = String(distToZoom(cam.distTarget)); };
  const moveTo = (h) => { cam.focus = clamp(h, cam.oldest, cam.head); cam.follow = cam.focus >= cam.head - 0.01; };
  ui.zoom.addEventListener('input', () => { cam.distTarget = zoomToDist(Number(ui.zoom.value)); });
  ui.spacing.addEventListener('input', () => { cam.spacing = spacingOf(Number(ui.spacing.value)); });
  ui.spin.addEventListener('change', () => { cam.spin = ui.spin.checked; });
  ui.live.addEventListener('click', () => { cam.follow = true; cam.zoomedTo = null; });
  /** Turn the helix so the block faces the camera, centre on it and move in close. */
  const zoomTo = (h) => {
    moveTo(h); setZoom(Math.min(cam.distTarget, 17)); cam.zoomedTo = h;
    const ang = h * HELIX_TURN; cam.yawTarget = cam.yaw + Math.atan2(Math.sin(ang - cam.yaw), Math.cos(ang - cam.yaw));
  };
  const ctl = $('helixCtl'); const cog = $('hSettingsBtn');
  cog.addEventListener('click', () => {
    const open = cog.getAttribute('aria-expanded') !== 'true';
    cog.setAttribute('aria-expanded', String(open)); cog.setAttribute('aria-label', open ? 'Hide view settings' : 'Show view settings');
    ctl.classList.toggle('min', !open);
  });

  const local = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => { cam.yawTarget = null; drag = { x: e.clientX, y: e.clientY, moved: 0, yaw: cam.yaw, pitch: cam.pitch }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
      if (drag.moved > 4) { canvas.classList.add('dragging'); cam.yaw = drag.yaw + dx * 0.006; cam.pitch = clamp(drag.pitch + dy * 0.004, -0.25, 1.3); ui.tip.hidden = true; }
      return;
    }
    const pt = local(e); cam.hover = pickBlock(cam.picks, pt.x, pt.y);
    canvas.classList.toggle('over', cam.hover !== null);
    const b = cam.hover === null ? null : state.blocks.find((x) => x.height === cam.hover);
    if (!b) { ui.tip.hidden = true; return; }
    ui.tip.textContent = `#${b.height} · ${b.label}`
    ui.tip.style.left = (pt.x + 14) + 'px'; ui.tip.style.top = (pt.y + 14) + 'px'; ui.tip.hidden = false;
  });
  canvas.addEventListener('pointerleave', () => { cam.hover = null; ui.tip.hidden = true; canvas.classList.remove('over'); });
  canvas.addEventListener('pointerup', (e) => {
    const wasClick = drag !== null && drag.moved <= 4; drag = null; canvas.classList.remove('dragging');
    if (!wasClick) return;
    const pt = local(e); const hit = pickBlock(cam.picks, pt.x, pt.y);
    select(hit)
  })
  canvas.addEventListener('dblclick', (e) => {
    const pt = local(e), hit = pickBlock(cam.picks, pt.x, pt.y)
    if (hit !== null) zoomTo(hit)
  })
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) { setZoom(cam.distTarget * Math.exp(e.deltaY * 0.002)); return; }
    moveTo((cam.follow ? cam.head : cam.focus) - e.deltaY * 0.03);
  }, { passive: false });
  canvas.addEventListener('keydown', (e) => {
    const base = cam.follow ? cam.head : cam.focus;
    const keys = { ArrowDown: () => moveTo(base - 1), ArrowUp: () => moveTo(base + 1), PageDown: () => moveTo(base - 10), PageUp: () => moveTo(base + 10),
      Home: () => moveTo(cam.oldest), End: () => { cam.follow = true; }, '+': () => setZoom(cam.distTarget * 0.85), '=': () => setZoom(cam.distTarget * 0.85), '-': () => setZoom(cam.distTarget / 0.85),
      Escape: () => select(null), Enter: () => { if (state?.selected != null) zoomTo(state.selected); }, ArrowLeft: () => { cam.yaw -= 0.15; }, ArrowRight: () => { cam.yaw += 0.15; } };
    const fn = keys[e.key]; if (!fn) return; e.preventDefault(); fn();
  });

  return function draw(s, now) {
    if (state?.source !== s.source) { cam.follow = true; cam.shown = null; cam.hover = null; ui.tip.hidden = true }
    if (state?.selected !== s.selected) {
      if (s.selected == null) cam.follow = true
      else { cam.follow = false; cam.focus = s.selected }
    }
    state = s
    const sz = fit(canvas); if (!sz) return;
    const t = s.theme; const bg = rgb(t.bg);
    const dt = cam.last === null ? 16 : Math.min(100, now - cam.last); cam.last = now;
    gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST);
    const blocks = s.blocks
    if (blocks.length === 0) { cam.picks = []; ui.pos.textContent = 'Waiting for the first block'; return; }
    cam.head = blocks[blocks.length - 1].height; cam.oldest = blocks[0].height;
    // After 'Zoom to block', keep the camera on whichever block Older/Newer or a click selects; closing the drawer ends that.
    if (s.selected === null) cam.zoomedTo = null; else if (cam.zoomedTo !== null && cam.zoomedTo !== s.selected) zoomTo(s.selected);
    if (cam.follow) cam.focus = cam.head;
    cam.focus = clamp(cam.focus, cam.oldest, cam.head);
    cam.shown = cam.shown === null ? cam.focus : cam.shown + (cam.focus - cam.shown) * Math.min(1, dt * 0.012);
    // cam.spin is the viewer's choice (the checkbox); rotation only pauses while dragging, while turning to a block, or while a block is selected.
    const spinPaused = s.selected !== null;
    if (cam.spin && !spinPaused && !drag && cam.yawTarget === null) cam.yaw += dt * 0.00007;
    const spinNote = cam.spin && spinPaused ? ' (paused while a block is selected)' : '';
    if (spinNote !== ui.lastSpinNote) { $('hSpinNote').textContent = spinNote; ui.lastSpinNote = spinNote; }
    // Look a little below the focus so it sits high in the frame: while following (empty space above the head) and while the details drawer covers the bottom.
    cam.lift += ((cam.follow ? 1 : s.selected !== null ? 1.15 : 0) - cam.lift) * Math.min(1, dt * 0.006);
    cam.dist += (cam.distTarget - cam.dist) * Math.min(1, dt * 0.008);
    if (cam.yawTarget !== null) { cam.yaw += (cam.yawTarget - cam.yaw) * Math.min(1, dt * 0.006); if (Math.abs(cam.yawTarget - cam.yaw) < 0.002) cam.yawTarget = null; }

    const yOf = (h) => (h - cam.head) * cam.spacing;
    const target = [0, yOf(cam.shown) - cam.lift * cam.dist * 0.22, 0]; const cp = Math.cos(cam.pitch);
    const eye = [Math.cos(cam.yaw) * cp * cam.dist, target[1] + Math.sin(cam.pitch) * cam.dist, Math.sin(cam.yaw) * cp * cam.dist];
    const P = persp(0.72, sz.w / sz.h, 0.1, 400); const V = lookAt(eye, target, [0, 1, 0]); const PV = mulMat4(P, V);
    gl.useProgram(prog);
    gl.uniformMatrix4fv(L.uP, false, new Float32Array(P)); gl.uniformMatrix4fv(L.uV, false, new Float32Array(V));
    gl.uniform3fv(L.uBg, bg); gl.uniform3fv(L.uCam, eye);
    gl.uniform1f(L.uFogStart, cam.dist * 0.75); gl.uniform1f(L.uFogRange, 20 + cam.dist * 1.2);

    const lo = cam.shown - HELIX_WINDOW, hi = cam.shown + HELIX_WINDOW;
    const visible = blocks.filter((b) => b.height >= lo && b.height <= hi);
    const pxPerUnit = sz.h / (2 * Math.tan(0.36));
    const centers = []; const picks = [];
    const mesh = meshFor(shape.value); const finish = FINISH[finishControl.value]; if (finish === undefined) throw new Error('bug: unknown finish ' + finishControl.value);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.pos); gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 0, 0); gl.enableVertexAttribArray(aP);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.nrm); gl.vertexAttribPointer(aN, 3, gl.FLOAT, false, 0, 0); gl.enableVertexAttribArray(aN);
    gl.uniform1f(L.uFlat, 0); gl.uniform1f(L.uFinish, finish);
    for (const b of visible) {
      const ang = b.height * HELIX_TURN; const arr = b.arrived;
      const e = arr === undefined ? 1 : easeOut(Math.min(1, (now - arr) / 850));
      const x = Math.cos(ang) * HELIX_RADIUS, z = Math.sin(ang) * HELIX_RADIUS, y = yOf(b.height) + (1 - e) * 8;
      const isSel = s.selected === b.height, isHover = cam.hover === b.height
      const k = (0.25 + 0.75 * e) * (isSel ? 1.2 : isHover ? 1.08 : 1)
      const col = rgb(b.color)
      const glow = (1 - e) * 1.4 + (b.height === cam.head ? 0.3 + 0.2 * Math.sin(now * 0.006) : 0) + (isSel ? 0.22 + 0.12 * Math.sin(now * 0.008) : 0) + (isHover ? 0.15 : 0);
      centers.push(x, y, z);
      gl.uniformMatrix4fv(L.uM, false, new Float32Array(modelMat(x, y, z, k, k, k, -ang)));
      gl.uniform3fv(L.uC, col); gl.uniform1f(L.uGlow, glow);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
      const c = mulMat4Vec(PV, [x, y, z, 1]);
      if (c[3] > 0.1) picks.push({ height: b.height, x: (c[0] / c[3] * 0.5 + 0.5) * sz.w, y: (1 - (c[1] / c[3] * 0.5 + 0.5)) * sz.h, r: Math.max(6, 0.9 * k * pxPerUnit / c[3]), depth: c[3] });
    }
    cam.picks = picks;
    gl.disableVertexAttribArray(aN); gl.vertexAttrib3f(aN, 0, 1, 0);
    gl.uniform1f(L.uFlat, 1); gl.uniformMatrix4fv(L.uM, false, new Float32Array(IDENT));
    const seg = [];
    for (let j = 3; j < centers.length; j += 3) seg.push(centers[j - 3], centers[j - 2], centers[j - 1], centers[j], centers[j + 1], centers[j + 2]);
    seg.push(0, yOf(Math.max(lo, cam.oldest)) - 2, 0, 0, yOf(Math.min(hi, cam.head)) + 3, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(seg), gl.DYNAMIC_DRAW); gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 0, 0);
    gl.uniform3fv(L.uC, mix3(rgb(t.mu), bg, 0.4));
    gl.drawArrays(gl.LINES, 0, seg.length / 3 - 2);
    gl.uniform3fv(L.uC, rgb(t.ac)); gl.drawArrays(gl.LINES, seg.length / 3 - 2, 2);

    const behind = Math.round(cam.head - cam.focus);
    const posText = cam.follow ? 'Viewing #' + cam.head.toLocaleString('en-GB') : '#' + Math.round(cam.focus).toLocaleString('en-GB') + ' · ' + behind + ' behind';
    if (posText !== ui.lastPos) { ui.pos.textContent = posText; ui.live.hidden = cam.follow; ui.lastPos = posText; }
  };
}
