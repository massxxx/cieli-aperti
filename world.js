/* Cieli Aperti — mondo: coordinate, aeroporti, terreno a tile (satellitare o generato), cielo, nuvole, pioggia */
(function () {
'use strict';
const CA = window.CA = window.CA || {};
const D2R = Math.PI / 180, EARTH = 40075016.686;
CA.D2R = D2R; CA.EARTH = EARTH;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const sst = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
CA.clamp = clamp; CA.sst = sst;
CA.lon2mx = lon => (lon + 180) / 360;
CA.lat2my = lat => { const s = Math.sin(lat * D2R); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
CA.mx2lon = mx => mx * 360 - 180;
CA.my2lat = my => Math.atan(Math.sinh(Math.PI * (1 - 2 * my))) / D2R;
const O = CA.origin = { lat: 0, lon: 0, mx: 0, my: 0, S: 1 };
CA.setOrigin = (lat, lon) => { O.lat = lat; O.lon = lon; O.mx = CA.lon2mx(lon); O.my = CA.lat2my(lat); O.S = EARTH * Math.cos(lat * D2R); };
CA.localToMerc = (x, z) => [O.mx + x / O.S, O.my + z / O.S];
CA.localToLatLon = (x, z) => { const m = CA.localToMerc(x, z); return [CA.my2lat(m[1]), CA.mx2lon(m[0])]; };
CA.latLonToLocal = (lat, lon) => [(CA.lon2mx(lon) - O.mx) * O.S, (CA.lat2my(lat) - O.my) * O.S];

/* Aeroporti veri (coordinate e piste approssimate). hdg = direzione vera della pista */
const APTS = CA.APTS = [
  ['LIMP', 'Parma', 'Giuseppe Verdi', 44.8245, 10.2964, 49, 18, 2124, 45],
  ['LIPE', 'Bologna', 'Guglielmo Marconi', 44.5354, 11.2887, 38, 116, 2803, 45],
  ['LIPX', 'Verona', 'Villafranca', 45.3957, 10.8885, 72, 44, 3068, 45],
  ['LIML', 'Milano', 'Linate', 45.4451, 9.2767, 108, 174, 2442, 60],
  ['LIMC', 'Milano', 'Malpensa', 45.6306, 8.7231, 234, 173, 3920, 60],
  ['LIMF', 'Torino', 'Caselle', 45.2008, 7.6496, 301, 179, 3300, 60],
  ['LIMJ', 'Genova', 'Cristoforo Colombo', 44.4133, 8.8375, 4, 101, 2915, 45],
  ['LIPZ', 'Venezia', 'Marco Polo', 45.5053, 12.3519, 2, 40, 3300, 45],
  ['LIDT', 'Trento', 'Mattarello', 46.0214, 11.1242, 186, 176, 1386, 30],
  ['LIPR', 'Rimini', 'Federico Fellini', 44.0203, 12.6117, 12, 132, 2995, 45],
  ['LIRQ', 'Firenze', 'Peretola', 43.8100, 11.2051, 44, 50, 1750, 45],
  ['LIRP', 'Pisa', 'Galileo Galilei', 43.6839, 10.3927, 2, 40, 2993, 45],
  ['LIRF', 'Roma', 'Fiumicino', 41.8003, 12.2389, 5, 160, 3900, 60],
  ['LIRN', 'Napoli', 'Capodichino', 40.8860, 14.2908, 90, 59, 2628, 45],
  ['LIBD', 'Bari', 'Karol Wojtyła', 41.1389, 16.7606, 54, 73, 3000, 45],
  ['LICC', 'Catania', 'Fontanarossa', 37.4668, 15.0664, 12, 77, 2436, 45],
  ['LICJ', 'Palermo', 'Falcone e Borsellino', 38.1759, 13.0910, 20, 66, 3326, 60],
  ['LIEO', 'Olbia', 'Costa Smeralda', 40.8987, 9.5176, 11, 50, 2745, 45],
  ['LSZH', 'Zurigo', 'Kloten', 47.4647, 8.5492, 432, 137, 3300, 60],
  ['EGLL', 'Londra', 'Heathrow', 51.4700, -0.4543, 25, 90, 3900, 50]
].map(a => {
  const o = { icao: a[0], city: a[1], name: a[2], lat: a[3], lon: a[4], elev: a[5], hdg: a[6], len: a[7], wid: a[8] };
  o.mx = CA.lon2mx(o.lon); o.my = CA.lat2my(o.lat); o.k = EARTH * Math.cos(o.lat * D2R);
  o.r1 = o.len / 2 + 450; o.r2 = o.r1 + 2200;
  return o;
});

/* ---------- rumore per il mondo generato ---------- */
function hsh(x, y) { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
function vn(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hsh(xi, yi), b = hsh(xi + 1, yi), c = hsh(xi, yi + 1), d = hsh(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, o) { let s = 0, a = .5, f = 1, n = 0; for (let i = 0; i < o; i++) { s += a * vn(x * f + i * 17.3, y * f - i * 9.1); n += a; a *= .5; f *= 2.03; } return s / n; }
function ridged(x, y, o) { let s = 0, a = .5, f = 1, n = 0; for (let i = 0; i < o; i++) { let r = 1 - Math.abs(vn(x * f + i * 31.7, y * f + i * 7.7) * 2 - 1); r *= r; s += a * r; n += a; a *= .5; f *= 2.1; } return s / n; }
CA.hsh = hsh;
function procRaw(mx, my) {
  const gx = mx * EARTH, gy = my * EARTH;
  const land = (fbm(gx / 90000, gy / 90000, 4) - 0.40) * 3.2;
  let h = land * 380;
  if (land > -0.25) {
    const lf = clamp(land * 2, 0, 1);
    const mm = sst(0.47, 0.68, fbm(gx / 30000 + 50, gy / 30000, 3)) * lf;
    if (mm > 0) h += mm * ridged(gx / 8000, gy / 8000, 5) * 2900;
    h += (fbm(gx / 2500, gy / 2500, 3) - 0.5) * 140 * clamp(land * 3, 0, 1);
  }
  return h;
}
function flatten(mx, my, h) {
  for (let i = 0; i < APTS.length; i++) {
    const a = APTS[i], dx = (mx - a.mx) * a.k, dy = (my - a.my) * a.k;
    if (dx > a.r2 || dx < -a.r2 || dy > a.r2 || dy < -a.r2) continue;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < a.r2) h = a.elev + (h - a.elev) * sst(a.r1, a.r2, d);
  }
  return h;
}

/* ---------- altezze reali (tile Terrarium) ---------- */
const HT = new Map();
const HZ = 12;
function loadHeight(z, x, y) {
  const k = z + '/' + x + '/' + y; let e = HT.get(k);
  if (e) return e.p;
  e = { st: 0, d: null };
  e.p = new Promise(res => {
    const img = new Image(); img.crossOrigin = 'anonymous';
    const t = setTimeout(() => { if (e.st === 0) { e.st = 2; res(e); } }, 15000);
    img.onload = () => {
      clearTimeout(t);
      try {
        const c = document.createElement('canvas'); c.width = c.height = 256;
        const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
        const px = g.getImageData(0, 0, 256, 256).data, d = new Float32Array(65536);
        for (let i = 0; i < 65536; i++) { const v = px[i * 4] * 256 + px[i * 4 + 1] + px[i * 4 + 2] / 256 - 32768; d[i] = v > 0 ? v : 0; }
        e.d = d; e.st = 1;
      } catch (err) { e.st = 2; }
      res(e);
    };
    img.onerror = () => { clearTimeout(t); e.st = 2; res(e); };
    img.src = CA.URL_H.replace('{z}', z).replace('{x}', x).replace('{y}', y);
  });
  HT.set(k, e); return e.p;
}
function sampleHT(e, z, x, y, mx, my) {
  const n = 1 << z, d = e.d;
  const u = clamp((mx * n - x) * 256 - 0.5, 0, 255), v = clamp((my * n - y) * 256 - 0.5, 0, 255);
  const i = u | 0, j = v | 0, fu = u - i, fv = v - j, i1 = i < 255 ? i + 1 : 255, j1 = j < 255 ? j + 1 : 255;
  return (d[j * 256 + i] * (1 - fu) + d[j * 256 + i1] * fu) * (1 - fv) + (d[j1 * 256 + i] * (1 - fu) + d[j1 * 256 + i1] * fu) * fv;
}
function satRaw(mx, my) {
  for (let z = HZ; z >= 5; z--) {
    const n = 1 << z, x = Math.floor(mx * n), y = Math.floor(my * n);
    const e = HT.get(z + '/' + x + '/' + y);
    if (e && e.st === 1) return sampleHT(e, z, x, y, mx, my);
  }
  return null;
}
CA.mapMode = 'proc';
CA.URL_H = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
CA.URL_I = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
CA.groundMerc = (mx, my) => {
  let h;
  if (CA.mapMode === 'sat') { h = satRaw(mx, my); if (h === null) h = 0; }
  else { h = procRaw(mx, my); if (h < 0) h = 0; }
  return flatten(mx, my, h);
};
CA.ground = (x, z) => { const m = CA.localToMerc(x, z); return CA.groundMerc(m[0], m[1]); };
CA.isWater = (x, z) => { if (CA.mapMode === 'sat') return false; const m = CA.localToMerc(x, z); return flatten(m[0], m[1], procRaw(m[0], m[1])) < 0.5 && procRaw(m[0], m[1]) < 0; };

/* Prova se la rete raggiunge i server delle mappe */
CA.probeSat = () => new Promise(res => {
  const img = new Image(); img.crossOrigin = 'anonymous';
  const t = setTimeout(() => res(false), 7000);
  img.onload = () => { clearTimeout(t); res(true); };
  img.onerror = () => { clearTimeout(t); res(false); };
  img.src = CA.URL_I.replace('{z}', 3).replace('{x}', 4).replace('{y}', 2) + '?probe=' + Date.now();
});

/* ---------- texture del mondo generato ---------- */
const FIELD = [[116, 140, 62], [146, 150, 74], [92, 124, 52], [170, 160, 96], [124, 116, 72], [104, 132, 58]];
function procTexture(z, x, y, size) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), im = g.createImageData(size, size), px = im.data;
  const n = 1 << z, st = 1 / n / size;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const mx = x / n + (i + .5) * st, my = y / n + (j + .5) * st;
    const raw = procRaw(mx, my), h = flatten(mx, my, raw), gx = mx * EARTH, gy = my * EARTH;
    const nz = hsh((gx / 9) | 0, (gy / 9) | 0) * 0.16 - 0.08;
    let r, gg, b;
    if (h < 0.5 && raw < 0) {
      const dp = clamp(-h / 250, 0, 1);
      r = 40 - 24 * dp; gg = 96 - 44 * dp; b = 128 - 36 * dp;
    } else if (h < 5 && raw < 8) { r = 196; gg = 182; b = 134; }
    else {
      const urb = fbm(gx / 5200, gy / 5200, 3);
      if (urb > 0.69 && h < 420) {
        const blk = hsh(Math.floor(gx / 70), Math.floor(gy / 55));
        r = gg = b = 96 + blk * 60; r += 10; b -= 6;
        if (((gx / 70) % 1 + 1) % 1 < 0.14 || ((gy / 55) % 1 + 1) % 1 < 0.14) { r = gg = b = 70; }
      } else if (h < 520) {
        const fx = Math.floor(gx / 430 + fbm(gx / 3000, gy / 3000, 2) * 2), fy = Math.floor(gy / 300);
        const f = FIELD[(hsh(fx, fy) * FIELD.length) | 0];
        r = f[0]; gg = f[1]; b = f[2];
        if (hsh(fx + 7, fy - 3) > 0.86) { r = 64; gg = 92; b = 46; }
      } else if (h < 1550) { const t = fbm(gx / 900, gy / 900, 2); r = 44 + t * 30; gg = 74 + t * 26; b = 38 + t * 12; }
      else if (h < 2250 + nz * 900) { const t = clamp((h - 1550) / 500, 0, 1); r = 70 + 52 * t; gg = 84 + 28 * t; b = 56 + 46 * t; }
      else { r = 232; gg = 236; b = 242; }
    }
    const k = 1 + nz, o = (j * size + i) * 4;
    px[o] = clamp(r * k, 0, 255); px[o + 1] = clamp(gg * k, 0, 255); px[o + 2] = clamp(b * k, 0, 255); px[o + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  return c;
}

/* ---------- gestione tile ---------- */
const ROOTZ = 7;
class Terrain {
  constructor(scene, renderer) {
    this.scene = scene; this.renderer = renderer; this.tiles = new Map();
    this.group = new THREE.Group(); scene.add(this.group);
    this.netActive = 0; this.split = 1.8; this.loadingCount = 0;
    this.maxAniso = renderer.capabilities.getMaxAnisotropy();
  }
  key(z, x, y) { return z + '/' + x + '/' + y; }
  get(z, x, y) {
    const k = this.key(z, x, y); let t = this.tiles.get(k);
    if (!t) { t = { z, x, y, k, st: 0, mesh: null, tex: null, used: 0, tries: 0, last: 0 }; this.tiles.set(k, t); }
    return t;
  }
  reset() { for (const t of this.tiles.values()) this.disposeTile(t, true); this.tiles.clear(); }
  disposeTile(t, all) {
    if (t.mesh) { this.group.remove(t.mesh); t.mesh.geometry.dispose(); t.mesh.material.dispose(); t.mesh = null; }
    if (t.tex) { t.tex.dispose(); t.tex = null; }
    t.st = 0;
  }
  rebase() { for (const t of this.tiles.values()) if (t.st === 2) this.buildMesh(t); }
  update(cx, cy, cz, now) {
    const m = CA.localToMerc(cx, cz), cmx = m[0], cmy = m[1];
    const agl = Math.max(10, cy - CA.groundMerc(cmx, cmy));
    const maxZ = CA.mapMode === 'sat' ? (this.split > 2 ? 16 : 15) : 14;
    const leaves = [];
    const n = 1 << ROOTZ, tx = Math.floor(cmx * n), ty = Math.floor(cmy * n);
    const sel = (z, x, y) => {
      const nn = 1 << z, x0 = x / nn, x1 = (x + 1) / nn, y0 = y / nn, y1 = (y + 1) / nn;
      const dx = (clamp(cmx, x0, x1) - cmx) * O.S, dy = (clamp(cmy, y0, y1) - cmy) * O.S;
      const d = Math.sqrt(dx * dx + dy * dy + agl * agl), size = O.S / nn;
      if (z < maxZ && d < size * this.split) { sel(z + 1, 2 * x, 2 * y); sel(z + 1, 2 * x + 1, 2 * y); sel(z + 1, 2 * x, 2 * y + 1); sel(z + 1, 2 * x + 1, 2 * y + 1); }
      else leaves.push([z, x, y, d]);
    };
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const y = ty + j; if (y < 0 || y >= n) continue; sel(ROOTZ, ((tx + i) % n + n) % n, y); }
    const show = new Set(), fall = new Set(), need = [];
    for (const l of leaves) {
      const t = this.get(l[0], l[1], l[2]); t.used = now;
      if (t.st === 2) { show.add(t); continue; }
      need.push([t, l[3]]);
      let a = t, found = null;
      while (a.z > ROOTZ) {
        a = this.get(a.z - 1, a.x >> 1, a.y >> 1); a.used = now;
        if (a.st === 2) { found = a; break; }
        if (a.z === t.z - 2 || a.z === ROOTZ + 1) need.push([a, l[3] + 1]);
      }
      if (found) fall.add(found);
    }
    for (const f of fall) show.add(f);
    if (fall.size) for (const t of [...show]) {
      if (fall.has(t)) continue;
      let a = t;
      while (a.z > ROOTZ) { a = this.tiles.get(this.key(a.z - 1, a.x >> 1, a.y >> 1)); if (!a) break; if (fall.has(a)) { show.delete(t); break; } }
    }
    for (const t of this.tiles.values()) {
      if (t.mesh) t.mesh.visible = show.has(t);
      if (!show.has(t) && now - t.used > 20 && t.st === 2) this.disposeTile(t);
    }
    if (this.tiles.size > 2500) for (const [k, t] of this.tiles) if (t.st !== 1 && now - t.used > 30) { this.disposeTile(t); this.tiles.delete(k); }
    const seenK = new Set(); for (let i = need.length - 1; i >= 0; i--) { if (seenK.has(need[i][0].k)) need.splice(i, 1); else seenK.add(need[i][0].k); }
    need.sort((a, b) => a[0].z - b[0].z || a[1] - b[1]);
    this.pending = need.length;
    this.load(need, now);
    this.visibleCount = show.size;
  }
  load(need, now) {
    if (CA.mapMode === 'sat') {
      for (const [t] of need) {
        if (this.netActive >= 10) break;
        if (t.st !== 0 || now - t.last < Math.min(30, 2 * t.tries)) continue;
        this.loadSat(t, now);
      }
    } else {
      let budget = 9, start = performance.now();
      for (const [t] of need) {
        if (t.st !== 0) continue;
        if (performance.now() - start > 14 || budget <= 0) break;
        const size = t.z >= 12 ? 128 : t.z >= 9 ? 96 : 64;
        const cv = procTexture(t.z, t.x, t.y, size); budget -= size >= 128 ? 3 : 1;
        t.tex = new THREE.CanvasTexture(cv); this.finishTex(t);
        this.buildMesh(t);
      }
    }
  }
  finishTex(t) {
    const tx = t.tex; tx.colorSpace = THREE.SRGBColorSpace; tx.wrapS = tx.wrapT = THREE.ClampToEdgeWrapping;
    tx.anisotropy = Math.min(4, this.maxAniso); tx.generateMipmaps = true; tx.minFilter = THREE.LinearMipmapLinearFilter;
  }
  loadSat(t, now) {
    t.st = 1; t.tries++; t.last = now; this.netActive++;
    const hz = Math.min(t.z, HZ), sh = t.z - hz;
    const hp = loadHeight(hz, t.x >> sh, t.y >> sh);
    const ip = new Promise(res => {
      const img = new Image(); img.crossOrigin = 'anonymous';
      const to = setTimeout(() => res(null), 15000);
      img.onload = () => { clearTimeout(to); res(img); };
      img.onerror = () => { clearTimeout(to); res(null); };
      img.src = CA.URL_I.replace('{z}', t.z).replace('{x}', t.x).replace('{y}', t.y);
    });
    Promise.all([hp, ip]).then(([he, img]) => {
      this.netActive--;
      if (t.st !== 1) return;
      if (!img) { t.st = 0; return; }
      t.tex = new THREE.Texture(img); t.tex.needsUpdate = true; this.finishTex(t);
      this.buildMesh(t);
    });
  }
  buildMesh(t) {
    const N = t.z >= 12 ? 24 : t.z >= 9 ? 16 : 12, n = 1 << t.z, x0 = t.x / n, y0 = t.y / n, st = 1 / n / N;
    const cmx = (t.x + .5) / n, cmy = (t.y + .5) / n, S = O.S;
    const V = (N + 1) * (N + 1), E = 4 * (N + 1);
    const pos = new Float32Array((V + E) * 3), uv = new Float32Array((V + E) * 2);
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const mx = x0 + i * st, my = y0 + j * st, v = j * (N + 1) + i;
      pos[v * 3] = (mx - cmx) * S; pos[v * 3 + 1] = CA.groundMerc(mx, my); pos[v * 3 + 2] = (my - cmy) * S;
      uv[v * 2] = i / N; uv[v * 2 + 1] = 1 - j / N;
    }
    const idx = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const a = j * (N + 1) + i, b = a + N + 1, c = a + 1, d = b + 1;
      idx.push(a, b, c, c, b, d);
    }
    const skirt = O.S / n * 0.02 + 30;
    const edges = [[], [], [], []];
    for (let k = 0; k <= N; k++) { edges[0].push(k); edges[1].push(N * (N + 1) + k); edges[2].push(k * (N + 1)); edges[3].push(k * (N + 1) + N); }
    let w = V;
    for (const e of edges) {
      const base = w;
      for (const v of e) { pos[w * 3] = pos[v * 3]; pos[w * 3 + 1] = pos[v * 3 + 1] - skirt; pos[w * 3 + 2] = pos[v * 3 + 2]; uv[w * 2] = uv[v * 2]; uv[w * 2 + 1] = uv[v * 2 + 1]; w++; }
      for (let k = 0; k < N; k++) { const a = e[k], b = e[k + 1], c = base + k, d = base + k + 1; idx.push(a, c, b, b, c, d, a, b, c, b, d, c); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx); geo.computeVertexNormals(); geo.computeBoundingSphere();
    if (t.mesh) { this.group.remove(t.mesh); t.mesh.geometry.dispose(); t.mesh.material.dispose(); }
    const mat = new THREE.MeshLambertMaterial({ map: t.tex });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set((cmx - O.mx) * S, 0, (cmy - O.my) * S);
    mesh.matrixAutoUpdate = false; mesh.updateMatrix(); mesh.visible = false;
    mesh.renderOrder = 30 - t.z;
    this.group.add(mesh); t.mesh = mesh; t.st = 2;
  }
}
CA.Terrain = Terrain;

/* ---------- aeroporti 3D ---------- */
function runwayTexture(a) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 2048;
  const g = c.getContext('2d');
  g.fillStyle = '#3a3c40'; g.fillRect(0, 0, 128, 2048);
  for (let i = 0; i < 3000; i++) { g.fillStyle = 'rgba(255,255,255,' + (Math.random() * 0.05) + ')'; g.fillRect(Math.random() * 128, Math.random() * 2048, 2, 2); }
  g.fillStyle = '#e8e8e8';
  g.fillRect(3, 0, 3, 2048); g.fillRect(122, 0, 3, 2048);
  for (let y = 120; y < 1928; y += 46) g.fillRect(62, y, 4, 24);
  for (const y0 of [8, 1990]) for (let i = 0; i < 8; i++) g.fillRect(10 + i * 14 + (i > 3 ? 8 : 0), y0, 8, 50);
  const n1 = String(Math.round(((a.hdg + 180) % 360) / 10) || 36).padStart(2, '0'), n2 = String(Math.round(a.hdg / 10) || 36).padStart(2, '0');
  g.font = 'bold 34px sans-serif'; g.textAlign = 'center';
  g.save(); g.translate(64, 90); g.rotate(Math.PI); g.fillText(n1, 0, 0); g.restore();
  g.fillText(n2, 64, 1960);
  for (const y of [300, 1748]) { g.fillRect(36, y, 12, 70); g.fillRect(80, y, 12, 70); }
  return c;
}
CA.buildAirports = (scene, maxAniso) => {
  const grp = new THREE.Group(); scene.add(grp);
  const lightsGeo = [], litPos = [];
  const twMat = new THREE.MeshLambertMaterial({ color: 0xd9d4c8 }), glassMat = new THREE.MeshLambertMaterial({ color: 0x2b4a62, emissive: 0x000000 });
  const termMat = new THREE.MeshLambertMaterial({ color: 0xc8ccd2 });
  for (const a of APTS) {
    const g = new THREE.Group(); a.group = g;
    const tex = new THREE.CanvasTexture(runwayTexture(a)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = Math.min(8, maxAniso);
    const rw = new THREE.Mesh(new THREE.PlaneGeometry(a.wid, a.len), new THREE.MeshLambertMaterial({ map: tex, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    rw.rotation.x = -Math.PI / 2; rw.position.y = 0.25; rw.renderOrder = 40;
    const rot = new THREE.Group(); rot.rotation.y = -a.hdg * D2R; rot.add(rw); g.add(rot);
    const side = a.wid / 2 + 140;
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(3, 4, 32, 10), twMat); tower.position.set(side + 60, 16, -a.len * 0.15); rot.add(tower);
    const cab = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 5, 6, 10), glassMat); cab.position.set(side + 60, 35, -a.len * 0.15); rot.add(cab);
    const term = new THREE.Mesh(new THREE.BoxGeometry(60, 14, a.len * 0.25), termMat); term.position.set(side + 110, 7, a.len * 0.05); rot.add(term);
    const pts = [];
    for (let s = -a.len / 2; s <= a.len / 2; s += 60) { pts.push(-a.wid / 2 - 1, 1.2, s, a.wid / 2 + 1, 1.2, s); }
    for (let s = 1; s <= 10; s++) { const d = a.len / 2 + s * 60; for (const k of [-1, 1]) for (let w = -2; w <= 2; w++) pts.push(w * 4, 2, k * d); }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const lm = new THREE.PointsMaterial({ color: 0xffe9b0, size: 3.2, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false });
    const lp = new THREE.Points(lg, lm); rot.add(lp); lightsGeo.push(lm);
    grp.add(g);
  }
  CA.airportLights = lightsGeo; CA.towerGlass = glassMat;
  CA.placeAirports();
  return grp;
};
CA.placeAirports = () => { for (const a of APTS) if (a.group) { const p = CA.latLonToLocal(a.lat, a.lon); a.group.position.set(p[0], a.elev, p[1]); } };

/* ---------- cielo ---------- */
CA.buildSky = scene => {
  const geo = new THREE.SphereGeometry(450000, 32, 16);
  const mat = new THREE.ShaderMaterial({
    uniforms: { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sun: { value: new THREE.Vector3(0, 1, 0) }, glow: { value: new THREE.Color() } },
    vertexShader: 'varying vec3 vd;void main(){vd=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform vec3 top;uniform vec3 hor;uniform vec3 sun;uniform vec3 glow;varying vec3 vd;void main(){float h=max(vd.y,0.);vec3 c=mix(hor,top,pow(h,.45));if(vd.y<0.)c=hor*(1.-min(-vd.y*3.,.35));float s=max(dot(vd,sun),0.);c+=glow*(pow(s,900.)*4.+pow(s,12.)*.35);gl_FragColor=vec4(c,1.);}',
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false
  });
  const sky = new THREE.Mesh(geo, mat); sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);
  const sp = []; for (let i = 0; i < 1800; i++) { const u = Math.random() * 2 - 1, t = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u); sp.push(r * Math.cos(t) * 400000, Math.abs(u) * 400000, r * Math.sin(t) * 400000); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, depthTest: false, fog: false }));
  stars.renderOrder = -9; stars.frustumCulled = false; scene.add(stars);
  return { sky, mat, stars };
};
const C = (h) => new THREE.Color(h);
const SKY = { dayTop: C(0x2f6fc4), dayHor: C(0xa9cbe8), setTop: C(0x34437a), setHor: C(0xf0a46a), nightTop: C(0x050a18), nightHor: C(0x141c30) };
CA.skyColors = (sunY, cloud, outTop, outHor) => {
  const day = sst(-0.05, 0.25, sunY), set = Math.max(0, 1 - Math.abs(sunY - 0.04) / 0.16) * (1 - cloud * 0.7);
  outTop.copy(SKY.nightTop).lerp(SKY.dayTop, day); outHor.copy(SKY.nightHor).lerp(SKY.dayHor, day);
  outTop.lerp(SKY.setTop, set * 0.5); outHor.lerp(SKY.setHor, set * 0.75);
  if (cloud > 0) { const grey = new THREE.Color(0x8a9098).multiplyScalar(0.15 + day * 0.85); outTop.lerp(grey, cloud * 0.8); outHor.lerp(grey, cloud * 0.7); }
  return day;
};

