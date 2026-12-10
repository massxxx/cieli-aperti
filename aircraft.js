/* Cieli Aperti — aerei: modelli 3D, caratteristiche e fisica di volo */
(function () {
'use strict';
const CA = window.CA;
const clamp = CA.clamp;

CA.SPECS = {
  cessna: {
    id: 'cessna', name: 'Cessna 172', tag: 'Da turismo', type: 'prop', mass: 1050, S: 16.2, Tmax: 3300, vprop: 75, spool: 1.6,
    cl0: 0.32, cla: 5.0, stall: 0.27, cd0: 0.032, k: 0.055, flaps: [0, 0.33, 0.66, 1], flapCL: 0.55, flapCD: 0.045,
    rp: 1.25, rq: 0.95, rr: 0.5, kq: 1.4, kr: 1.6, resp: 4, trimA: 0.05, qref: 0.5 * 1.225 * 33 * 33,
    retract: false, gearH: 1.25, bellyH: 0.7, gp: 0.0, maxRot: 0.22, eye: [-0.32, 0.72, -0.9],
    fuelMax: 150, burn: 0.0095, vsCrash: 4.2, maxLand: 48, gaugeKt: 200, cruiseKt: 110, cruiseAlt: 1500, approachKt: 65, label: 'Elica'
  },
  a320: {
    id: 'a320', name: 'Airbus A320', tag: 'Di linea', type: 'jet', mass: 62000, S: 122.6, Tmax: 215000, spool: 0.35,
    cl0: 0.24, cla: 5.4, stall: 0.25, cd0: 0.021, k: 0.045, flaps: [0, 0.25, 0.5, 0.75, 1], flapCL: 1.05, flapCD: 0.06,
    rp: 0.55, rq: 0.36, rr: 0.22, kq: 1.0, kr: 1.4, resp: 2.2, trimA: 0.045, qref: 0.5 * 1.225 * 75 * 75,
    retract: true, gearH: 3.35, bellyH: 1.9, gp: 0.0, maxRot: 0.21, eye: [-0.55, 1.05, -16.3],
    fuelMax: 12000, burn: 1.05, vsCrash: 3.6, maxLand: 95, gaugeKt: 400, cruiseKt: 280, cruiseAlt: 3000, approachKt: 140, label: 'Due reattori'
  },
  jet: {
    id: 'jet', name: 'Freccia acrobatica', tag: 'Caccia', type: 'jet', mass: 8200, S: 30, Tmax: 62000, spool: 0.9, ab: 1.6,
    cl0: 0.08, cla: 4.2, stall: 0.42, cd0: 0.019, k: 0.11, flaps: [0, 0.5, 1], flapCL: 0.4, flapCD: 0.04,
    rp: 4.2, rq: 1.7, rr: 0.7, kq: 1.3, kr: 2.2, resp: 6, trimA: 0.03, qref: 0.5 * 1.225 * 80 * 80,
    retract: true, gearH: 2.05, bellyH: 0.9, gp: 0.0, maxRot: 0.26, eye: [0, 0.95, -4.2],
    fuelMax: 3200, burn: 0.55, vsCrash: 5, maxLand: 110, gaugeKt: 700, cruiseKt: 360, cruiseAlt: 2500, approachKt: 150, label: 'Postbruciatore', hud: true
  },
  heli: {
    id: 'heli', name: 'Elicottero', tag: 'Volo verticale', type: 'heli', mass: 2300, spool: 0.5,
    retract: false, gearH: 1.45, bellyH: 1.45, gp: 0, maxRot: 0.2, eye: [-0.45, 0.55, -1.4],
    fuelMax: 420, burn: 0.07, vsCrash: 3.5, maxLand: 30, gaugeKt: 180, cruiseKt: 110, cruiseAlt: 500, approachKt: 60, label: 'Rotore'
  }
};

/* ---------- modelli 3D ---------- */
const M = (c, o) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.55, metalness: 0.15 }, o || {}));
function cyl(r1, r2, len, mat, seg) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, len, seg || 18), mat); m.rotation.x = -Math.PI / 2; return m; }
function box(w, h, d, mat) { return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); }
function wingShape(pts, thick, mat) {
  const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false }); g.translate(0, 0, -thick / 2);
  const m = new THREE.Mesh(g, mat); return m;
}
function navLights(g, span, y, z) {
  const r = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2222 }));
  const gr = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), new THREE.MeshBasicMaterial({ color: 0x22ff55 }));
  r.position.set(-span / 2, y, z); gr.position.set(span / 2, y, z); g.add(r, gr);
  const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  g.add(strobe); g.userData.strobe = strobe; g.userData.navs = [r, gr];
  return strobe;
}
function wheel(r, w, mat) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 14), mat); m.rotation.z = Math.PI / 2; return m; }

