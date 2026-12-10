/* Cieli Aperti — gioco: menu, comandi, telecamere, strumenti, suoni, meteo, guasti, multigiocatore */
{
'use strict';
const CA = window.CA, D2R = CA.D2R, clamp = CA.clamp, sst = CA.sst;
const $ = id => document.getElementById(id);
const KT = 1.94384, FT = 3.28084, FPM = 196.85;

/* ---------- impostazioni salvate ---------- */
const DEF = { sound: true, vol: 0.7, tilt: false, tiltInvP: false, tiltInvR: false, touch: 'auto', invPitch: false, pad: 'gamepad', map: 'auto', dayCycle: 'reale', weather: true, failRandom: false, multi: true, room: 'PARMA', quality: 'media', assist: true, hudOut: true, units: 'aero' };
let S = Object.assign({}, DEF), F = { mode: 'free', ac: 'cessna', from: 'LIMP', to: 'LIPE', start: 'runway', hour: 10, wx: 'sereno', name: '' };
try { const j = JSON.parse(localStorage.getItem('cieliAperti.v1') || '{}'); Object.assign(S, j.S || {}); Object.assign(F, j.F || {}); } catch (e) { }
const save = () => { try { localStorage.setItem('cieliAperti.v1', JSON.stringify({ S, F })); } catch (e) { } };
const IS_TOUCH = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window;

/* ---------- rendering ---------- */
const renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: true, logarithmicDepthBuffer: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(65, 1, 0.25, 900000);
scene.fog = new THREE.Fog(0xa9cbe8, 2000, 120000);
const hemi = new THREE.HemisphereLight(0xcfe4ff, 0x4a5a3a, 1.1); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2dc, 2.4); scene.add(sun); scene.add(sun.target);
const sky = CA.buildSky(scene);
const clouds = new CA.Clouds(scene), rain = new CA.Rain(scene);
const terrain = new CA.Terrain(scene, renderer);
CA.setOrigin(44.8245, 10.2964);
CA.buildAirports(scene, renderer.capabilities.getMaxAnisotropy());
const hud = $('hud'), hx = hud.getContext('2d');
let W = 0, H = 0, DPR = 1;
function resize() {
  const q = { bassa: 1, media: 1.5, alta: 2 }[S.quality] || 1.5;
  DPR = Math.min(window.devicePixelRatio || 1, q);
  W = innerWidth; H = innerHeight;
  renderer.setPixelRatio(DPR); renderer.setSize(W, H, false);
  camera.aspect = W / H; camera.updateProjectionMatrix();
  const hd = Math.min(window.devicePixelRatio || 1, 2);
  hud.width = W * hd; hud.height = H * hd; hx.setTransform(hd, 0, 0, hd, 0, 0);
  terrain.split = { bassa: 1.0, media: 1.25, alta: 1.7 }[S.quality] || 1.25;
}
addEventListener('resize', resize);

/* ---------- stato del gioco ---------- */
let A = null, model = null, running = false, paused = true, view = 0, simT = 0, hour = 10, flight = null;
const VIEWS = ['Cabina', 'Dietro', 'Libera', 'Da terra'];
const camState = { yaw: 0, pitch: 0, dist: 1, oyaw: 0, opitch: 0.25, ground: null, pos: new THREE.Vector3(), init: false };
let WX = null, wind = new THREE.Vector3(), lightningT = 0, flash = 0;
const WXP = {
  sereno: { cloud: 0.06, rain: 0, vis: 140000, wind: 3, gust: 0.1, turb: 0 },
  poco: { cloud: 0.35, rain: 0, vis: 90000, wind: 6, gust: 0.25, turb: 0.04 },
  nuvoloso: { cloud: 0.75, rain: 0, vis: 45000, wind: 11, gust: 0.4, turb: 0.1 },
  pioggia: { cloud: 0.92, rain: 0.6, vis: 12000, wind: 12, gust: 0.4, turb: 0.15 },
  temporale: { cloud: 1, rain: 1, vis: 5000, wind: 18, gust: 0.7, turb: 0.4, storm: true },
  nebbia: { cloud: 0.2, rain: 0, vis: 1400, wind: 1.5, gust: 0, turb: 0 }
};
const apt = icao => CA.APTS.find(a => a.icao === icao);

/* ---------- toast ---------- */
let toastT = 0;
function toast(t, sec) { const e = $('toast'); e.textContent = t; e.classList.add('on'); toastT = sec || 3; }

/* ---------- audio ---------- */
const AU = {
  ctx: null,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    const c = this.ctx, nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = nb.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.nb = nb;
    const noise = () => { const s = c.createBufferSource(); s.buffer = nb; s.loop = true; s.start(); return s; };
    this.master = c.createGain(); this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 12000;
    this.master.connect(this.lp); this.lp.connect(c.destination);
    // elica
    this.pO1 = c.createOscillator(); this.pO1.type = 'sawtooth'; this.pO2 = c.createOscillator(); this.pO2.type = 'square';
    this.pF = c.createBiquadFilter(); this.pF.type = 'lowpass'; this.pF.frequency.value = 600; this.pG = c.createGain(); this.pG.gain.value = 0;
    const p2g = c.createGain(); p2g.gain.value = 0.4; this.pO1.connect(this.pF); this.pO2.connect(p2g); p2g.connect(this.pF); this.pF.connect(this.pG); this.pG.connect(this.master); this.pO1.start(); this.pO2.start();
    // reattore
    this.jN = noise(); this.jF = c.createBiquadFilter(); this.jF.type = 'bandpass'; this.jF.Q.value = 0.7; this.jG = c.createGain(); this.jG.gain.value = 0;
    this.jN.connect(this.jF); this.jF.connect(this.jG); this.jG.connect(this.master);
    this.jW = c.createOscillator(); this.jW.type = 'sine'; this.jWG = c.createGain(); this.jWG.gain.value = 0; this.jW.connect(this.jWG); this.jWG.connect(this.master); this.jW.start();
    // rotore
    this.hN = noise(); this.hF = c.createBiquadFilter(); this.hF.type = 'lowpass'; this.hF.frequency.value = 260; this.hG = c.createGain(); this.hG.gain.value = 0; this.hM = c.createGain(); this.hM.gain.value = 0;
    this.hL = c.createOscillator(); this.hL.type = 'square'; this.hLG = c.createGain(); this.hLG.gain.value = 0.5;
    this.hN.connect(this.hF); this.hF.connect(this.hG); this.hG.connect(this.hM); this.hM.connect(this.master); this.hL.connect(this.hLG); this.hLG.connect(this.hM.gain); this.hL.start();
    // vento e pioggia
    this.wN = noise(); this.wF = c.createBiquadFilter(); this.wF.type = 'bandpass'; this.wF.Q.value = 0.5; this.wG = c.createGain(); this.wG.gain.value = 0; this.wN.connect(this.wF); this.wF.connect(this.wG); this.wG.connect(this.master);
    this.rN = noise(); this.rF = c.createBiquadFilter(); this.rF.type = 'highpass'; this.rF.frequency.value = 2500; this.rG = c.createGain(); this.rG.gain.value = 0; this.rN.connect(this.rF); this.rF.connect(this.rG); this.rG.connect(this.master);
    // avvisatore di stallo
    this.sO = c.createOscillator(); this.sO.type = 'square'; this.sO.frequency.value = 430; this.sG = c.createGain(); this.sG.gain.value = 0; this.sO.connect(this.sG); this.sG.connect(this.master); this.sO.start();
  },
  burst(len, freq, vol, delay) {
    if (!this.ctx || !S.sound) return; const c = this.ctx, t = c.currentTime + (delay || 0);
    const s = c.createBufferSource(); s.buffer = this.nb; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq; const g = c.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random()); s.stop(t + len + 0.1);
  },
  beep(freq, len) {
    if (!this.ctx || !S.sound) return; const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.frequency.value = freq; g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(g); g.connect(this.master); o.start(t); o.stop(t + len);
  },
  update(a, inside) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, on = S.sound && running && !paused && a && !a.crashed, sm = (p, v) => p.setTargetAtTime(v, t, 0.08);
    sm(this.master.gain, on ? S.vol : 0);
    if (!a) return;
    const s = a.spec, V = a.v.length();
    sm(this.lp.frequency, inside ? 1800 : 12000);
    sm(this.pG.gain, s.type === 'prop' ? a.rpm * 0.22 : 0);
    sm(this.pO1.frequency, 22 + a.rpm * 95); sm(this.pO2.frequency, 11 + a.rpm * 48); sm(this.pF.frequency, 300 + a.rpm * 1400);
    sm(this.jG.gain, s.type === 'jet' ? a.rpm * a.rpm * (a.ab ? 0.9 : 0.45) : 0); sm(this.jF.frequency, 300 + a.rpm * 1500 + (a.ab ? 300 : 0));
    sm(this.jWG.gain, s.type === 'jet' ? a.rpm * 0.025 : 0); sm(this.jW.frequency, 600 + a.rpm * 3200);
    sm(this.hG.gain, s.type === 'heli' ? a.rpm * 0.9 : 0); sm(this.hL.frequency, 4 + a.rpm * 18);
    sm(this.wG.gain, Math.min(0.35, V * V / 30000) * (inside ? 0.6 : 1)); sm(this.wF.frequency, 250 + V * 8);
    sm(this.rG.gain, WX ? WX.rain * 0.12 : 0);
    sm(this.sG.gain, a.stalled && (simT % 0.5) < 0.3 ? 0.08 : 0);
  }
};

/* ---------- comandi ---------- */
const keys = new Set();
const inp = { kp: 0, kr: 0, ky: 0, tp: 0, tr: 0, ty: 0, tilt: { p: 0, r: 0 }, pad: { p: 0, r: 0, y: 0 }, thrTouch: null, brakeHold: false };
let tiltRaw = { b: 0, g: 0, ok: false }, tiltCal = { b: 0, g: 0 };
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  const k = e.key.toLowerCase();
  if (running && !paused && ['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'pageup', 'pagedown'].includes(k)) e.preventDefault();
  if (e.repeat) { keys.add(k); return; }
  keys.add(k);
  if (!running) return;
  if (k === 'p' || k === 'escape') { if ($('mapov').classList.contains('on')) toggleMap(false); else togglePause(); return; }
  if (paused) return;
  if (k === 'g') act('gear'); else if (k === 'f') act(e.shiftKey ? 'flapUp' : 'flapDn'); else if (k === 'v' || k === 'c') act('view');
  else if (k === 'm') act('map'); else if (k === 'i') act('restart'); else if (k === '[') A.trim -= 0.01; else if (k === ']') A.trim += 0.01;
});
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());
const kd = (...ks) => ks.some(k => keys.has(k)) ? 1 : 0;

