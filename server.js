// Server: fișiere statice + camere de joc prin WebSocket.
import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { randomBytes } from 'crypto';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';
import { createGame, act, viewFor } from './server/game.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const COLORS = ['red', 'blue', 'white', 'orange'];

const MOUNTS = [
  ['/vendor/three/', path.join(ROOT, 'node_modules', 'three')],
  ['/shared/', path.join(ROOT, 'shared')],
  ['/', path.join(ROOT, 'public')],
];
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
};

const server = http.createServer((req, res) => {
  let url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (url === '/') url = '/index.html';
  for (const [prefix, dir] of MOUNTS) {
    if (!url.startsWith(prefix)) continue;
    const file = path.normalize(path.join(dir, url.slice(prefix.length)));
    if (!file.startsWith(dir)) break;
    fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(404);
        res.end('404');
        return;
      }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
        'Cache-Control': prefix === '/vendor/three/' ? 'public, max-age=86400' : 'no-cache',
      });
      res.end(data);
    });
    return;
  }
  res.writeHead(404);
  res.end('404');
});

// ------------------------------------------------------------------ camere
const rooms = new Map();

function newCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  for (;;) {
    let c = '';
    for (let i = 0; i < 5; i++) c += A[Math.floor(Math.random() * A.length)];
    if (!rooms.has(c)) return c;
  }
}

function send(ws, msg) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
}

function broadcast(room) {
  room.touched = Date.now();
  room.players.forEach((pl, i) => {
    if (!pl.ws) return;
    send(pl.ws, {
      t: 'state',
      code: room.code,
      you: i,
      host: room.host,
      lobby: room.players.map((x) => ({ name: x.name, color: x.color, online: !!x.ws })),
      chat: room.chat.slice(-60),
      game: room.game ? viewFor(room.game, i) : null,
    });
  });
}

function cleanName(n) {
  n = String(n || '').replace(/[<>@]/g, '').trim().slice(0, 18);
  return n || 'Jucător';
}

function addPlayer(room, name, ws) {
  const used = room.players.map((p) => p.color);
  const pl = {
    token: randomBytes(12).toString('hex'),
    name: cleanName(name),
    color: COLORS.find((c) => !used.includes(c)),
    ws,
  };
  room.players.push(pl);
  return pl;
}

const wss = new WebSocketServer({ server, maxPayload: 64 * 1024 });

wss.on('connection', (ws) => {
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  let room = null;
  let me = null;

  const err = (m) => send(ws, { t: 'error', msg: m });
  const seat = () => (room && me ? room.players.indexOf(me) : -1);

  ws.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;

    if (m.t === 'create') {
      if (room) return;
      room = { code: newCode(), players: [], host: 0, game: null, chat: [], touched: Date.now() };
      rooms.set(room.code, room);
      me = addPlayer(room, m.name, ws);
      send(ws, { t: 'joined', code: room.code, token: me.token });
      broadcast(room);
      return;
    }

    if (m.t === 'join') {
      if (room) return;
      const r = rooms.get(String(m.code || '').toUpperCase().trim());
      if (!r) return err('Camera nu există. Verifică codul.');
      const back = m.token && r.players.find((p) => p.token === m.token);
      if (back) {
        if (back.ws && back.ws !== ws) { try { back.ws.close(); } catch {} }
        back.ws = ws;
        room = r;
        me = back;
      } else {
        if (r.game) return err('Jocul a început deja în această cameră.');
        if (r.players.length >= 4) return err('Camera este plină (maximum 4 jucători).');
        room = r;
        me = addPlayer(r, m.name, ws);
      }
      send(ws, { t: 'joined', code: room.code, token: me.token });
      broadcast(room);
      return;
    }

    if (!room || !me) return;
    const i = seat();

    switch (m.t) {
      case 'color': {
        if (room.game) return;
        if (!COLORS.includes(m.color)) return;
        if (room.players.some((p) => p !== me && p.color === m.color)) return err('Culoare ocupată.');
        me.color = m.color;
        break;
      }
      case 'rename': {
        if (room.game) return;
        me.name = cleanName(m.name);
        break;
      }
      case 'leave': {
        if (room.game) return;
        room.players.splice(i, 1);
        if (!room.players.length) { rooms.delete(room.code); room = null; me = null; return; }
        if (room.host >= room.players.length || room.host === i) room.host = 0;
        else if (room.host > i) room.host--;
        const r = room;
        room = null;
        me = null;
        send(ws, { t: 'left' });
        broadcast(r);
        return;
      }
      case 'start': {
        if (room.game) return;
        if (i !== room.host) return err('Doar gazda poate porni jocul.');
        if (room.players.length < 3 || room.players.length > 4) return err('Jocul se joacă în 3 sau 4 jucători.');
        room.game = createGame(room.players.map((p) => ({ name: p.name, color: p.color })));
        break;
      }
      case 'reset': {
        if (!room.game || room.game.phase !== 'over') return;
        if (i !== room.host) return err('Doar gazda poate porni un joc nou.');
        room.game = null;
        break;
      }
      case 'action': {
        if (!room.game) return;
        const e = act(room.game, i, m.a);
        if (e) return err(e);
        break;
      }
      case 'chat': {
        const text = String(m.text || '').trim().slice(0, 300);
        if (!text) return;
        room.chat.push({ p: i, text, at: Date.now() });
        if (room.chat.length > 200) room.chat.splice(0, room.chat.length - 200);
        break;
      }
      default:
        return;
    }
    broadcast(room);
  });

  ws.on('close', () => {
    if (room && me && me.ws === ws) {
      me.ws = null;
      broadcast(room);
    }
  });
});

// păstrează conexiunile vii și curăță camerele abandonate (24h)
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false;
    ws.ping();
  }
  const now = Date.now();
  for (const [code, r] of rooms) {
    if (r.players.every((p) => !p.ws) && now - r.touched > 24 * 3600 * 1000) rooms.delete(code);
  }
}, 30000);

server.listen(PORT, '0.0.0.0', () => {
  console.log('\n  Hexterra rulează!\n');
  console.log(`  Pe acest calculator:   http://localhost:${PORT}`);
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family === 'IPv4' && !a.internal) console.log(`  În rețeaua locală:     http://${a.address}:${PORT}`);
    }
  }
  console.log('\n  Pentru prieteni prin internet, vezi README.md (secțiunea „Joc online”).\n');
});