CA.buildModel = (id, livery) => {
  const g = new THREE.Group(), ud = g.userData;
  const white = M(livery || 0xf4f5f7), dark = M(0x23262c), glass = M(0x1d2d3d, { roughness: 0.1, metalness: 0.6 }), accent = M(0x0e5fa8), red = M(0xc8202a), tyre = M(0x111111, { roughness: 0.9 });
  ud.gear = new THREE.Group(); g.add(ud.gear);
  if (id === 'cessna') {
    const f = cyl(0.62, 0.3, 6.6, white); f.position.set(0, 0.25, 0.3); g.add(f);
    const nose = cyl(0.42, 0.62, 1.3, white); nose.position.set(0, 0.18, -3.6); g.add(nose);
    const cab = box(1.15, 0.95, 2.1, glass); cab.position.set(0, 0.78, -1.1); g.add(cab);
    const roof = box(1.18, 0.1, 2.2, white); roof.position.set(0, 1.3, -1.0); g.add(roof);
    const wing = box(11, 0.14, 1.55, white); wing.position.set(0, 1.38, -1.0); g.add(wing);
    for (const s of [-1, 1]) { const st = box(0.07, 1.5, 0.12, dark); st.position.set(s * 1.9, 0.62, -0.9); st.rotation.z = s * 0.55; g.add(st); }
    const stripe = box(1.26, 0.12, 5.4, accent); stripe.position.set(0, 0.02, 0.6); g.add(stripe);
    const hs = box(3.4, 0.08, 0.95, white); hs.position.set(0, 0.42, 3.75); g.add(hs);
    const vs = wingShape([[0, 0], [1.4, 0], [1.25, 1.55], [0.6, 1.55]], 0.08, white); vs.rotation.y = -Math.PI / 2; vs.position.set(0, 0.42, 2.9); g.add(vs);
    const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.4, 12), dark); spinner.rotation.x = -Math.PI / 2; spinner.position.set(0, 0.18, -4.45); g.add(spinner);
    const prop = new THREE.Group(); prop.position.set(0, 0.18, -4.32); g.add(prop);
    const b1 = box(0.12, 1.9, 0.04, dark); prop.add(b1);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.95, 24), new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false })); prop.add(disc);
    ud.prop = prop; ud.blade = b1; ud.disc = disc; ud.ext = [f, nose, cab, roof, stripe, spinner];
    for (const p of [[0, -3.6, 0.32], [-1.15, 0.0, 0.38], [1.15, 0.0, 0.38]]) {
      const w = wheel(p[2], 0.18, tyre); w.position.set(p[0], -0.95, p[1]); ud.gear.add(w);
      const leg = box(0.07, 0.8, 0.08, dark); leg.position.set(p[0] * 0.75, -0.55, p[1]); leg.rotation.z = -p[0] * 0.35; ud.gear.add(leg);
    }
    navLights(g, 11, 1.38, -1.0); ud.strobe.position.set(0, 1.98, 3.95);
  } else if (id === 'a320') {
    const f = cyl(1.98, 1.98, 30, white, 24); f.position.z = 0; g.add(f);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(1.98, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), white); nose.rotation.x = -Math.PI / 2; nose.scale.set(1, 1, 1.55); nose.position.z = -15; g.add(nose);
    nose.scale.set(1, 1.55, 1);
    const tail = cyl(1.98, 0.35, 7.5, white, 24); tail.position.set(0, 0.55, 18.7); tail.rotation.x = -Math.PI / 2 - 0.12; g.add(tail);
    const belly = box(3.2, 0.5, 26, accent); belly.position.set(0, -1.75, 0.5); g.add(belly);
    const win = box(4.02, 0.35, 24, dark); win.position.set(0, 0.55, -1); g.add(win);
    const cw = box(2.6, 0.55, 0.8, glass); cw.position.set(0, 0.95, -16.4); cw.rotation.x = -0.5; g.add(cw);
    const wingG = new THREE.Group(); g.add(wingG); wingG.position.set(0, -1.2, 1);
    for (const s of [-1, 1]) {
      const w = wingShape([[0, -3.2], [0, 3.6], [s * 16.9, 9.6], [s * 17, 7.8]], 0.45, white); w.rotation.x = Math.PI / 2; w.position.y = 0; wingG.add(w);
      const fixY = new THREE.Group(); wingG.add(fixY);
      const eng = cyl(1.05, 0.85, 4.3, M(0xdfe3e8)); eng.position.set(s * 5.75, -1.25, -1.5); wingG.add(eng);
      const inl = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.14, 8, 20), dark); inl.position.set(s * 5.75, -1.25, -3.65); wingG.add(inl);
      const ef = new THREE.Mesh(new THREE.CircleGeometry(0.9, 20), dark); ef.position.set(s * 5.75, -1.25, -3.6); ef.rotation.y = Math.PI; wingG.add(ef);
      const wl = wingShape([[0, 0], [0.9, 0], [0.7, 2.1], [0.2, 2.1]], 0.12, accent); wl.rotation.y = s > 0 ? -Math.PI / 2 : Math.PI / 2; wl.position.set(s * 17, 0, 8.4); wingG.add(wl);
    }
    const hst = new THREE.Group(); hst.position.set(0, 0.9, 18.5); g.add(hst);
    for (const s of [-1, 1]) { const h = wingShape([[0, -1.4], [0, 2.2], [s * 6.2, 3.4], [s * 6.2, 1.9]], 0.2, white); h.rotation.x = Math.PI / 2; hst.add(h); }
    const fin = wingShape([[0, 0], [5.2, 0], [5.6, 6.0], [3.4, 6.0]], 0.3, accent); fin.rotation.y = -Math.PI / 2; fin.position.set(0, 1.7, 14.6); g.add(fin);
    const ng = new THREE.Group(); ng.position.set(0, -2.0, -11.5); ud.gear.add(ng);
    const nl = box(0.2, 1.0, 0.2, dark); nl.position.y = -0.4; ng.add(nl); const nw = wheel(0.4, 0.5, tyre); nw.position.y = -0.95; ng.add(nw);
    for (const s of [-1, 1]) {
      const mg = new THREE.Group(); mg.position.set(s * 3.8, -2.0, 2.3); ud.gear.add(mg);
      const l = box(0.28, 1.0, 0.28, dark); l.position.y = -0.4; mg.add(l);
      for (const z of [-0.5, 0.5]) { const w = wheel(0.58, 0.45, tyre); w.position.set(0, -0.78, z * 0.0 + z); mg.add(w); }
    }
    navLights(g, 34, -1.2, 9.2); ud.strobe.position.set(0, 0.4, 22.3); ud.ext = g.children.filter(c => c !== ud.gear && c !== wingG);
  } else if (id === 'jet') {
    const grey = M(0x2f62b8), g2 = M(0xf0f1f3);
    const f = cyl(0.85, 0.55, 10, grey); f.position.z = 1.5; g.add(f);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.85, 3.6, 18), grey); nose.rotation.x = -Math.PI / 2; nose.position.z = -5.3; g.add(nose);
    const tipw = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.0, 12), g2); tipw.rotation.x = -Math.PI / 2; tipw.position.z = -7.4; g.add(tipw);
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.62, 18, 10), M(0x9ec6e8, { roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.55 })); canopy.scale.set(1, 0.8, 2.6); canopy.position.set(0, 0.75, -3.3); g.add(canopy);
    for (const s of [-1, 1]) {
      const w = wingShape([[0, -2.5], [0, 3.4], [s * 4.6, 3.6], [s * 4.6, 2.0]], 0.22, grey); w.rotation.x = Math.PI / 2; w.position.set(0, -0.1, 1.2); g.add(w);
      const st = box(0.4, 0.06, 4.4, g2); st.position.set(s * 2.3, 0.02, 2.4); st.rotation.y = -s * 0.42; g.add(st);
      const h = wingShape([[0, 0], [0, 1.6], [s * 2.2, 2.2], [s * 2.2, 1.2]], 0.12, grey); h.rotation.x = Math.PI / 2; h.position.set(0, 0, 5.2); g.add(h);
      const fin = wingShape([[0, 0], [2.2, 0], [2.4, 2.4], [1.3, 2.4]], 0.12, grey); fin.rotation.y = -Math.PI / 2; fin.rotation.x = s * 0.25; fin.position.set(s * 0.55, 0.5, 4.0); g.add(fin);
    }
    const noz = cyl(0.58, 0.5, 0.8, dark); noz.position.z = 6.8; g.add(noz);
    const ab = new THREE.Mesh(new THREE.ConeGeometry(0.48, 3.2, 14, 1, true), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.0, depthWrite: false, blending: THREE.AdditiveBlending })); ab.rotation.x = Math.PI / 2; ab.position.z = 8.7; g.add(ab); ud.ab = ab;
    const ng = new THREE.Group(); ng.position.set(0, -0.8, -3.2); ud.gear.add(ng); const nl = box(0.12, 0.8, 0.12, dark); nl.position.y = -0.4; ng.add(nl); const nw = wheel(0.3, 0.2, tyre); nw.position.y = -0.95; ng.add(nw);
    for (const s of [-1, 1]) { const mg = new THREE.Group(); mg.position.set(s * 1.4, -0.7, 1.8); ud.gear.add(mg); const l = box(0.12, 0.9, 0.12, dark); l.position.y = -0.4; mg.add(l); const w = wheel(0.36, 0.24, tyre); w.position.y = -1.0; mg.add(w); }
    navLights(g, 9.2, -0.1, 3.6); ud.strobe.position.set(0, 2.9, 5.9); ud.ext = [f, nose, tipw, canopy];
  } else {
    const body = M(livery || 0xd2232a);
    const cab = new THREE.Mesh(new THREE.SphereGeometry(1, 22, 16), body); cab.scale.set(1.15, 1.05, 2.0); g.add(cab);
    const gl = new THREE.Mesh(new THREE.SphereGeometry(1, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2), glass); gl.scale.set(1.08, 0.95, 1.25); gl.rotation.x = -1.15; gl.position.set(0, 0.15, -1.1); g.add(gl);
    const boom = cyl(0.36, 0.16, 6.2, body); boom.position.set(0, 0.35, 4.6); g.add(boom);
    const fin = wingShape([[0, 0], [0.9, 0], [1.2, 1.6], [0.6, 1.6]], 0.08, body); fin.rotation.y = -Math.PI / 2; fin.position.set(0, 0.35, 7.2); g.add(fin);
    const hs = box(1.8, 0.06, 0.5, body); hs.position.set(0, 0.35, 6.6); g.add(hs);
    const mast = cyl(0.12, 0.12, 0.7, dark); mast.rotation.x = 0; mast.position.set(0, 1.25, -0.2); g.add(mast);
    const rotor = new THREE.Group(); rotor.position.set(0, 1.55, -0.2); g.add(rotor);
    for (let i = 0; i < 4; i++) { const b = box(0.28, 0.04, 5.2, dark); b.position.z = 2.6; const pv = new THREE.Group(); pv.rotation.y = i * Math.PI / 2; pv.add(b); rotor.add(pv); }
    const rdisc = new THREE.Mesh(new THREE.CircleGeometry(5.3, 32), new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false })); rdisc.rotation.x = -Math.PI / 2; rotor.add(rdisc);
    const tr = new THREE.Group(); tr.position.set(0.25, 0.9, 7.5); g.add(tr);
    for (let i = 0; i < 2; i++) { const b = box(0.04, 1.4, 0.14, dark); b.rotation.x = i * Math.PI / 2; tr.add(b); }
    ud.rotor = rotor; ud.rdisc = rdisc; ud.tr = tr;
    for (const s of [-1, 1]) { const sk = cyl(0.07, 0.07, 3.6, dark, 8); sk.position.set(s * 1.0, -1.38, -0.1); ud.gear.add(sk); for (const z of [-0.9, 0.8]) { const l = box(0.06, 0.5, 0.06, dark); l.position.set(s * 0.85, -1.15, z); l.rotation.z = s * 0.3; ud.gear.add(l); } }
    navLights(g, 2.4, 0.1, 0.2); ud.strobe.position.set(0, 1.0, 7.9); ud.ext = [cab, gl, mast];
  }
  g.traverse(o => { if (o.isMesh) { o.castShadow = false; } });
  return g;
};

