// Texturi procedurale (zgomot fractal) desenate pe canvas — fără imagini externe.
import * as THREE from 'three';
import { drawIcon } from './icons.js';

function hash(x, y, s) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const fade = (t) => t * t * (3 - 2 * t);
const wrap = (i, p) => (p ? ((i % p) + p) % p : i);

export function vnoise(x, y, seed = 0, period = 0) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = fade(x - xi), yf = fade(y - yi);
  const a = hash(wrap(xi, period), wrap(yi, period), seed);
  const b = hash(wrap(xi + 1, period), wrap(yi, period), seed);
  const c = hash(wrap(xi, period), wrap(yi + 1, period), seed);
  const d = hash(wrap(xi + 1, period), wrap(yi + 1, period), seed);
  return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
}

export function fbm(x, y, oct = 5, seed = 0, period = 0) {
  let s = 0, amp = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) {
    s += amp * vnoise(x * f, y * f, seed + i * 17, period ? period * f : 0);
    n += amp;
    amp *= 0.5;
    f *= 2;
  }
  return s / n;
}

const ridged = (x, y, oct, seed) => {
  let s = 0, amp = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) {
    const v = 1 - Math.abs(vnoise(x * f, y * f, seed + i * 31) * 2 - 1);
    s += amp * v * v;
    n += amp;
    amp *= 0.5;
    f *= 2.1;
  }
  return s / n;
};

const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp01 = (t) => Math.max(0, Math.min(1, t));
const sstep = (e0, e1, x) => { const t = clamp01((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };

function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// Fiecare funcție întoarce [r,g,b,înălțime] pentru coordonatele (u,v) în [0,1].
const TERRAIN = {
  forest(u, v) {
    const n = fbm(u * 7, v * 7, 5, 1);
    const m = fbm(u * 40, v * 40, 3, 2);
    let c = mix([30, 48, 22], [64, 86, 36], n);
    c = mix(c, [92, 70, 40], sstep(0.62, 0.75, m) * 0.6);
    c = mix(c, [20, 32, 16], sstep(0.55, 0.3, n) * 0.5);
    return [...c, n * 0.6 + m * 0.4];
  },
  pasture(u, v, x, y) {
    const n = fbm(u * 5, v * 5, 5, 3);
    const g = fbm(u * 90, v * 22, 3, 4);
    let c = mix([62, 112, 32], [118, 160, 54], n);
    c = c.map((k) => k * (0.82 + 0.32 * g));
    const f = hash(x, y, 9);
    if (f > 0.9985) c = [240, 236, 220];
    else if (f > 0.997) c = [236, 206, 70];
    return [...c, g];
  },
  fields(u, v) {
    const n = fbm(u * 4, v * 4, 4, 5);
    const patch = fbm(u * 2.2, v * 2.2, 3, 6);
    const ang = patch > 0.5 ? 0.5 : -0.7;
    const t = (u * Math.cos(ang) + v * Math.sin(ang)) * 110 + fbm(u * 8, v * 8, 2, 7) * 4;
    const stripe = 0.5 + 0.5 * Math.sin(t);
    let c = mix([176, 124, 34], [222, 176, 70], n);
    c = c.map((k) => k * (0.72 + 0.3 * stripe));
    c = mix(c, [128, 146, 62], sstep(0.6, 0.7, patch) * 0.75);
    const grain = fbm(u * 120, v * 120, 2, 8);
    c = c.map((k) => k * (0.92 + 0.16 * grain));
    return [...c, stripe * 0.7 + grain * 0.3];
  },
  hills(u, v) {
    const n = fbm(u * 6, v * 6, 5, 10);
    const r = ridged(u * 9, v * 9, 4, 11);
    let c = mix([104, 44, 24], [160, 78, 44], n);
    c = c.map((k) => k * (0.8 + 0.3 * r));
    const gr = fbm(u * 5, v * 5, 4, 12);
    c = mix(c, [78, 100, 40], sstep(0.58, 0.7, gr) * 0.85);
    return [...c, r];
  },
  mountains(u, v) {
    const r = ridged(u * 5, v * 5, 6, 13);
    const n = fbm(u * 12, v * 12, 4, 14);
    let c = mix([62, 60, 60], [128, 122, 112], r);
    c = c.map((k) => k * (0.85 + 0.25 * n));
    c = mix(c, [86, 92, 64], sstep(0.62, 0.48, n) * 0.35);
    c = mix(c, [226, 230, 234], sstep(0.8, 0.88, r * 0.7 + n * 0.3) * 0.8);
    return [...c, r];
  },
  desert(u, v) {
    const n = fbm(u * 4, v * 4, 5, 15);
    const w = Math.sin((u * 26 + v * 9 + fbm(u * 3, v * 3, 3, 16) * 5) * 2.4);
    let c = mix([196, 160, 104], [228, 198, 144], n);
    c = c.map((k) => k * (0.9 + 0.1 * w));
    const g = hash(Math.floor(u * 900), Math.floor(v * 900), 17);
    c = c.map((k) => k * (0.95 + 0.08 * g));
    return [...c, 0.5 + 0.5 * w];
  },
  sand(u, v, x, y) {
    const n = fbm(u * 6, v * 6, 5, 18, 6);
    let c = mix([168, 144, 100], [204, 182, 136], n);
    const g = hash(x, y, 19);
    c = c.map((k) => k * (0.93 + 0.12 * g));
    return [...c, n];
  },
  soil(u, v) {
    const n = fbm(u * 10, v * 3, 5, 20);
    const c = mix([62, 44, 30], [110, 82, 56], n);
    return [...c, n];
  },
};

const cache = {};

export function terrainTextures(type, size = 512) {
  if (cache[type]) return cache[type];
  const fn = TERRAIN[type];
  const col = canvas(size), hgt = canvas(size);
  const cc = col.getContext('2d'), hc = hgt.getContext('2d');
  const ci = cc.createImageData(size, size), hi = hc.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [r, g, b, h] = fn(x / size, y / size, x, y);
      const i = (y * size + x) * 4;
      ci.data[i] = r; ci.data[i + 1] = g; ci.data[i + 2] = b; ci.data[i + 3] = 255;
      const hv = clamp01(h) * 255;
      hi.data[i] = hv; hi.data[i + 1] = hv; hi.data[i + 2] = hv; hi.data[i + 3] = 255;
    }
  }
  cc.putImageData(ci, 0, 0);
  hc.putImageData(hi, 0, 0);
  const map = new THREE.CanvasTexture(col);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const bump = new THREE.CanvasTexture(hgt);
  for (const t of [map, bump]) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  cache[type] = { map, bump };
  return cache[type];
}

