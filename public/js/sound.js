// Efecte sonore discrete, sintetizate cu Web Audio (fără fișiere audio).
// Se pot opri din butonul 🔊 / 🔇 sau cu tasta M; alegerea se păstrează în localStorage.

let ctx = null, master = null, noiseBuf = null;
let enabled = localStorage.getItem('hx_sound') !== 'off';
const VOLUME = 0.55; // volum general — intenționat discret
const listeners = new Set();

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = VOLUME;
    master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}
// browserele pornesc audio doar după o interacțiune a utilizatorului
const unlock = () => { if (enabled) ac(); };
window.addEventListener('pointerdown', unlock, { capture: true });
window.addEventListener('keydown', unlock, { capture: true });

export const soundOn = () => enabled;
export function setSound(on) {
  enabled = !!on;
  localStorage.setItem('hx_sound', enabled ? 'on' : 'off');
  if (enabled) ac();
  listeners.forEach((f) => f(enabled));
}
export const toggleSound = () => setSound(!enabled);
export const onSoundChange = (f) => { listeners.add(f); f(enabled); };

// ------------------------------------------------------------------ primitive
function tone(f, t, dur, { type = 'sine', vol = 0.1, f2 = null, attack = 0.008 } = {}) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function noise(t, dur, { vol = 0.08, freq = 2000, q = 1, type = 'bandpass', f2 = null, attack = 0.004 } = {}) {
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  const fl = ctx.createBiquadFilter();
  fl.type = type;
  fl.frequency.setValueAtTime(freq, t);
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
  fl.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  s.connect(fl).connect(g).connect(master);
  s.start(t, Math.random() * 0.5);
  s.stop(t + dur + 0.05);
}

// bătaie de lemn (piesă pusă pe tablă)
function knock(t, f = 180, vol = 0.22) {
  tone(f, t, 0.12, { type: 'triangle', vol, f2: f * 0.6, attack: 0.002 });
  noise(t, 0.04, { vol: vol * 0.5, freq: 1800, q: 1.5, attack: 0.001 });
}

// ------------------------------------------------------------------ efecte
const FX = {
  // zarurile se rostogolesc: câteva ciocăniri scurte, apoi două opriri
  dice(t) {
    let x = t;
    for (let i = 0; i < 7; i++) {
      x += 0.035 + Math.random() * 0.05;
      noise(x, 0.035, { vol: 0.07 + Math.random() * 0.04, freq: 2500 + Math.random() * 1800, q: 4, attack: 0.001 });
      tone(700 + Math.random() * 500, x, 0.03, { type: 'triangle', vol: 0.025, attack: 0.001 });
    }
    knock(x + 0.09, 320, 0.1);
    knock(x + 0.17, 290, 0.08);
  },
  road(t) { knock(t, 210, 0.16); },
  settlement(t) { knock(t, 170, 0.2); knock(t + 0.08, 150, 0.1); },
  city(t) {
    knock(t, 150, 0.2);
    knock(t + 0.09, 135, 0.14);
    tone(784, t + 0.17, 0.5, { vol: 0.035 });
    tone(1175, t + 0.22, 0.5, { vol: 0.025 });
  },
  // carte trasă / primită: foșnet de hârtie
  card(t) { noise(t, 0.14, { vol: 0.07, freq: 4500, f2: 1800, q: 0.8, attack: 0.01 }); },
  cards(t, n = 2) {
    for (let i = 0; i < Math.min(n, 4); i++) FX.card(t + i * 0.07);
  },
  // e rândul tău: clopoțel blând
  turn(t) {
    tone(660, t, 0.55, { vol: 0.07 });
    tone(990, t + 0.13, 0.7, { vol: 0.055 });
  },
  // ofertă nouă de schimb
  offer(t) {
    tone(880, t, 0.18, { vol: 0.05 });
    tone(1100, t + 0.08, 0.25, { vol: 0.04 });
  },
  // schimb încheiat
  trade(t) {
    FX.card(t);
    tone(523, t + 0.04, 0.3, { vol: 0.05 });
    tone(784, t + 0.13, 0.4, { vol: 0.045 });
  },
  // confirmare „ține apăsat”
  confirm(t) { tone(1046, t, 0.15, { vol: 0.05, type: 'triangle' }); },
  decline(t) { tone(330, t, 0.18, { vol: 0.05, type: 'triangle', f2: 250 }); },
  // hoțul: bufnitură grea + notă joasă
  robber(t) {
    tone(90, t, 0.35, { type: 'sine', vol: 0.22, f2: 50, attack: 0.003 });
    noise(t, 0.12, { vol: 0.06, freq: 400, type: 'lowpass' });
    tone(220, t + 0.12, 0.45, { vol: 0.035, type: 'triangle', f2: 196 });
  },
  steal(t) { noise(t, 0.22, { vol: 0.08, freq: 1200, f2: 5000, q: 1.2, attack: 0.02 }); },
  dev(t) {
    [988, 1319, 1568, 1976].forEach((f, i) => tone(f, t + i * 0.06, 0.4, { vol: 0.03 }));
  },
  win(t) {
    [523, 659, 784, 1046].forEach((f, i) => tone(f, t + i * 0.13, 0.7, { vol: 0.08 }));
  },
  click(t) { tone(1500, t, 0.03, { type: 'triangle', vol: 0.02, attack: 0.001 }); },
};

const lastPlayed = {};
export function sfx(name, arg) {
  if (!enabled || !FX[name]) return;
  if (!ac() || ctx.state !== 'running') return;
  // evită suprapunerea aceluiași sunet de mai multe ori în același moment
  const now = performance.now();
  if (lastPlayed[name] && now - lastPlayed[name] < 60) return;
  lastPlayed[name] = now;
  try { FX[name](ctx.currentTime + 0.01, arg); } catch {}
}
