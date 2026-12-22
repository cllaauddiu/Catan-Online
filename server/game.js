// Motorul de reguli (autoritar). Jocul de bază (3–4 jucători) și extensia pentru 5–6 jucători
// (tablă de 30 de hexagoane, 11 porturi, bancă și pachet mai mari, faza specială de construcție).
import { randomInt } from 'crypto';
import { GEO_BASE, GEO_BIG, geoFor } from '../shared/board.js';
import {
  RES, RES_NAME, TERRAIN_RES, COST, DEV_NAME, emptyRes, total, hasRes,
  canSettle, canSettleSetup, canRoad, canCity, validRoads, validSettlements, validCities, longestRoad, tradeRatios,
} from '../shared/rules.js';

const rnd = (n) => randomInt(n);
const die = () => 1 + rnd(6);

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const resList = (r) =>
  RES.filter((k) => r[k] > 0).map((k) => `${r[k]} ${RES_NAME[k].toLowerCase()}`).join(', ');

function cleanRes(x) {
  const r = emptyRes();
  if (!x || typeof x !== 'object') return r;
  for (const k of RES) {
    const n = Number(x[k]);
    r[k] = Number.isInteger(n) && n > 0 && n <= 99 ? n : 0;
  }
  return r;
}

function move(from, to, c) {
  for (const k of RES) {
    from[k] -= c[k] || 0;
    to[k] += c[k] || 0;
  }
}

// ---------------------------------------------------------------- tabla
const rep = (x, n) => Array(n).fill(x);

function genBoard(big) {
  const GEO = big ? GEO_BIG : GEO_BASE;
  const land = shuffle(big
    ? [...rep('forest', 6), ...rep('pasture', 6), ...rep('fields', 6), ...rep('hills', 5), ...rep('mountains', 5)]
    : [...rep('forest', 4), ...rep('pasture', 4), ...rep('fields', 4), ...rep('hills', 3), ...rep('mountains', 3)]);
  // Deșertul nu stă niciodată pe margine: e pe un hexagon interior (în extensie, două deșerturi nevecine).
  const deserts = [];
  for (let k = 0; k < (big ? 2 : 1); k++) {
    const free = GEO.inner.filter((h) => !deserts.includes(h) && !deserts.some((d) => GEO.hexes[d].neighbors.includes(h)));
    deserts.push(free[rnd(free.length)]);
  }
  const terr = GEO.hexes.map((h) => (deserts.includes(h.id) ? 'desert' : land.pop()));
  const nums = big
    ? [2, 2, ...[3, 4, 5, 6, 8, 9, 10, 11].flatMap((n) => rep(n, 3)), 12, 12]
    : [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12];
  const red = (n) => n === 6 || n === 8;
  let hexes;
  for (;;) {
    shuffle(nums);
    let i = 0;
    hexes = terr.map((t) => ({ type: t, number: t === 'desert' ? null : nums[i++] }));
    // Regula oficială pentru tabla variabilă: 6 și 8 nu pot fi vecine.
    const bad = GEO.hexes.some(
      (h) => red(hexes[h.id].number) && h.neighbors.some((n) => red(hexes[n].number)),
    );
    if (!bad) break;
  }
  const types = shuffle(big
    ? [...rep('any', 5), 'wood', 'brick', 'sheep', 'sheep', 'wheat', 'ore']
    : [...rep('any', 4), 'wood', 'brick', 'sheep', 'wheat', 'ore']);
  const harbors = GEO.harborEdges.map((e, i) => ({ edge: e, type: types[i] }));
  return { hexes, harbors };
}

// Evenimente afișate pe ecran tuturor (schimburi, cărți jucate).
function event(g, e) {
  g.events.push({ id: ++g.evSeq, ...e });
  if (g.events.length > 30) g.events.splice(0, g.events.length - 30);
}

function log(g, text, to = null) {
  g.log.push(to ? { id: ++g.seq, text, to } : { id: ++g.seq, text });
  if (g.log.length > 400) g.log.splice(0, g.log.length - 400);
}

