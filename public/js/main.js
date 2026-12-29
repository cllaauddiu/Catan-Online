// Logica interfeței: conexiune, lobby, HUD, modale, interacțiunea cu tabla.
import { BoardScene, PLAYER_COLORS, COLOR_NAMES } from './scene.js';
import { iconSVG } from './icons.js';
import { sfx, toggleSound, onSoundChange } from './sound.js';
import { GEO, geoFor } from '/shared/board.js';
import {
  RES, RES_NAME, COST, DEV_NAME, emptyRes, total, hasRes,
  validSettlementSetup, validSettlements, validRoads, validCities,
} from '/shared/rules.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ------------------------------------------------------------------ scena
const scene = new BoardScene($('#scene'));
scene.onPick = onPick;
scene.setBoard(demoBoard());
scene.setAutoRotate(true);
requestAnimationFrame(() => requestAnimationFrame(() => { $('#loading').hidden = true; }));

function demoBoard() {
  const sh = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const terr = sh(['forest', 'forest', 'forest', 'forest', 'pasture', 'pasture', 'pasture', 'pasture', 'fields', 'fields', 'fields', 'fields', 'hills', 'hills', 'hills', 'mountains', 'mountains', 'mountains', 'desert']);
  const inner = GEO.hexes.filter((h) => Math.max(Math.abs(h.q), Math.abs(h.r), Math.abs(h.q + h.r)) <= 1).map((h) => h.id);
  const d = terr.indexOf('desert'), t = inner[Math.floor(Math.random() * inner.length)];
  [terr[d], terr[t]] = [terr[t], terr[d]];
  const nums = sh([2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12]);
  let i = 0;
  const types = sh(['any', 'any', 'any', 'any', 'wood', 'brick', 'sheep', 'wheat', 'ore']);
  return {
    hexes: terr.map((t) => ({ type: t, number: t === 'desert' ? null : nums[i++] })),
    harbors: GEO.harborEdges.map((e, k) => ({ edge: e, type: types[k] })),
  };
}

// ------------------------------------------------------------------ rețea
let ws = null;
let S = null; // ultima stare primită
let rejoining = false;
// sesiunea per tab (sessionStorage) — astfel poți deschide mai mulți jucători în tab-uri diferite;
// ultima sesiune rămâne și în localStorage pentru butonul „Reintră”.
let sess = JSON.parse(sessionStorage.getItem('hx_sess') || 'null');
const saveSess = (s) => {
  sess = s;
  if (s) {
    sessionStorage.setItem('hx_sess', JSON.stringify(s));
    localStorage.setItem('hx_last', JSON.stringify(s));
  } else {
    sessionStorage.removeItem('hx_sess');
  }
};
const urlCode = (new URLSearchParams(location.search).get('r') || '').toUpperCase();
if (urlCode) $('#in-code').value = urlCode;
$('#in-name').value = localStorage.getItem('hx_name') || '';

function connect() {
  ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);
  ws.onopen = () => {
    const code = (new URLSearchParams(location.search).get('r') || '').toUpperCase();
    if (sess && (!code || code === sess.code)) send({ t: 'join', code: sess.code, token: sess.token });
    else showLobby();
  };
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.t === 'joined') {
      saveSess({ code: m.code, token: m.token, name: $('#in-name').value.trim() || (sess && sess.name) || '' });
      history.replaceState(null, '', '?r=' + m.code);
    } else if (m.t === 'state') {
      S = m;
      if (sess && S.lobby[S.you] && sess.name !== S.lobby[S.you].name) saveSess({ ...sess, name: S.lobby[S.you].name });
      render();
    } else if (m.t === 'left' || m.t === 'kicked') {
      saveSess(null);
      localStorage.removeItem('hx_last');
      S = null;
      history.replaceState(null, '', location.pathname);
      showLobby();
      if (m.t === 'kicked') toast('Gazda te-a scos din cameră.', 'err');
    } else if (m.t === 'error') {
      if (!S && (sess || rejoining)) {
        if (rejoining) localStorage.removeItem('hx_last');
        saveSess(null);
        showLobby();
      }
      rejoining = false;
      toast(m.msg, 'err');
    }
  };
  ws.onclose = () => {
    toast('Conexiune pierdută — se reconectează…', 'err');
    setTimeout(connect, 1500);
  };
}
function send(m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); }
const act = (a) => send({ t: 'action', a });
window.hx = { get state() { return S; }, act, scene, ann: (e) => { annQueue.push(e); pumpAnn(); } };
connect();

// ------------------------------------------------------------------ lobby
let createSize = Number(localStorage.getItem('hx_size')) === 6 ? 6 : 4;
const syncSizePick = () => document.querySelectorAll('#size-pick button').forEach((b) => b.classList.toggle('on', Number(b.dataset.size) === createSize));
syncSizePick();
document.querySelectorAll('#size-pick button').forEach((b) => {
  b.onclick = () => { createSize = Number(b.dataset.size); localStorage.setItem('hx_size', createSize); syncSizePick(); };
});
document.querySelectorAll('#room-size button').forEach((b) => {
  b.onclick = () => send({ t: 'size', size: Number(b.dataset.size) });
});
$('#btn-create').onclick = () => {
  const name = $('#in-name').value.trim();
  if (!name) return toast('Scrie-ți numele.', 'err');
  localStorage.setItem('hx_name', name);
  send({ t: 'create', name, size: createSize });
};
$('#btn-join').onclick = () => {
  const name = $('#in-name').value.trim();
  const code = $('#in-code').value.trim().toUpperCase();
  if (!name) return toast('Scrie-ți numele.', 'err');
  if (code.length !== 5) return toast('Codul camerei are 5 litere.', 'err');
  localStorage.setItem('hx_name', name);
  const token = sess && sess.code === code ? sess.token : null;
  send({ t: 'join', code, name, token });
};
$('#in-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#btn-join').click(); });
$('#btn-copy').onclick = () => {
  const inp = $('#invite-link');
  inp.select();
  navigator.clipboard?.writeText(inp.value).then(() => toast('Link copiat!'), () => document.execCommand('copy'));
};
$('#btn-leave').onclick = () => send({ t: 'leave' });
document.querySelectorAll('#room-sea button').forEach((b) => {
  b.onclick = () => send({ t: 'sea', sea: b.dataset.sea });
});
$('#btn-start').onclick = () => send({ t: 'start' });

function showLobby() {
  $('#lobby').hidden = false;
  $('#hud').hidden = true;
  const inRoom = !!S;
  $('#lobby-start').hidden = inRoom;
  $('#lobby-room').hidden = !inRoom;
  scene.setAutoRotate(true);
  scene.setHints(null);
  if (!inRoom) {
    const last = JSON.parse(localStorage.getItem('hx_last') || 'null');
    const rj = $('#btn-rejoin');
    rj.hidden = !last;
    if (last) {
      rj.textContent = `Reintră${last.name ? ' ca ' + last.name : ''} în camera ${last.code}`;
      rj.onclick = () => { rejoining = true; send({ t: 'join', code: last.code, token: last.token }); };
    }
    return;
  }
  $('#room-code').textContent = S.code;
  $('#invite-link').value = `${location.origin}/?r=${S.code}`;
  const iAmHost = S.you === S.host;
  $('#lobby-players').innerHTML = S.lobby.map((p, i) => `
    <li><span class="chip" style="background:${PLAYER_COLORS[p.color]}"></span>
    <span style="flex:1">${esc(p.name)}${i === S.you ? ' <small>(tu)</small>' : ''}</span>
    ${i === S.host ? '<span class="badge">gazdă</span>' : ''}
    ${p.online ? '' : '<span class="off">deconectat</span>'}
    ${iAmHost && i !== S.you ? `<button class="kick" data-act="kick" data-p="${i}" title="Scoate jucătorul din cameră">Scoate</button>` : ''}</li>`).join('');
  const mine = S.lobby[S.you].color;
  $('#lobby-colors').innerHTML = Object.keys(PLAYER_COLORS).map((c) => {
    const taken = S.lobby.some((p, i) => i !== S.you && p.color === c);
    return `<button title="${COLOR_NAMES[c]}" class="${taken ? 'taken' : ''} ${c === mine ? 'mine' : ''}"
      style="background:${PLAYER_COLORS[c]}" data-color="${c}" ${taken ? 'disabled' : ''}></button>`;
  }).join('');
  $('#lobby-colors').querySelectorAll('button').forEach((b) => { b.onclick = () => send({ t: 'color', color: b.dataset.color }); });
  const n = S.lobby.length;
  const host = S.you === S.host;
  const max = S.max || 4, min = max === 6 ? 5 : 3;
  document.querySelectorAll('#room-size button').forEach((b) => {
    const sz = Number(b.dataset.size);
    b.classList.toggle('on', sz === max);
    // doar gazda schimbă; nu poți trece la 4 dacă sunteți deja mai mulți
    b.disabled = !host || (sz === 4 && n > 4);
    b.title = host ? '' : 'Doar gazda poate schimba tipul camerei';
  });
  $('#room-hint').textContent = `Trimite linkul prietenilor. Jocul pornește când sunteți ${min} sau ${max}.`;
  const sea = S.sea || 'classic';
  scene.setTheme(sea);
  document.querySelectorAll('#room-sea button').forEach((b) => {
    b.classList.toggle('on', b.dataset.sea === sea);
    b.disabled = !host;
    b.title = host ? '' : 'Doar gazda alege apa';
  });
  $('#btn-start').hidden = !host;
  $('#btn-start').disabled = n < min;
  $('#lobby-wait').textContent = n < min
    ? `Așteptăm jucători… (${n}/${min} minim)`
    : host ? `${n} jucători pregătiți.` : 'Așteptăm ca gazda să pornească jocul…';
}