/* ---------- stato e fisica ---------- */
CA.newState = (spec) => ({
  spec, p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), w: new THREE.Vector3(),
  ctl: { pitch: 0, roll: 0, yaw: 0, thr: 0, brake: 0 }, n1: 0, rpm: 0, flap: 0, gear: 1, gearCmd: 1, trim: 0,
  fuel: spec.fuelMax, engineOn: true, onGround: true, crashed: false, alpha: 0, beta: 0, ias: 0, stalled: false,
  lastVS: 0, touchVS: 0, g: 1, fail: { engine: false, leak: false, inst: null, gear: false }, ab: false, belly: false
});
const fwd = new THREE.Vector3(), up = new THREE.Vector3(), right = new THREE.Vector3(), air = new THREE.Vector3(), vl = new THREE.Vector3();
const F = new THREE.Vector3(), liftDir = new THREE.Vector3(), airDir = new THREE.Vector3(), iq = new THREE.Quaternion(), dq = new THREE.Quaternion(), ax = new THREE.Vector3(), eul = new THREE.Euler();

CA.attitude = (a) => {
  eul.setFromQuaternion(a.q, 'YXZ');
  let hdg = -eul.y / CA.D2R; hdg = (hdg % 360 + 360) % 360;
  return { hdg, pitch: eul.x, roll: -eul.z };
};