// ---------------------------------------------------------------- creare
export function createGame(seats) {
  const big = seats.length > 4; // extensia pentru 5–6 jucători
  const board = genBoard(big);
  const deck = [];
  for (let i = 0; i < (big ? 20 : 14); i++) deck.push('knight');
  for (let i = 0; i < 5; i++) deck.push('vp');
  for (let i = 0; i < (big ? 3 : 2); i++) deck.push('roadBuilding', 'yearOfPlenty', 'monopoly');
  const B = big ? 24 : 19;

  const g = {
    phase: 'setup',
    board,
    robber: board.hexes.findIndex((h) => h.type === 'desert'),
    players: seats.map((s) => ({
      name: s.name, color: s.color, res: emptyRes(), dev: [], knights: 0, played: [],
      pieces: { road: 15, settlement: 5, city: 4 },
    })),
    buildings: {},
    roads: {},
    big,
    bank: { wood: B, brick: B, sheep: B, wheat: B, ore: B },
    devDeck: shuffle(deck),
    turnOwner: 0, // în faza specială de construcție, `current` e constructorul, iar acesta e jucătorul a cărui tură s-a încheiat
    specialQueue: [],
    current: 0,
    turnNo: 0,
    sub: 'setupSettlement',
    setupOrder: [],
    setupIdx: 0,
    setupVertex: null,
    dice: null,
    rollSeq: 0,
    rolled: false,
    devPlayed: false,
    discards: {},
    robberReturn: null,
    stealFrom: [],
    stealVictim: null,
    stealCards: null,
    lastSteal: null,
    stealSeq: 0,
    freeRoads: 0,
    roadsReturn: null,
    offer: null,
    proposals: [],
    propSeq: 0,
    longest: null,
    army: null,
    roadLen: seats.map(() => 0),
    lastGain: null,
    winner: null,
    log: [],
    seq: 0,
    events: [],
    evSeq: 0,
  };

  // Fiecare jucător aruncă zarurile; cel mai mare începe (egalitățile se rejoacă).
  let contenders = seats.map((_, i) => i);
  let first;
  for (;;) {
    const rolls = contenders.map((p) => [p, die() + die()]);
    log(g, 'Aruncări pentru ordine: ' + rolls.map(([p, s]) => `@${p} ${s}`).join(', '));
    const max = Math.max(...rolls.map((r) => r[1]));
    const top = rolls.filter((r) => r[1] === max).map((r) => r[0]);
    if (top.length === 1) { first = top[0]; break; }
    log(g, 'Egalitate — se aruncă din nou.');
    contenders = top;
  }
  const n = seats.length;
  const order = [];
  for (let i = 0; i < n; i++) order.push((first + i) % n);
  g.setupOrder = [...order, ...order.slice().reverse()];
  g.current = g.setupOrder[0];
  if (big) log(g, 'Extensia pentru 5–6 jucători: după fiecare tură, al treilea jucător la rând după cel care a terminat tura are faza specială de construcție — poate construi sau cumpăra cărți (fără comerț).');
  log(g, `@${first} începe. Fiecare jucător plasează o așezare și un drum, apoi în ordine inversă încă o pereche.`);
  return g;
}

// ---------------------------------------------------------------- puncte
export function vp(g, p, hidden) {
  let s = 0;
  for (const b of Object.values(g.buildings)) if (b.p === p) s += b.type === 'city' ? 2 : 1;
  if (g.longest === p) s += 2;
  if (g.army === p) s += 2;
  if (hidden) s += g.players[p].dev.filter((d) => d.type === 'vp').length;
  return s;
}

function checkWin(g) {
  // se câștigă doar în tura proprie (nu în faza specială de construcție)
  if (g.phase !== 'play' || g.sub === 'special') return;
  const p = g.current;
  if (vp(g, p, true) >= 10) {
    g.phase = 'over';
    g.winner = p;
    g.offer = null;
    g.proposals = [];
    const vpc = g.players[p].dev.filter((d) => d.type === 'vp').length;
    log(g, `🏆 @${p} a ajuns la ${vp(g, p, true)} puncte și câștigă jocul!` +
      (vpc ? ` (inclusiv ${vpc} ${vpc === 1 ? 'carte' : 'cărți'} punct de victorie)` : ''));
  }
}