// ------------------------------------------------------------------ stare UI locală
let mode = null; // 'road' | 'settlement' | 'city'
let modal = null; // {type, ...}
let lastRollSeq = null;
let lastCurrent = null;
let lastPhase = null;
let lastChatAt = null; // momentul ultimului mesaj deja văzut
let chatOpen = false;
let chatTimer = null;
let discardSel = emptyRes(), discardKey = null;
let tradeSel = { give: emptyRes(), get: emptyRes() };
let bankSel = { give: null, get: null };
let yopSel = emptyRes();

const G = () => S && S.game;
const me = () => S.you;
const P = () => G().players[me()];
const myTurn = () => G().current === me();
// se poate construi: în tura proprie (după zaruri) sau în faza specială de construcție (extensia 5–6)
const buildPhase = () => G().sub === 'main' || G().sub === 'special';
const nm = (i) => {
  const p = G() ? G().players[i] : S.lobby[i];
  return `<b class="who" style="color:${PLAYER_COLORS[p.color]}">${esc(p.name)}</b>`;
};
const HOLD = 'data-hold="1" title="Ține apăsat pentru a confirma"';
const resMini = (r) => RES.filter((k) => r[k] > 0).map((k) => `<span class="mini">${iconSVG(k, 18)}${r[k]}</span>`).join(' ') || '—';
const costHTML = (c) => `<span class="cost">${RES.flatMap((k) => Array(c[k] || 0).fill(iconSVG(k, 14))).join('')}</span>`;

// ------------------------------------------------------------------ randare
function render() {
  if (!S.game) {
    lastEventId = null;
    lastRollSeq = null;
    lastPhase = null;
    lastChatAt = null;
    if (chatOpen) $('#chat-in').blur();
    modal = null;
    $('#modal-bg').hidden = true;
    showLobby();
    return;
  }
  const g = G();
  $('#lobby').hidden = true;
  $('#hud').hidden = false;
  scene.setAutoRotate(false);
  scene.setTheme(S.sea || 'classic');
  scene.setBoard(g.board);
  scene.setPieces(g);

  // notificări
  const rolled = lastRollSeq !== null && g.rollSeq !== lastRollSeq && g.dice;
  playStateSounds(g, !!rolled);
  if (rolled) {
    animateDice(g.dice, true);
    const s = g.dice[0] + g.dice[1];
    if (s !== 7) scene.flashNumber(s);
    else toast('7! Hoțul intră în acțiune.', 'gold');
  } else if (lastRollSeq === null) {
    animateDice(g.dice || [5, 2], false);
  }
  lastRollSeq = g.rollSeq;
  processEvents(g.events || []);
  if (g.current !== lastCurrent || g.phase !== lastPhase) {
    if (myTurn() && g.phase === 'play' && lastCurrent !== null) {
      toast(g.sub === 'special' ? 'Faza specială de construcție — poți construi!' : 'E rândul tău!', 'gold');
      sfx('turn');
    }
    if (g.phase === 'over' && lastPhase !== 'over' && lastPhase !== null) sfx('win');
    mode = null;
  }
  lastCurrent = g.current;
  lastPhase = g.phase;
  document.title = (myTurn() && g.phase !== 'over' ? '● ' : '') + 'Hexterra';

  // modul de construcție rămâne valabil doar dacă se poate
  if (mode && !(g.phase === 'play' && myTurn() && buildPhase() && canBuild(mode))) mode = null;

  renderPlayers();
  renderBanner();
  renderHand();
  renderActions();
  renderSide();
  renderFloat();
  if (g.sub !== 'stealCard') stealHoverSent = null;
  checkStealReveal(g);
  renderModal();
  const h = hints();
  scene.setHints(h, PLAYER_COLORS[P().color]);
}

function canBuild(kind) {
  const g = G(), p = P();
  if (kind === 'road') return p.pieces.road > 0 && hasRes(p.res, COST.road) && validRoads(g, me()).length > 0;
  if (kind === 'settlement') return p.pieces.settlement > 0 && hasRes(p.res, COST.settlement) && validSettlements(g, me()).length > 0;
  if (kind === 'city') return p.pieces.city > 0 && hasRes(p.res, COST.city) && validCities(g, me()).length > 0;
  if (kind === 'dev') return g.devLeft > 0 && hasRes(p.res, COST.dev);
  return false;
}

function hints() {
  const g = G();
  if (g.phase === 'over' || !myTurn()) return null;
  if (g.phase === 'setup') {
    if (g.sub === 'setupSettlement') return { vertices: validSettlementSetup(g) };
    if (g.sub === 'setupRoad') return { edges: validRoads(g, me(), g.setupVertex) };
    return null;
  }
  if (g.sub === 'robber') return { hexes: geoFor(g.board).hexes.map((h) => h.id).filter((i) => i !== g.robber) };
  if (g.sub === 'roadBuilding') return { edges: validRoads(g, me()) };
  if (buildPhase() && mode === 'road') return { edges: validRoads(g, me()) };
  if (buildPhase() && mode === 'settlement') return { vertices: validSettlements(g, me()) };
  if (buildPhase() && mode === 'city') return { vertices: validCities(g, me()), city: true };
  return null;
}

function onPick(kind, id) {
  const g = G();
  if (!g) return;
  if (kind === 'v') {
    if (g.phase === 'setup' || mode === 'settlement') act({ type: 'settlement', v: id });
    else if (mode === 'city') act({ type: 'city', v: id });
  } else if (kind === 'e') {
    act({ type: 'road', e: id });
  } else if (kind === 'h') {
    act({ type: 'robber', h: id });
  }
}

function renderPlayers() {
  const g = G();
  $('#players').classList.toggle('many', g.players.length > 4);
  $('#chatbox').classList.toggle('many', g.players.length > 4);
  $('#players').innerHTML = g.players.map((p, i) => {
    const online = S.lobby[i] && S.lobby[i].online;
    return `<div class="pl panel ${g.current === i && g.phase !== 'over' ? 'cur' : ''}" style="--c:${PLAYER_COLORS[p.color]}">
      <div class="top">
        ${g.current === i && g.phase !== 'over' ? '<span class="turn-dot"></span>' : ''}
        <span class="nm">${esc(p.name)}${i === me() ? ' <small style="color:var(--muted)">(tu)</small>' : ''}</span>
        ${online ? '' : '<span class="off">offline</span>'}
        <span class="vp">${p.vp}<small> PV</small></span>
      </div>
      <div class="stats">
        <span title="Cărți de resurse">${iconSVG('cards', 16)} ${p.resCount}</span>
        <span title="Cărți de dezvoltare">${iconSVG('devcard', 16)} ${p.devCount}</span>
        <span title="Cavaleri jucați">${iconSVG('sword', 16)} ${p.knights}</span>
        <span title="Cel mai lung drum al jucătorului">${iconSVG('roadBuilding', 16)} ${p.roadLen}</span>
      </div>
      ${g.longest === i || g.army === i ? `<div class="awards">
        ${g.longest === i ? '<span class="award">Cel mai lung drum +2</span>' : ''}
        ${g.army === i ? '<span class="award">Cea mai mare armată +2</span>' : ''}</div>` : ''}
    </div>`;
  }).join('');
}