function act(a) {
  if (!A || A.crashed) return;
  const s = A.spec;
  if (a === 'gear') { if (!s.retract) toast('Questo aereo ha il carrello fisso'); else { A.gearCmd = A.gearCmd ? 0 : 1; if (A.onGround && A.gearCmd === 0) { A.gearCmd = 1; toast('A terra il carrello resta giù'); } else { toast(A.gearCmd ? 'Carrello giù' : 'Carrello su', 1.2); if (A.fail.gear && A.gearCmd) toast('Il carrello non scende: guasto!'); AU.burst(0.4, 300, 0.3); } } }
  else if (a === 'flapDn' || a === 'flapUp') { if (s.type === 'heli') return; A.flap = clamp(A.flap + (a === 'flapDn' ? 1 : -1), 0, s.flaps.length - 1); toast('Flap ' + Math.round(s.flaps[A.flap] * 100) + '%', 1.2); }
  else if (a === 'view') { view = (view + 1) % 4; camState.yaw = camState.pitch = 0; camState.ground = null; camState.init = false; toast('Visuale: ' + VIEWS[view], 1.2); }
  else if (a === 'map') toggleMap();
  else if (a === 'pause') togglePause();
  else if (a === 'restart') tryRestart();
}
let restartT = 0;
function tryRestart() {
  if (A.engineOn) return;
  if (A.fuel <= 0) { toast('Serbatoio vuoto: niente da fare, plana fino a una pista'); return; }
  if (restartT > 0) return;
  restartT = 3; toast('Avviamento in corso…', 2.5); AU.burst(2.5, 200, 0.25);
}
// joystick a schermo
(function () {
  const st = $('stick'), kn = $('knob'); let id = null;
  const mv = e => { const r = st.getBoundingClientRect(), R = r.width / 2; let dx = (e.clientX - r.left - R) / R, dy = (e.clientY - r.top - R) / R; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; } inp.tr = dx; inp.tp = dy; kn.style.transform = `translate(${dx * R * 0.6}px,${dy * R * 0.6}px)`; };
  st.addEventListener('pointerdown', e => { id = e.pointerId; st.setPointerCapture(id); mv(e); });
  st.addEventListener('pointermove', e => { if (e.pointerId === id) mv(e); });
  const up = e => { if (e.pointerId !== id) return; id = null; inp.tr = inp.tp = 0; kn.style.transform = ''; };
  st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up);
  const tb = $('thrBox'); let tid = null;
  const tm = e => { const r = tb.getBoundingClientRect(); inp.thrTouch = clamp(1 - (e.clientY - r.top) / r.height, 0, 1); };
  tb.addEventListener('pointerdown', e => { tid = e.pointerId; tb.setPointerCapture(tid); tm(e); });
  tb.addEventListener('pointermove', e => { if (e.pointerId === tid) tm(e); });
  tb.addEventListener('pointerup', () => { tid = null; });
  const hold = (el, on, off) => { el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); on(); el.classList.add('act'); }); const o = () => { off(); el.classList.remove('act'); }; el.addEventListener('pointerup', o); el.addEventListener('pointercancel', o); };
  hold($('rudL'), () => inp.ty = -1, () => inp.ty = 0); hold($('rudR'), () => inp.ty = 1, () => inp.ty = 0);
  hold($('brk'), () => inp.brakeHold = true, () => inp.brakeHold = false);
  document.querySelectorAll('#tbar .tb').forEach(b => b.addEventListener('click', () => act(b.dataset.a)));
})();
// inclinazione del telefono
addEventListener('deviceorientation', e => { if (e.beta == null) return; tiltRaw.b = e.beta; tiltRaw.g = e.gamma; tiltRaw.ok = true; });
const scrAngle = () => (screen.orientation && screen.orientation.angle != null) ? screen.orientation.angle : (window.orientation || 0);
function tiltVals() {
  const ang = ((scrAngle() % 360) + 360) % 360; let r, p;
  const b = tiltRaw.b - tiltCal.b, g = tiltRaw.g - tiltCal.g;
  if (ang === 90) { r = b; p = -g; } else if (ang === 270) { r = -b; p = g; } else { r = g; p = -b; }
  return { r, p };
}
function calibrate() { tiltCal.b = tiltRaw.b; tiltCal.g = tiltRaw.g; toast(tiltRaw.ok ? 'Inclinazione centrata' : 'Questo dispositivo non manda l\'inclinazione'); }
// trascinamento per guardarsi intorno
(function () {
  let id = null, lx = 0, ly = 0, pins = new Map(), pd = 0;
  const gl = $('gl');
  gl.addEventListener('pointerdown', e => { pins.set(e.pointerId, [e.clientX, e.clientY]); if (pins.size === 1) { id = e.pointerId; lx = e.clientX; ly = e.clientY; } if (pins.size === 2) { const p = [...pins.values()]; pd = Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]); } });
  gl.addEventListener('pointermove', e => {
    if (!pins.has(e.pointerId)) return; pins.set(e.pointerId, [e.clientX, e.clientY]);
    if (pins.size === 2) { const p = [...pins.values()], d = Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]); if (pd) camState.dist = clamp(camState.dist * pd / d, 0.3, 6); pd = d; return; }
    if (e.pointerId !== id) return;
    const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY;
    if (view === 0) { camState.yaw = clamp(camState.yaw - dx * 0.006, -2.6, 2.6); camState.pitch = clamp(camState.pitch - dy * 0.006, -1.1, 1.1); }
    else { camState.oyaw -= dx * 0.008; camState.opitch = clamp(camState.opitch + dy * 0.006, -0.3, 1.4); }
  });
  const up = e => { pins.delete(e.pointerId); if (e.pointerId === id) id = null; pd = 0; };
  gl.addEventListener('pointerup', up); gl.addEventListener('pointercancel', up);
  gl.addEventListener('dblclick', () => { camState.yaw = camState.pitch = 0; });
  gl.addEventListener('wheel', e => { camState.dist = clamp(camState.dist * (e.deltaY > 0 ? 1.1 : 0.9), 0.3, 6); }, { passive: true });
})();
let padPrev = [];
function readPad() {
  const ps = navigator.getGamepads ? navigator.getGamepads() : []; let gp = null;
  for (const p of ps) if (p && p.connected) { gp = p; break; }
  if (!gp) { inp.pad.p = inp.pad.r = inp.pad.y = 0; inp.pad.thr = null; return; }
  const dz = v => Math.abs(v) < 0.08 ? 0 : v;
  inp.pad.r = dz(gp.axes[0] || 0); inp.pad.p = dz(gp.axes[1] || 0); inp.pad.y = dz(gp.axes[2] || 0);
  if (S.pad === 'hotas' && gp.axes.length > 3) { inp.pad.thr = clamp((1 - (gp.axes[3] || 0)) / 2, 0, 1); inp.pad.y = dz(gp.axes[2] || 0); }
  else { inp.pad.thr = null; const up = gp.buttons[7] ? gp.buttons[7].value : 0, dn = gp.buttons[6] ? gp.buttons[6].value : 0; inp.pad.dthr = up - dn; }
  const b = i => gp.buttons[i] && gp.buttons[i].pressed, edge = i => b(i) && !padPrev[i];
  inp.pad.brake = b(0);
  if (edge(1)) act('gear'); if (edge(2)) act('flapDn'); if (edge(4)) act('flapUp'); if (edge(3)) act('view'); if (edge(9)) act('pause');
  padPrev = gp.buttons.map(x => x.pressed);
}
function updateControls(dt) {
  readPad();
  const ramp = (v, t, r) => v + clamp(t - v, -r * dt, r * dt);
  const kp = kd('arrowdown', 's') - kd('arrowup', 'w'), kr = kd('arrowright', 'd') - kd('arrowleft', 'a'), ky = kd('e', 'x') - kd('q', 'z');
  inp.kp = ramp(inp.kp, kp, kp ? 2.2 : 4); inp.kr = ramp(inp.kr, kr, kr ? 2.6 : 5); inp.ky = ramp(inp.ky, ky, 3);
  let tp = 0, tr = 0;
  if (S.tilt && tiltRaw.ok) { const t = tiltVals(); const dzv = (v, d) => Math.abs(v) < d ? 0 : v - Math.sign(v) * d; tr = clamp(dzv(t.r, 2) / 28, -1, 1) * (S.tiltInvR ? -1 : 1); tp = clamp(dzv(t.p, 2) / 22, -1, 1) * (S.tiltInvP ? -1 : 1); }
  const inv = S.invPitch ? -1 : 1;
  const c = A.ctl;
  c.pitch = clamp((inp.kp + inp.tp + tp + inp.pad.p) * inv, -1, 1);
  c.roll = clamp(inp.kr + inp.tr + tr + inp.pad.r, -1, 1);
  c.yaw = clamp(inp.ky + inp.ty + inp.pad.y, -1, 1);
  let dthr = (kd('+', '=', 'pageup', 'shift') - kd('-', 'pagedown', 'control')) * 0.45;
  if (inp.pad.dthr) dthr += inp.pad.dthr * 0.6;
  if (inp.thrTouch !== null) { c.thr = inp.thrTouch; inp.thrTouch = null; }
  if (inp.pad.thr != null) c.thr = inp.pad.thr;
  c.thr = clamp(c.thr + dthr * dt, 0, 1);
  c.brake = (kd('b', ' ') || inp.brakeHold || inp.pad.brake) ? 1 : 0;
}

