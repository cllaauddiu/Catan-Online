// Reguli comune (validarea plasărilor, drumul cel mai lung, rate de schimb).
// Folosite de server (autoritar) și de browser (pentru a arăta locurile valide).
import { geoFor } from './board.js';

const geo = (st) => geoFor(st.board);

export const RES = ['wood', 'brick', 'sheep', 'wheat', 'ore'];

export const RES_NAME = {
  wood: 'Lemn', brick: 'Cărămidă', sheep: 'Oaie', wheat: 'Grâu', ore: 'Minereu',
};

export const TERRAIN_RES = {
  forest: 'wood', hills: 'brick', pasture: 'sheep', fields: 'wheat', mountains: 'ore', desert: null,
};

export const COST = {
  road: { wood: 1, brick: 1 },
  settlement: { wood: 1, brick: 1, sheep: 1, wheat: 1 },
  city: { wheat: 2, ore: 3 },
  dev: { sheep: 1, wheat: 1, ore: 1 },
};

export const DEV_NAME = {
  knight: 'Cavaler',
  roadBuilding: 'Construcție de drumuri',
  yearOfPlenty: 'Anul belșugului',
  monopoly: 'Monopol',
  vp: 'Punct de victorie',
};

export const emptyRes = () => ({ wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 });
export const total = (r) => RES.reduce((s, k) => s + (r[k] || 0), 0);
export const hasRes = (r, c) => RES.every((k) => (c[k] || 0) <= (r[k] || 0));

const bAt = (st, v) => st.buildings[v];
const rAt = (st, e) => st.roads[e];

export function distanceOk(st, v) {
  return geo(st).vertices[v].adj.every((a) => !bAt(st, a));
}

export function canSettleSetup(st, v) {
  return !bAt(st, v) && distanceOk(st, v);
}

export function canSettle(st, p, v) {
  return canSettleSetup(st, v) && geo(st).vertices[v].edges.some((e) => rAt(st, e) === p);
}

export function canRoad(st, p, e, setupVertex = null) {
  if (rAt(st, e) !== undefined && rAt(st, e) !== null) return false;
  const GEO = geo(st);
  const [a, b] = GEO.edges[e].v;
  if (setupVertex !== null && setupVertex !== undefined) return a === setupVertex || b === setupVertex;
  return [a, b].some((v) => {
    const bd = bAt(st, v);
    if (bd && bd.p === p) return true;
    if (bd && bd.p !== p) return false; // nu poți trece printr-o așezare străină
    return GEO.vertices[v].edges.some((e2) => e2 !== e && rAt(st, e2) === p);
  });
}

export function canCity(st, p, v) {
  const b = bAt(st, v);
  return !!b && b.p === p && b.type === 'settlement';
}

export const validSettlementSetup = (st) => geo(st).vertices.filter((v) => canSettleSetup(st, v.id)).map((v) => v.id);
export const validSettlements = (st, p) => geo(st).vertices.filter((v) => canSettle(st, p, v.id)).map((v) => v.id);
export const validRoads = (st, p, sv = null) => geo(st).edges.filter((e) => canRoad(st, p, e.id, sv)).map((e) => e.id);
export const validCities = (st, p) => geo(st).vertices.filter((v) => canCity(st, p, v.id)).map((v) => v.id);

export function longestRoad(st, p) {
  const GEO = geo(st);
  const mine = new Set();
  for (const k of Object.keys(st.roads)) if (st.roads[k] === p) mine.add(Number(k));
  if (!mine.size) return 0;
  const blocked = (v) => { const b = bAt(st, v); return !!b && b.p !== p; };
  const used = new Set();
  let best = 0;
  const dfs = (v, len) => {
    if (len > best) best = len;
    if (len > 0 && blocked(v)) return;
    for (const e of GEO.vertices[v].edges) {
      if (!mine.has(e) || used.has(e)) continue;
      used.add(e);
      const [a, b] = GEO.edges[e].v;
      dfs(a === v ? b : a, len + 1);
      used.delete(e);
    }
  };
  const starts = new Set();
  for (const e of mine) GEO.edges[e].v.forEach((v) => starts.add(v));
  for (const v of starts) dfs(v, 0);
  return best;
}

export function tradeRatios(st, p) {
  const GEO = geo(st);
  const r = { wood: 4, brick: 4, sheep: 4, wheat: 4, ore: 4 };
  for (const h of st.board.harbors) {
    const [a, b] = GEO.edges[h.edge].v;
    if ([a, b].some((v) => bAt(st, v) && bAt(st, v).p === p)) {
      if (h.type === 'any') RES.forEach((k) => { r[k] = Math.min(r[k], 3); });
      else r[h.type] = 2;
    }
  }
  return r;
}
