// Geometria tablei. Două variante:
//  - de bază (3–4 jucători): 19 hexagoane de uscat (raza 2), 54 de intersecții, 72 de laturi, 9 porturi;
//  - extensia pentru 5–6 jucători: 30 de hexagoane (rânduri 3-4-5-6-5-4-3), 11 porturi.
// Folosită atât de server, cât și de browser. Varianta se deduce din numărul de hexagoane al tablei.

export const SQRT3 = Math.sqrt(3);

export function hexCenter(q, r) {
  return [SQRT3 * (q + r / 2), 1.5 * r];
}

const key = (x, z) => Math.round(x * 1000) + ',' + Math.round(z * 1000);

function landBase() {
  const land = [];
  for (let r = -2; r <= 2; r++) {
    for (let q = -2; q <= 2; q++) {
      if (Math.abs(-q - r) <= 2) land.push([q, r]);
    }
  }
  return land;
}

// rânduri de 3, 4, 5, 6, 5, 4, 3 hexagoane
function landBig() {
  const land = [];
  for (let r = -3; r <= 3; r++) {
    const n = 6 - Math.abs(r);
    for (let k = 0; k < n; k++) land.push([k - (n - 1) / 2 + 0.5 - r / 2, r]);
  }
  return land;
}

function buildGeometry(land, harborCount) {
  const hexes = [], vertices = [], edges = [];
  const vmap = new Map(), emap = new Map();

  // centrăm tabla în origine
  const cs = land.map(([q, r]) => hexCenter(q, r));
  const mx = cs.reduce((s, c) => s + c[0], 0) / cs.length;
  const mz = cs.reduce((s, c) => s + c[1], 0) / cs.length;

  land.forEach(([q, r], i) => {
    const cx = cs[i][0] - mx, cz = cs[i][1] - mz;
    const h = { id: i, q, r, x: cx, z: cz, vertices: [], edges: [], neighbors: [] };
    for (let k = 0; k < 6; k++) {
      const a = (Math.PI / 180) * (60 * k - 30);
      const x = cx + Math.cos(a), z = cz + Math.sin(a);
      const kk = key(x, z);
      let v = vmap.get(kk);
      if (v === undefined) {
        v = vertices.length;
        vertices.push({ id: v, x, z, hexes: [], edges: [], adj: [] });
        vmap.set(kk, v);
      }
      h.vertices.push(v);
      vertices[v].hexes.push(i);
    }
    for (let k = 0; k < 6; k++) {
      const a = h.vertices[k], b = h.vertices[(k + 1) % 6];
      const kk = Math.min(a, b) + '-' + Math.max(a, b);
      let e = emap.get(kk);
      if (e === undefined) {
        e = edges.length;
        edges.push({ id: e, v: [a, b], hexes: [] });
        emap.set(kk, e);
        vertices[a].edges.push(e);
        vertices[b].edges.push(e);
        vertices[a].adj.push(b);
        vertices[b].adj.push(a);
      }
      h.edges.push(e);
      edges[e].hexes.push(i);
    }
    hexes.push(h);
  });

  for (const h of hexes) {
    for (const o of hexes) {
      if (o !== h && h.edges.some((e) => o.edges.includes(e))) h.neighbors.push(o.id);
    }
  }

  for (const e of edges) {
    const A = vertices[e.v[0]], B = vertices[e.v[1]];
    e.x = (A.x + B.x) / 2;
    e.z = (A.z + B.z) / 2;
    e.angle = Math.atan2(B.z - A.z, B.x - A.x);
  }

  // Coasta: laturile care aparțin unui singur hexagon, ordonate în jurul insulei.
  const coast = edges
    .filter((e) => e.hexes.length === 1)
    .sort((a, b) => Math.atan2(a.z, a.x) - Math.atan2(b.z, b.x));
  // porturile distribuite cât mai uniform pe coastă
  // (pentru tabla de bază: 30 de laturi, pauze 3,3,4,... — exact ca înainte)
  const harborEdges = harborCount === 9
    ? [0, 3, 6, 10, 13, 16, 20, 23, 26].map((i) => coast[i].id)
    : Array.from({ length: harborCount }, (_, i) => coast[Math.round((i * coast.length) / harborCount)].id);

  // hexagoanele interioare (6 vecini) — deșertul stă doar acolo
  const inner = hexes.filter((h) => h.neighbors.length === 6).map((h) => h.id);
  // cât de departe ajunge uscatul (pentru plajă, cameră, umbre)
  const extent = Math.max(...vertices.map((v) => Math.hypot(v.x, v.z)));

  return { hexes, vertices, edges, coast: coast.map((e) => e.id), harborEdges, inner, extent };
}

export const GEO_BASE = buildGeometry(landBase(), 9);
export const GEO_BIG = buildGeometry(landBig(), 11);
// compatibilitate: GEO = tabla de bază
export const GEO = GEO_BASE;

export const geoFor = (board) => (board && board.hexes.length > GEO_BASE.hexes.length ? GEO_BIG : GEO_BASE);