/* ---------- avvio del volo ---------- */
let satOK = null;
CA.probeSat().then(ok => { satOK = ok; if (!running) { const mm = chooseMapMode(); if (mm !== CA.mapMode) { CA.mapMode = mm; terrain.reset(); } } $('mapNote').textContent = ok ? 'Mappa satellitare vera e montagne vere: collegate.' : 'Qui le mappe satellitari non si caricano (pagina protetta o niente internet): volerai su un terreno 3D generato. Nell\'app per Android la mappa vera funziona.'; });
function chooseMapMode() { if (S.map === 'gen') return 'proc'; if (S.map === 'sat') return 'sat'; return satOK ? 'sat' : 'proc'; }
function newWeather() {
  let k = F.wx; if (k === 'caso') { const ks = Object.keys(WXP); k = ks[(Math.random() * ks.length) | 0]; }
  if (!S.weather) k = 'sereno';
  const p = Object.assign({ key: k }, WXP[k]); p.dir = Math.random() * 360; if (!S.weather) { p.wind = 0; p.turb = 0; p.gust = 0; }
  return p;
}
function startFlight(retry) {
  AU.init();
  const from = apt(F.from), to = apt(F.to);
  if (F.mode === 'route' && F.from === F.to) { toast('Scegli un aeroporto di arrivo diverso dalla partenza'); return; }
  const mm = chooseMapMode();
  if (mm !== CA.mapMode) { CA.mapMode = mm; terrain.reset(); }
  CA.setOrigin(from.lat, from.lon); CA.placeAirports(); terrain.rebase();
  if (!retry || !WX) WX = newWeather();
  hour = F.hour;
  const spec = CA.SPECS[F.ac];
  if (model) scene.remove(model);
  model = CA.buildModel(F.ac); scene.add(model);
  A = CA.newState(spec);
  const h = from.hdg * D2R, dir = new THREE.Vector3(Math.sin(h), 0, -Math.cos(h));
  const c = CA.latLonToLocal(from.lat, from.lon);
  const air = F.start === 'air' && F.mode === 'free';
  if (air) {
    const d = spec.type === 'heli' ? 3000 : spec.id === 'a320' ? 14000 : 9000;
    A.p.set(c[0] - dir.x * (from.len / 2 + d), from.elev + d * Math.tan(3 * D2R) + 15, c[1] - dir.z * (from.len / 2 + d));
    A.q.setFromEuler(new THREE.Euler(0.02, -h, 0, 'YXZ'));
    const v = spec.approachKt * 1.25 / KT; A.v.copy(dir).multiplyScalar(v);
    A.onGround = false; A.ctl.thr = { heli: 0.53, cessna: 0.55, a320: 0.28, jet: 0.2 }[spec.id]; A.n1 = A.ctl.thr; A.rpm = spec.type === 'heli' ? 1 : 0.7;
    if (spec.retract) { A.gear = A.gearCmd = 0; }
    if (spec.type !== 'heli') A.flap = 1;
  } else {
    const off = spec.type === 'heli' ? 0 : from.len / 2 - 60;
    A.p.set(c[0] - dir.x * off, from.elev + spec.gearH, c[1] - dir.z * off);
    if (spec.type === 'heli') { A.p.x += -dir.z * (from.wid / 2 + 70); A.p.z += dir.x * (from.wid / 2 + 70); }
    A.q.setFromEuler(new THREE.Euler(0, -h, 0, 'YXZ'));
    A.ctl.thr = 0; A.n1 = 0; A.rpm = spec.type === 'heli' ? 0.6 : 0.25;
  }
  flight = { from, to: F.mode === 'route' ? to : null, t0: simT, dist: 0, fuel0: A.fuel, air: !air ? 0 : 10, lastTouch: null, done: false, last: A.p.clone(), maxAlt: 0 };
  view = spec.type === 'heli' ? 1 : (view === 3 ? 1 : view);
  camState.init = false; camState.ground = null; camState.dist = 1;
  running = true; paused = false; restartT = 0;
  ['menu', 'pause', 'result', 'settings', 'help'].forEach(i => $(i).classList.remove('on'));
  applyTouchUI();
  loadWait = 0;
  $('load').classList.add('on');
  toast(F.mode === 'route' ? `Volo ${from.city} → ${to.city}` : `${spec.name} a ${from.city}`, 3);
  if (S.multi) NET.start();
}
let loadWait = 0;
function applyTouchUI() {
  const on = running && (S.touch === 'on' || (S.touch === 'auto' && IS_TOUCH));
  $('touch').classList.toggle('on', on && !paused);
  $('tbar').classList.toggle('on', running && !paused);
}
function togglePause(force) {
  if (!running) return;
  paused = force !== undefined ? force : !paused;
  $('pause').classList.toggle('on', paused);
  if (paused && A) { const fl = flight; $('pauseInfo').textContent = `${A.spec.name} · ${fl.to ? fl.from.city + ' → ' + fl.to.city : 'Volo libero da ' + fl.from.city} · meteo: ${WX.key}`; }
  applyTouchUI();
}
function toggleMap(on) { const m = $('mapov'); const v = on !== undefined ? on : !m.classList.contains('on'); m.classList.toggle('on', v); if (v) drawMap(); }

/* ---------- guasti ---------- */
const INST = { asi: 'anemometro', att: 'orizzonte artificiale', alt: 'altimetro', hdg: 'bussola', vsi: 'variometro' };
let frozen = null;
function failure(kind) {
  if (!A || A.crashed) return;
  const f = A.fail;
  if (kind === 'engine') { f.engine = true; toast('GUASTO: motore spento! Premi «Riavvia motore» o plana fino a terra', 4); AU.beep(600, 0.4); }
  else if (kind === 'leak') { f.leak = true; toast('GUASTO: perdita di carburante, atterra presto', 4); AU.beep(600, 0.4); }
  else if (kind === 'inst') { const ks = Object.keys(INST); f.inst = ks[(Math.random() * ks.length) | 0]; frozen = null; toast('GUASTO: ' + INST[f.inst] + ' bloccato', 4); AU.beep(600, 0.4); }
  else if (kind === 'gear') { if (!A.spec.retract) { toast('Questo aereo ha il carrello fisso'); return; } f.gear = true; toast('GUASTO: il carrello non si muove più', 4); AU.beep(600, 0.4); }
  else if (kind === 'fix') {
    if (!A.onGround || A.v.length() > 1) { toast('Si ripara solo da fermi a terra'); return; }
    A.fail = { engine: false, leak: false, inst: null, gear: false }; A.engineOn = true; A.fuel = A.spec.fuelMax; toast('Aereo riparato e serbatoio pieno');
  }
}
document.querySelectorAll('#failBtns .btn').forEach(b => b.addEventListener('click', () => { togglePause(false); failure(b.dataset.f); }));

/* ---------- eventi di volo ---------- */
function onEvent(type, val) {
  if (type === 'crash') {
    AU.burst(2.5, 900, 1); AU.burst(1.5, 120, 0.8, 0.1);
    explode(A.p.clone());
    setTimeout(() => showResult('crash', val), 1400);
  } else if (type === 'touch') {
    AU.burst(0.25, 400, 0.5);
    if (flight.air < 4) return;
    const fpm = Math.round(-val * FPM);
    let r = fpm < 120 ? 'Atterraggio perfetto' : fpm < 300 ? 'Buon atterraggio' : fpm < 500 ? 'Atterraggio deciso' : 'Atterraggio duro';
    if (A.belly) r = 'Atterraggio sul ventre, senza carrello';
    flight.lastTouch = { fpm, r }; flight.air = 0;
    toast(r + ' · ' + fpm + ' piedi/min', 3.5);
  }
}
let boom = null;
function explode(p) {
  if (boom) scene.remove(boom);
  const g = new THREE.Group(); g.position.copy(p);
  const m1 = new THREE.MeshBasicMaterial({ color: 0xff7a20, transparent: true, opacity: 0.9 }), m2 = new THREE.MeshLambertMaterial({ color: 0x2a2a2a, transparent: true, opacity: 0.8 });
  for (let i = 0; i < 14; i++) { const s = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), i < 6 ? m1 : m2); s.position.set((Math.random() - .5) * 8, Math.random() * 6, (Math.random() - .5) * 8); s.userData.v = new THREE.Vector3((Math.random() - .5) * 6, 3 + Math.random() * 8, (Math.random() - .5) * 6); g.add(s); }
  g.userData.t = 0; boom = g; scene.add(g); model.visible = false;
}
function showResult(kind, why) {
  const fl = flight, st = $('resStats');
  const mins = (simT - fl.t0) / 60, used = fl.fuel0 - A.fuel;
  const rows = [['Tempo di volo', Math.floor(mins) + ' min ' + Math.round((mins % 1) * 60) + ' s'], ['Distanza', (fl.dist / 1000).toFixed(1).replace('.', ',') + ' km'], ['Quota massima', Math.round(fl.maxAlt * FT).toLocaleString('it-IT') + ' piedi'], ['Carburante usato', Math.round(used / A.spec.fuelMax * 100) + '%']];
  if (fl.lastTouch) rows.push(['Discesa all\'atterraggio', fl.lastTouch.fpm + ' piedi/min'], ['Valutazione', fl.lastTouch.r]);
  st.innerHTML = rows.map(r => `<dt>${r[0]}</dt><dd>${r[1]}</dd>`).join('');
  if (kind === 'crash') { $('resTitle').textContent = 'Incidente'; $('resText').textContent = why + '.'; $('resCont').hidden = true; }
  else { $('resTitle').textContent = 'Arrivato a ' + fl.to.city; $('resText').textContent = `Volo ${fl.from.city} → ${fl.to.city} completato con ${A.spec.name}.`; $('resCont').hidden = false; }
  paused = true; $('result').classList.add('on'); applyTouchUI();
}