/* ---------- nuvole e pioggia ---------- */
function cloudTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  for (let i = 0; i < 26; i++) {
    const x = 30 + Math.random() * 68, y = 40 + Math.random() * 50, r = 16 + Math.random() * 26;
    const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
class Clouds {
  constructor(scene) {
    this.tex = cloudTex(); this.sprites = []; this.cell = 4200; this.n = 9; this.grp = new THREE.Group(); scene.add(this.grp);
    this.mat = new THREE.SpriteMaterial({ map: this.tex, transparent: true, depthWrite: false, fog: true, color: 0xffffff });
    for (let j = 0; j < this.n; j++) for (let i = 0; i < this.n; i++) for (let k = 0; k < 2; k++) {
      const s = new THREE.Sprite(this.mat); s.userData = { i, j, k, r: Math.random(), r2: Math.random(), r3: Math.random() };
      this.grp.add(s); this.sprites.push(s);
    }
    this.cover = 0; this.base = 1800;
  }
  update(cam, cover, base, color, wx, wz) {
    this.cover = cover; this.grp.visible = cover > 0.02; if (!this.grp.visible) return;
    this.mat.color.copy(color); this.mat.opacity = 0.55 + cover * 0.4;
    const cs = this.cell, half = this.n * cs / 2;
    for (const s of this.sprites) {
      const u = s.userData, show = u.r < cover * 1.15;
      s.visible = show; if (!show) continue;
      let x = u.i * cs + u.r2 * cs + wx, z = u.j * cs + u.r3 * cs + wz;
      x = cam.x + ((x - cam.x) % (2 * half) + 3 * half) % (2 * half) - half;
      z = cam.z + ((z - cam.z) % (2 * half) + 3 * half) % (2 * half) - half;
      const sc = 1400 + u.r2 * 2200 + cover * 1500;
      s.position.set(x, base + u.k * 260 + u.r3 * 300, z); s.scale.set(sc, sc * 0.5, 1);
    }
  }
}
CA.Clouds = Clouds;
class Rain {
  constructor(scene) {
    const N = 1600, p = new Float32Array(N * 6); this.N = N; this.p = p;
    for (let i = 0; i < N; i++) { const x = Math.random() * 120 - 60, y = Math.random() * 80 - 40, z = Math.random() * 120 - 60; p.set([x, y, z, x, y - 1.6, z], i * 6); }
    this.geo = new THREE.BufferGeometry(); this.geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.mat = new THREE.LineBasicMaterial({ color: 0xaabbcc, transparent: true, opacity: 0.45, depthWrite: false });
    this.obj = new THREE.LineSegments(this.geo, this.mat); this.obj.frustumCulled = false; scene.add(this.obj);
  }
  update(cam, dt, amt, vel) {
    this.obj.visible = amt > 0.02; if (!this.obj.visible) return;
    this.obj.position.copy(cam);
    const p = this.p, fall = 14 * dt, vx = -vel.x * dt, vy = -vel.y * dt, vz = -vel.z * dt, sx = -vel.x * 0.02, sz = -vel.z * 0.02;
    const lim = Math.floor(this.N * Math.min(1, amt));
    for (let i = 0; i < this.N; i++) {
      const o = i * 6;
      if (i >= lim) { p[o + 1] = p[o + 4] = -999; continue; }
      let x = p[o] + vx, y = p[o + 1] - fall + vy, z = p[o + 2] + vz;
      if (y < -40 || y > 40 || x < -60 || x > 60 || z < -60 || z > 60 || y < -900) { x = Math.random() * 120 - 60; y = 40 * (Math.random() * 2 - 1); z = Math.random() * 120 - 60; }
      p[o] = x; p[o + 1] = y; p[o + 2] = z; p[o + 3] = x + sx; p[o + 4] = y - 1.6; p[o + 5] = z + sz;
    }
    this.geo.attributes.position.needsUpdate = true;
  }
}
CA.Rain = Rain;
})();