CA.step = (a, dt, W) => {
  if (a.crashed) return;
  const s = a.spec;
  fwd.set(0, 0, -1).applyQuaternion(a.q); up.set(0, 1, 0).applyQuaternion(a.q); right.set(1, 0, 0).applyQuaternion(a.q);
  air.copy(a.v).sub(W.wind);
  const V = air.length();
  iq.copy(a.q).invert(); vl.copy(air).applyQuaternion(iq);
  const alt = a.p.y, rho = 1.225 * Math.exp(-Math.max(0, alt) / 8500), qd = 0.5 * rho * V * V;
  a.ias = V * Math.sqrt(rho / 1.225);
  // motore e carburante
  if (a.fail.engine || a.fuel <= 0) a.engineOn = false;
  const cmd = a.engineOn ? a.ctl.thr : 0;
  a.n1 += (cmd - a.n1) * Math.min(1, dt * s.spool);
  a.ab = !!s.ab && a.engineOn && a.ctl.thr > 0.97;
  let burn = s.burn * (0.08 + a.n1) * (a.ab ? 3.2 : 1);
  if (a.fail.leak) burn += s.fuelMax * 0.004;
  if (a.engineOn) a.fuel = Math.max(0, a.fuel - burn * dt * W.fuelRate);
  F.set(0, 0, 0);
  // carrello
  if (s.retract) { const tgt = a.fail.gear ? Math.min(a.gear, a.gearCmd) : a.gearCmd; a.gear += clamp(tgt - a.gear, -dt / 6, dt / 6); }

  if (s.type === 'heli') {
    const ge = 1 + 0.12 * clamp(1 - (a.p.y - W.groundY - s.gearH) / 8, 0, 1);
    let rpmT = a.engineOn ? 1 : clamp(-a.v.y / 11, 0, 0.92);
    a.rpm += (rpmT - a.rpm) * Math.min(1, dt * (a.engineOn ? 0.6 : 0.35));
    const coll = a.engineOn ? a.ctl.thr : a.ctl.thr * 0.8;
    const lift = s.mass * 9.81 * 1.95 * coll * a.rpm * a.rpm * ge * (rho / 1.225);
    F.addScaledVector(up, lift);
    F.addScaledVector(air, -0.5 * rho * V * 6.2);
    F.y -= s.mass * 9.81;
    a.alpha = 0; a.beta = 0; a.stalled = false; a.n1 = a.rpm * (0.35 + 0.65 * coll);
    const at = CA.attitude(a);
    const assist = W.assist ? 1 : 0.15;
    const tx = (-a.ctl.pitch * -1.25) - at.pitch * 0.9 * assist; // cabrata positiva
    const tz = a.ctl.roll * 1.9 - at.roll * 1.2 * assist;
    const ty = -a.ctl.yaw * 1.4 + (a.engineOn ? 0 : 0) - air.dot(right) * 0.004;
    const k = Math.min(1, dt * 5);
    a.w.x += (tx - a.w.x) * k; a.w.y += (ty - a.w.y) * k; a.w.z += (-tz - a.w.z) * k;
    if (a.onGround && coll < 0.45) a.w.set(0, a.w.y * 0.3, 0);
  } else {
    const alpha = V > 1 ? Math.atan2(-vl.y, -vl.z) : 0, beta = V > 1 ? Math.atan2(vl.x, -vl.z) : 0;
    a.alpha = alpha; a.beta = beta;
    let T;
    if (s.type === 'prop') { T = a.n1 * s.Tmax * Math.max(0.12, 1 - V / s.vprop); a.rpm = a.engineOn ? 0.25 + 0.75 * a.n1 : Math.max(0, a.rpm - dt * 0.6) * (V > 30 ? 1 : 1); if (!a.engineOn) a.rpm = clamp(V / 90, 0, 0.35); }
    else { T = a.n1 * s.Tmax * (1 - 0.0011 * V) * Math.pow(rho / 1.225, 0.75) * (a.ab ? s.ab : 1); a.rpm = a.engineOn ? 0.2 + 0.8 * a.n1 : clamp(V / 300, 0, 0.25); }
    F.addScaledVector(fwd, T);
    const fl = s.flaps[a.flap];
    const st = s.stall - fl * 0.03, aa = Math.abs(alpha);
    if (V > 0.5) {
      airDir.copy(air).divideScalar(V);
      let CL;
      const lin = s.cl0 + s.cla * alpha + fl * s.flapCL;
      if (aa < st) CL = lin;
      else { const clmax = s.cl0 + s.cla * st * Math.sign(alpha) + fl * s.flapCL; const t = Math.min(1, (aa - st) / 0.22); CL = clmax * (1 - t) + 0.85 * Math.sin(2 * alpha) * t; }
      let CD = s.cd0 + s.k * CL * CL + fl * s.flapCD + (s.retract ? a.gear * 0.014 : 0.01) + Math.min(0.6, Math.abs(beta) * 0.35) + (aa > st ? 0.4 * Math.sin(aa) : 0) + (a.ctl.brake > 0 && !a.onGround && s.id === 'a320' ? 0.03 : 0);
      liftDir.crossVectors(right, airDir).normalize();
      F.addScaledVector(liftDir, qd * s.S * CL);
      F.addScaledVector(airDir, -qd * s.S * CD);
      F.addScaledVector(right, -qd * s.S * Math.max(-0.8, Math.min(0.8, beta)) * 0.6);
    }
    a.stalled = !a.onGround && aa > st && V > 5;
    F.y -= s.mass * 9.81;
    const e = Math.min(1.35, qd / s.qref);
    let tp = (a.ctl.pitch * s.rq - (alpha - s.trimA - a.trim) * s.kq) * e;
    let tr = (-a.ctl.yaw * s.rr - beta * s.kr) * e;
    let tl = a.ctl.roll * s.rp * e;
    if (a.stalled) { tp -= 0.5; tl += Math.sin(W.t * 1.7) * 0.5; }
    const k = Math.min(1, dt * s.resp);
    a.w.x += (tp - a.w.x) * k; a.w.y += (tr - a.w.y) * k; a.w.z += (-tl - a.w.z) * k;
  }
  // turbolenza
  if (W.turb > 0 && !a.onGround) { F.x += (Math.sin(W.t * 1.3) + Math.sin(W.t * 3.1)) * W.turb * s.mass * 0.6; F.y += (Math.sin(W.t * 2.3 + 1) + Math.sin(W.t * 5.7)) * W.turb * s.mass * 1.2; }
  a.v.addScaledVector(F, dt / s.mass);
  a.g = F.dot(up) / (s.mass * 9.81) + up.y;
  const wl = a.w.length();
  if (wl > 1e-6) { ax.copy(a.w).divideScalar(wl); dq.setFromAxisAngle(ax, wl * dt); a.q.multiply(dq).normalize(); }
  a.p.addScaledVector(a.v, dt);
  // suolo
  const gy = W.ground(a.p.x, a.p.z); W.groundY = gy;
  const gearDown = s.retract ? a.gear > 0.95 : true;
  const gh = gearDown ? s.gearH : s.bellyH;
  if (a.p.y - gh <= gy + 0.02) {
    if (!a.onGround) {
      a.touchVS = a.v.y; const at = CA.attitude(a), sp = Math.hypot(a.v.x, a.v.z);
      let why = null;
      if (W.water && W.water(a.p.x, a.p.z) && s.type !== 'heli') why = 'Ammaraggio: l\'aereo è finito in acqua';
      else if (a.v.y < -s.vsCrash * 1.6) why = 'Impatto troppo forte col suolo';
      else if (Math.abs(at.roll) > 0.45) why = 'Un\'ala ha toccato terra';
      else if (at.pitch < -0.2) why = 'Il muso ha toccato terra';
      else if (sp > s.maxLand) why = 'Troppo veloce per toccare terra';
      else if (!gearDown && s.retract && (a.v.y < -3 || sp > 85)) why = 'Atterraggio sul ventre troppo duro';
      if (why) { a.crashed = true; a.crashWhy = why; W.onEvent('crash', why); return; }
      a.belly = !gearDown && s.retract;
      W.onEvent('touch', a.v.y);
    }
    a.onGround = true; if (a.p.y < gy + gh) a.p.y = gy + gh; if (a.v.y < 0) a.v.y = 0;
    eul.setFromQuaternion(a.q, 'YXZ'); eul.z = 0; eul.x = clamp(eul.x, s.gp, s.maxRot); a.q.setFromEuler(eul);
    fwd.set(0, 0, -1).applyQuaternion(a.q); fwd.y = 0; fwd.normalize(); right.set(-fwd.z, 0, fwd.x);
    let vf = a.v.x * fwd.x + a.v.z * fwd.z, vr = a.v.x * right.x + a.v.z * right.z;
    vr *= Math.exp(-dt * 9);
    const mu = (s.type === 'heli' ? (a.ctl.thr < 0.5 ? 0.9 : 0.05) : 0.025) + a.ctl.brake * 0.55 + (a.belly ? 0.6 : 0);
    const dec = mu * 9.81 * dt;
    vf = Math.abs(vf) <= dec ? 0 : vf - Math.sign(vf) * dec;
    a.v.x = fwd.x * vf + right.x * vr; a.v.z = fwd.z * vf + right.z * vr;
    a.w.z = 0; if (eul.x <= s.gp + 1e-4 && a.w.x < 0) a.w.x = 0;
    if (s.type !== 'heli') { const sp = Math.abs(vf); a.w.y = -a.ctl.yaw * 0.7 * Math.min(1, sp / 6) / (1 + sp / 35) * Math.sign(vf || 1); }
  } else if (a.p.y - gh > gy + 0.25) { a.onGround = false; a.belly = false; }
};