/* ---------- telecamera ---------- */
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), eulC = new THREE.Euler();
const SIZE = { cessna: 11, a320: 40, jet: 14, heli: 13 };
function updateCamera(dt) {
  const s = A.spec, sz = SIZE[s.id];
  camera.up.set(0, 1, 0);
  if (view === 0) {
    tmpV.set(s.eye[0], s.eye[1], s.eye[2]).applyQuaternion(A.q); camera.position.copy(A.p).add(tmpV);
    eulC.set(camState.pitch - 0.08, camState.yaw, 0, 'YXZ'); tmpQ.setFromEuler(eulC);
    camera.quaternion.copy(A.q).multiply(tmpQ);
    camera.fov = 70; camera.near = 0.15;
  } else if (view === 1 || view === 2) {
    const at = CA.attitude(A);
    let yaw = view === 1 ? -at.hdg * D2R : 0; yaw += camState.oyaw;
    const dist = sz * 1.45 * camState.dist, el = view === 1 ? 0.18 + camState.opitch * 0.3 : camState.opitch;
    tmpV.set(Math.sin(yaw + Math.PI * (view === 1 ? 0 : 1)) * 0, 0, 0);
    const back = new THREE.Vector3(-Math.sin(-yaw), 0, Math.cos(-yaw));
    if (view === 2) back.set(Math.sin(camState.oyaw), 0, Math.cos(camState.oyaw));
    tmpV.copy(back).multiplyScalar(Math.cos(el) * dist); tmpV.y = Math.sin(el) * dist + sz * 0.12;
    const want = tmpV2.copy(A.p).add(tmpV);
    if (!camState.init) { camState.pos.copy(want); camState.init = true; }
    camState.pos.lerp(want, view === 1 ? Math.min(1, dt * 6) : 1);
    if (view === 1) { camState.pos.sub(A.p); camState.pos.setLength(dist); camState.pos.add(A.p); }
    camera.position.copy(camState.pos);
    const gy = CA.ground(camera.position.x, camera.position.z) + 1.5; if (camera.position.y < gy) camera.position.y = gy;
    camera.lookAt(A.p.x, A.p.y + sz * 0.1, A.p.z);
    camera.fov = 62; camera.near = 0.4;
  } else {
    const hv = tmpV.set(A.v.x, 0, A.v.z);
    if (!camState.ground || camState.ground.distanceTo(A.p) > Math.max(1500, sz * 60)) {
      if (hv.lengthSq() < 1) hv.set(0, 0, -1).applyQuaternion(A.q).setY(0);
      hv.normalize();
      const p = A.p.clone().addScaledVector(hv, Math.max(700, sz * 25)); p.x += -hv.z * sz * 4; p.z += hv.x * sz * 4;
      p.y = CA.ground(p.x, p.z) + 2.5; if (p.y < A.p.y - 3000) p.y = A.p.y - 400;
      camState.ground = p;
    }
    camera.position.copy(camState.ground); camera.lookAt(A.p);
    const d = camera.position.distanceTo(A.p);
    camera.fov = clamp(2 * Math.atan(sz * 2.2 * camState.dist / d) / D2R, 3, 60); camera.near = 0.5;
  }
  camera.updateProjectionMatrix();
}

/* ---------- ambiente: sole, nebbia, meteo ---------- */
const colTop = new THREE.Color(), colHor = new THREE.Color(), sunDir = new THREE.Vector3(), cloudCol = new THREE.Color();
let night = 0;
function updateEnv(dt) {
  const spd = { ferma: 0, reale: 1, x10: 10, x60: 60 }[S.dayCycle] || 0;
  hour = (hour + dt * spd / 3600 + 24) % 24;
  const el = Math.sin((hour - 6) / 12 * Math.PI) * 52 * D2R, az = ((hour - 6) / 12 * 180 + 90) * D2R;
  sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
  const cover = WX ? WX.cloud : 0;
  const day = CA.skyColors(sunDir.y, cover * 0.8, colTop, colHor);
  night = 1 - day;
  sky.mat.uniforms.top.value.copy(colTop); sky.mat.uniforms.hor.value.copy(colHor); sky.mat.uniforms.sun.value.copy(sunDir);
  sky.mat.uniforms.glow.value.setRGB(1, 0.85, 0.6).multiplyScalar(day * (1 - cover * 0.85));
  sky.sky.position.copy(camera.position); sky.stars.position.copy(camera.position);
  sky.stars.material.opacity = clamp(night * 1.2 - 0.2, 0, 1) * (1 - cover);
  const L = Math.max(0.0, day);
  sun.intensity = (0.15 + 2.6 * L) * (1 - cover * 0.55) + flash * 4;
  sun.color.setRGB(1, 0.8 + 0.2 * sst(0, 0.3, sunDir.y), 0.62 + 0.38 * sst(0, 0.35, sunDir.y));
  if (sunDir.y < 0) sun.position.copy(sunDir).multiplyScalar(-1).setY(0.6); else sun.position.copy(sunDir);
  sun.position.multiplyScalar(1000).add(A ? A.p : camera.position); sun.target.position.copy(A ? A.p : camera.position);
  if (night > 0.6) sun.color.setRGB(0.55, 0.65, 1);
  hemi.intensity = 0.12 + 1.15 * L + flash * 3; hemi.color.copy(colHor).lerp(new THREE.Color(0xffffff), 0.4);
  const vis = WX ? WX.vis : 120000;
  const alt = A ? A.p.y : 0, cb = 1600;
  let fogFar = vis; if (WX && WX.cloud > 0.85 && Math.abs(alt - cb - 300) < 350) fogFar = Math.min(fogFar, 300);
  scene.fog.color.copy(colHor); scene.fog.near = Math.min(fogFar * 0.08, 3000); scene.fog.far = fogFar;
  renderer.setClearColor(colHor);
  for (const m of CA.airportLights) m.opacity = clamp((night - 0.35) * 2, 0, 1) + (WX && WX.vis < 6000 ? 0.6 : 0);
  CA.towerGlass.emissive.setRGB(0.6, 0.55, 0.3).multiplyScalar(night);
  if (WX && WX.storm) {
    lightningT -= dt; if (lightningT <= 0) { lightningT = 6 + Math.random() * 14; flash = 1; const d = 1 + Math.random() * 4; AU.burst(3 + Math.random() * 2, 140, 0.9, d); }
  }
  flash = Math.max(0, flash - dt * 4);
  cloudCol.copy(new THREE.Color(0xffffff)).multiplyScalar(0.2 + 0.8 * L).lerp(colHor, 0.25); if (cover > 0.8) cloudCol.multiplyScalar(0.75);
  if (WX) {
    const t = simT; const gs = WX.wind * (1 + WX.gust * Math.sin(t * 0.7) * Math.sin(t * 1.9));
    const agl = A ? A.p.y - CA.ground(A.p.x, A.p.z) : 100, f = clamp(0.4 + agl / 500, 0.4, 1);
    const d = WX.dir * D2R; wind.set(-Math.sin(d) * gs * f, 0, Math.cos(d) * gs * f);
    WX.ox = (WX.ox || 0) + wind.x * dt; WX.oz = (WX.oz || 0) + wind.z * dt;
    clouds.update(camera.position, WX.cloud, cb, cloudCol, WX.ox, WX.oz);
    rain.update(camera.position, dt, A && A.p.y < cb + 400 ? WX.rain : 0, A ? A.v : tmpV.set(0, 0, 0));
  }
}

/* ---------- multigiocatore ---------- */
const NET = {
  mode: null, others: new Map(), id: Math.random().toString(36).slice(2, 10), lastSend: 0, room: null, peer: null, conns: [], host: false,
  async start() {
    if (this.mode) return;
    if (window.claude && window.claude.use) {
      this.mode = 'starting';
      try {
        const room = await window.claude.use('room');
        if (!room) { this.mode = null; return; }
        this.room = room; this.mode = 'room';
        room.onPeers(list => this.onPeers(list));
        toast('Multigiocatore attivo: vedi chi vola su questa pagina', 3);
      } catch (e) { this.mode = null; }
    } else this.startPeer();
  },
  onPeers(list) {
    const now = performance.now() / 1000, seen = new Set();
    for (const p of (list || [])) {
      const st = p && (p.presence || p.state || p.data || p.value);
      if (!st || typeof st !== 'object' || !st.pid || st.pid === this.id || p.you || p.self || p.isSelf) continue;
      this.recv(st, now); seen.add(String(st.pid));
    }
    for (const [k, o] of this.others) if (!seen.has(k) && this.mode === 'room') this.drop(k);
  },
  recv(st, now) {
    if (typeof st.la !== 'number' || typeof st.lo !== 'number' || !CA.SPECS[st.a]) return;
    const k = String(st.pid).slice(0, 20); let o = this.others.get(k);
    if (!o) { o = { model: CA.buildModel(st.a), a: st.a }; scene.add(o.model); this.others.set(k, o); toast(String(st.n || 'Un pilota').slice(0, 16) + ' è in volo con te', 2.5); }
    if (o.a !== st.a) { scene.remove(o.model); o.model = CA.buildModel(st.a); scene.add(o.model); o.a = st.a; }
    o.n = String(st.n || 'Pilota').slice(0, 16); o.la = st.la; o.lo = st.lo; o.al = +st.al || 0; o.h = +st.h || 0; o.p = +st.p || 0; o.r = +st.r || 0; o.sp = +st.sp || 0; o.t = now;
  },
  drop(k) { const o = this.others.get(k); if (o) { scene.remove(o.model); this.others.delete(k); } },
  state() {
    const at = CA.attitude(A), ll = CA.localToLatLon(A.p.x, A.p.z);
    return { pid: this.id, n: (F.name || 'Pilota').slice(0, 16), a: A.spec.id, la: +ll[0].toFixed(6), lo: +ll[1].toFixed(6), al: Math.round(A.p.y * 10) / 10, h: Math.round(at.hdg * 10) / 10, p: +at.pitch.toFixed(3), r: +at.roll.toFixed(3), sp: Math.round(A.v.length()) };
  },
  tick(now) {
    if (!S.multi || !A || !this.mode || this.mode === 'starting') return;
    if (now - this.lastSend > 0.3) {
      this.lastSend = now; const st = this.state();
      if (this.mode === 'room') { try { this.room.presence(st); } catch (e) { } }
      else if (this.mode === 'peer') { const msg = JSON.stringify(st); for (const c of this.conns) if (c.open) try { c.send(msg); } catch (e) { } }
    }
    for (const [k, o] of this.others) {
      if (now - o.t > 12) { this.drop(k); continue; }
      const p = CA.latLonToLocal(o.la, o.lo);
      tmpV.set(p[0], o.al, p[1]);
      o.model.position.lerp(tmpV, o.model.position.distanceTo(tmpV) > 500 ? 1 : 0.15);
      o.model.quaternion.setFromEuler(eulC.set(o.p, -o.h * D2R, -o.r, 'YXZ'));
      const ud = o.model.userData; if (ud.prop) ud.prop.rotation.z += 0.8; if (ud.rotor) ud.rotor.rotation.y += 0.5;
    }
  },
  stop() { for (const k of [...this.others.keys()]) this.drop(k); if (this.room) try { this.room.presence(null); } catch (e) { } if (this.peer) try { this.peer.destroy(); } catch (e) { } this.peer = null; this.conns = []; this.mode = null; },
  startPeer() {
    if (!navigator.onLine) return;
    this.mode = 'starting';
    const go = () => {
      if (!window.Peer) { this.mode = null; return; }
      const hostId = 'cieliaperti-' + (S.room || 'PARMA').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const hook = c => { this.conns.push(c); c.on('data', d => { let st; try { st = typeof d === 'string' ? JSON.parse(d) : d; } catch (e) { return; } this.recv(st, performance.now() / 1000); if (this.host) for (const o of this.conns) if (o !== c && o.open) try { o.send(typeof d === 'string' ? d : JSON.stringify(d)); } catch (e) { } }); c.on('close', () => { this.conns = this.conns.filter(x => x !== c); }); };
      const asHost = () => {
        const p = new Peer(hostId); this.peer = p;
        p.on('open', () => { this.host = true; this.mode = 'peer'; toast('Stanza «' + S.room + '» aperta: chi entra con lo stesso codice vola con te', 3); });
        p.on('connection', hook);
        p.on('error', e => { if (e.type === 'unavailable-id') { p.destroy(); asGuest(); } else if (this.mode !== 'peer') this.mode = null; });
      };
      const asGuest = () => {
        const p = new Peer(); this.peer = p; this.host = false;
        p.on('open', () => { const c = p.connect(hostId, { reliable: false }); hook(c); c.on('open', () => { this.mode = 'peer'; toast('Sei entrato nella stanza «' + S.room + '»', 3); }); c.on('close', () => { if (this.peer === p) { this.stop(); setTimeout(() => S.multi && running && this.start(), 3000 + Math.random() * 3000); } }); });
        p.on('error', () => { if (this.mode !== 'peer') this.mode = null; });
      };
      asHost();
    };
    if (window.Peer) go(); else { const sc = document.createElement('script'); sc.src = 'peerjs.min.js'; sc.onload = go; sc.onerror = () => { this.mode = null; }; document.head.appendChild(sc); }
  }
};