export function waterNormals(size = 256) {
  const p = 8;
  const H = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      H[y * size + x] = fbm((x / size) * p, (y / size) * p, 5, 40, p);
    }
  }
  const c = canvas(size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const at = (x, y) => H[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * 6;
      const dy = (at(x, y + 1) - at(x, y - 1)) * 6;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      img.data[i] = ((-dx / l) * 0.5 + 0.5) * 255;
      img.data[i + 1] = ((-dy / l) * 0.5 + 0.5) * 255;
      img.data[i + 2] = ((1 / l) * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function parchment(ctx, s) {
  const g = ctx.createRadialGradient(s * 0.45, s * 0.4, s * 0.05, s / 2, s / 2, s / 2);
  g.addColorStop(0, '#f6ecd2');
  g.addColorStop(0.75, '#e8d8b0');
  g.addColorStop(1, '#cdb98c');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(s / 2, s / 2, s / 2, 0, Math.PI * 2);
  ctx.fill();
  // fibre de hârtie
  for (let i = 0; i < 900; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * s * 0.48;
    ctx.fillStyle = `rgba(120,90,50,${Math.random() * 0.06})`;
    ctx.fillRect(s / 2 + Math.cos(a) * r, s / 2 + Math.sin(a) * r, 2, 2);
  }
  ctx.strokeStyle = 'rgba(90,64,30,0.55)';
  ctx.lineWidth = s * 0.02;
  ctx.beginPath();
  ctx.arc(s / 2, s / 2, s * 0.455, 0, Math.PI * 2);
  ctx.stroke();
}

export function numberTexture(n) {
  const s = 256;
  const c = canvas(s);
  const ctx = c.getContext('2d');
  parchment(ctx, s);
  const red = n === 6 || n === 8;
  const pips = 6 - Math.abs(7 - n);
  ctx.fillStyle = red ? '#a51d15' : '#1a120b';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${red ? 150 : 118 + pips * 4}px Georgia, "Times New Roman", serif`;
  ctx.fillText(String(n), s / 2, s * 0.45);
  const gap = 22;
  for (let i = 0; i < pips; i++) {
    ctx.beginPath();
    ctx.arc(s / 2 + (i - (pips - 1) / 2) * gap, s * 0.8, 8.5, 0, Math.PI * 2);
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function harborTexture(type) {
  const s = 256;
  const c = canvas(s);
  const ctx = c.getContext('2d');
  parchment(ctx, s);
  ctx.fillStyle = '#2b2118';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (type === 'any') {
    ctx.font = 'bold 92px Georgia, serif';
    ctx.fillText('3:1', s / 2, s * 0.5);
    ctx.font = 'bold 30px Georgia, serif';
    ctx.fillText('?', s / 2, s * 0.8);
  } else {
    drawIcon(ctx, type, s / 2, s * 0.38, 120);
    ctx.font = 'bold 62px Georgia, serif';
    ctx.fillText('2:1', s / 2, s * 0.78);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function woodTexture() {
  if (cache.wood) return cache.wood;
  const w = 256, h = 64;
  const c = canvas(w, h);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const n = fbm(x / 40, y / 6, 4, 50);
      const ring = 0.5 + 0.5 * Math.sin(y * 0.9 + n * 9);
      const col = mix([104, 72, 44], [150, 110, 70], ring * 0.6 + n * 0.4);
      const i = (y * w + x) * 4;
      img.data[i] = col[0]; img.data[i + 1] = col[1]; img.data[i + 2] = col[2]; img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  cache.wood = t;
  return t;
}