function renderBanner() {
  const g = G();
  const cur = nm(g.current);
  let t = '', sub = '';
  const mine = myTurn();
  if (g.phase === 'over') {
    t = `${nm(g.winner)} a câștigat jocul!`;
  } else if (g.phase === 'setup') {
    const round = g.setupRound === 1 ? 'prima rundă' : 'a doua rundă (primești resurse)';
    if (mine) {
      t = g.sub === 'setupSettlement' ? 'Plasează o așezare' : 'Plasează un drum lângă așezare';
      sub = `Plasare inițială — ${round}. Click pe un punct luminos de pe tablă.`;
    } else {
      t = `${cur} ${g.sub === 'setupSettlement' ? 'plasează o așezare' : 'plasează un drum'}`;
      sub = `Plasare inițială — ${round}`;
    }
  } else {
    switch (g.sub) {
      case 'preroll':
        t = mine ? 'Aruncă zarurile' : `${cur} aruncă zarurile`;
        if (mine) sub = 'Poți juca o carte de dezvoltare înainte de aruncare.';
        break;
      case 'discard': {
        const need = g.discards[me()];
        t = need ? `Trebuie să arunci ${need} cărți` : 'Se aruncă cărți…';
        sub = 'Așteptăm: ' + Object.keys(g.discards).map((i) => nm(+i)).join(', ');
        break;
      }
      case 'robber':
        t = mine ? 'Mută hoțul' : `${cur} mută hoțul`;
        if (mine) sub = 'Click pe un teren. Hoțul blochează producția acelui teren.';
        break;
      case 'steal':
        t = mine ? 'Alege de la cine furi o carte' : `${cur} alege de la cine fură`;
        break;
      case 'stealCard':
        t = mine ? `Alege o carte de la ${nm(g.stealVictim)}`
          : g.stealVictim === me() ? `${cur} îți fură o carte!` : `${cur} fură o carte de la ${nm(g.stealVictim)}`;
        break;
      case 'roadBuilding':
        t = mine ? `Plasează ${g.freeRoads} ${g.freeRoads === 1 ? 'drum gratuit' : 'drumuri gratuite'}` : `${cur} construiește drumuri gratuite`;
        break;
      case 'special':
        if (mine) {
          t = mode ? { road: 'Alege unde construiești drumul', settlement: 'Alege unde construiești așezarea', city: 'Alege așezarea pe care o transformi în oraș' }[mode] : 'Faza specială de construcție';
          sub = `După tura lui ${nm(g.turnOwner)} poți construi sau cumpăra cărți (fără comerț). Apasă „Gata” când termini.`;
        } else {
          t = `Faza specială: ${cur} construiește`;
          sub = `Tura lui ${nm(g.turnOwner)} s-a încheiat.`;
        }
        break;
      case 'main':
        if (mine) {
          t = mode ? { road: 'Alege unde construiești drumul', settlement: 'Alege unde construiești așezarea', city: 'Alege așezarea pe care o transformi în oraș' }[mode] : 'Comerț și construcții';
          sub = mode ? 'Click pe un loc luminos (sau apasă din nou butonul ca să anulezi).' : 'Când ai terminat, apasă „Termină tura”.';
        } else {
          t = `Rândul lui ${cur}`;
          sub = 'Poți propune schimburi jucătorului activ.';
        }
        break;
    }
  }
  const b = $('#banner');
  b.className = 'panel' + (mine && g.phase !== 'over' ? ' mine' : '');
  b.innerHTML = t + (sub ? `<span class="sub">${sub}</span>` : '');
}

function renderHand() {
  const g = G(), p = P();
  $('#hand').innerHTML = RES.map((k) => `
    <div class="card ${k} ${p.res[k] ? '' : 'zero'}" title="${RES_NAME[k]}">
      <div class="ico">${iconSVG(k, 34)}</div><div class="n">${p.res[k]}</div><div class="lbl">${RES_NAME[k]}</div>
    </div>`).join('');
  const groups = {};
  for (const d of p.dev) {
    const key = d.type + (d.turn >= g.turnNo && d.type !== 'vp' ? ':new' : '');
    (groups[key] = groups[key] || { type: d.type, isNew: key.endsWith(':new'), n: 0 }).n++;
  }
  const canPlayNow = g.phase === 'play' && myTurn() && !g.devPlayed && (g.sub === 'preroll' || g.sub === 'main');
  $('#devcards').innerHTML = Object.values(groups).map((x) => {
    const playable = x.type !== 'vp' && !x.isNew && canPlayNow;
    const tip = x.type === 'vp' ? 'Punct de victorie — ascuns de ceilalți, contează automat.' : x.isNew ? 'Cumpărată în această tură — o poți juca de tura viitoare.' : DEV_NAME[x.type];
    return `<div class="card dev ${x.type} ${x.isNew ? 'new' : ''}" title="${tip}">
      <div class="ico">${iconSVG(x.type, 34)}</div>${x.n > 1 ? `<div class="n">${x.n}</div>` : ''}
      <div class="lbl" style="bottom:14px">${DEV_NAME[x.type].split(' ')[0]}</div>
      ${x.type !== 'vp' ? `<button class="play" data-act="play" data-card="${x.type}" ${playable ? '' : 'disabled'}>Joacă</button>` : ''}
    </div>`;
  }).join('');
}

function renderActions() {
  const g = G();
  const mine = myTurn() && g.phase === 'play';
  const main = mine && g.sub === 'main';
  const special = mine && g.sub === 'special';
  const canB = main || special;
  const B = (a, label, enabled, extra = '', cls = '') =>
    `<button data-act="${a}" ${extra} class="${cls}" ${enabled ? '' : 'disabled'}>${label}</button>`;
  let h = '';
  h += B('roll', '🎲 Aruncă zarurile', mine && g.sub === 'preroll', '', 'roll wide');
  h += special
    ? B('endSpecial', '✔ Gata', true, '', 'end wide')
    : B('end', '✔ Termină tura', main, '', 'end wide');
  h += B('mode', `Drum ${costHTML(COST.road)}`, canB && canBuild('road'), 'data-m="road"', mode === 'road' ? 'on' : '');
  h += B('mode', `Așezare ${costHTML(COST.settlement)}`, canB && canBuild('settlement'), 'data-m="settlement"', mode === 'settlement' ? 'on' : '');
  h += B('mode', `Oraș ${costHTML(COST.city)}`, canB && canBuild('city'), 'data-m="city"', mode === 'city' ? 'on' : '');
  h += B('buyDev', `Carte dezv. ${costHTML(COST.dev)}`, canB && canBuild('dev'));
  if (myTurn() || g.phase !== 'play') {
    h += B('trade', '🤝 Comerț jucători', main && total(P().res) > 0);
    h += B('bank', '⚓ Comerț maritim', main);
  } else {
    h += B('propose', '🤝 Propune schimb', g.sub === 'main' && total(P().res) > 0, '', 'wide');
  }
  if (mine && g.sub === 'roadBuilding') h += B('endRB', 'Renunță la drumuri', true, '', 'wide');
  $('#actions').innerHTML = h;
}

function renderSide() {
  const g = G();
  const logEl = $('#log');
  const atBottom = logEl.scrollHeight - logEl.scrollTop - logEl.clientHeight < 40;
  logEl.innerHTML = g.log.map((l) =>
    `<div class="${l.to ? 'priv' : ''}">${esc(l.text).replace(/@(\d)/g, (_, i) => nm(+i))}</div>`).join('');
  if (atBottom) logEl.scrollTop = logEl.scrollHeight;
  renderChat();
}

