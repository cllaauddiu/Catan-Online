// Animații 3D speciale pentru cărțile de dezvoltare.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { woodTexture } from './textures.js';

const TOP = 0.22;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const smooth = (u) => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };
const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o });
const shadows = (g) => g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
const faceYaw = (dx, dz) => -Math.atan2(dz, dx); // modelele privesc spre +x
const polar = (a, r) => V(Math.cos(a) * r, TOP, Math.sin(a) * r);

function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

// ------------------------------------------------------------------ modele
function makeHorse(coat = 0x6b4423) {
  const g = new THREE.Group();
  const brown = mat(coat, { roughness: 0.55 });
  const dark = mat(0x22170f);
  const add = (geo, m, x, y, z, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.z = rz; g.add(o); return o; };
  add(new THREE.CapsuleGeometry(0.075, 0.2, 6, 14), brown, 0, 0.25, 0, Math.PI / 2);
  add(new THREE.CylinderGeometry(0.036, 0.056, 0.18, 10), brown, 0.15, 0.33, 0, -0.65);
  add(new THREE.BoxGeometry(0.15, 0.06, 0.065), brown, 0.235, 0.395, 0, -0.5);
  add(new THREE.BoxGeometry(0.13, 0.03, 0.018), dark, 0.13, 0.37, 0, -0.65);
  for (const z of [0.018, -0.018]) add(new THREE.ConeGeometry(0.012, 0.045, 6), brown, 0.19, 0.445, z, -0.3);
  add(new THREE.CylinderGeometry(0.01, 0.032, 0.15, 6), dark, -0.21, 0.23, 0, 0.9);
  const legs = [];
  for (const [x, z, ph] of [[0.1, 0.045, 0], [0.1, -0.045, Math.PI], [-0.1, 0.045, Math.PI * 0.6], [-0.1, -0.045, Math.PI * 1.6]]) {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.21, z);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.015, 0.19, 6).translate(0, -0.095, 0), brown);
    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.022, 0.025, 6).translate(0, -0.19, 0), dark);
    pivot.add(leg, hoof);
    g.add(pivot);
    legs.push({ pivot, ph });
  }
  g.userData.legs = legs;
  shadows(g);
  return g;
}

function gallop(horse, t, amount = 1) {
  for (const l of horse.userData.legs) l.pivot.rotation.z = Math.sin(t * 17 + l.ph) * 0.6 * amount;
  horse.position.y = Math.abs(Math.sin(t * 17)) * 0.018 * amount;
}

function makeKnight(color) {
  const g = new THREE.Group();
  const metal = mat(0xb4bac1, { metalness: 0.85, roughness: 0.28 });
  const cloth = mat(color, { roughness: 0.75, side: THREE.DoubleSide });
  const wood = mat(0x6a4a2a);
  const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; };
  add(new THREE.BoxGeometry(0.07, 0.05, 0.15), cloth, -0.01, 0.31, 0);
  add(new THREE.CylinderGeometry(0.042, 0.052, 0.14, 10), metal, -0.01, 0.39, 0);
  add(new THREE.SphereGeometry(0.038, 14, 10), metal, -0.01, 0.49, 0);
  add(new THREE.BoxGeometry(0.012, 0.012, 0.05), mat(0x111111), 0.026, 0.49, 0);
  const plume = add(new THREE.ConeGeometry(0.016, 0.08, 8), cloth, -0.025, 0.55, 0);
  plume.rotation.z = 0.5;
  const cape = add(new THREE.PlaneGeometry(0.13, 0.17, 1, 4), cloth, -0.075, 0.37, 0);
  cape.rotation.y = Math.PI / 2;
  cape.rotation.x = 0.25;
  g.userData.cape = cape;
  const shield = add(new THREE.CylinderGeometry(0.058, 0.058, 0.012, 18), cloth, 0, 0.37, 0.065);
  shield.rotation.x = Math.PI / 2;
  add(new THREE.CylinderGeometry(0.03, 0.03, 0.014, 12), metal, 0, 0.37, 0.073).rotation.x = Math.PI / 2;
  const lance = add(new THREE.CylinderGeometry(0.006, 0.009, 0.55, 6), wood, 0.11, 0.43, -0.07);
  lance.rotation.z = -1.25;
  const flag = add(new THREE.PlaneGeometry(0.07, 0.04), cloth, 0.34, 0.52, -0.07);
  flag.rotation.z = -0.3;
  shadows(g);
  return g;
}