function updateLongest(g) {
  const len = g.players.map((_, i) => longestRoad(g, i));
  g.roadLen = len;
  const old = g.longest;
  const max = Math.max(...len);
  let holder = old;
  if (old !== null && len[old] >= 5 && len.every((l, i) => i === old || l <= len[old])) {
    holder = old; // deținătorul păstrează cartea la egalitate
  } else {
    const cands = len.map((l, i) => [l, i]).filter(([l]) => l === max && l >= 5);
    holder = cands.length === 1 ? cands[0][1] : null;
  }
  if (holder !== old) {
    g.longest = holder;
    if (holder !== null) log(g, `🛣️ @${holder} are acum Cel mai lung drum (${len[holder]}).`);
    else log(g, '🛣️ Nimeni nu mai deține Cel mai lung drum.');
  }
}

function updateArmy(g, p) {
  const k = g.players[p].knights;
  if (k < 3 || g.army === p) return;
  if (g.army === null || k > g.players[g.army].knights) {
    g.army = p;
    log(g, `⚔️ @${p} are acum Cea mai mare armată (${k} cavaleri).`);
  }
}

// ---------------------------------------------------------------- producție
function produce(g, s) {
  const gain = g.players.map(() => emptyRes());
  const GEO = geoFor(g.board);
  g.board.hexes.forEach((h, i) => {
    if (h.number !== s || i === g.robber) return;
    const r = TERRAIN_RES[h.type];
    for (const v of GEO.hexes[i].vertices) {
      const b = g.buildings[v];
      if (b) gain[b.p][r] += b.type === 'city' ? 2 : 1;
    }
  });
  for (const r of RES) {
    const demand = gain.reduce((a, x) => a + x[r], 0);
    if (!demand || demand <= g.bank[r]) continue;
    const takers = gain.filter((x) => x[r] > 0);
    if (takers.length === 1) {
      takers[0][r] = g.bank[r]; // un singur jucător: primește cât a rămas
    } else {
      gain.forEach((x) => { x[r] = 0; });
      log(g, `Banca nu are destul ${RES_NAME[r].toLowerCase()} pentru toți — nimeni nu primește.`);
    }
  }
  let any = false;
  gain.forEach((x, p) => {
    if (total(x)) {
      any = true;
      move(g.bank, g.players[p].res, x);
      log(g, `@${p} primește ${resList(x)}.`);
    }
  });
  if (!any) log(g, 'Nimeni nu produce nimic.');
  g.lastGain = gain;
}

// Furtul are doi pași: victima își „întinde” cărțile amestecate, cu fața în jos pentru hoț
// (hoțul vede doar câte sunt) și cu fața în sus pentru victimă; hoțul alege una dintre ele.
function startSteal(g, victim) {
  const V = g.players[victim];
  const cards = [];
  for (const k of RES) for (let i = 0; i < V.res[k]; i++) cards.push(k);
  g.stealFrom = [];
  if (!cards.length) { g.sub = g.robberReturn; return; }
  g.stealVictim = victim;
  g.stealCards = shuffle(cards);
  g.stealHover = null;
  g.sub = 'stealCard';
}

function pickSteal(g, idx) {
  const p = g.current, victim = g.stealVictim;
  const cards = g.stealCards;
  const r = cards[idx];
  g.players[victim].res[r]--;
  g.players[p].res[r]++;
  log(g, `@${p} a furat o carte de la @${victim}.`);
  log(g, `(Carte furată: ${RES_NAME[r]})`, [p, victim]);
  // pentru animația de dezvăluire: tipul cărții îl văd doar hoțul și victima
  g.lastSteal = { id: ++g.stealSeq, thief: p, victim, idx, n: cards.length, res: r, cards };
  g.stealVictim = null;
  g.stealCards = null;
  g.sub = g.robberReturn;
}

function nextSetup(g) {
  g.setupIdx++;
  g.setupVertex = null;
  if (g.setupIdx >= g.setupOrder.length) {
    g.phase = 'play';
    g.current = g.setupOrder[0];
    g.turnOwner = g.current;
    g.turnNo = 1;
    g.sub = 'preroll';
    log(g, `Plasarea inițială s-a încheiat. @${g.current} aruncă primul zarurile.`);
  } else {
    g.current = g.setupOrder[g.setupIdx];
    g.sub = 'setupSettlement';
  }
}