/* ---------- strumenti ---------- */
const C2 = { bg: '#14171c', face: '#0b0d10', tick: '#e8ebef', mute: '#8d96a3', sig: '#ff6a1a', grn: '#38d27c', yel: '#f3c63f', red: '#ec3b36', sky: '#2f7fd0', earth: '#7a5430' };
function dial(x, y, r, label) {
  hx.fillStyle = '#2a2f37'; hx.beginPath(); hx.arc(x, y, r + 4, 0, 7); hx.fill();
  hx.fillStyle = C2.face; hx.beginPath(); hx.arc(x, y, r, 0, 7); hx.fill();
  hx.fillStyle = C2.mute; hx.font = `600 ${Math.max(10, r * 0.17)}px 'Barlow Condensed',sans-serif`; hx.textAlign = 'center'; hx.textBaseline = 'middle';
  if (label) hx.fillText(label, x, y + r * 0.42);
}
function needle(x, y, len, ang, w, col) { hx.strokeStyle = col || '#fff'; hx.lineWidth = w; hx.lineCap = 'round'; hx.beginPath(); hx.moveTo(x - Math.sin(ang) * len * 0.15, y + Math.cos(ang) * len * 0.15); hx.lineTo(x + Math.sin(ang) * len, y - Math.cos(ang) * len); hx.stroke(); }
function ticks(x, y, r, a0, a1, n, major, labels) {
  hx.strokeStyle = C2.tick; hx.fillStyle = C2.tick; hx.font = `600 ${Math.max(10, r * 0.2)}px 'Barlow Condensed',sans-serif`;
  for (let i = 0; i <= n; i++) {
    const a = a0 + (a1 - a0) * i / n, M = i % major === 0; hx.lineWidth = M ? 2 : 1;
    hx.beginPath(); hx.moveTo(x + Math.sin(a) * r * (M ? 0.78 : 0.86), y - Math.cos(a) * r * (M ? 0.78 : 0.86)); hx.lineTo(x + Math.sin(a) * r * 0.95, y - Math.cos(a) * r * 0.95); hx.stroke();
    if (M && labels) { const l = labels(i); if (l !== null) hx.fillText(l, x + Math.sin(a) * r * 0.62, y - Math.cos(a) * r * 0.62); }
  }
}
function arcBand(x, y, r, a0, a1, col, w) { hx.strokeStyle = col; hx.lineWidth = w; hx.beginPath(); hx.arc(x, y, r, a0 - Math.PI / 2, a1 - Math.PI / 2); hx.stroke(); }
function failFlag(x, y, r) { hx.fillStyle = C2.red; hx.fillRect(x - r * 0.45, y - r * 0.12, r * 0.9, r * 0.24); hx.fillStyle = '#fff'; hx.font = `700 ${r * 0.17}px 'Barlow Condensed',sans-serif`; hx.fillText('GUASTO', x, y + 1); }
function attitudeBall(x, y, r, pitch, roll) {
  hx.save(); hx.beginPath(); hx.arc(x, y, r, 0, 7); hx.clip();
  hx.translate(x, y); hx.rotate(-roll); const k = r / (25 * D2R), off = pitch * k;
  hx.fillStyle = C2.sky; hx.fillRect(-r * 2, -r * 3 + off, r * 4, r * 3); hx.fillStyle = C2.earth; hx.fillRect(-r * 2, off, r * 4, r * 3);
  hx.strokeStyle = '#fff'; hx.lineWidth = 2; hx.beginPath(); hx.moveTo(-r * 2, off); hx.lineTo(r * 2, off); hx.stroke();
  hx.lineWidth = 1.2; hx.fillStyle = '#fff'; hx.font = `600 ${r * 0.15}px 'Barlow Condensed',sans-serif`;
  for (let d = -20; d <= 20; d += 5) { if (!d) continue; const yy = off - d * D2R * k, w = d % 10 ? r * 0.18 : r * 0.36; hx.beginPath(); hx.moveTo(-w, yy); hx.lineTo(w, yy); hx.stroke(); if (!(d % 10)) hx.fillText(Math.abs(d), w + r * 0.14, yy); }
  hx.restore();
  hx.strokeStyle = C2.sig; hx.lineWidth = 3; hx.beginPath(); hx.moveTo(x - r * 0.55, y); hx.lineTo(x - r * 0.18, y); hx.lineTo(x - r * 0.1, y + r * 0.1); hx.moveTo(x + r * 0.55, y); hx.lineTo(x + r * 0.18, y); hx.lineTo(x + r * 0.1, y + r * 0.1); hx.stroke();
  hx.fillStyle = C2.sig; hx.beginPath(); hx.arc(x, y, 3, 0, 7); hx.fill();
  hx.save(); hx.translate(x, y); hx.rotate(-roll); hx.fillStyle = '#fff'; hx.beginPath(); hx.moveTo(0, -r * 0.92); hx.lineTo(-6, -r * 0.8); hx.lineTo(6, -r * 0.8); hx.fill(); hx.restore();
  for (const d of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) { const a = d * D2R; hx.strokeStyle = '#fff'; hx.lineWidth = d % 30 ? 1 : 2; hx.beginPath(); hx.moveTo(x + Math.sin(a) * r * 0.97, y - Math.cos(a) * r * 0.97); hx.lineTo(x + Math.sin(a) * r * (d % 30 ? 0.9 : 0.86), y - Math.cos(a) * r * (d % 30 ? 0.9 : 0.86)); hx.stroke(); }
}
function readings() {
  const at = CA.attitude(A), agl = A.p.y - CA.ground(A.p.x, A.p.z);
  const r = { asi: A.ias * KT, att: [at.pitch, at.roll], alt: A.p.y * FT, hdg: at.hdg, vsi: A.v.y * FPM, agl, at };
  if (A.fail.inst) { if (!frozen) frozen = JSON.parse(JSON.stringify(r)); r[A.fail.inst] = frozen[A.fail.inst]; }
  return r;
}
function routeInfo() {
  if (!flight || !flight.to) return null;
  const t = flight.to, p = CA.latLonToLocal(t.lat, t.lon), dx = p[0] - A.p.x, dz = p[1] - A.p.z;
  const brg = ((Math.atan2(dx, -dz) / D2R) + 360) % 360, d = Math.hypot(dx, dz);
  return { t, brg, d };
}
function drawPanel(R) {
  const s = A.spec, ph = Math.min(H * 0.36, 240, W * 0.3), y0 = H - ph;
  const g = hx.createLinearGradient(0, y0, 0, H); g.addColorStop(0, '#30353d'); g.addColorStop(1, '#1b1e23');
  hx.fillStyle = g; hx.beginPath(); hx.moveTo(0, y0 + 18); hx.quadraticCurveTo(W / 2, y0 - 14, W, y0 + 18); hx.lineTo(W, H); hx.lineTo(0, H); hx.fill();
  hx.fillStyle = 'rgba(0,0,0,.35)'; hx.fillRect(0, y0 + 14, W, 3);
  if (s.id !== 'jet') { hx.fillStyle = '#1b1e23'; hx.beginPath(); hx.moveTo(0, 0); hx.lineTo(W * 0.045, 0); hx.lineTo(W * 0.02, y0 + 20); hx.lineTo(0, y0 + 20); hx.fill(); hx.beginPath(); hx.moveTo(W, 0); hx.lineTo(W * 0.955, 0); hx.lineTo(W * 0.98, y0 + 20); hx.lineTo(W, y0 + 20); hx.fill(); }
  const tch = $('touch').classList.contains('on'), sl = tch ? 175 : (W < 700 ? 10 : 40), sr = tch ? 235 : sl;
  const n = 6, side = sl, slot = (W - sl - sr) / n, r = Math.min(slot * 0.42, ph * 0.36), cy = y0 + ph * 0.47;
  const cx = i => side + slot * (i + 0.5);
  // anemometro
  let x = cx(0); dial(x, cy, r, 'NODI'); const mx = s.gaugeKt, a0 = -150 * D2R, a1 = 150 * D2R, ka = v => a0 + (a1 - a0) * clamp(v / mx, 0, 1);
  arcBand(x, cy, r * 0.93, ka(s.approachKt * 0.75), ka(s.approachKt * 1.4), '#ddd', 4); arcBand(x, cy, r * 0.88, ka(s.approachKt * 0.85), ka(s.cruiseKt * 1.15), C2.grn, 4); arcBand(x, cy, r * 0.88, ka(s.cruiseKt * 1.15), ka(mx * 0.9), C2.yel, 4); arcBand(x, cy, r * 0.88, ka(mx * 0.9), ka(mx * 0.92), C2.red, 6);
  ticks(x, cy, r, a0, a1, 20, 4, i => String(Math.round(mx * i / 20))); needle(x, cy, r * 0.8, ka(R.asi), 3); if (A.fail.inst === 'asi') failFlag(x, cy - r * 0.3, r);
  // orizzonte
  x = cx(1); dial(x, cy, r); attitudeBall(x, cy, r * 0.94, R.att[0], R.att[1]); if (A.fail.inst === 'att') failFlag(x, cy + r * 0.5, r);
  // altimetro
  x = cx(2); dial(x, cy, r, 'PIEDI'); ticks(x, cy, r, 0, Math.PI * 2 * 0.98, 50, 5, i => i < 50 ? String(i / 5) : null);
  hx.fillStyle = '#1c2026'; hx.fillRect(x - r * 0.34, cy + r * 0.12, r * 0.68, r * 0.24); hx.fillStyle = '#fff'; hx.font = `600 ${r * 0.2}px 'Barlow Condensed',sans-serif`; hx.fillText(Math.round(R.alt).toLocaleString('it-IT'), x, cy + r * 0.25);
  needle(x, cy, r * 0.55, R.alt / 10000 * Math.PI * 2, 4); needle(x, cy, r * 0.82, (R.alt % 1000) / 1000 * Math.PI * 2, 2.5); if (A.fail.inst === 'alt') failFlag(x, cy - r * 0.3, r);
  // bussola
  x = cx(3); dial(x, cy, r); hx.save(); hx.translate(x, cy); hx.rotate(-R.hdg * D2R);
  for (let d = 0; d < 360; d += 10) { const a = d * D2R, M = d % 30 === 0; hx.strokeStyle = '#fff'; hx.lineWidth = M ? 2 : 1; hx.beginPath(); hx.moveTo(Math.sin(a) * r * (M ? 0.76 : 0.84), -Math.cos(a) * r * (M ? 0.76 : 0.84)); hx.lineTo(Math.sin(a) * r * 0.94, -Math.cos(a) * r * 0.94); hx.stroke(); if (M) { hx.fillStyle = d % 90 ? '#fff' : C2.sig; hx.font = `600 ${r * 0.19}px 'Barlow Condensed',sans-serif`; hx.fillText({ 0: 'N', 90: 'E', 180: 'S', 270: 'O' }[d] || d / 10, Math.sin(a) * r * 0.6, -Math.cos(a) * r * 0.6); } }
  const ri = routeInfo(); if (ri) { const a = ri.brg * D2R; hx.fillStyle = C2.grn; hx.beginPath(); hx.moveTo(Math.sin(a) * r * 0.98, -Math.cos(a) * r * 0.98); hx.lineTo(Math.sin(a - 0.08) * r * 0.8, -Math.cos(a - 0.08) * r * 0.8); hx.lineTo(Math.sin(a + 0.08) * r * 0.8, -Math.cos(a + 0.08) * r * 0.8); hx.fill(); }
  hx.restore(); hx.strokeStyle = C2.sig; hx.lineWidth = 3; hx.beginPath(); hx.moveTo(x, cy - r * 0.35); hx.lineTo(x, cy + r * 0.3); hx.moveTo(x - r * 0.25, cy - r * 0.05); hx.lineTo(x + r * 0.25, cy - r * 0.05); hx.stroke();
  hx.fillStyle = '#fff'; hx.font = `600 ${r * 0.2}px 'Barlow Condensed',sans-serif`; hx.fillText(String(Math.round(R.hdg) % 360).padStart(3, '0') + '°', x, cy - r * 1.12 + 6); if (A.fail.inst === 'hdg') failFlag(x, cy + r * 0.5, r);
  // variometro
  x = cx(4); dial(x, cy, r, 'PIEDI/MIN'); const vmax = s.id === 'a320' || s.id === 'jet' ? 6000 : 2000, kv = v => -Math.PI / 2 + clamp(v / vmax, -1, 1) * 160 * D2R;
  ticks(x, cy, r, kv(-vmax), kv(vmax), 16, 4, i => String(Math.abs((i - 8) / 8 * vmax / 1000))); needle(x, cy, r * 0.82, kv(R.vsi), 3); if (A.fail.inst === 'vsi') failFlag(x, cy - r * 0.3, r);
  // motore
  x = cx(5); dial(x, cy, r, s.type === 'prop' ? 'GIRI ×100' : s.type === 'heli' ? 'ROTORE %' : 'SPINTA %');
  const e0 = -130 * D2R, e1 = 130 * D2R, kk = v => e0 + (e1 - e0) * clamp(v, 0, 1.1) / 1.1;
  arcBand(x, cy, r * 0.88, kk(0.6), kk(1.0), C2.grn, 4); arcBand(x, cy, r * 0.88, kk(1.0), kk(1.1), C2.red, 4);
  ticks(x, cy, r, e0, e1, 11, 1, i => s.type === 'prop' ? (i % 2 ? null : String(Math.round(i * 2.7))) : (i % 2 ? null : String(i * 10)));
  needle(x, cy, r * 0.8, kk(s.type === 'heli' ? A.rpm : A.rpm), 3);
  // striscia in basso
  const by = H - ph * 0.1, bh = Math.max(14, ph * 0.08); hx.font = `600 ${bh * 0.9}px 'Barlow Condensed',sans-serif`; hx.textAlign = 'left'; hx.textBaseline = 'middle';
  let bx = side + 6;
  const lab = (t, col) => { hx.fillStyle = col || C2.tick; hx.fillText(t, bx, by); bx += hx.measureText(t).width + 18; };
  lab('Carburante ' + Math.round(A.fuel / s.fuelMax * 100) + '%', A.fuel / s.fuelMax < 0.15 ? C2.red : C2.tick);
  lab((s.type === 'heli' ? 'Collettivo ' : 'Motore ') + Math.round(A.ctl.thr * 100) + '%' + (A.ab ? ' POSTBRUCIATORE' : ''), A.ab ? C2.sig : C2.tick);
  if (s.type !== 'heli') lab('Flap ' + Math.round(s.flaps[A.flap] * 100) + '%');
  if (s.retract) lab(A.gear > 0.99 ? 'Carrello giù' : A.gear < 0.01 ? 'Carrello su' : 'Carrello in movimento', A.gear > 0.99 ? C2.grn : A.gear < 0.01 ? C2.mute : C2.yel);
  if (A.ctl.brake) lab('Freni', C2.sig);
  if (Math.abs(A.trim) > 0.001) lab('Trim ' + (A.trim > 0 ? '+' : '') + Math.round(A.trim * 100));
  hx.textAlign = 'center';
}
function drawJetHud(R) {
  const cx = W / 2, cy = H * 0.36, sc = Math.min(W, H) * 0.012; hx.strokeStyle = 'rgba(80,255,140,.85)'; hx.fillStyle = 'rgba(80,255,140,.9)'; hx.lineWidth = 1.5; hx.font = `600 ${Math.max(13, sc * 1.4)}px 'Barlow Condensed',sans-serif`;
  hx.save(); hx.translate(cx, cy); hx.rotate(-R.at.roll);
  for (let d = -30; d <= 30; d += 10) { const y = (R.at.pitch / D2R - d) * sc * 2; if (Math.abs(y) > H * 0.3) continue; hx.setLineDash(d < 0 ? [6, 5] : []); hx.beginPath(); hx.moveTo(-sc * 14, y); hx.lineTo(-sc * 4, y); hx.moveTo(sc * 4, y); hx.lineTo(sc * 14, y); hx.stroke(); if (d) hx.fillText(d, sc * 17, y); }
  hx.setLineDash([]); hx.restore();
  hx.beginPath(); hx.moveTo(cx - sc * 3, cy); hx.lineTo(cx - sc, cy); hx.lineTo(cx, cy + sc); hx.lineTo(cx + sc, cy); hx.lineTo(cx + sc * 3, cy); hx.stroke();
  hx.textAlign = 'right'; hx.fillText(Math.round(R.asi) + ' kt', cx - sc * 20, cy); hx.textAlign = 'left'; hx.fillText(Math.round(R.alt).toLocaleString('it-IT') + ' ft', cx + sc * 20, cy); hx.textAlign = 'center';
  hx.fillText(String(Math.round(R.hdg) % 360).padStart(3, '0'), cx, cy - H * 0.15); hx.fillText('G ' + A.g.toFixed(1), cx - sc * 20, cy + sc * 4);
}
function drawCompact(R) {
  const s = A.spec, x = 12, y = Math.max(12, 0), fs = W < 600 ? 15 : 17;
  hx.fillStyle = 'rgba(10,18,32,.62)'; const w = fs * 9.8, h = fs * 8.4; hx.beginPath(); hx.roundRect ? hx.roundRect(x, y, w, h, 10) : hx.rect(x, y, w, h); hx.fill();
  hx.textAlign = 'left'; hx.textBaseline = 'top'; hx.font = `600 ${fs}px 'Barlow Condensed',sans-serif`;
  const rows = [['Velocità', Math.round(R.asi) + ' kt'], ['Quota', Math.round(R.alt).toLocaleString('it-IT') + ' ft'], ['Salita', (R.vsi > 0 ? '+' : '') + Math.round(R.vsi / 10) * 10], ['Rotta', String(Math.round(R.hdg) % 360).padStart(3, '0') + '°'], [s.type === 'heli' ? 'Collettivo' : 'Motore', Math.round(A.ctl.thr * 100) + '%'], ['Carburante', Math.round(A.fuel / s.fuelMax * 100) + '%']];
  if (s.retract) rows.push(['Carrello', A.gear > 0.99 ? 'giù' : A.gear < 0.01 ? 'su' : '…']); else if (s.type !== 'heli') rows.push(['Flap', Math.round(s.flaps[A.flap] * 100) + '%']); else rows.push(['Da terra', Math.round(R.agl * FT) + ' ft']);
  rows.forEach((r, i) => { hx.fillStyle = '#9fb0cb'; hx.fillText(r[0], x + 10, y + 8 + i * fs * 1.12); hx.fillStyle = '#fff'; hx.textAlign = 'right'; hx.fillText(r[1], x + w - 10, y + 8 + i * fs * 1.12); hx.textAlign = 'left'; });
  hx.textAlign = 'center'; hx.textBaseline = 'middle';
}
function drawHud() {
  hx.clearRect(0, 0, W, H);
  if (!A || !running) return;
  const R = readings();
  if (view === 0) { drawPanel(R); if (A.spec.hud) drawJetHud(R); } else if (S.hudOut) drawCompact(R);
  hx.textAlign = 'center'; hx.textBaseline = 'middle';
  const ri = routeInfo();
  if (ri) {
    const t = `→ ${ri.t.city} (${ri.t.icao}) · ${(ri.d / 1000).toFixed(1).replace('.', ',')} km · rotta ${String(Math.round(ri.brg)).padStart(3, '0')}°`;
    hx.font = `600 ${W < 600 ? 15 : 18}px 'Barlow Condensed',sans-serif`; const w = hx.measureText(t).width + 26, y = view === 0 ? 22 : 22;
    hx.fillStyle = 'rgba(10,18,32,.62)'; hx.fillRect(W / 2 - w / 2, y - 15, w, 30); hx.fillStyle = '#fff'; hx.fillText(t, W / 2, y);
    if (view !== 0) { const rel = (ri.brg - R.at.hdg) * D2R; hx.save(); hx.translate(W / 2, y + 34); hx.rotate(rel); hx.fillStyle = C2.grn; hx.beginPath(); hx.moveTo(0, -12); hx.lineTo(8, 8); hx.lineTo(0, 3); hx.lineTo(-8, 8); hx.fill(); hx.restore(); }
  }
  // avvisi
  const warns = [];
  if (A.stalled) warns.push('STALLO');
  if (!A.engineOn && !A.crashed) warns.push(A.fuel <= 0 ? 'SERBATOIO VUOTO' : 'MOTORE SPENTO');
  if (A.fuel / A.spec.fuelMax < 0.1 && A.fuel > 0) warns.push('CARBURANTE BASSO');
  if (!A.onGround && R.agl < 180 && A.v.y < -9 && A.spec.type !== 'heli') warns.push('TERRENO! CABRA');
  if (A.spec.retract && A.gear < 0.95 && !A.onGround && R.agl < 300 && A.v.y < -1) warns.push('CARRELLO SU');
  if (warns.length && (simT % 0.8) < 0.55) {
    hx.font = `700 ${W < 600 ? 22 : 28}px 'Barlow Condensed',sans-serif`;
    warns.forEach((w, i) => { const y = H * (view === 0 ? 0.18 : 0.3) + i * 34, tw = hx.measureText(w).width + 24; hx.fillStyle = 'rgba(160,20,20,.85)'; hx.fillRect(W / 2 - tw / 2, y - 16, tw, 32); hx.fillStyle = '#fff'; hx.fillText(w, W / 2, y); });
  }
  // altri piloti
  hx.font = `600 15px 'Barlow Condensed',sans-serif`;
  for (const o of NET.others.values()) {
    tmpV.copy(o.model.position); const d = tmpV.distanceTo(camera.position); tmpV.y += 8; tmpV.project(camera);
    if (tmpV.z > 1 || Math.abs(tmpV.x) > 1.1 || Math.abs(tmpV.y) > 1.1) continue;
    const sx = (tmpV.x + 1) / 2 * W, sy = (1 - tmpV.y) / 2 * H, t = o.n + ' · ' + (d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1).replace('.', ',') + ' km');
    const tw = hx.measureText(t).width + 14; hx.fillStyle = 'rgba(255,106,26,.85)'; hx.fillRect(sx - tw / 2, sy - 22, tw, 20); hx.fillStyle = '#fff'; hx.fillText(t, sx, sy - 12);
  }
  $('restartBtn').hidden = A.engineOn || A.crashed;
}