// ------------------------------------------------------------------ chat (stânga jos)
// Ascuns în mod normal. Apare câteva secunde când scrie cineva; Enter sau butonul „Chat” îl deschide pentru scris.
function renderChat() {
  const players = G() ? G().players : S.lobby;
  const msgs = S.chat.filter((m) => players[m.p]);
  const c = $('#chat-msgs');
  const atBottom = c.scrollHeight - c.scrollTop - c.clientHeight < 40;
  c.innerHTML = msgs.map((m, k) =>
    `<div class="${k < msgs.length - 5 ? 'old' : ''}">${nm(m.p)}: ${esc(m.text)}</div>`).join('');
  if (atBottom || !chatOpen) c.scrollTop = c.scrollHeight;
  const last = msgs.length ? msgs[msgs.length - 1].at : 0;
  if (lastChatAt !== null && last > lastChatAt) showChat(true);
  lastChatAt = last;
}

function showChat(autoHide) {
  const box = $('#chatbox');
  box.hidden = false;
  box.classList.remove('fading');
  $('#chat-msgs').scrollTop = $('#chat-msgs').scrollHeight;
  if (autoHide && !chatOpen) scheduleChatHide(7000);
}

function scheduleChatHide(ms) {
  clearTimeout(chatTimer);
  chatTimer = setTimeout(() => {
    const box = $('#chatbox');
    if (chatOpen || box.matches(':hover')) return scheduleChatHide(2000);
    box.classList.add('fading');
    chatTimer = setTimeout(() => { if (!chatOpen) box.hidden = true; }, 400);
  }, ms);
}

function openChat() {
  if (!G()) return;
  clearTimeout(chatTimer);
  chatOpen = true;
  $('#chatbox').classList.add('open');
  $('#chat-form').hidden = false;
  showChat(false);
  $('#chat-in').focus();
}

function closeChat() {
  if (!chatOpen) return;
  chatOpen = false;
  $('#chatbox').classList.remove('open');
  $('#chat-form').hidden = true;
  $('#chat-msgs').scrollTop = $('#chat-msgs').scrollHeight;
  scheduleChatHide(2500);
}

$('#btn-chat').onclick = openChat;
$('#chatbox').addEventListener('click', () => { if (!chatOpen) openChat(); });
$('#chat-in').addEventListener('blur', closeChat);
$('#chat-in').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { e.stopPropagation(); $('#chat-in').blur(); }
});
$('#chat-form').onsubmit = (e) => {
  e.preventDefault();
  const v = $('#chat-in').value.trim();
  if (v) send({ t: 'chat', text: v });
  $('#chat-in').value = '';
  $('#chat-in').blur();
};

// ------------------------------------------------------------------ ecran complet
function toggleFullscreen() {
  const d = document, el = d.documentElement;
  if (d.fullscreenElement || d.webkitFullscreenElement) {
    (d.exitFullscreen || d.webkitExitFullscreen).call(d);
  } else {
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!req) return toast('Browserul nu permite ecran complet.', 'err');
    Promise.resolve(req.call(el)).catch(() => toast('Browserul nu permite ecran complet.', 'err'));
  }
}
function syncFullscreenButtons() {
  const on = !!(document.fullscreenElement || document.webkitFullscreenElement);
  document.querySelectorAll('.btn-fs').forEach((b) => {
    b.textContent = on ? '🗗' : '⛶';
    b.title = on ? 'Ieși din ecran complet (F)' : 'Ecran complet (F)';
  });
}
document.querySelectorAll('.btn-fs').forEach((b) => { b.onclick = toggleFullscreen; });
document.addEventListener('fullscreenchange', syncFullscreenButtons);
document.addEventListener('webkitfullscreenchange', syncFullscreenButtons);
$('#btn-costs').onclick = () => { modal = { type: 'costs' }; renderModal(); };
$('#btn-rules').onclick = () => { modal = { type: 'rules' }; renderModal(); };

function renderFloat() {
  const g = G();
  let h = '';
  if (g.phase === 'play' && g.sub === 'main') {
    if (!myTurn()) {
      const mineProp = g.proposals.find((x) => x.from === me());
      if (g.offer) {
        const declined = g.offer.declined.includes(me());
        const auto = (g.offer.auto || []).includes(me());
        h += `<div class="offer panel"><h4>${nm(g.current)} propune un schimb</h4>
          <div class="trade-line">Dă: ${resMini(g.offer.give)}</div>
          <div class="trade-line">Cere: ${resMini(g.offer.get)}</div>
          ${mineProp ? `<p class="hint" style="text-align:left">Ai trimis: dai ${resMini(mineProp.give)} pentru ${resMini(mineProp.get)} — aștepți confirmarea.</p>` : ''}
          ${declined ? `<p class="hint" style="text-align:left">${auto ? 'Nu ai cărțile cerute — oferta a fost refuzată automat.' : 'Ai refuzat oferta.'}</p>` : ''}
          <div class="btns">
            <button class="okb" ${HOLD} data-act="accept-offer" ${hasRes(P().res, g.offer.get) && !mineProp ? '' : 'disabled'}>Accept</button>
            <button class="nob" ${HOLD} data-act="decline-offer" ${declined ? 'disabled' : ''}>Refuz</button>
            <button data-act="propose">Contraofertă</button>
          </div>
          <p class="hold-hint">Ține apăsat pe Accept / Refuz pentru a confirma.</p></div>`;
      } else if (mineProp) {
        h += `<div class="offer panel"><h4>Propunerea ta către ${nm(g.current)}</h4>
          <div class="trade-line">Dai: ${resMini(mineProp.give)}</div>
          <div class="trade-line">Primești: ${resMini(mineProp.get)}</div>
          <div class="btns"><button data-act="withdraw">Retrage</button></div></div>`;
      }
    } else if (g.offer || g.proposals.length) {
      h += `<div class="offer panel"><h4>Schimburi</h4>`;
      if (g.offer) {
        h += `<div class="trade-line">Oferta ta: dai ${resMini(g.offer.give)} pentru ${resMini(g.offer.get)}</div>`;
        g.players.forEach((p, i) => {
          if (i === me()) return;
          const pr = g.proposals.find((x) => x.from === i);
          const st = g.offer.declined.includes(i)
            ? ((g.offer.auto || []).includes(i) ? 'nu are cărțile — refuzat automat' : 'a refuzat') : pr ? (pr.counter ? 'contraofertă' : 'acceptă') : 'se gândește…';
          if (!pr) h += `<div class="resp">${nm(i)} <span class="st">${st}</span></div>`;
        });
      }
      for (const pr of g.proposals) {
        const ok = hasRes(P().res, pr.get);
        h += `<div class="resp">${nm(pr.from)} <span class="st">${pr.counter ? 'propune' : 'acceptă'}: îți dă ${resMini(pr.give)}, primește ${resMini(pr.get)}</span>
          <button class="okb" ${HOLD} data-act="accept-prop" data-id="${pr.id}" ${ok ? '' : 'disabled'}>Fă schimbul</button>
          <button class="nob" ${HOLD} data-act="reject-prop" data-id="${pr.id}">✕</button></div>`;
      }
      if (g.offer) h += `<div class="btns"><button data-act="cancel-offer">Anulează oferta</button></div>`;
      if (g.proposals.length) h += '<p class="hold-hint">Ține apăsat pentru a confirma schimbul.</p>';
      h += '</div>';
    }
  }
  $('#float').innerHTML = h;
}

// ------------------------------------------------------------------ modale
function stepperRow(sel, key, limits, title) {
  return `<h3>${title}</h3><div class="steppers">${RES.map((k) => `
    <div class="stepper">${iconSVG(k, 32)}<small>${RES_NAME[k]}</small>
      <div class="ctl"><button data-act="step" data-k="${key}" data-r="${k}" data-d="-1" ${sel[k] > 0 ? '' : 'disabled'}>−</button>
      <span class="v">${sel[k]}</span>
      <button data-act="step" data-k="${key}" data-r="${k}" data-d="1" ${sel[k] < limits[k] ? '' : 'disabled'}>+</button></div>
    </div>`).join('')}</div>`;
}

function forcedModal() {
  const g = G();
  if (!g) return null;
  if (g.phase === 'over') return { type: 'over' };
  if (g.sub === 'discard' && g.discards[me()]) return { type: 'discard' };
  if (g.sub === 'steal' && myTurn()) return { type: 'steal' };
  if (g.sub === 'stealCard' && myTurn()) return { type: 'stealCard' };
  if (g.sub === 'stealCard' && g.stealVictim === me()) return { type: 'stolen' };
  return null;
}