// ------------------------------------------------------------------ CAVALER
// Un cavaler călare intră în galop, înșfacă hoțul și fuge cu el de pe hartă.
export function knightAnim(sc, color) {
  const fromHex = sc.robberHex;
  if (fromHex === undefined || fromHex === null) return;
  const R = sc.robberPos(fromHex);
  let ang = Math.atan2(R.z, R.x);
  if (Math.hypot(R.x, R.z) < 0.6) ang = Math.random() * Math.PI * 2;
  const S = polar(ang + 0.25, 5.2);
  const dir = R.clone().sub(S).setY(0).normalize();
  const stop = R.clone().addScaledVector(dir, -0.55);
  stop.y = TOP;
  const X = polar(ang + Math.PI * 0.75, 9);

  const grp = new THREE.Group();
  const horse = makeHorse(0xe6e1d6); // cal alb — contrastează cu hoțul negru
  const rider = makeKnight(color);
  grp.add(horse, rider);
  grp.scale.setScalar(2.5);
  grp.position.copy(S);
  grp.rotation.y = faceYaw(dir.x, dir.z);
  sc.scene.add(grp);

  sc.robberMode = 'carried';
  sc.robberTakenFrom = fromHex;
  const robberStart = sc.robber.position.clone();
  const hand = V(0.08, 0.36, 0.1);
  const t0 = sc.clock.elapsedTime;
  const dust = dustEmitter(sc);

  sc.anims.push((t, dt) => {
    const k = t - t0;
    rider.userData.cape.rotation.x = 0.25 + Math.sin(t * 12) * 0.15;
    if (k < 1.6) {
      grp.position.lerpVectors(S, stop, 1 - Math.pow(1 - k / 1.6, 2));
      gallop(horse, t, 1 - smooth((k - 1.2) / 0.4) * 0.8);
      rider.position.y = horse.position.y;
      dust(grp.position, dt, 1);
    } else if (k < 2.3) {
      grp.position.copy(stop);
      gallop(horse, t, 0.12);
      const u = smooth((k - 1.6) / 0.7);
      grp.updateMatrixWorld();
      const handW = grp.localToWorld(hand.clone());
      const arc = V(0, Math.sin(u * Math.PI) * 0.4, 0);
      sc.robber.position.lerpVectors(robberStart, handW, u).add(arc);
      sc.robber.scale.setScalar(1.75 * (1 - 0.5 * u));
      sc.robber.rotation.z = u * 0.5;
    } else if (k < 4.8) {
      const u = (k - 2.3) / 2.5;
      const want = faceYaw(X.x - stop.x, X.z - stop.z);
      grp.rotation.y = lerpAngle(grp.rotation.y, want, Math.min(1, dt * 6));
      grp.position.lerpVectors(stop, X, u * u);
      gallop(horse, t, 1);
      rider.position.y = horse.position.y;
      grp.updateMatrixWorld();
      sc.robber.position.copy(grp.localToWorld(hand.clone()));
      sc.robber.rotation.z = 0.5 + Math.sin(t * 17) * 0.15;
      dust(grp.position, dt, 1);
      if (k > 4.2) grp.scale.setScalar(2.5 * (1 - (k - 4.2) / 0.6));
    } else {
      sc.scene.remove(grp);
      sc.robber.visible = false;
      sc.robber.rotation.z = 0;
      sc.robber.scale.setScalar(1.75);
      sc.robberAway();
      return false;
    }
    return true;
  });
}