/* ---------- mappa ---------- */
let mapItaly = false;
function drawMap() {
  const cv = $('mapCv'), d = Math.min(devicePixelRatio || 1, 2), w = innerWidth, h = innerHeight; cv.width = w * d; cv.height = h * d;
  const g = cv.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = '#0c1a2e'; g.fillRect(0, 0, w, h);
  const me = A ? CA.localToLatLon(A.p.x, A.p.z) : [44.8, 10.3];
  let lat0, lon0, span;
  if (mapItaly) { lat0 = 42.5; lon0 = 11.5; span = 13; } else { lat0 = me[0]; lon0 = me[1]; span = 2.2; }
  const k = Math.min(w, h) / span, cl = Math.cos(lat0 * D2R);
  const P = (la, lo) => [w / 2 + (lo - lon0) * cl * k, h / 2 - (la - lat0) * k];
  g.strokeStyle = 'rgba(255,255,255,.07)'; g.lineWidth = 1;
  for (let la = Math.floor(lat0 - span); la <= lat0 + span; la += mapItaly ? 1 : 0.25) { const a = P(la, lon0 - span * 2), b = P(la, lon0 + span * 2); g.beginPath(); g.moveTo(0, a[1]); g.lineTo(w, b[1]); g.stroke(); }
  for (let lo = Math.floor(lon0 - span * 2); lo <= lon0 + span * 2; lo += mapItaly ? 1 : 0.25) { const a = P(lat0 + span, lo); g.beginPath(); g.moveTo(a[0], 0); g.lineTo(a[0], h); g.stroke(); }
  if (flight && flight.to) { const a = P(flight.from.lat, flight.from.lon), b = P(flight.to.lat, flight.to.lon); g.strokeStyle = '#38d27c'; g.setLineDash([8, 6]); g.lineWidth = 2; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); g.setLineDash([]); }
  g.font = "600 14px 'Barlow Condensed',sans-serif"; g.textAlign = 'left'; g.textBaseline = 'middle';
  for (const a of CA.APTS) { const p = P(a.lat, a.lon); if (p[0] < -50 || p[0] > w + 50 || p[1] < -50 || p[1] > h + 50) continue; g.fillStyle = flight && flight.to === a ? '#38d27c' : '#fff'; g.save(); g.translate(p[0], p[1]); g.rotate(a.hdg * D2R); g.fillRect(-2, -7, 4, 14); g.restore(); g.fillText(a.icao + ' ' + a.city, p[0] + 9, p[1]); }
  for (const o of NET.others.values()) { const p = P(o.la, o.lo); g.fillStyle = '#ff6a1a'; g.beginPath(); g.arc(p[0], p[1], 5, 0, 7); g.fill(); g.fillText(o.n, p[0] + 8, p[1] - 10); }
  if (A) { const p = P(me[0], me[1]), hd = CA.attitude(A).hdg * D2R; g.save(); g.translate(p[0], p[1]); g.rotate(hd); g.fillStyle = '#ff6a1a'; g.beginPath(); g.moveTo(0, -12); g.lineTo(8, 9); g.lineTo(0, 4); g.lineTo(-8, 9); g.fill(); g.restore(); }
  g.fillStyle = '#9fb0cb'; g.textAlign = 'left'; g.fillText(mapItaly ? 'Tutti gli aeroporti' : 'Intorno a te (circa 240 km)', 14, h - 18);
}
$('mapClose').onclick = () => toggleMap(false);
$('mapZoom').onclick = () => { mapItaly = !mapItaly; $('mapZoom').textContent = mapItaly ? 'Vicino' : 'Italia'; drawMap(); };