// --- furt: cărți cu spatele (hoț) / cu fața (victimă) și dezvăluirea cărții luate
let stealHoverSent = null;
let lastStealId;
let stealReveal = null, stealRevealTimer = null;
const cardFace = (k, extra = '') =>
  `<div class="card sc ${k} ${extra}"><div class="ico">${iconSVG(k, 30)}</div><div class="lbl">${RES_NAME[k]}</div></div>`;
const cardBack = (extra = '', attrs = '') =>
  `<div class="card sc back ${extra}" ${attrs}><div class="ico">⬢</div></div>`;

function checkStealReveal(g) {
  const ls = g.lastSteal;
  const id = ls ? ls.id : 0;
  if (lastStealId === undefined) { lastStealId = id; return; } // nu repeta la conectare
  if (id === lastStealId) return;
  lastStealId = id;
  if (!ls || (ls.thief !== me() && ls.victim !== me())) return;
  stealReveal = ls;
  clearTimeout(stealRevealTimer);
  stealRevealTimer = setTimeout(() => { stealReveal = null; renderModal(); }, 3200);
}

function renderModal() {
  const g = G();
  const f = forcedModal();
  const m = f || (stealReveal ? { type: 'stealReveal' } : null) || modal;
  const bg = $('#modal-bg');
  if (!m) { bg.hidden = true; return; }
  // modalele de comerț se închid dacă nu mai sunt valabile
  if (!f && g && ['trade', 'bank', 'yop', 'mono'].includes(m.type) && !(myTurn() && (g.sub === 'main' || (['yop', 'mono'].includes(m.type) && g.sub === 'preroll')))) {
    modal = null; bg.hidden = true; return;
  }
  if (!f && g && m.type === 'counter' && (myTurn() || g.sub !== 'main')) { modal = null; bg.hidden = true; return; }
  bg.hidden = false;
  const p = g ? P() : null;
  let h = '';
  const close = '<button data-act="close">Închide</button>';
  const huge = { wood: 19, brick: 19, sheep: 19, wheat: 19, ore: 19 };

  switch (m.type) {
    case 'discard': {
      const need = g.discards[me()];
      const key = g.rollSeq;
      if (discardKey !== key) { discardSel = emptyRes(); discardKey = key; }
      const n = total(discardSel);
      const lim = {};
      RES.forEach((k) => { lim[k] = n < need ? p.res[k] : discardSel[k]; });
      h = `<h2>S-a dat 7 — aruncă ${need} cărți</h2><p>Ai ${p.resCount} cărți. Alege jumătate (rotunjit în jos) pentru a le returna băncii.</p>
        ${stepperRow(discardSel, 'discard', lim, `Selectate: ${n} / ${need}`)}
        <div class="mfoot"><button class="primary" data-act="submit-discard" ${n === need ? '' : 'disabled'}>Aruncă</button></div>`;
      break;
    }
    case 'steal':
      h = `<h2>De la cine furi?</h2><p>Primești o carte aleasă la întâmplare din mâna jucătorului.</p>
        <div class="plist">${g.stealFrom.map((i) => `<button data-act="steal" data-p="${i}">
          <span class="chip" style="background:${PLAYER_COLORS[g.players[i].color]}"></span>${esc(g.players[i].name)}
          <span style="margin-left:auto;color:var(--muted)">${g.players[i].resCount} cărți</span></button>`).join('')}</div>`;
      break;
    case 'stealCard': {
      const v = g.stealVictim;
      h =`<h2>Fură o carte de la ${nm(v)}</h2>
        <p>Cărțile sunt amestecate și întoarse cu spatele. Alege una — ${esc(g.players[v].name)} vede ce alegi.</p>
        <div class="steal-row thief">${Array.from({ length: g.stealCount }, (_, i) =>
          cardBack(stealHoverSent === i ? 'hov' : '', `data-act="steal-pick" data-i="${i}"`)).join('')}</div>`;
      break;
    }
    case 'stolen': {
      const cards = g.stealCards || [];
      h = `<h2>${nm(g.current)} îți fură o carte!</h2>
        <p>Acestea sunt cărțile tale, în ordinea în care le vede (cu spatele) ${esc(g.players[g.current].name)}.
        Cartea peste care ține mouse-ul e ridicată.</p>
        <div class="steal-row">${cards.map((k, i) => cardFace(k, g.stealHover === i ? 'hov' : '')).join('')}</div>`;
      break;
    }
    case 'stealReveal': {
      const ls = stealReveal;
      const thief = ls.thief === me();
      h = thief
        ? `<h2>Ai furat: ${RES_NAME[ls.res]}</h2><p>De la ${nm(ls.victim)}.</p>
          <div class="steal-row">${Array.from({ length: ls.n }, (_, i) => (i === ls.idx ? cardFace(ls.res, 'flip') : cardBack('dim'))).join('')}</div>`
        : `<h2>${nm(ls.thief)} ți-a furat: ${RES_NAME[ls.res]}</h2><p>Cartea marcată a plecat din mâna ta.</p>
          <div class="steal-row">${(ls.cards || []).map((k, i) => cardFace(k, i === ls.idx ? 'taken' : 'dim')).join('')}</div>`;
      h += `<div class="mfoot"><button data-act="close-reveal">OK</button></div>`;
      break;
    }
    case 'over': {
      const rows = g.players.map((x, i) => ({ x, i })).sort((a, b) => b.x.vp - a.x.vp);
      h = `<h2>🏆 ${esc(g.players[g.winner].name)} a câștigat!</h2>
        <table class="score"><tr><th>Jucător</th><th>PV</th><th>Cavaleri</th><th>Drum</th><th>Cărți PV</th></tr>
        ${rows.map(({ x, i }) => `<tr><td>${nm(i)}</td><td><b>${x.vp}</b></td><td>${x.knights}</td><td>${x.roadLen}</td>
          <td>${(x.dev || []).filter((d) => d.type === 'vp').length}</td></tr>`).join('')}</table>
        <div class="mfoot">${S.you === S.host ? '<button class="primary" data-act="reset">Joc nou cu aceiași jucători</button>' : '<p>Gazda poate porni un joc nou.</p>'}</div>`;
      break;
    }
    case 'trade': {
      const r = tradeSel;
      const bad = !total(r.give) || !total(r.get) || RES.some((k) => r.give[k] && r.get[k]);
      h = `<h2>Comerț cu jucătorii</h2><p>Oferta va fi trimisă tuturor. Ei pot accepta, refuza sau face contraoferte.</p>
        ${stepperRow(r.give, 'tgive', p.res, 'Tu dai')}
        ${stepperRow(r.get, 'tget', huge, 'Tu primești')}
        <div class="mfoot">${close}<button class="primary" data-act="submit-trade" ${bad ? 'disabled' : ''}>Trimite oferta</button></div>`;
      break;
    }
    case 'counter': {
      const r = tradeSel;
      const bad = !total(r.give) || !total(r.get) || RES.some((k) => r.give[k] && r.get[k]);
      h = `<h2>Propune un schimb lui ${esc(g.players[g.current].name)}</h2><p>Doar jucătorul activ poate face schimburi în tura sa.</p>
        ${stepperRow(r.give, 'tgive', p.res, 'Tu dai')}
        ${stepperRow(r.get, 'tget', huge, 'Tu primești')}
        <div class="mfoot">${close}<button class="primary" data-act="submit-counter" ${bad ? 'disabled' : ''}>Trimite propunerea</button></div>`;
      break;
    }
    case 'bank': {
      const rat = p.ratios;
      const ok = bankSel.give && bankSel.get && bankSel.give !== bankSel.get && p.res[bankSel.give] >= rat[bankSel.give] && g.bank[bankSel.get] > 0;
      h = `<h2>Comerț maritim</h2><p>4:1 cu banca, 3:1 cu un port generic, 2:1 cu portul resursei respective.</p>
        <h3>Dai</h3><div class="steppers">${RES.map((k) => {
          const can = p.res[k] >= rat[k];
          return `<div class="stepper pick ${bankSel.give === k ? 'sel' : ''} ${can ? '' : 'dis'}" ${can ? `data-act="bgive" data-r="${k}"` : ''}>
            ${iconSVG(k, 32)}<small>${RES_NAME[k]}</small><span class="v">${rat[k]}:1</span><small>ai ${p.res[k]}</small></div>`;
        }).join('')}</div>
        <h3>Primești 1</h3><div class="steppers">${RES.map((k) => {
          const can = g.bank[k] > 0 && k !== bankSel.give;
          return `<div class="stepper pick ${bankSel.get === k ? 'sel' : ''} ${can ? '' : 'dis'}" ${can ? `data-act="bget" data-r="${k}"` : ''}>
            ${iconSVG(k, 32)}<small>${RES_NAME[k]}</small><small>banca: ${g.bank[k]}</small></div>`;
        }).join('')}</div>
        <div class="mfoot">${close}<button class="primary" data-act="submit-bank" ${ok ? '' : 'disabled'}>Schimbă</button></div>`;
      break;
    }
    case 'yop': {
      const n = total(yopSel);
      const lim = {};
      RES.forEach((k) => { lim[k] = n < 2 ? Math.min(2, g.bank[k]) : yopSel[k]; });
      h = `<h2>Anul belșugului</h2><p>Alege oricare 2 resurse din bancă (pot fi identice).</p>
        ${stepperRow(yopSel, 'yop', lim, `Alese: ${n} / 2`)}
        <div class="mfoot">${close}<button class="primary" data-act="submit-yop" ${n === 2 ? '' : 'disabled'}>Joacă cartea</button></div>`;
      break;
    }
    case 'mono':
      h = `<h2>Monopol</h2><p>Alege o resursă. Toți ceilalți jucători îți dau toate cărțile de acel tip.</p>
        <div class="steppers">${RES.map((k) => `<div class="stepper pick" data-act="submit-mono" data-r="${k}">${iconSVG(k, 36)}<small>${RES_NAME[k]}</small></div>`).join('')}</div>
        <div class="mfoot">${close}</div>`;
      break;
    case 'costs':
      h = `<h2>Costuri de construcție</h2><div class="costs-list">
        <div><b>Drum (0 PV)</b>${costHTML(COST.road)}</div>
        <div><b>Așezare (1 PV)</b>${costHTML(COST.settlement)}</div>
        <div><b>Oraș (2 PV)</b>${costHTML(COST.city)}</div>
        <div><b>Carte de dezvoltare</b>${costHTML(COST.dev)}</div></div>
        <p style="margin-top:12px">Piese per jucător: 15 drumuri, 5 așezări, 4 orașe.<br>
        ${g && g.big
          ? 'Pachet dezvoltare (extensia 5–6): 20 Cavaleri, 5 Puncte de victorie, 3 Construcție de drumuri, 3 Anul belșugului, 3 Monopol. Banca: 24 din fiecare resursă.'
          : 'Pachet dezvoltare: 14 Cavaleri, 5 Puncte de victorie, 2 Construcție de drumuri, 2 Anul belșugului, 2 Monopol.'}<br>
        Rămase în pachet: <b>${g ? g.devLeft : 25}</b>.</p><div class="mfoot">${close}</div>`;
      break;
    case 'rules':
      h = `<h2>Reguli pe scurt</h2><div class="rules"><ul>
        <li><b>Scop:</b> primul care are <b>10 puncte de victorie</b> în tura sa câștigă.</li>
        <li><b>Plasare inițială:</b> fiecare pune o așezare + un drum, apoi în ordine inversă încă o pereche. A doua așezare îți dă câte o resursă de la fiecare teren vecin.</li>
        <li><b>Regula distanței:</b> nicio așezare nu poate fi la o singură latură distanță de alta.</li>
        <li><b>Producție:</b> la fiecare aruncare, terenurile cu numărul ieșit produc: 1 resursă pentru o așezare, 2 pentru un oraș. Terenul cu hoțul nu produce. Dacă banca nu are destul dintr-o resursă pentru toți, nu primește nimeni (decât dacă e un singur beneficiar).</li>
        <li><b>7:</b> cine are peste 7 cărți aruncă jumătate. Jucătorul activ mută hoțul și fură o carte de la un jucător vecin cu acel teren.</li>
        <li><b>Comerț:</b> doar jucătorul activ face schimburi, după aruncarea zarurilor. Nu se dau cărți gratuit. Banca: 4:1, porturi 3:1 sau 2:1.</li>
        <li><b>Construcții:</b> drumurile trebuie legate de rețeaua ta; așezările noi trebuie să fie pe drumul tău. Orașul înlocuiește o așezare.</li>
        <li><b>Cărți de dezvoltare:</b> maximum una jucată pe tură, oricând în tura ta (și înainte de zaruri), dar nu în tura în care ai cumpărat-o. Punctele de victorie rămân ascunse.</li>
        <li><b>Extensia 5–6 jucători:</b> tablă de 30 de terenuri (2 deșerturi), 11 porturi, bancă de 24 din fiecare resursă și 34 de cărți de dezvoltare. După tura fiecărui jucător urmează <b>faza specială de construcție</b> pentru <b>al treilea jucător la rând după el</b>: acesta poate construi sau cumpăra cărți de dezvoltare, dar nu poate face comerț și nu poate juca cărți. Dacă nu-și permite nimic, faza e sărită automat.</li>
        <li><b>Cel mai lung drum</b> (minimum 5 segmente continue) și <b>Cea mai mare armată</b> (minimum 3 cavaleri) valorează câte 2 PV. Pentru a le lua, trebuie să-l depășești pe deținător. O așezare străină poate întrerupe un drum.</li>
        </ul></div><div class="mfoot">${close}</div>`;
      break;
  }
  $('#modal').innerHTML = h;
}