function tradeTerms(give, get) {
  if (!total(give) || !total(get)) return 'Un schimb trebuie să conțină cărți de ambele părți.';
  if (RES.some((k) => give[k] > 0 && get[k] > 0)) return 'Nu poți schimba aceeași resursă pe ea însăși.';
  return null;
}

// ---------------------------------------------------------------- acțiuni
export function act(g, p, a) {
  const err = act0(g, p, a);
  if (!err) {
    // în faza specială, când constructorul nu mai poate face nimic, trece automat mai departe
    if (g.sub === 'special' && !canAfford(g, g.current)) advanceSpecial(g);
    autoDecline(g);
    checkWin(g);
  }
  return err;
}

// Cine nu are cărțile cerute în oferta jucătorului activ o refuză automat.
// (Poate trimite în continuare o contraofertă cu ce are.)
function autoDecline(g) {
  const o = g.offer;
  if (!o || g.phase !== 'play' || g.sub !== 'main') return;
  g.players.forEach((X, i) => {
    if (i === g.current || o.declined.includes(i)) return;
    if (g.proposals.some((x) => x.from === i)) return;
    if (!hasRes(X.res, o.get)) {
      o.declined.push(i);
      if (!o.auto.includes(i)) o.auto.push(i);
    }
  });
}

function act0(g, p, a) {
  if (!a || typeof a.type !== 'string') return 'Acțiune invalidă.';
  if (g.phase === 'over') return 'Jocul s-a terminat.';
  const P = g.players[p];
  const GEO = geoFor(g.board);
  const build = g.sub === 'main' || g.sub === 'special'; // se poate construi

  // --- acțiuni care nu depind de rând
  if (a.type === 'discard') {
    if (g.sub !== 'discard' || !g.discards[p]) return 'Nu trebuie să arunci cărți acum.';
    const sel = cleanRes(a.res);
    if (total(sel) !== g.discards[p]) return `Trebuie să arunci exact ${g.discards[p]} cărți.`;
    if (!hasRes(P.res, sel)) return 'Nu ai aceste cărți.';
    move(P.res, g.bank, sel);
    log(g, `@${p} a aruncat ${g.discards[p]} cărți.`);
    delete g.discards[p];
    if (!Object.keys(g.discards).length) g.sub = 'robber';
    return null;
  }
  if (a.type === 'respond' || a.type === 'propose' || a.type === 'withdraw') {
    if (g.phase !== 'play' || g.sub !== 'main') return 'Nu se poate face comerț acum.';
    if (p === g.current) return 'Ești jucătorul activ.';
    if (a.type === 'withdraw') {
      g.proposals = g.proposals.filter((x) => x.from !== p);
      return null;
    }
    let give, get;
    if (a.type === 'respond') {
      if (!g.offer) return 'Nu există nicio ofertă.';
      if (!a.accept) {
        if (!g.offer.declined.includes(p)) g.offer.declined.push(p);
        g.proposals = g.proposals.filter((x) => x.from !== p);
        return null;
      }
      give = { ...g.offer.get };
      get = { ...g.offer.give };
    } else {
      give = cleanRes(a.give);
      get = cleanRes(a.get);
    }
    const e = tradeTerms(give, get);
    if (e) return e;
    if (!hasRes(P.res, give)) return 'Nu ai cărțile pe care le oferi.';
    g.proposals = g.proposals.filter((x) => x.from !== p);
    g.proposals.push({ id: ++g.propSeq, from: p, give, get, counter: a.type === 'propose' });
    if (g.offer) {
      g.offer.declined = g.offer.declined.filter((x) => x !== p);
      g.offer.auto = g.offer.auto.filter((x) => x !== p);
    }
    return null;
  }

  if (p !== g.current) return 'Nu este rândul tău.';

  switch (a.type) {
    // ------------------------------------------------ construcții
    case 'settlement': {
      const v = Number(a.v);
      if (!GEO.vertices[v]) return 'Loc invalid.';
      if (g.phase === 'setup') {
        if (g.sub !== 'setupSettlement') return 'Acum trebuie să plasezi un drum.';
        if (!canSettleSetup(g, v)) return 'Loc invalid (regula distanței).';
        g.buildings[v] = { p, type: 'settlement' };
        P.pieces.settlement--;
        if (g.setupIdx >= g.players.length) {
          const gain = emptyRes();
          for (const h of GEO.vertices[v].hexes) {
            const r = TERRAIN_RES[g.board.hexes[h].type];
            if (r && g.bank[r] > 0) gain[r]++;
          }
          move(g.bank, P.res, gain);
          log(g, `@${p} a plasat a doua așezare` + (total(gain) ? ` și primește ${resList(gain)}.` : '.'));
        } else {
          log(g, `@${p} a plasat o așezare.`);
        }
        g.setupVertex = v;
        g.sub = 'setupRoad';
        updateLongest(g);
        return null;
      }
      if (!build) return 'Nu poți construi acum.';
      if (P.pieces.settlement <= 0) return 'Nu mai ai așezări disponibile.';
      if (!hasRes(P.res, COST.settlement)) return 'Nu ai destule resurse.';
      if (!canSettle(g, p, v)) return 'Loc invalid pentru așezare.';
      move(P.res, g.bank, COST.settlement);
      g.buildings[v] = { p, type: 'settlement' };
      P.pieces.settlement--;
      log(g, `@${p} a construit o așezare.`);
      updateLongest(g);
      return null;
    }
    case 'road': {
      const e = Number(a.e);
      if (!GEO.edges[e]) return 'Loc invalid.';
      if (g.phase === 'setup') {
        if (g.sub !== 'setupRoad') return 'Mai întâi plasează o așezare.';
        if (!canRoad(g, p, e, g.setupVertex)) return 'Drumul trebuie să pornească din așezarea tocmai plasată.';
        g.roads[e] = p;
        P.pieces.road--;
        updateLongest(g);
        nextSetup(g);
        return null;
      }
      if (P.pieces.road <= 0) return 'Nu mai ai drumuri disponibile.';
      if (g.sub === 'roadBuilding') {
        if (!canRoad(g, p, e)) return 'Loc invalid pentru drum.';
        g.roads[e] = p;
        P.pieces.road--;
        g.freeRoads--;
        log(g, `@${p} a construit un drum gratuit.`);
        if (g.freeRoads <= 0 || P.pieces.road <= 0 || !validRoads(g, p).length) {
          g.freeRoads = 0;
          g.sub = g.roadsReturn;
        }
        updateLongest(g);
        return null;
      }
      if (!build) return 'Nu poți construi acum.';
      if (!hasRes(P.res, COST.road)) return 'Nu ai destule resurse.';
      if (!canRoad(g, p, e)) return 'Loc invalid pentru drum.';
      move(P.res, g.bank, COST.road);
      g.roads[e] = p;
      P.pieces.road--;
      log(g, `@${p} a construit un drum.`);
      updateLongest(g);
      return null;
    }
    case 'city': {
      const v = Number(a.v);
      if (g.phase !== 'play' || !build) return 'Nu poți construi acum.';
      if (P.pieces.city <= 0) return 'Nu mai ai orașe disponibile.';
      if (!hasRes(P.res, COST.city)) return 'Nu ai destule resurse.';
      if (!canCity(g, p, v)) return 'Un oraș se construiește doar peste propria așezare.';
      move(P.res, g.bank, COST.city);
      g.buildings[v] = { p, type: 'city' };
      P.pieces.city--;
      P.pieces.settlement++;
      log(g, `@${p} a transformat o așezare în oraș.`);
      return null;
    }
    case 'endRoadBuilding': {
      if (g.sub !== 'roadBuilding') return 'Nu construiești drumuri gratuite.';
      g.freeRoads = 0;
      g.sub = g.roadsReturn;
      return null;
    }
  }

  if (g.phase !== 'play') return 'Încă plasarea inițială.';

  switch (a.type) {
    case 'roll': {
      if (g.sub !== 'preroll') return 'Ai aruncat deja zarurile.';
      const d = [die(), die()];
      const s = d[0] + d[1];
      g.dice = d;
      g.rollSeq++;
      g.rolled = true;
      g.lastGain = null;
      log(g, `🎲 @${p} a dat ${d[0]} + ${d[1]} = ${s}.`);
      if (s === 7) {
        g.discards = {};
        g.players.forEach((X, i) => {
          const t = total(X.res);
          if (t > 7) g.discards[i] = Math.floor(t / 2);
        });
        g.robberReturn = 'main';
        if (Object.keys(g.discards).length) {
          g.sub = 'discard';
          log(g, 'Ai dat 7! Jucătorii cu mai mult de 7 cărți aruncă jumătate: ' +
            Object.entries(g.discards).map(([i, n]) => `@${i} (${n})`).join(', ') + '.');
        } else {
          g.sub = 'robber';
        }
      } else {
        produce(g, s);
        g.sub = 'main';
      }
      return null;
    }
    case 'robber': {
      if (g.sub !== 'robber') return 'Nu muți hoțul acum.';
      const h = Number(a.h);
      if (!GEO.hexes[h]) return 'Hexagon invalid.';
      if (h === g.robber) return 'Hoțul trebuie mutat pe alt teren.';
      g.robber = h;
      log(g, `@${p} a mutat hoțul.`);
      const cands = [...new Set(GEO.hexes[h].vertices.map((v) => g.buildings[v]).filter(Boolean).map((b) => b.p))]
        .filter((x) => x !== p && total(g.players[x].res) > 0);
      if (!cands.length) g.sub = g.robberReturn;
      else if (cands.length === 1) startSteal(g, cands[0]);
      else { g.stealFrom = cands; g.sub = 'steal'; }
      return null;
    }
    case 'steal': {
      if (g.sub !== 'steal') return 'Nu furi acum.';
      const v = Number(a.victim);
      if (!g.stealFrom.includes(v)) return 'Nu poți fura de la acest jucător.';
      startSteal(g, v);
      return null;
    }
    case 'stealHover': {
      // victima vede în timp real peste ce carte ține hoțul mouse-ul
      if (g.sub !== 'stealCard') return null;
      const i = Number(a.i);
      g.stealHover = Number.isInteger(i) && i >= 0 && i < g.stealCards.length ? i : null;
      return null;
    }
    case 'stealPick': {
      if (g.sub !== 'stealCard') return 'Nu furi acum.';
      const i = Number(a.i);
      if (!Number.isInteger(i) || i < 0 || i >= g.stealCards.length) return 'Carte invalidă.';
      pickSteal(g, i);
      return null;
    }
    case 'buyDev': {
      if (!build) return 'Nu poți cumpăra acum.';
      if (!g.devDeck.length) return 'Nu mai sunt cărți de dezvoltare.';
      if (!hasRes(P.res, COST.dev)) return 'Nu ai destule resurse.';
      move(P.res, g.bank, COST.dev);
      const card = g.devDeck.pop();
      P.dev.push({ type: card, turn: g.turnNo });
      log(g, `@${p} a cumpărat o carte de dezvoltare.`);
      log(g, `(Ai primit: ${DEV_NAME[card]})`, [p]);
      return null;
    }
    case 'playDev': {
      if (g.sub !== 'preroll' && g.sub !== 'main') return 'Nu poți juca o carte acum.';
      if (g.devPlayed) return 'Poți juca o singură carte de dezvoltare pe tură.';
      const card = a.card;
      if (!['knight', 'roadBuilding', 'yearOfPlenty', 'monopoly'].includes(card)) return 'Carte invalidă.';
      const idx = P.dev.findIndex((d) => d.type === card && d.turn < g.turnNo);
      if (idx < 0) {
        return P.dev.some((d) => d.type === card)
          ? 'Nu poți juca o carte cumpărată în această tură.'
          : 'Nu ai această carte.';
      }
      if (card === 'yearOfPlenty') {
        const [r1, r2] = [a.r1, a.r2];
        if (!RES.includes(r1) || !RES.includes(r2)) return 'Alege două resurse.';
        if (r1 === r2 ? g.bank[r1] < 2 : g.bank[r1] < 1 || g.bank[r2] < 1) return 'Banca nu are aceste resurse.';
      }
      if (card === 'monopoly' && !RES.includes(a.r)) return 'Alege o resursă.';
      P.dev.splice(idx, 1);
      P.played.push(card);
      g.devPlayed = true;
      log(g, `@${p} a jucat ${DEV_NAME[card]}.`);
      const ev = { kind: 'dev', p, card };
      if (card === 'knight') {
        P.knights++;
        updateArmy(g, p);
        g.robberReturn = g.sub;
        g.sub = 'robber';
      } else if (card === 'roadBuilding') {
        g.freeRoads = Math.min(2, P.pieces.road);
        g.roadsReturn = g.sub;
        if (g.freeRoads > 0 && validRoads(g, p).length) g.sub = 'roadBuilding';
        else g.freeRoads = 0;
        ev.n = g.freeRoads;
      } else if (card === 'yearOfPlenty') {
        const gain = emptyRes();
        gain[a.r1]++;
        gain[a.r2]++;
        move(g.bank, P.res, gain);
        log(g, `@${p} ia din bancă ${resList(gain)}.`);
        ev.gain = gain;
      } else if (card === 'monopoly') {
        let n = 0;
        ev.from = {};
        g.players.forEach((X, i) => {
          if (i === p) return;
          ev.from[i] = X.res[a.r];
          n += X.res[a.r];
          P.res[a.r] += X.res[a.r];
          X.res[a.r] = 0;
        });
        log(g, `@${p} adună toate cărțile de ${RES_NAME[a.r].toLowerCase()}: ${n} în total.`);
        ev.r = a.r;
        ev.n = n;
      }
      event(g, ev);
      return null;
    }
    case 'bankTrade': {
      if (g.sub !== 'main') return 'Nu poți face comerț acum.';
      const { give, get } = a;
      if (!RES.includes(give) || !RES.includes(get) || give === get) return 'Schimb invalid.';
      const ratio = tradeRatios(g, p)[give];
      if (P.res[give] < ratio) return `Ai nevoie de ${ratio} × ${RES_NAME[give]}.`;
      if (g.bank[get] < 1) return 'Banca nu mai are această resursă.';
      P.res[give] -= ratio;
      g.bank[give] += ratio;
      P.res[get]++;
      g.bank[get]--;
      const via = ratio === 4 ? 'bank' : ratio === 3 ? 'any' : 'res';
      const where = via === 'bank' ? 'cu banca' : via === 'any' ? 'prin portul 3:1' : `prin portul de ${RES_NAME[give].toLowerCase()} 2:1`;
      log(g, `⚓ @${p} a schimbat ${where}: ${ratio} ${RES_NAME[give].toLowerCase()} → 1 ${RES_NAME[get].toLowerCase()}.`);
      event(g, { kind: 'bank', p, give, n: ratio, get, via });
      return null;
    }
    case 'offer': {
      if (g.sub !== 'main') return 'Nu poți face comerț acum.';
      const give = cleanRes(a.give), get = cleanRes(a.get);
      const e = tradeTerms(give, get);
      if (e) return e;
      if (!hasRes(P.res, give)) return 'Nu ai cărțile pe care le oferi.';
      g.offer = { give, get, declined: [], auto: [] };
      g.proposals = [];
      log(g, `@${p} oferă ${resList(give)} pentru ${resList(get)}.`);
      return null;
    }
    case 'cancelOffer': {
      g.offer = null;
      g.proposals = [];
      return null;
    }
    case 'acceptProposal': {
      if (g.sub !== 'main') return 'Nu poți face comerț acum.';
      const pr = g.proposals.find((x) => x.id === a.id);
      if (!pr) return 'Oferta nu mai există.';
      const O = g.players[pr.from];
      if (!hasRes(O.res, pr.give)) return 'Celălalt jucător nu mai are cărțile.';
      if (!hasRes(P.res, pr.get)) return 'Nu ai cărțile cerute.';
      move(O.res, P.res, pr.give);
      move(P.res, O.res, pr.get);
      log(g, `🤝 @${p} și @${pr.from} au făcut schimb: @${p} dă ${resList(pr.get)}, primește ${resList(pr.give)}.`);
      event(g, { kind: 'trade', a: p, b: pr.from, aGives: pr.get, bGives: pr.give });
      g.offer = null;
      g.proposals = [];
      return null;
    }
    case 'rejectProposal': {
      g.proposals = g.proposals.filter((x) => x.id !== a.id);
      return null;
    }
    case 'endTurn': {
      if (g.sub !== 'main') return 'Nu poți încheia tura acum.';
      g.offer = null;
      g.proposals = [];
      if (g.big) {
        // extensia 5–6: al treilea jucător la rând după cel care a terminat tura poate construi
        // înainte de tura următoare (regula casei)
        g.turnOwner = p;
        g.specialQueue = [(p + 3) % g.players.length];
        advanceSpecial(g);
      } else {
        nextTurn(g);
      }
      return null;
    }
    case 'endSpecial': {
      if (g.sub !== 'special') return 'Nu este faza specială de construcție.';
      advanceSpecial(g);
      return null;
    }
  }
  return 'Acțiune necunoscută.';
}