/* ---------- menu e impostazioni ---------- */
const AC_ICON = {
  cessna: '<svg viewBox="0 0 120 40"><path d="M14 22 Q16 17 30 17 L96 18 Q104 19 108 22 Q104 25 96 26 L30 27 Q16 27 14 22Z M40 13 L84 13 L84 16 L40 16Z M18 18 L10 7 L16 7 L28 18Z" fill="currentColor"/></svg>',
  a320: '<svg viewBox="0 0 120 40"><path d="M8 21 Q10 16 22 16 L104 16 Q114 17 116 21 Q114 25 104 26 L22 26 Q10 26 8 21Z M50 26 L66 38 L74 38 L66 26Z M12 17 L4 3 L12 3 L26 17Z" fill="currentColor"/></svg>',
  jet: '<svg viewBox="0 0 120 40"><path d="M6 21 L30 17 L96 18 L116 21 L96 24 L30 25Z M48 24 L84 36 L90 36 L76 24Z M18 18 L10 5 L18 5 L32 18Z" fill="currentColor"/></svg>',
  heli: '<svg viewBox="0 0 120 40"><path d="M20 24 Q22 14 40 14 Q58 14 60 24 Q58 32 40 32 Q22 32 20 24Z M58 21 L106 19 L106 23 L58 25Z M100 14 L106 14 L110 24 L104 24Z M10 9 L76 9 L76 11 L10 11Z M24 36 L58 36" fill="currentColor" stroke="currentColor" stroke-width="2"/></svg>'
};
function buildMenu() {
  $('acList').innerHTML = Object.values(CA.SPECS).map(s => `<button class="chip ac" data-ac="${s.id}" aria-pressed="${F.ac === s.id}">${AC_ICON[s.id]}<b>${s.name}</b><small>${s.tag}</small></button>`).join('');
  $('acList').querySelectorAll('.ac').forEach(b => b.onclick = () => { F.ac = b.dataset.ac; buildMenu(); save(); });
  const opts = CA.APTS.map(a => `<option value="${a.icao}">${a.city} · ${a.name} (${a.icao})</option>`).join('');
  if (!$('selFrom').options.length) { $('selFrom').innerHTML = opts; $('selTo').innerHTML = opts; }
  $('selFrom').value = F.from; $('selTo').value = F.to; $('selStart').value = F.start; $('selHour').value = F.hour; $('selWx').value = F.wx; $('selName').value = F.name;
  $('hourTxt').textContent = fmtHour(F.hour);
  document.querySelectorAll('#modeSeg .chip').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === F.mode));
  $('toWrap').style.display = F.mode === 'route' ? '' : 'none'; $('startWrap').style.display = F.mode === 'route' ? 'none' : '';
}
const fmtHour = h => String(Math.floor(h)).padStart(2, '0') + ':' + String(Math.round((h % 1) * 60)).padStart(2, '0');
document.querySelectorAll('#modeSeg .chip').forEach(b => b.onclick = () => { F.mode = b.dataset.m; buildMenu(); save(); });
$('selFrom').onchange = e => { F.from = e.target.value; save(); };
$('selTo').onchange = e => { F.to = e.target.value; save(); };
$('selStart').onchange = e => { F.start = e.target.value; save(); };
$('selHour').oninput = e => { F.hour = +e.target.value; $('hourTxt').textContent = fmtHour(F.hour); save(); };
$('selWx').onchange = e => { F.wx = e.target.value; save(); };
$('selName').oninput = e => { F.name = e.target.value.slice(0, 16); save(); };
$('goBtn').onclick = () => startFlight(false);
const SETS = [
  ['Suoni e grafica'], ['sound', 'Suoni', 'b'], ['vol', 'Volume', 'r'], ['quality', 'Qualità grafica', 's', [['bassa', 'Bassa (telefoni vecchi)'], ['media', 'Media'], ['alta', 'Alta']]], ['hudOut', 'Dati di volo nelle viste esterne', 'b'],
  ['Mondo'], ['map', 'Mappa', 's', [['auto', 'Automatica'], ['sat', 'Satellitare vera'], ['gen', 'Terreno generato']]], ['dayCycle', 'Giorno e notte che scorrono', 's', [['ferma', 'Ora ferma'], ['reale', 'Come l\'orologio'], ['x10', '10 volte più veloce'], ['x60', '1 ora al minuto']]], ['weather', 'Meteo (vento, nuvole, pioggia)', 'b'], ['failRandom', 'Guasti a sorpresa durante il volo', 'b'],
  ['Comandi'], ['touch', 'Comandi sullo schermo', 's', [['auto', 'Automatici'], ['on', 'Sempre'], ['off', 'Mai']]], ['tilt', 'Pilota inclinando il telefono', 'b'], ['tiltInvP', 'Inclinazione: inverti su e giù', 'b'], ['tiltInvR', 'Inclinazione: inverti destra e sinistra', 'b'], ['invPitch', 'Inverti il beccheggio (tutti i comandi)', 'b'], ['pad', 'Controller', 's', [['gamepad', 'Gamepad'], ['hotas', 'Joystick da volo con manetta']]], ['assist', 'Elicottero: si raddrizza da solo', 'b'],
  ['Multigiocatore'], ['multi', 'Vola con altri giocatori', 'b'], ['room', 'Codice stanza (app Android)', 't']
];
function buildSettings() {
  $('setList').innerHTML = SETS.map(s => {
    if (s.length === 1) return `<h3>${s[0]}</h3>`;
    const [k, t, ty, op] = s;
    if (ty === 'b') return `<label class="tg"><span>${t}</span><input type="checkbox" class="sw" data-k="${k}" ${S[k] ? 'checked' : ''}></label>`;
    if (ty === 'r') return `<label class="tg"><span>${t}</span><input type="range" min="0" max="1" step="0.05" data-k="${k}" value="${S[k]}" style="max-width:50%"></label>`;
    if (ty === 't') return `<label class="tg"><span>${t}</span><input type="text" maxlength="12" data-k="${k}" style="max-width:40%;text-transform:uppercase"></label>`;
    return `<label class="tg"><span>${t}</span><select data-k="${k}">${op.map(o => `<option value="${o[0]}" ${S[k] === o[0] ? 'selected' : ''}>${o[1]}</option>`).join('')}</select></label>`;
  }).join('');
  $('setList').querySelectorAll('[data-k]').forEach(el => {
    const k = el.dataset.k; if (el.type === 'text') el.value = S[k];
    el.oninput = el.onchange = () => {
      S[k] = el.type === 'checkbox' ? el.checked : el.type === 'range' ? +el.value : el.type === 'text' ? el.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) || 'PARMA' : el.value;
      save();
      if (k === 'quality') resize();
      if (k === 'touch') applyTouchUI();
      if (k === 'multi') { if (S.multi && running) NET.start(); else NET.stop(); }
      if (k === 'room' && NET.mode === 'peer') { NET.stop(); if (S.multi) setTimeout(() => NET.start(), 300); }
      if (k === 'tilt' && S.tilt) { if (window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission) DeviceOrientationEvent.requestPermission().catch(() => { }); setTimeout(() => { if (!tiltRaw.ok) toast('Qui l\'inclinazione non arriva: funziona nell\'app Android'); else calibrate(); }, 600); }
      if (k === 'map' && running) toast('La nuova mappa vale dal prossimo volo');
      if (k === 'weather' && running) { if (!S.weather) { WX = Object.assign({ key: 'sereno', dir: 0 }, WXP.sereno, { wind: 0, gust: 0, turb: 0 }); } else WX = newWeather(); }
    };
  });
}
const open = id => { $(id).classList.add('on'); };
$('setBtn1').onclick = $('setBtn2').onclick = () => { buildSettings(); open('settings'); };
$('setClose').onclick = () => $('settings').classList.remove('on');
$('calBtn').onclick = calibrate;
$('helpBtn1').onclick = $('helpBtn2').onclick = () => open('help');
$('helpClose').onclick = () => $('help').classList.remove('on');
$('resumeBtn').onclick = () => togglePause(false);
$('retryBtn').onclick = $('resRetry').onclick = () => startFlight(true);
$('menuBtn').onclick = $('resNew').onclick = () => { running = false; paused = true; NET.stop(); ['pause', 'result'].forEach(i => $(i).classList.remove('on')); buildMenu(); open('menu'); applyTouchUI(); };
$('resCont').onclick = () => { $('result').classList.remove('on'); paused = false; flight.to = null; applyTouchUI(); };