// ------------------------------------------------------------------ evenimente (delegare)
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  // butoanele „ține apăsat” se declanșează doar din startHold, nu la un simplu click
  if ('hold' in el.dataset) {
    if (!holdJustFired) holdNudge();
    holdJustFired = false;
    return;
  }
  doAct(el.dataset);
});

function doAct(d) {
  const g = G();
  switch (d.act) {
    case 'roll': act({ type: 'roll' }); break;
    case 'end': act({ type: 'endTurn' }); break;
    case 'endSpecial': act({ type: 'endSpecial' }); break;
    case 'endRB': act({ type: 'endRoadBuilding' }); break;
    case 'buyDev': act({ type: 'buyDev' }); break;
    case 'mode': mode = mode === d.m ? null : d.m; render(); break;
    case 'trade': tradeSel = { give: emptyRes(), get: emptyRes() }; modal = { type: 'trade' }; renderModal(); break;
    case 'bank': bankSel = { give: null, get: null }; modal = { type: 'bank' }; renderModal(); break;
    case 'propose':
      tradeSel = g.offer ? { give: { ...g.offer.get }, get: { ...g.offer.give } } : { give: emptyRes(), get: emptyRes() };
      RES.forEach((k) => { tradeSel.give[k] = Math.min(tradeSel.give[k], P().res[k]); });
      modal = { type: 'counter' };
      renderModal();
      break;
    case 'play':
      if (d.card === 'yearOfPlenty') { yopSel = emptyRes(); modal = { type: 'yop' }; renderModal(); }
      else if (d.card === 'monopoly') { modal = { type: 'mono' }; renderModal(); }
      else act({ type: 'playDev', card: d.card });
      break;
    case 'step': {
      const target = { discard: discardSel, tgive: tradeSel.give, tget: tradeSel.get, yop: yopSel }[d.k];
      target[d.r] = Math.max(0, target[d.r] + Number(d.d));
      renderModal();
      break;
    }
    case 'bgive': bankSel.give = d.r; if (bankSel.get === d.r) bankSel.get = null; renderModal(); break;
    case 'bget': bankSel.get = d.r; renderModal(); break;
    case 'submit-discard': act({ type: 'discard', res: discardSel }); break;
    case 'submit-trade': act({ type: 'offer', give: tradeSel.give, get: tradeSel.get }); modal = null; renderModal(); break;
    case 'submit-counter': send({ t: 'action', a: { type: 'propose', give: tradeSel.give, get: tradeSel.get } }); modal = null; renderModal(); break;
    case 'submit-bank': act({ type: 'bankTrade', give: bankSel.give, get: bankSel.get }); break;
    case 'submit-yop': {
      const list = RES.flatMap((k) => Array(yopSel[k]).fill(k));
      act({ type: 'playDev', card: 'yearOfPlenty', r1: list[0], r2: list[1] });
      modal = null; renderModal();
      break;
    }
    case 'submit-mono': act({ type: 'playDev', card: 'monopoly', r: d.r }); modal = null; renderModal(); break;
    case 'steal': act({ type: 'steal', victim: Number(d.p) }); break;
    case 'steal-pick': act({ type: 'stealPick', i: Number(d.i) }); break;
    case 'close-reveal': stealReveal = null; clearTimeout(stealRevealTimer); renderModal(); break;
    case 'accept-offer': act({ type: 'respond', accept: true }); break;
    case 'decline-offer': act({ type: 'respond', accept: false }); break;
    case 'withdraw': act({ type: 'withdraw' }); break;
    case 'accept-prop': act({ type: 'acceptProposal', id: Number(d.id) }); break;
    case 'reject-prop': act({ type: 'rejectProposal', id: Number(d.id) }); break;
    case 'cancel-offer': act({ type: 'cancelOffer' }); break;
    case 'reset': send({ t: 'reset' }); break;
    case 'kick': {
      const p = S && S.lobby[Number(d.p)];
      if (p && confirm(`Scoți pe ${p.name} din cameră?`)) send({ t: 'kick', p: Number(d.p) });
      break;
    }
    case 'close': modal = null; renderModal(); break;
  }
}