// praf ridicat de copite
function dustEmitter(sc) {
  let acc = 0;
  const geo = new THREE.SphereGeometry(0.05, 8, 6);
  return (pos, dt, rate) => {
    acc += dt * 18 * rate;
    while (acc > 1) {
      acc--;
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xcdb48a, transparent: true, opacity: 0.55, roughness: 1, depthWrite: false }));
      m.position.set(pos.x + (Math.random() - 0.5) * 0.2, pos.y + 0.03, pos.z + (Math.random() - 0.5) * 0.2);
      sc.scene.add(m);
      const b = sc.clock.elapsedTime;
      sc.anims.push((t) => {
        const k = (t - b) / 0.9;
        m.scale.setScalar(1 + k * 2.2);
        m.position.y += 0.004;
        m.material.opacity = 0.55 * (1 - k);
        if (k >= 1) { sc.scene.remove(m); m.material.dispose(); return false; }
        return true;
      });
    }
  };
}

// ------------------------------------------------------------------ CONSTRUCȚIE DE DRUMURI
// O căruță cu bușteni și cărămizi traversează insula și lasă drumuri strălucitoare în urmă.
export function wagonAnim(sc, color) {
  const ang = Math.random() * Math.PI * 2;
  const off = V(-Math.sin(ang), 0, Math.cos(ang)).multiplyScalar(0.9);
  const S = polar(ang, 5.6).add(off);
  const E = polar(ang + Math.PI, 5.6).add(off);
  const dir = E.clone().sub(S).normalize();
  const yaw = faceYaw(dir.x, dir.z);

  const grp = new THREE.Group();
  const horse = makeHorse(0x8a5a32);
  horse.position.x = 0.42;
  grp.add(horse);
  const woodM = new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.85 });
  const darkW = mat(0x3b2a1a);
  const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); grp.add(o); return o; };
  add(new THREE.BoxGeometry(0.36, 0.035, 0.22), woodM, 0, 0.12, 0);
  for (const z of [0.105, -0.105]) add(new THREE.BoxGeometry(0.36, 0.06, 0.012), woodM, 0, 0.16, z);
  add(new THREE.BoxGeometry(0.012, 0.06, 0.22), woodM, -0.175, 0.16, 0);
  const wheels = [];
  for (const [x, z] of [[0.11, 0.125], [0.11, -0.125], [-0.11, 0.125], [-0.11, -0.125]]) {
    const w = add(new THREE.CylinderGeometry(0.065, 0.065, 0.02, 14), darkW, x, 0.065, z);
    w.rotation.x = Math.PI / 2;
    add(new THREE.BoxGeometry(0.11, 0.014, 0.03), woodM, x, 0.065, z).userData.spoke = true;
    wheels.push(w);
  }
  for (const z of [0.05, -0.05]) add(new THREE.BoxGeometry(0.3, 0.012, 0.012), woodM, 0.31, 0.22, z);
  const logM = mat(0x6e4a2b);
  for (const [y, z] of [[0.165, -0.05], [0.165, 0], [0.165, 0.05], [0.205, -0.025], [0.205, 0.025]]) {
    const l = add(new THREE.CylinderGeometry(0.024, 0.024, 0.3, 8), logM, -0.03, y, z);
    l.rotation.z = Math.PI / 2;
  }
  const brickM = mat(0xa9432a, { roughness: 0.85 });
  for (let i = 0; i < 4; i++) add(new THREE.BoxGeometry(0.05, 0.022, 0.03), brickM, 0.12, 0.15 + i * 0.023, (i % 2) * 0.03 - 0.015);
  const cloth = mat(color, { side: THREE.DoubleSide });
  add(new THREE.CylinderGeometry(0.03, 0.04, 0.09, 8), cloth, 0.14, 0.24, 0.06);
  add(new THREE.SphereGeometry(0.028, 10, 8), mat(0xe0b088), 0.14, 0.31, 0.06);
  add(new THREE.CylinderGeometry(0.005, 0.005, 0.18, 6), darkW, -0.17, 0.24, -0.09);
  const flag = add(new THREE.PlaneGeometry(0.07, 0.045), cloth, -0.135, 0.305, -0.09);
  shadows(grp);
  grp.scale.setScalar(2.2);
  grp.rotation.y = yaw;
  grp.position.copy(S);
  sc.scene.add(grp);

  const roadGeo = new RoundedBoxGeometry(0.62, 0.085, 0.125, 2, 0.025);
  const t0 = sc.clock.elapsedTime;
  const D = 5.5;
  let lastDrop = 0;
  const dust = dustEmitter(sc);
  sc.anims.push((t, dt) => {
    const k = t - t0;
    const u = Math.min(1, k / D);
    grp.position.lerpVectors(S, E, u);
    grp.position.y = TOP + Math.sin(t * 25) * 0.006;
    gallop(horse, t, 0.75);
    horse.position.x = 0.42;
    for (const w of wheels) w.rotation.y += dt * 9;
    grp.children.forEach((c) => { if (c.userData.spoke) c.rotation.z += dt * 9; });
    flag.rotation.y = Math.sin(t * 9) * 0.4;
    dust(grp.position, dt, 0.5);
    // drumuri-fantomă de culoarea jucătorului lăsate în urmă
    if (k - lastDrop > 0.32 && u > 0.08 && u < 0.92) {
      lastDrop = k;
      const m = new THREE.Mesh(roadGeo, new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.9, emissive: color, emissiveIntensity: 0.6 }));
      const back = grp.position.clone().addScaledVector(dir, -0.45);
      m.position.set(back.x, TOP + 0.05, back.z);
      m.rotation.y = yaw;
      sc.scene.add(m);
      const b = t;
      sc.anims.push((tt) => {
        const q = (tt - b) / 1.8;
        m.scale.set(Math.min(1, q * 6), 1, 1);
        m.material.opacity = 0.9 * (1 - Math.max(0, q - 0.3) / 0.7);
        m.material.emissiveIntensity = 0.6 * (1 - q);
        if (q >= 1) { sc.scene.remove(m); m.material.dispose(); return false; }
        return true;
      });
    }
    if (k > D - 0.5) grp.scale.setScalar(2.2 * Math.max(0, (D - k) / 0.5));
    if (k >= D) { sc.scene.remove(grp); return false; }
    return true;
  });
}