/* ---------- ciclo principale ---------- */
let last = performance.now(), acc = 0, tileT = 0;
const Wld = { wind, ground: CA.ground, t: 0, turb: 0, groundY: 0, onEvent, fuelRate: 1, assist: true, water: (x, z) => CA.isWater(x, z) };
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').classList.remove('on'); }
  const ts = now / 1000;
  if (running && A) {
    if (!paused) {
      simT += dt; Wld.t = simT; Wld.turb = WX ? WX.turb : 0; Wld.assist = S.assist;
      updateControls(dt);
      if (restartT > 0) { restartT -= dt; if (restartT <= 0) { if (Math.random() < 0.4 && A.fuel > 0) { A.fail.engine = false; A.engineOn = true; toast('Motore ripartito!'); } else toast('Non parte… riprova (I)'); } }
      if (S.failRandom && !A.onGround && Math.random() < dt / 300) failure(['engine', 'leak', 'inst', 'gear'][(Math.random() * 4) | 0]);
      const n = Math.ceil(dt / (1 / 120)), h = dt / n;
      for (let i = 0; i < n; i++) CA.step(A, h, Wld);
      if (!A.onGround) flight.air += dt;
      flight.dist += Math.hypot(A.p.x - flight.last.x, A.p.z - flight.last.z); flight.last.copy(A.p); flight.maxAlt = Math.max(flight.maxAlt, A.p.y);
      if (flight.to && !flight.done && A.onGround && A.v.length() < 3) {
        const p = CA.latLonToLocal(flight.to.lat, flight.to.lon);
        if (Math.hypot(p[0] - A.p.x, p[1] - A.p.z) < flight.to.r1 + 400 && flight.lastTouch) { flight.done = true; showResult('ok'); }
      }
      if (Math.hypot(A.p.x, A.p.z) > 40000) {
        const ll = CA.localToLatLon(A.p.x, A.p.z), off = camState.pos.clone().sub(A.p), g = camState.ground ? camState.ground.clone().sub(A.p) : null;
        CA.setOrigin(ll[0], ll[1]); A.p.x = 0; A.p.z = 0; flight.last.copy(A.p); camState.pos.copy(A.p).add(off); if (g) camState.ground = g.add(A.p);
        CA.placeAirports(); terrain.rebase();
      }
    }
    model.position.copy(A.p); model.quaternion.copy(A.q); CA.setCockpit(model, view === 0);
    CA.animate(model, A, paused ? 0 : dt, ts, night > 0.5);
    if (boom) { boom.userData.t += dt; for (const s of boom.children) { s.position.addScaledVector(s.userData.v, dt); s.userData.v.y -= 4 * dt; s.scale.setScalar(2 + boom.userData.t * 6); } boom.children.forEach(s => { s.material.opacity = Math.max(0, 0.9 - boom.userData.t * 0.25); }); if (boom.userData.t > 4) { scene.remove(boom); boom = null; } }
    updateCamera(dt);
    tileT -= dt;
    if (tileT <= 0) { tileT = 0.25; terrain.update(camera.position.x, camera.position.y, camera.position.z, ts); }
    if ($('load').classList.contains('on')) { loadWait += dt; const p = terrain.pending || 0; $('load').textContent = 'Carico il terreno… ' + (p > 0 ? p + ' pezzi' : ''); if ((p < 3 && loadWait > 1) || loadWait > 12) $('load').classList.remove('on'); }
    NET.tick(ts);
  } else {
    // sfondo del menu: giro lento sopra Parma
    camera.position.set(Math.sin(ts * 0.05) * 6000, 1800, Math.cos(ts * 0.05) * 6000); camera.lookAt(0, 300, 0); camera.fov = 60; camera.updateProjectionMatrix();
    tileT -= dt; if (tileT <= 0) { tileT = 0.5; terrain.update(camera.position.x, camera.position.y, camera.position.z, ts); }
  }
  updateEnv(running && !paused ? dt : 0);
  renderer.render(scene, camera);
  drawHud();
  AU.update(A, view === 0);
}
resize(); buildMenu();
document.addEventListener('visibilitychange', () => { if (document.hidden && running && !paused) togglePause(true); });
requestAnimationFrame(frame);
window.__CA_DEBUG = { get A() { return A; }, terrain, startFlight, F, S, act, get view() { return view; } };
}
