// Geometria tablei: 19 hexagoane de uscat (raza 2), 54 de intersecții, 72 de laturi.
// Folosită atât de server, cât și de browser.

export const SQRT3 = Math.sqrt(3);

export const LAND = [];
for (let r = -2; r <= 2; r++) {
  for (let q = -2; q <= 2; q++) {
    const s = -q - r;
    if (Math.abs(s) <= 2) LAND.push([q, r]);
  }
}

export function hexCenter(q, r) {
  return [SQRT3 * (q + r / 2), 1.5 * r];
}

const key = (x, z) => Math.round(x * 1000) + ',' + Math.round(z * 1000);

function buildGeometry() {
  const hexes = [], vertices = [], edges = [];
  const vmap = new Map(), emap = new Map();

  LAND.forEach(([q, r], i) => {
    const [cx, cz] = hexCenter(q, r);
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
  // 9 porturi distribuite pe cele 30 de laturi de coastă (pauze 3,3,4,...)
  const harborEdges = [0, 3, 6, 10, 13, 16, 20, 23, 26].map((i) => coast[i].id);

  return { hexes, vertices, edges, coast: coast.map((e) => e.id), harborEdges };
}

export const GEO = buildGeometry();