// ------------------------------------------------------------------ ține apăsat pentru confirmare
// Butoanele de accept / refuz ale schimburilor se confirmă doar după ce sunt ținute apăsate HOLD_MS.
// Panoul se re-randează la fiecare stare nouă, așa că butonul e căutat din nou la fiecare cadru.
const HOLD_MS = 800;
let hold = null;
let holdJustFired = false;
let nudgeAt = 0;
const holdSel = (h) => `[data-hold][data-act="${h.act}"]${h.id ? `[data-id="${h.id}"]` : ''}`;
function holdNudge() {
  if (Date.now() - nudgeAt < 2500) return;
  nudgeAt = Date.now();
  toast('Ține apăsat butonul ca să confirmi.');
}
function clearHoldStyle(el) {
  if (!el) return;
  el.classList.remove('holding');
  el.style.removeProperty('--hold');
}
function cancelHold() {
  if (!hold) return;
  cancelAnimationFrame(hold.raf);
  const el = document.querySelector(holdSel(hold));
  const p = (performance.now() - hold.start) / HOLD_MS;
  clearHoldStyle(el);
  hold = null;
  if (p > 0.08 && p < 1) holdNudge();
}
function tickHold() {
  if (!hold) return;
  const el = document.querySelector(holdSel(hold));
  if (!el || el.disabled) { clearHoldStyle(el); hold = null; return; }
  const p = Math.min(1, (performance.now() - hold.start) / HOLD_MS);
  el.classList.add('holding');
  el.style.setProperty('--hold', p.toFixed(3));
  if (p >= 1) {
    const h = hold;
    hold = null;
    clearHoldStyle(el);
    holdJustFired = true;
    setTimeout(() => { holdJustFired = false; }, 400);
    sfx(/^(accept)/.test(h.act) ? 'confirm' : 'decline');
    doAct({ ...el.dataset });
    return;
  }
  hold.raf = requestAnimationFrame(tickHold);
}
document.addEventListener('pointerdown', (e) => {
  const el = e.target.closest('[data-hold]');
  if (!el || el.disabled || e.button !== 0) return;
  e.preventDefault();
  cancelHold();
  hold = { act: el.dataset.act, id: el.dataset.id || '', start: performance.now(), pointer: e.pointerId };
  sfx('click');
  tickHold();
});
const endHold = (e) => { if (hold && (e.pointerId === undefined || e.pointerId === hold.pointer)) cancelHold(); };
window.addEventListener('pointerup', endHold);
window.addEventListener('pointercancel', endHold);
window.addEventListener('blur', () => cancelHold());
document.addEventListener('pointermove', (e) => {
  if (!hold) return;
  const over = document.elementFromPoint(e.clientX, e.clientY);
  if (!over || !over.closest(holdSel(hold))) cancelHold();
});
document.addEventListener('contextmenu', (e) => { if (e.target.closest('[data-hold]')) e.preventDefault(); });

// ------------------------------------------------------------------ sunete declanșate de schimbările stării
let snap = null;
function snapshot(g) {
  const b = Object.values(g.buildings || {});
  return {
    roads: Object.keys(g.roads || {}).length,
    settlements: b.filter((x) => x.type === 'settlement').length,
    cities: b.filter((x) => x.type === 'city').length,
    robber: g.robber,
    myRes: g.players[me()].resCount,
    dev: g.players.reduce((s, p) => s + p.devCount, 0),
    steal: g.lastSteal ? g.lastSteal.id : 0,
    offer: g.offer ? JSON.stringify([g.offer.give, g.offer.get]) : null,
    props: g.proposals.length,
    ev: (g.events || []).length ? g.events[g.events.length - 1].id : 0,
  };
}
function playStateSounds(g, rolled) {
  const now = snapshot(g);
  const old = snap;
  snap = now;
  if (!old || lastRollSeq === null) return; // prima stare după conectare: fără sunete
  let busy = false;
  if (rolled) { sfx('dice'); busy = true; }
  // evenimente noi (schimburi, cărți jucate)
  for (const e of g.events || []) {
    if (e.id <= old.ev) continue;
    if (e.kind === 'trade' || e.kind === 'bank') { sfx('trade'); busy = true; }
    else if (e.kind === 'dev') { sfx('dev'); busy = true; }
  }
  if (now.cities > old.cities) sfx('city');
  else if (now.settlements > old.settlements) sfx('settlement');
  if (now.roads > old.roads) setTimeout(() => sfx('road'), now.settlements > old.settlements ? 120 : 0);
  if (now.robber !== old.robber && g.phase === 'play') setTimeout(() => sfx('robber'), 250);
  if (now.steal !== old.steal) setTimeout(() => sfx('steal'), 150);
  else if (now.dev > old.dev) sfx('card');
  else if (now.myRes > old.myRes && !busy) sfx('cards', now.myRes - old.myRes);
  else if (now.myRes > old.myRes && rolled) setTimeout(() => sfx('cards', now.myRes - old.myRes), 1000);
  // ofertă nouă: pentru ceilalți jucători (oferta activului) sau pentru jucătorul activ (propuneri)
  if (!myTurn() && now.offer && now.offer !== old.offer) sfx('offer');
  if (myTurn() && now.props > old.props) sfx('offer');
}

// ------------------------------------------------------------------ buton sunet
document.querySelectorAll('.btn-snd').forEach((b) => { b.onclick = () => { toggleSound(); sfx('click'); }; });
onSoundChange((on) => {
  document.querySelectorAll('.btn-snd').forEach((b) => {
    b.textContent = on ? '🔊' : '🔇';
    b.title = on ? 'Sunete pornite — click pentru a le opri (M)' : 'Sunete oprite — click pentru a le porni (M)';
    b.classList.toggle('muted', !on);
  });
});
$('#modal-bg').addEventListener('click', (e) => {
  if (e.target.id !== 'modal-bg' || forcedModal()) return;
  if (stealReveal) { stealReveal = null; clearTimeout(stealRevealTimer); } else modal = null;
  renderModal();
});
// hoțul „ține” mouse-ul peste o carte → victima vede în timp real care carte e vizată
const sendStealHover = (i) => {
  if (i === stealHoverSent) return;
  stealHoverSent = i;
  document.querySelectorAll('.steal-row.thief .card').forEach((c) => c.classList.toggle('hov', Number(c.dataset.i) === i));
  act({ type: 'stealHover', i });
};
$('#modal').addEventListener('mouseover', (e) => {
  const c = e.target.closest('.steal-row.thief [data-act="steal-pick"]');
  if (c) sendStealHover(Number(c.dataset.i));
});
$('#modal').addEventListener('mouseout', (e) => {
  const row = e.target.closest('.steal-row.thief');
  if (row && !row.contains(e.relatedTarget)) sendStealHover(null);
});
document.addEventListener('keydown', (e) => {
  const typing = e.target.closest && e.target.closest('input, textarea');
  if (!typing && !e.ctrlKey && !e.altKey && !e.metaKey) {
    if (e.key === 'Enter' && G() && !$('#hud').hidden && $('#modal-bg').hidden) { e.preventDefault(); openChat(); return; }
    if (e.key === 'f' || e.key === 'F') { toggleFullscreen(); return; }
    if (e.key === 'm' || e.key === 'M') { toggleSound(); toast(document.querySelector('.btn-snd.muted') ? 'Sunete oprite' : 'Sunete pornite'); return; }
  }
  if (e.key === 'Escape') {
    if (modal && !forcedModal()) { modal = null; renderModal(); }
    else if (mode) { mode = null; render(); }
  }
});