// ------------------------------------------------------------------ ANUL BELȘUGULUI
// Resursele alese plouă din cer peste insulă, într-o lumină aurie.
const ITEM = {
  wood: () => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.24, 8), mat(0x6e4a2b)); m.rotation.z = Math.PI / 2; return wrap(m, 0.04); },
  brick: () => wrap(new THREE.Mesh(new RoundedBoxGeometry(0.15, 0.055, 0.075, 1, 0.01), mat(0xb24a2c)), 0.03),
  sheep: () => {
    const g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 9), mat(0xf3f0e6, { roughness: 1 }));
    b.scale.set(1.35, 1, 1);
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), mat(0x2a2420));
    h.position.set(0.1, 0.03, 0);
    g.add(b, h);
    return wrap(g, 0.07);
  },
  wheat: () => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.22, 8), mat(0xe0b23a)));
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.008, 6, 12), mat(0x8a6a1c));
    band.rotation.x = Math.PI / 2;
    g.add(band);
    return wrap(g, 0.05);
  },
  ore: () => wrap(new THREE.Mesh(new THREE.DodecahedronGeometry(0.075, 0), mat(0x7d848c, { flatShading: true, metalness: 0.35, roughness: 0.5 })), 0.06),
};
const ITEM_SCALE = 1.8;
function wrap(o, rest) { const g = new THREE.Group(); g.add(o); g.scale.setScalar(ITEM_SCALE); g.userData.rest = rest * ITEM_SCALE; shadows(g); return g; }