CA.setCockpit = (g, on) => { for (const o of (g.userData.ext || [])) o.visible = !on; };
/* aggiornamento animazioni del modello */
CA.animate = (g, a, dt, t, night) => {
  const ud = g.userData, s = a.spec;
  if (ud.prop) { ud.prop.rotation.z += a.rpm * 140 * dt; ud.blade.visible = a.rpm < 0.32; ud.disc.visible = a.rpm >= 0.32; }
  if (ud.rotor) { ud.rotor.rotation.y += a.rpm * 28 * dt; ud.tr.rotation.x += a.rpm * 90 * dt; ud.rdisc.material.opacity = 0.05 + a.rpm * 0.12; }
  if (ud.ab) ud.ab.material.opacity = a.ab ? 0.75 + Math.random() * 0.2 : (a.n1 > 0.85 && s.id === 'jet' ? 0.12 : 0);
  if (s.retract) { ud.gear.visible = a.gear > 0.05; ud.gear.scale.y = 0.2 + 0.8 * a.gear; ud.gear.position.y = (1 - a.gear) * 0.9; }
  if (ud.strobe) { const on = (t % 1.2) < 0.08; ud.strobe.visible = on; ud.strobe.scale.setScalar(night ? 3 : 1.5); }
  if (ud.navs) for (const n of ud.navs) n.scale.setScalar(night ? 2.6 : 1);
};
})();