// ------------------------------------------------------------------ zaruri
const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
const FACE_T = { 1: 'translateZ(23px)', 6: 'rotateY(180deg) translateZ(23px)', 3: 'rotateY(90deg) translateZ(23px)',
  4: 'rotateY(-90deg) translateZ(23px)', 2: 'rotateX(90deg) translateZ(23px)', 5: 'rotateX(-90deg) translateZ(23px)' };
const SHOW = { 1: [0, 0], 6: [0, 180], 3: [0, -90], 4: [0, 90], 2: [-90, 0], 5: [90, 0] };
for (const [id, red] of [['#die1', false], ['#die2', true]]) {
  $(id).innerHTML = [1, 2, 3, 4, 5, 6].map((v) => `<div class="f ${red ? 'red' : ''}" style="transform:${FACE_T[v]}">${
    PIPS[v].map((c) => `<i style="grid-area:${Math.ceil(c / 3)} / ${((c - 1) % 3) + 1}"></i>`).join('')}</div>`).join('');
}
const spin = { die1: [0, 0], die2: [0, 0] };
function animateDice([a, b], animate) {
  [['die1', a], ['die2', b]].forEach(([id, v]) => {
    const el = document.getElementById(id);
    const [x, y] = SHOW[v];
    const s = spin[id];
    const turns = animate ? 2 + Math.floor(Math.random() * 2) : 0;
    // păstrează rotațiile cumulate pentru o animație continuă
    s[0] = Math.ceil(s[0] / 360) * 360 + turns * 360 + x;
    s[1] = Math.ceil(s[1] / 360) * 360 + turns * 360 + y;
    el.style.transition = animate ? '' : 'none';
    el.style.transform = `rotateX(${s[0]}deg) rotateY(${s[1]}deg)`;
  });
}

// ------------------------------------------------------------------ anunțuri pe ecran
let lastEventId = null;
const annQueue = [];
let annBusy = false;

function processEvents(evs) {
  const max = evs.length ? evs[evs.length - 1].id : 0;
  if (lastEventId === null) { lastEventId = max; return; } // nu repeta evenimentele vechi la conectare
  for (const e of evs) {
    if (e.id <= lastEventId) continue;
    annQueue.push(e);
    // animația 3D a cărții pornește imediat, pentru toți jucătorii
    if (e.kind === 'dev') {
      try {
        scene.playDev(e, G().players[e.p].color);
        if (e.card === 'monopoly') flyCards(e);
      } catch (err) { console.error(err); }
    }
  }
  lastEventId = Math.max(lastEventId, max);
  pumpAnn();
}

function pumpAnn() {
  if (annBusy || !annQueue.length || !G()) return;
  annBusy = true;
  const e = annQueue.shift();
  const el = document.createElement('div');
  el.className = 'ann';
  el.innerHTML = annHTML(e);
  $('#announce').appendChild(el);
  const dur = annQueue.length ? 2000 : 3300;
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => { el.remove(); annBusy = false; pumpAnn(); }, 350);
  }, dur);
}

const bigRes = (r) => RES.filter((k) => r[k] > 0).map((k) => `<span class="big">${iconSVG(k, 24)}${r[k]}</span>`).join(' ');
const bigOne = (k, n) => `<span class="big">${iconSVG(k, 24)}${n}</span>`;

// „2 × [cartonaș oaie]” — cartonașe mici, fără nume de jucători
const tcard = (k, n) => `<span class="tq">${n} ×</span><span class="card tc ${k}"><span class="ico">${iconSVG(k, 26)}</span><span class="lbl">${RES_NAME[k]}</span></span>`;
const tcards = (r) => RES.filter((k) => r[k] > 0).map((k) => tcard(k, r[k])).join('<span class="plus">+</span>');

function annHTML(e) {
  if (e.kind === 'trade') {
    return `<div class="kind">Schimb între jucători</div>
      <div class="tline">${tcards(e.aGives)}<span class="for">pentru</span>${tcards(e.bGives)}</div>`;
  }
  if (e.kind === 'bank') {
    const kind = e.via === 'bank' ? 'Schimb cu banca (4:1)' : e.via === 'any' ? 'Schimb prin port (3:1)' : `Schimb prin portul de ${RES_NAME[e.give].toLowerCase()} (2:1)`;
    return `<div class="kind">${kind}</div>
      <div class="tline">${tcard(e.give, e.n)}<span class="for">pentru</span>${tcard(e.get, 1)}</div>`;
  }
  if (e.kind === 'dev') {
    let detail = '';
    if (e.card === 'knight') detail = 'Mută hoțul și fură o carte';
    else if (e.card === 'roadBuilding') detail = e.n ? `Construiește ${e.n === 1 ? 'un drum gratuit' : e.n + ' drumuri gratuite'}` : 'Nu are unde construi drumuri';
    else if (e.card === 'yearOfPlenty') detail = `Ia din bancă ${bigRes(e.gain)}`;
    else if (e.card === 'monopoly') detail = `Ia de la toți ceilalți toate cărțile de ${RES_NAME[e.r].toLowerCase()}: ${bigOne(e.r, e.n)}`;
    return `<div class="kind">Carte de dezvoltare jucată</div>
      <div class="cardart ${e.card}"><div class="ico">${iconSVG(e.card, 46)}</div></div>
      <div class="title">${nm(e.p)} a jucat ${DEV_NAME[e.card]}</div>
      <div class="line">${detail}</div>`;
  }
  return '';
}

// Monopol: cartonașele zboară de la fiecare adversar spre jucătorul care a jucat cartea.
function flyCards(e) {
  const panels = document.querySelectorAll('#players .pl');
  const dest = e.p === me() ? document.querySelector(`#hand .card.${e.r}`) : panels[e.p];
  if (!dest) return;
  const d = dest.getBoundingClientRect();
  let delay = 900;
  for (const [i, c] of Object.entries(e.from || {})) {
    const src = panels[+i];
    if (!src || !c) continue;
    const s = src.getBoundingClientRect();
    for (let j = 0; j < Math.min(c, 6); j++) {
      const el = document.createElement('div');
      el.className = `card fly ${e.r}`;
      el.innerHTML = `<div class="ico">${iconSVG(e.r, 26)}</div>`;
      el.style.left = `${s.left + s.width / 2 - 22}px`;
      el.style.top = `${s.top + s.height / 2 - 31}px`;
      document.body.appendChild(el);
      const dx = d.left + d.width / 2 - (s.left + s.width / 2);
      const dy = d.top + d.height / 2 - (s.top + s.height / 2);
      const a = el.animate([
        { transform: 'translate(0,0) scale(.4) rotate(-20deg)', opacity: 0 },
        { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 140}px) scale(1.15) rotate(8deg)`, opacity: 1, offset: 0.5 },
        { transform: `translate(${dx}px, ${dy}px) scale(.55) rotate(0deg)`, opacity: 0.2 },
      ], { duration: 1300, delay, easing: 'cubic-bezier(.4,0,.3,1)', fill: 'both' });
      a.onfinish = () => el.remove();
      delay += 140;
    }
  }
}

// ------------------------------------------------------------------ mesaje
function toast(text, cls = '') {
  const t = document.createElement('div');
  t.className = 'toast ' + cls;
  t.textContent = text;
  $('#toasts').appendChild(t);
  setTimeout(() => t.remove(), cls === 'err' ? 3500 : 2600);
}