export function plentyAnim(sc, gain) {
  const types = Object.keys(gain || {}).filter((k) => gain[k] > 0 && ITEM[k]);
  if (!types.length) return;
  const light = new THREE.PointLight(0xffc86a, 0, 14, 1.5);
  light.position.set(0, 3, 0.5);
  sc.scene.add(light);
  const items = [];
  for (let i = 0; i < 40; i++) {
    const o = ITEM[types[i % types.length]]();
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 3.1;
    o.position.set(Math.cos(a) * r, 4 + Math.random() * 4, Math.sin(a) * r);
    o.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    o.userData.v = 0;
    o.userData.spin = V(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(8);
    o.userData.bounces = 0;
    sc.scene.add(o);
    items.push(o);
  }
  const t0 = sc.clock.elapsedTime;
  sc.anims.push((t, dt) => {
    const k = t - t0;
    light.intensity = 9 * Math.sin(Math.min(1, k / 4) * Math.PI);
    for (const o of items) {
      const floor = TOP + o.userData.rest;
      o.userData.v -= 9 * dt;
      o.position.y += o.userData.v * dt;
      if (o.position.y < floor) {
        o.position.y = floor;
        o.userData.v = -o.userData.v * 0.35;
        o.userData.spin.multiplyScalar(0.4);
        if (Math.abs(o.userData.v) < 0.3) o.userData.v = 0;
      }
      o.rotation.x += o.userData.spin.x * dt;
      o.rotation.y += o.userData.spin.y * dt;
      o.rotation.z += o.userData.spin.z * dt;
      if (k > 3.4) o.scale.setScalar(ITEM_SCALE * Math.max(0.001, 1 - (k - 3.4) / 0.6));
    }
    if (k >= 4) {
      items.forEach((o) => sc.scene.remove(o));
      sc.scene.remove(light);
      return false;
    }
    return true;
  });
}

// ------------------------------------------------------------------ MONOPOL
// O coroană de aur coboară peste insulă și se rotește, apoi se ridică.
export function crownAnim(sc) {
  const gold = new THREE.MeshStandardMaterial({ color: 0xf2c14e, metalness: 1, roughness: 0.22, side: THREE.DoubleSide });
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.54, 0.3, 40, 1, true), gold));
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.545, 0.03, 8, 40), gold);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = -0.15;
  g.add(rim);
  const gems = [0xc0392b, 0x2a5fc4, 0x2e8b57];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.26, 8), gold);
    spike.position.set(Math.cos(a) * 0.585, 0.28, Math.sin(a) * 0.585);
    g.add(spike);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), gold);
    ball.position.set(Math.cos(a) * 0.585, 0.43, Math.sin(a) * 0.585);
    g.add(ball);
    const gem = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), new THREE.MeshStandardMaterial({ color: gems[i % 3], metalness: 0.2, roughness: 0.1, emissive: gems[i % 3], emissiveIntensity: 0.35 }));
    gem.position.set(Math.cos(a) * 0.6, 0, Math.sin(a) * 0.6);
    gem.scale.set(1, 1.3, 0.6);
    gem.lookAt(0, 0, 0);
    g.add(gem);
  }
  shadows(g);
  g.scale.setScalar(1.3);
  sc.scene.add(g);
  const light = new THREE.PointLight(0xffd27a, 0, 12, 1.5);
  sc.scene.add(light);
  const t0 = sc.clock.elapsedTime;
  sc.anims.push((t) => {
    const k = t - t0;
    let y;
    if (k < 1.3) y = 6 - 4.4 * smooth(k / 1.3);
    else if (k < 3.3) y = 1.6 + Math.sin((k - 1.3) * 3) * 0.08;
    else y = 1.6 + Math.pow((k - 3.3) / 0.9, 2) * 5;
    g.position.set(0, y, 0.3);
    g.rotation.y = k * 1.6;
    g.rotation.z = Math.sin(k * 2) * 0.08;
    light.position.set(0, y + 0.6, 0.8);
    light.intensity = 8 * Math.sin(Math.min(1, k / 4.2) * Math.PI);
    if (k >= 4.2) { sc.scene.remove(g); sc.scene.remove(light); return false; }
    return true;
  });
}