function nextTurn(g) {
  g.current = (g.turnOwner + 1) % g.players.length;
  g.turnOwner = g.current;
  g.specialQueue = [];
  g.turnNo++;
  g.sub = 'preroll';
  g.rolled = false;
  g.devPlayed = false;
  g.lastGain = null;
  log(g, `— Rândul lui @${g.current} —`);
}

// Poate jucătorul să construiască sau să cumpere ceva acum?
function canAfford(g, p) {
  const P = g.players[p];
  return (P.pieces.road > 0 && hasRes(P.res, COST.road) && validRoads(g, p).length > 0) ||
    (P.pieces.settlement > 0 && hasRes(P.res, COST.settlement) && validSettlements(g, p).length > 0) ||
    (P.pieces.city > 0 && hasRes(P.res, COST.city) && validCities(g, p).length > 0) ||
    (g.devDeck.length > 0 && hasRes(P.res, COST.dev));
}

// Trece la următorul jucător din faza specială; cine nu-și permite nimic este sărit automat.
function advanceSpecial(g) {
  while (g.specialQueue.length) {
    const p = g.specialQueue.shift();
    if (canAfford(g, p)) {
      g.current = p;
      g.sub = 'special';
      return;
    }
  }
  nextTurn(g);
}

// ---------------------------------------------------------------- vedere per jucător
export function viewFor(g, me) {
  const over = g.phase === 'over';
  return {
    phase: g.phase,
    board: g.board,
    robber: g.robber,
    buildings: g.buildings,
    roads: g.roads,
    bank: g.bank,
    devLeft: g.devDeck.length,
    current: g.current,
    big: g.big,
    turnOwner: g.turnOwner,
    turnNo: g.turnNo,
    sub: g.sub,
    setupVertex: g.setupVertex,
    setupRound: g.phase === 'setup' ? (g.setupIdx < g.players.length ? 1 : 2) : null,
    dice: g.dice,
    rollSeq: g.rollSeq,
    rolled: g.rolled,
    devPlayed: g.devPlayed,
    discards: g.discards,
    stealFrom: g.stealFrom,
    stealVictim: g.stealVictim,
    stealCount: g.stealCards ? g.stealCards.length : 0,
    stealHover: g.stealCards ? g.stealHover : null,
    // cărțile întinse: cu fața în sus doar pentru victimă
    stealCards: g.stealCards && me === g.stealVictim ? g.stealCards : null,
    lastSteal: g.lastSteal && (() => {
      const { cards, res, ...pub } = g.lastSteal;
      const inv = me === g.lastSteal.thief || me === g.lastSteal.victim;
      return inv ? { ...pub, res, cards: me === g.lastSteal.victim ? cards : null } : pub;
    })(),
    freeRoads: g.freeRoads,
    offer: g.offer,
    proposals: g.proposals,
    longest: g.longest,
    army: g.army,
    winner: g.winner,
    lastGain: g.lastGain,
    events: g.events,
    players: g.players.map((P, i) => {
      const mine = i === me || over;
      return {
        name: P.name,
        color: P.color,
        knights: P.knights,
        played: P.played,
        pieces: P.pieces,
        resCount: total(P.res),
        devCount: P.dev.length,
        res: mine ? P.res : null,
        dev: mine ? P.dev : null,
        vp: vp(g, i, mine),
        roadLen: g.roadLen[i],
        ratios: i === me ? tradeRatios(g, i) : null,
      };
    }),
    log: g.log.filter((l) => !l.to || l.to.includes(me)).slice(-120),
  };
}
