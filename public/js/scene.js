// Scena 3D: insula, apa, cerul, tabla, piesele și interacțiunea cu mouse-ul.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { Water } from 'three/addons/objects/Water.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GEO_BASE, geoFor } from '/shared/board.js';
import { terrainTextures, numberTexture, harborTexture, waterNormals, woodTexture, fbm } from './textures.js';
import { knightAnim, wagonAnim, plentyAnim, crownAnim } from './devanims.js';

export const PLAYER_COLORS = {
  red: '#c62f22', blue: '#2a5fc4', white: '#efebe0', orange: '#e47b16', green: '#2f9a3c', brown: '#7a4a24',
};
export const COLOR_NAMES = { red: 'Roșu', blue: 'Albastru', white: 'Alb', orange: 'Portocaliu', green: 'Verde', brown: 'Maro' };

const BOAT_SPOTS = [[7.2, 2.8, 0.6], [-6.6, -3.4, 2.2], [1.5, -7.4, 4.1]];

// Teme pentru apă și cer. „classic” păstrează exact aspectul inițial.
const THEMES = {
  classic: {
    elev: 36, azim: 145, turbidity: 5, rayleigh: 1.4, mie: 0.004, mieG: 0.86, clouds: 0.32, cloudDensity: 0.45,
    water: 0x1d7a8c, sunColor: 0xfff4e0, distortion: 1.2, speed: 0.35,
    light: 0xfff0d8, lightI: 2.6, hemiSky: 0xcfe4ff, hemiGround: 0x6b5a3e, hemiI: 0.3, exposure: 0.5, env: 0.55,
  },
  // lagună tropicală: soare sus, cer limpede, apă turcoaz deschis și liniștită
  tropical: {
    elev: 58, azim: 130, turbidity: 2, rayleigh: 0.7, mie: 0.003, mieG: 0.85, clouds: 0.15, cloudDensity: 0.35,
    water: 0x10b5ae, sunColor: 0xffffff, distortion: 0.7, speed: 0.25,
    light: 0xfffaf0, lightI: 2.9, hemiSky: 0xd8f4ff, hemiGround: 0x7a6a48, hemiI: 0.35, exposure: 0.56, env: 0.6,
  },
  // furtună: cer înnorat, apă bleumarin întunecată și agitată
  storm: {
    elev: 32, azim: 160, turbidity: 14, rayleigh: 3.2, mie: 0.025, mieG: 0.7, clouds: 0.9, cloudDensity: 0.85,
    water: 0x0a2236, sunColor: 0x8a9bb0, distortion: 3.6, speed: 0.85,
    light: 0xd0dae6, lightI: 1.7, hemiSky: 0x9aaabb, hemiGround: 0x4a4a48, hemiI: 0.5, exposure: 0.48, env: 0.45,
  },
  // apus: soare jos, lumină caldă, apă violet-albastră cu reflexii aurii
  sunset: {
    elev: 9, azim: 205, turbidity: 8, rayleigh: 2.8, mie: 0.008, mieG: 0.93, clouds: 0.35, cloudDensity: 0.5,
    water: 0x2a3560, sunColor: 0xffa860, distortion: 1.5, speed: 0.3,
    light: 0xffb47a, lightI: 2.5, hemiSky: 0xffc8a0, hemiGround: 0x4a3a5e, hemiI: 0.45, exposure: 0.6, env: 0.6,
  },
};

const TOP = 0.22;
const TILE_R = 0.955;
const APOTHEM = Math.sqrt(3) / 2;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// verifică dacă un punct (relativ la centru) este în interiorul hexagonului (cu vârf spre ±z)
function insideHex(x, z, scale) {
  const a = APOTHEM * scale;
  for (const ang of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
    if (Math.abs(x * Math.cos(ang) + z * Math.sin(ang)) > a) return false;
  }
  return true;
}

function randomInHex(r, scale, minR) {
  for (let i = 0; i < 200; i++) {
    const x = (r() * 2 - 1) * scale, z = (r() * 2 - 1) * scale;
    if (Math.hypot(x, z) >= minR && insideHex(x, z, scale)) return [x, z];
  }
  return [scale * 0.6, 0];
}

const ease = (t) => 1 - Math.pow(1 - t, 3);

export class BoardScene {
  constructor(el) {
    this.el = el;
    this.onPick = null;
    this.anims = [];
    this.pieceMeshes = new Map();
    this.hintObjs = [];
    this.hover = null;
    this.tokenMats = {};
    this.clock = new THREE.Clock();
    this.boardKey = null;
    this.hintColor = '#ffffff';
    this.geo = GEO_BASE;
    this.sizeK = 1; // 1 = tabla de bază; > 1 pentru tabla extensiei 5–6
    this.clampR = 4;

    const R = (this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }));
    R.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    R.setSize(el.clientWidth, el.clientHeight);
    R.shadowMap.enabled = true;
    R.shadowMap.type = THREE.PCFSoftShadowMap;
    R.toneMapping = THREE.ACESFilmicToneMapping;
    R.toneMappingExposure = 0.5;
    el.appendChild(R.domElement);

    const S = (this.scene = new THREE.Scene());
    const cam = (this.camera = new THREE.PerspectiveCamera(36, el.clientWidth / el.clientHeight, 0.1, 6000));
    cam.position.set(0, 11, 9.5);

    const C = (this.controls = new OrbitControls(cam, R.domElement));
    C.target.set(0, 0, 0.4);
    C.enableDamping = true;
    C.dampingFactor = 0.08;
    C.minDistance = 4.5;
    C.maxDistance = 22;
    C.maxPolarAngle = 1.22;
    C.minPolarAngle = 0.12;
    C.screenSpacePanning = false;
    C.addEventListener('change', () => {
      const t = C.target;
      const d = Math.hypot(t.x, t.z);
      if (d > this.clampR) { t.x *= this.clampR / d; t.z *= this.clampR / d; }
      t.y = 0;
    });

    // --- cer + mediu
    const sun = (this.sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 36), THREE.MathUtils.degToRad(145)));
    const makeSky = () => {
      const sky = new Sky();
      sky.scale.setScalar(4000);
      const u = sky.material.uniforms;
      u.turbidity.value = 5;
      u.rayleigh.value = 1.4;
      u.mieCoefficient.value = 0.004;
      u.mieDirectionalG.value = 0.86;
      u.sunPosition.value.copy(sun);
      if (u.cloudCoverage) u.cloudCoverage.value = 0.32;
      if (u.cloudDensity) u.cloudDensity.value = 0.45;
      return sky;
    };
    this.sky = makeSky();
    S.add(this.sky);
    const pm = (this.pmrem = new THREE.PMREMGenerator(R));
    const envScene = (this.envScene = new THREE.Scene());
    this.envSky = makeSky();
    envScene.add(this.envSky);
    S.environment = pm.fromScene(envScene, 0.02).texture;
    S.environmentIntensity = 0.55;
    this.theme = 'classic';
    this.waterSpeed = 0.35;

    const light = (this.light = new THREE.DirectionalLight(0xfff0d8, 2.6));
    light.position.copy(sun).multiplyScalar(20);
    light.castShadow = true;
    light.shadow.mapSize.set(2048, 2048);
    const sc = light.shadow.camera;
    sc.left = -7.5; sc.right = 7.5; sc.top = 7.5; sc.bottom = -7.5; sc.near = 1; sc.far = 50;
    light.shadow.bias = -0.0004;
    light.shadow.normalBias = 0.015;
    light.shadow.radius = 3;
    S.add(light);
    S.add((this.hemi = new THREE.HemisphereLight(0xcfe4ff, 0x6b5a3e, 0.3)));

    // --- apă
    const water = (this.water = new Water(new THREE.PlaneGeometry(1200, 1200), {
      textureWidth: 1024,
      textureHeight: 1024,
      waterNormals: waterNormals(),
      sunDirection: sun.clone(),
      sunColor: 0xfff4e0,
      waterColor: 0x1d7a8c,
      distortionScale: 1.2,
      fog: false,
    }));
    water.material.uniforms.size.value = 7;
    water.rotation.x = -Math.PI / 2;
    water.position.y = -0.09;
    S.add(water);

    // --- insula (plajă)
    this.island = this.makeIsland();
    S.add(this.island);

    this.boardGroup = new THREE.Group();
    this.pieceGroup = new THREE.Group();
    this.hintGroup = new THREE.Group();
    S.add(this.boardGroup, this.pieceGroup, this.hintGroup);
    this.makeBoats();

    this.robber = this.makeRobber();
    this.robber.visible = false;
    S.add(this.robber);

    // --- interacțiune
    this.ray = new THREE.Raycaster();
    this.mouse = new THREE.Vector2();
    let down = null;
    const dom = R.domElement;
    dom.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
    dom.addEventListener('pointerup', (e) => {
      if (!down) return;
      const moved = Math.hypot(e.clientX - down[0], e.clientY - down[1]);
      down = null;
      if (moved > 6) return;
      const hit = this.pickAt(e);
      if (hit && this.onPick) this.onPick(hit.userData.kind, hit.userData.id);
    });
    dom.addEventListener('pointermove', (e) => {
      const hit = this.pickAt(e);
      if (hit !== this.hover) {
        if (this.hover) this.styleHint(this.hover, false);
        this.hover = hit;
        if (hit) this.styleHint(hit, true);
        dom.style.cursor = hit ? 'pointer' : '';
      }
    });
    window.addEventListener('resize', () => this.resize());

    R.setAnimationLoop(() => this.frame());
  }

  resize() {
    const w = this.el.clientWidth, h = this.el.clientHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  pickAt(e) {
    if (!this.hintObjs.length) return null;
    const r = this.renderer.domElement.getBoundingClientRect();
    this.mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.mouse, this.camera);
    const hits = this.ray.intersectObjects(this.hintObjs, false);
    if (!hits.length) return null;
    // preferă intersecțiile și laturile în fața hexagoanelor
    hits.sort((a, b) => (a.object.userData.kind === 'h') - (b.object.userData.kind === 'h') || a.distance - b.distance);
    return hits[0].object;
  }

  frame() {
    const dt = Math.min(this.clock.getDelta(), 0.1);
    const t = this.clock.elapsedTime;
    this.water.material.uniforms.time.value += dt * this.waterSpeed;
    if (this.sky.material.uniforms.time) this.sky.material.uniforms.time.value = t;
    this.controls.update();
    // animațiile pornite din interiorul altor animații (praf, drumuri-fantomă, căderea hoțului)
    // sunt adăugate în lista nouă și nu se pierd
    const running = this.anims;
    this.anims = [];
    const kept = running.filter((a) => a(t, dt) !== false);
    this.anims = kept.concat(this.anims);
    for (const h of this.hintObjs) {
      if (h === this.hover) continue;
      const s = 1 + 0.12 * Math.sin(t * 4 + h.userData.id);
      if (h.userData.kind !== 'h') h.scale.setScalar(s);
      else h.material.opacity = 0.1 + 0.08 * (0.5 + 0.5 * Math.sin(t * 3));
    }
    for (const b of this.boats || []) {
      b.position.y = -0.09 + Math.sin(t * 1.3 + b.userData.ph) * 0.015;
      b.rotation.z = Math.sin(t * 1.1 + b.userData.ph) * 0.05;
    }
    this.renderer.render(this.scene, this.camera);
  }

  // ------------------------------------------------------------ tema apei / cerului (aleasă de gazdă)
  setTheme(name) {
    const T = THEMES[name];
    if (!T || name === this.theme) return;
    this.theme = name;
    const sun = this.sunDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - T.elev), THREE.MathUtils.degToRad(T.azim));
    for (const sky of [this.sky, this.envSky]) {
      const u = sky.material.uniforms;
      u.turbidity.value = T.turbidity;
      u.rayleigh.value = T.rayleigh;
      u.mieCoefficient.value = T.mie;
      u.mieDirectionalG.value = T.mieG;
      u.sunPosition.value.copy(sun);
      if (u.cloudCoverage) u.cloudCoverage.value = T.clouds;
      if (u.cloudDensity) u.cloudDensity.value = T.cloudDensity;
    }
    const old = this.scene.environment;
    this.scene.environment = this.pmrem.fromScene(this.envScene, 0.02).texture;
    if (old) old.dispose();
    this.scene.environmentIntensity = T.env;
    const wu = this.water.material.uniforms;
    wu.waterColor.value.set(T.water);
    wu.sunColor.value.set(T.sunColor);
    wu.sunDirection.value.copy(sun);
    wu.distortionScale.value = T.distortion;
    this.waterSpeed = T.speed;
    this.light.color.set(T.light);
    this.light.intensity = T.lightI;
    this.light.position.copy(sun).multiplyScalar(20);
    this.hemi.color.set(T.hemiSky);
    this.hemi.groundColor.set(T.hemiGround);
    this.hemi.intensity = T.hemiI;
    this.renderer.toneMappingExposure = T.exposure;
  }

  // ------------------------------------------------------------ insula
  makeIsland() {
    const A = 160, RS = 46;
    const pos = [], uv = [], idx = [];
    for (let j = 0; j <= RS; j++) {
      const rho = (j / RS) * 1.45;
      for (let i = 0; i <= A; i++) {
        const th = (i / A) * Math.PI * 2;
        const edge = 5.05 + (fbm(Math.cos(th) * 1.6 + 7, Math.sin(th) * 1.6 + 7, 3, 77) - 0.5) * 0.9;
        const r = rho * edge;
        const x = Math.cos(th) * r, z = Math.sin(th) * r;
        let y = 0.0 - 0.75 * (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, (rho - 0.9) / 0.55)))) / 2;
        y += (fbm(x * 1.5 + 30, z * 1.5 + 30, 3, 78) - 0.5) * 0.05 * Math.min(1, rho);
        pos.push(x, y, z);
        uv.push(x / 3, z / 3);
      }
    }
    for (let j = 0; j < RS; j++) {
      for (let i = 0; i < A; i++) {
        const a = j * (A + 1) + i, b = a + A + 1;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const { map, bump } = terrainTextures('sand', 512);
    const m = new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 1.2, roughness: 0.95 });
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = true;
    return mesh;
  }

  makeBoats() {
    this.boats = [];
    const hullG = new THREE.CylinderGeometry(0.09, 0.06, 0.42, 10, 1, false, 0, Math.PI);
    hullG.rotateZ(Math.PI / 2);
    hullG.rotateX(Math.PI);
    const hullM = new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.8 });
    const mastG = new THREE.CylinderGeometry(0.008, 0.008, 0.42, 6);
    const sailG = new THREE.BufferGeometry();
    sailG.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.05, 0, 0, 0.4, 0, 0.2, 0.06, 0], 3));
    sailG.computeVertexNormals();
    const sailM = new THREE.MeshStandardMaterial({ color: 0xf2ead6, roughness: 0.9, side: THREE.DoubleSide });
    for (const [x, z, a] of BOAT_SPOTS) {
      const b = new THREE.Group();
      const hull = new THREE.Mesh(hullG, hullM);
      const mast = new THREE.Mesh(mastG, hullM);
      mast.position.y = 0.22;
      const sail = new THREE.Mesh(sailG, sailM);
      sail.position.x = 0.01;
      b.add(hull, mast, sail);
      b.traverse((o) => { o.castShadow = true; });
      b.position.set(x, -0.09, z);
      b.rotation.y = a;
      b.userData.ph = a * 3;
      this.scene.add(b);
      this.boats.push(b);
    }
  }

  // ------------------------------------------------------------ tabla
  setBoard(board) {
    const key = JSON.stringify(board);
    if (key === this.boardKey) return;
    this.boardKey = key;
    this.geo = geoFor(board);
    this.applySize(this.geo.extent / GEO_BASE.extent);
    this.robberMode = 'normal';
    this.robberHex = undefined;
    this.boardGroup.clear();
    this.tokenMats = {};
    const B = this.boardGroup;

    const shape = new THREE.Shape();
    for (let k = 0; k < 6; k++) {
      const a = (Math.PI / 180) * (60 * k - 30);
      const x = Math.cos(a) * TILE_R, y = -Math.sin(a) * TILE_R;
      if (k === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();
    const baseGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.15, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.035, bevelSegments: 3, curveSegments: 1,
    });
    baseGeo.rotateX(-Math.PI / 2);
    baseGeo.translate(0, 0.035, 0);

    const soil = terrainTextures('soil', 256);
    const sideMat = new THREE.MeshStandardMaterial({ map: soil.map, roughness: 1 });
    const mats = {};
    const bumpScale = { forest: 1.6, pasture: 1.0, fields: 1.4, hills: 1.8, mountains: 2.6, desert: 1.2 };
    const deco = { trees: [], round: [], sheep: [], bush: [], rows: [], hay: [], mounds: [], bricks: [], rocks: [], dunes: [], cactus: [] };

    board.hexes.forEach((hx, i) => {
      const G = this.geo.hexes[i];
      if (!mats[hx.type]) {
        const t = terrainTextures(hx.type);
        mats[hx.type] = new THREE.MeshStandardMaterial({
          map: t.map, bumpMap: t.bump, bumpScale: bumpScale[hx.type], roughness: hx.type === 'mountains' ? 0.8 : 0.95,
        });
      }
      const geo = baseGeo.clone();
      const r0 = rng(i * 977 + 13);
      const rot = Math.floor(r0() * 6) * (Math.PI / 3);
      const uvA = geo.attributes.uv;
      for (let k = 0; k < uvA.count; k++) {
        const ux = uvA.getX(k), uy = uvA.getY(k);
        uvA.setXY(k, 0.5 + 0.5 * (ux * Math.cos(rot) - uy * Math.sin(rot)), 0.5 + 0.5 * (ux * Math.sin(rot) + uy * Math.cos(rot)));
      }
      const tile = new THREE.Mesh(geo, [mats[hx.type], sideMat]);
      tile.position.set(G.x, 0, G.z);
      tile.receiveShadow = true;
      tile.castShadow = true;
      B.add(tile);
      this.decorate(hx.type, G, i, deco);
      if (hx.number) this.addToken(G, hx.number);
    });
    this.buildDecorations(deco);
    board.harbors.forEach((h) => this.addHarbor(h));

    // animație de intrare a camerei
    const from = this.camera.position.clone();
    const to = new THREE.Vector3(0, 10.5, 9.2).multiplyScalar(this.sizeK);
    if (from.distanceTo(to) > 0.5 && !this.controls.autoRotate) {
      const t0 = this.clock.elapsedTime;
      this.anims.push((t) => {
        const k = Math.min(1, (t - t0) / 2.2);
        this.camera.position.lerpVectors(from, to, ease(k));
        return k < 1;
      });
    }
  }

  // Tabla extensiei e mai mare: mărim plaja, umbrele, limitele camerei și mutăm bărcile mai departe.
  applySize(k) {
    if (Math.abs(k - this.sizeK) < 1e-6) return;
    const old = this.sizeK;
    this.sizeK = k;
    this.island.scale.set(k, 1, k);
    this.boats.forEach((b, i) => b.position.set(BOAT_SPOTS[i][0] * k, b.position.y, BOAT_SPOTS[i][1] * k));
    const sc = this.light.shadow.camera;
    sc.left = sc.bottom = -7.5 * k;
    sc.right = sc.top = 7.5 * k;
    sc.updateProjectionMatrix();
    this.clampR = 4 * k;
    this.controls.maxDistance = 22 * k;
    // păstrăm aceeași încadrare relativă
    this.camera.position.multiplyScalar(k / old);
  }

  decorate(type, G, i, D) {
    const r = rng(i * 7919 + 101);
    const place = (minR = 0.38, scale = 0.84) => {
      const [x, z] = randomInHex(r, scale, minR);
      return [G.x + x, G.z + z];
    };
    if (type === 'forest') {
      for (let k = 0; k < 22; k++) {
        const [x, z] = place(0.34, 0.86);
        const s = 0.75 + r() * 0.6;
        (r() < 0.78 ? D.trees : D.round).push({ x, z, s, rot: r() * 6.28, c: r() });
      }
    } else if (type === 'pasture') {
      for (let k = 0; k < 6; k++) {
        const [x, z] = place(0.36, 0.8);
        D.sheep.push({ x, z, s: 0.85 + r() * 0.3, rot: r() * 6.28, black: r() < 0.08 });
      }
      for (let k = 0; k < 5; k++) {
        const [x, z] = place(0.4, 0.86);
        D.bush.push({ x, z, s: 0.6 + r() * 0.8, c: r() });
      }
    } else if (type === 'fields') {
      const ang = r() * Math.PI;
      const dx = Math.cos(ang), dz = Math.sin(ang);
      const nx = -dz, nz = dx;
      for (let o = -0.78; o <= 0.78; o += 0.095) {
        // capetele rândului tăiate de hexagon
        let t0 = -2, t1 = 2;
        const px = nx * o, pz = nz * o;
        for (const a of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
          const cx = Math.cos(a), cz = Math.sin(a);
          const dd = dx * cx + dz * cz, pp = px * cx + pz * cz, lim = APOTHEM * 0.86;
          if (Math.abs(dd) < 1e-6) { if (Math.abs(pp) > lim) t1 = t0 - 1; continue; }
          const ta = (-lim - pp) / dd, tb = (lim - pp) / dd;
          t0 = Math.max(t0, Math.min(ta, tb));
          t1 = Math.min(t1, Math.max(ta, tb));
        }
        if (t1 - t0 < 0.1) continue;
        const tm = (t0 + t1) / 2;
        D.rows.push({ x: G.x + px + dx * tm, z: G.z + pz + dz * tm, len: t1 - t0, ang, c: r() });
      }
      for (let k = 0; k < 2; k++) {
        const [x, z] = place(0.45, 0.78);
        D.hay.push({ x, z, s: 0.8 + r() * 0.4 });
      }
    } else if (type === 'hills') {
      for (let k = 0; k < 3; k++) {
        const [x, z] = place(0.45, 0.7);
        D.mounds.push({ x, z, sx: 0.26 + r() * 0.1, sy: 0.05 + r() * 0.035, sz: 0.2 + r() * 0.08, rot: r() * 6.28 });
      }
      for (let k = 0; k < 2; k++) {
        const [x, z] = place(0.4, 0.8);
        const rot = r() * 6.28;
        for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) for (let c = 0; c < 3 - a; c++) {
          const lx = (b - 1) * 0.062, lz = (c - (2 - a) / 2) * 0.034;
          D.bricks.push({
            x: x + lx * Math.cos(rot) - lz * Math.sin(rot), z: z + lx * Math.sin(rot) + lz * Math.cos(rot),
            y: a * 0.024, rot,
          });
        }
      }
      for (let k = 0; k < 3; k++) {
        const [x, z] = place(0.4, 0.86);
        D.bush.push({ x, z, s: 0.5 + r() * 0.5, c: r() });
      }
    } else if (type === 'mountains') {
      const a0 = r() * 6.28;
      for (let k = 0; k < 3; k++) {
        const a = a0 + (k * 2 * Math.PI) / 3 + (r() - 0.5) * 0.4;
        const d = 0.5 + r() * 0.08;
        this.addPeak(G.x + Math.cos(a) * d, G.z + Math.sin(a) * d, 0.3 + r() * 0.08, 0.5 + r() * 0.28, i * 10 + k);
      }
      for (let k = 0; k < 6; k++) {
        const [x, z] = place(0.33, 0.86);
        D.rocks.push({ x, z, s: 0.5 + r() * 0.9, rot: r() * 6.28 });
      }
    } else if (type === 'desert') {
      for (let k = 0; k < 4; k++) {
        const [x, z] = place(0.4, 0.78);
        D.dunes.push({ x, z, sx: 0.25 + r() * 0.12, sy: 0.05 + r() * 0.04, sz: 0.12 + r() * 0.06, rot: r() * 6.28 });
      }
      for (let k = 0; k < 3; k++) {
        const [x, z] = place(0.4, 0.84);
        D.cactus.push({ x, z, s: 0.8 + r() * 0.5, rot: r() * 6.28 });
      }
      for (let k = 0; k < 4; k++) {
        const [x, z] = place(0.36, 0.86);
        D.rocks.push({ x, z, s: 0.4 + r() * 0.5, rot: r() * 6.28, sand: true });
      }
    }
  }

  addPeak(x, z, rad, h, seed) {
    const g = new THREE.ConeGeometry(rad, h, 9, 5).toNonIndexed();
    const p = g.attributes.position;
    const r = rng(seed * 31 + 7);
    const jit = new Map();
    for (let k = 0; k < p.count; k++) {
      const px = p.getX(k), py = p.getY(k), pz = p.getZ(k);
      const key = `${px.toFixed(3)},${py.toFixed(3)},${pz.toFixed(3)}`;
      if (!jit.has(key)) {
        const t = (py + h / 2) / h;
        const n = fbm(px * 9 + seed, pz * 9 + py * 5, 3, seed);
        jit.set(key, [(r() - 0.5) * 0.06 * (1 - t) + (n - 0.5) * 0.08, (r() - 0.5) * 0.05 * (t < 0.98 ? 1 : 0)]);
      }
      const [dxz, dy] = jit.get(key);
      const len = Math.hypot(px, pz) || 1;
      p.setXYZ(k, px + (px / len) * dxz, py + dy, pz + (pz / len) * dxz);
    }
    g.computeVertexNormals();
    const col = [];
    for (let k = 0; k < p.count; k++) {
      const t = (p.getY(k) + h / 2) / h;
      const n = fbm(p.getX(k) * 12 + seed, p.getZ(k) * 12, 2, seed + 3);
      const snow = t > 0.8 + n * 0.1;
      const g0 = 0.2 + n * 0.16;
      if (snow) col.push(0.86, 0.88, 0.9);
      else col.push(g0 * 1.02, g0 * 0.97, g0 * 0.9);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85 });
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, TOP + h / 2 - 0.01, z);
    mesh.rotation.y = r() * 6.28;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.boardGroup.add(mesh);
  }

  buildDecorations(D) {
    const B = this.boardGroup;
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), Sc = new THREE.Vector3(), E = new THREE.Euler();
    const col = new THREE.Color();
    const inst = (geo, mat, items, fn, colorFn) => {
      if (!items.length) return;
      const im = new THREE.InstancedMesh(geo, mat, items.length);
      items.forEach((it, k) => {
        fn(it);
        M.compose(P, Q.setFromEuler(E), Sc);
        im.setMatrixAt(k, M);
        if (colorFn) im.setColorAt(k, colorFn(it, col));
      });
      im.castShadow = true;
      im.receiveShadow = true;
      B.add(im);
    };

    // conifere
    const cones = [
      new THREE.ConeGeometry(0.11, 0.17, 8).translate(0, 0.13, 0),
      new THREE.ConeGeometry(0.088, 0.15, 8).translate(0, 0.21, 0),
      new THREE.ConeGeometry(0.062, 0.13, 8).translate(0, 0.28, 0),
    ];
    const foliage = mergeGeometries(cones);
    const trunk = new THREE.CylinderGeometry(0.016, 0.022, 0.1, 6).translate(0, 0.05, 0);
    const leafM = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 0.9 });
    const barkM = new THREE.MeshStandardMaterial({ color: 0x4a3220, roughness: 1 });
    const setT = (it) => { P.set(it.x, TOP, it.z); E.set(0, it.rot, 0); Sc.setScalar(it.s); };
    inst(foliage, leafM, D.trees, setT, (it, c) => c.setHSL(0.3 + it.c * 0.06, 0.45, 0.16 + it.c * 0.07));
    inst(trunk, barkM, D.trees.concat(D.round), setT);
    const crown = new THREE.IcosahedronGeometry(0.1, 1).translate(0, 0.17, 0);
    inst(crown, leafM, D.round, setT, (it, c) => c.setHSL(0.22 + it.c * 0.08, 0.5, 0.22 + it.c * 0.08));

    // oi
    const body = new THREE.SphereGeometry(1, 12, 9);
    const woolM = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
    inst(body, woolM, D.sheep, (it) => { P.set(it.x, TOP + 0.05 * it.s, it.z); E.set(0, it.rot, 0); Sc.set(0.075 * it.s, 0.05 * it.s, 0.048 * it.s); },
      (it, c) => (it.black ? c.set(0x2a2522) : c.set(0xf1eee4)));
    const head = new THREE.SphereGeometry(0.026, 10, 8);
    const darkM = new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.9 });
    inst(head, darkM, D.sheep, (it) => {
      P.set(it.x + Math.cos(-it.rot) * 0.075 * it.s, TOP + 0.07 * it.s, it.z + Math.sin(-it.rot) * 0.075 * it.s);
      E.set(0, it.rot, 0); Sc.setScalar(it.s);
    });
    const legs = new THREE.CylinderGeometry(0.008, 0.008, 0.04, 5);
    const legItems = [];
    for (const s of D.sheep) for (const [a, b] of [[0.04, 0.025], [0.04, -0.025], [-0.04, 0.025], [-0.04, -0.025]]) {
      legItems.push({ x: s.x + a * Math.cos(-s.rot) - b * Math.sin(-s.rot), z: s.z + a * Math.sin(-s.rot) + b * Math.cos(-s.rot), s: s.s });
    }
    inst(legs, darkM, legItems, (it) => { P.set(it.x, TOP + 0.02, it.z); E.set(0, 0, 0); Sc.setScalar(it.s); });

    // tufișuri
    const bushG = new THREE.IcosahedronGeometry(0.05, 1);
    inst(bushG, leafM, D.bush, (it) => { P.set(it.x, TOP + 0.025 * it.s, it.z); E.set(0, 0, 0); Sc.set(it.s, it.s * 0.7, it.s); },
      (it, c) => c.setHSL(0.24 + it.c * 0.07, 0.45, 0.2 + it.c * 0.08));

    // rânduri de grâu
    const rowG = new RoundedBoxGeometry(1, 0.03, 0.055, 2, 0.012).translate(0, 0.015, 0);
    const wheatM = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
    inst(rowG, wheatM, D.rows, (it) => { P.set(it.x, TOP, it.z); E.set(0, -it.ang, 0); Sc.set(it.len, 1, 1); },
      (it, c) => c.setHSL(0.1 + it.c * 0.025, 0.66, 0.36 + it.c * 0.07));
    const hayG = mergeGeometries([
      new THREE.CylinderGeometry(0.055, 0.062, 0.06, 12).translate(0, 0.03, 0),
      new THREE.ConeGeometry(0.06, 0.07, 12).translate(0, 0.095, 0),
    ]);
    const hayM = new THREE.MeshStandardMaterial({ color: 0xc9a24a, roughness: 1 });
    inst(hayG, hayM, D.hay, (it) => { P.set(it.x, TOP, it.z); E.set(0, 0, 0); Sc.setScalar(it.s); });

    // dealuri de lut + cărămizi
    const dome = new THREE.SphereGeometry(1, 11, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    const clayM = new THREE.MeshStandardMaterial({ color: 0x7e3f24, roughness: 0.95, flatShading: true });
    inst(dome, clayM, D.mounds, (it) => { P.set(it.x, TOP - 0.005, it.z); E.set(0, it.rot, 0); Sc.set(it.sx, it.sy, it.sz); });
    const brickG = new RoundedBoxGeometry(0.058, 0.022, 0.03, 1, 0.004);
    const brickM = new THREE.MeshStandardMaterial({ color: 0xa9432a, roughness: 0.85 });
    inst(brickG, brickM, D.bricks, (it) => { P.set(it.x, TOP + 0.011 + it.y, it.z); E.set(0, -it.rot, 0); Sc.setScalar(1); });

    // pietre
    const rockG = new THREE.DodecahedronGeometry(0.045, 0);
    const rockM = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 0.9 });
    inst(rockG, rockM, D.rocks, (it) => { P.set(it.x, TOP + 0.01, it.z); E.set(it.rot, it.rot * 2, 0); Sc.set(it.s, it.s * 0.6, it.s); },
      (it, c) => (it.sand ? c.set(0xa08a66) : c.set(0x767676)));

    // deșert: dune + cactuși
    const sandM = new THREE.MeshStandardMaterial({ color: 0xdcc08a, roughness: 1 });
    inst(dome, sandM, D.dunes, (it) => { P.set(it.x, TOP - 0.005, it.z); E.set(0, it.rot, 0); Sc.set(it.sx, it.sy, it.sz); });
    const cactusG = mergeGeometries([
      new THREE.CapsuleGeometry(0.018, 0.12, 4, 8).translate(0, 0.075, 0),
      new THREE.CapsuleGeometry(0.011, 0.04, 4, 6).translate(0.035, 0.1, 0),
      new THREE.CylinderGeometry(0.008, 0.008, 0.035, 6).rotateZ(Math.PI / 2).translate(0.018, 0.075, 0),
      new THREE.CapsuleGeometry(0.01, 0.035, 4, 6).translate(-0.032, 0.09, 0),
      new THREE.CylinderGeometry(0.007, 0.007, 0.03, 6).rotateZ(Math.PI / 2).translate(-0.016, 0.07, 0),
    ]);
    const cactusM = new THREE.MeshStandardMaterial({ color: 0x4f7a3a, roughness: 0.8 });
    inst(cactusG, cactusM, D.cactus, (it) => { P.set(it.x, TOP, it.z); E.set(0, it.rot, 0); Sc.setScalar(it.s); });
  }

  addToken(G, n) {
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.255, 0.265, 0.035, 48),
      new THREE.MeshStandardMaterial({ color: 0xd9c79d, roughness: 0.75 }),
    );
    base.position.set(G.x, TOP + 0.045, G.z);
    base.castShadow = true;
    base.receiveShadow = true;
    const mat = new THREE.MeshStandardMaterial({ map: numberTexture(n), roughness: 0.7, emissive: 0xffd27a, emissiveIntensity: 0 });
    const top = new THREE.Mesh(new THREE.CircleGeometry(0.255, 48), mat);
    top.rotation.x = -Math.PI / 2;
    top.position.set(G.x, TOP + 0.0635, G.z);
    top.receiveShadow = true;
    this.boardGroup.add(base, top);
    (this.tokenMats[n] = this.tokenMats[n] || []).push(mat);
  }

  addHarbor(h) {
    const E = this.geo.edges[h.edge];
    const H = this.geo.hexes[E.hexes[0]];
    let ox = E.x - H.x, oz = E.z - H.z;
    const l = Math.hypot(ox, oz);
    ox /= l; oz /= l;
    const px = E.x + ox * 0.95, pz = E.z + oz * 0.95;
    const wood = woodTexture();
    const woodM = new THREE.MeshStandardMaterial({ map: wood, roughness: 0.85 });
    const grp = new THREE.Group();

    // platformă
    const plat = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.05, 10), woodM);
    plat.position.set(px, 0.0, pz);
    grp.add(plat);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.5, 6), woodM);
      post.position.set(px + Math.cos(a) * 0.28, -0.22, pz + Math.sin(a) * 0.28);
      grp.add(post);
    }
    // pontoane spre cele două intersecții
    for (const vid of E.v) {
      const V = this.geo.vertices[vid];
      const sx = V.x + ox * 0.12, sz = V.z + oz * 0.12;
      const ex = px - (px - V.x) * 0.0, ez = pz - (pz - V.z) * 0.0;
      const dx = ex - sx, dz = ez - sz;
      const len = Math.hypot(dx, dz);
      const plank = new THREE.Mesh(new THREE.BoxGeometry(len, 0.03, 0.1), woodM);
      plank.position.set((sx + ex) / 2, 0.02, (sz + ez) / 2);
      plank.rotation.y = -Math.atan2(dz, dx);
      grp.add(plank);
    }
    const tex = harborTexture(h.type);
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.03, 40),
      new THREE.MeshStandardMaterial({ color: 0xd9c79d, roughness: 0.75 }),
    );
    disc.position.set(px, 0.04, pz);
    const top = new THREE.Mesh(new THREE.CircleGeometry(0.24, 40), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 }));
    top.rotation.x = -Math.PI / 2;
    top.position.set(px, 0.0555, pz);
    grp.add(disc, top);
    grp.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.boardGroup.add(grp);
  }

  // ------------------------------------------------------------ piese
  pieceMat(color) {
    this._pm = this._pm || {};
    if (!this._pm[color]) {
      this._pm[color] = new THREE.MeshStandardMaterial({ color: PLAYER_COLORS[color], roughness: 0.42, metalness: 0.0 });
    }
    return this._pm[color];
  }

  geoms() {
    if (this._geo) return this._geo;
    const roof = (w, h, d) => {
      const s = new THREE.Shape();
      s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath();
      return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2);
    };
    const settlement = mergeGeometries([
      new THREE.BoxGeometry(0.17, 0.12, 0.2).toNonIndexed().translate(0, 0.06, 0),
      roof(0.21, 0.1, 0.23).translate(0, 0.12, 0),
    ]);
    const city = mergeGeometries([
      new THREE.BoxGeometry(0.3, 0.12, 0.17).toNonIndexed().translate(0.05, 0.06, 0),
      roof(0.2, 0.09, 0.31).rotateY(Math.PI / 2).translate(0.05, 0.12, 0),
      new THREE.BoxGeometry(0.13, 0.26, 0.13).toNonIndexed().translate(-0.1, 0.13, 0),
      new THREE.ConeGeometry(0.105, 0.13, 4).toNonIndexed().rotateY(Math.PI / 4).translate(-0.1, 0.325, 0),
    ]);
    // ușor mărite (+20% clădirile, drumuri mai groase)
    settlement.scale(1.2, 1.2, 1.2);
    city.scale(1.2, 1.2, 1.2);
    const road = new RoundedBoxGeometry(0.62, 0.085, 0.125, 2, 0.025);
    this._geo = { settlement, city, road };
    return this._geo;
  }

  makeRobber() {
    const pts = [
      [0, 0], [0.11, 0], [0.115, 0.02], [0.1, 0.04], [0.075, 0.06], [0.062, 0.14], [0.07, 0.22], [0.088, 0.26],
      [0.088, 0.275], [0.06, 0.29], [0.06, 0.3], [0.0, 0.3],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const body = new THREE.LatheGeometry(pts, 28);
    const head = new THREE.SphereGeometry(0.075, 24, 16).translate(0, 0.355, 0);
    const m = new THREE.MeshStandardMaterial({ color: 0x34343a, roughness: 0.55, metalness: 0.1 });
    const g = new THREE.Group();
    const a = new THREE.Mesh(body, m), b = new THREE.Mesh(head, m);
    a.castShadow = b.castShadow = true;
    g.add(a, b);
    g.scale.setScalar(1.75); // mare, ca să se vadă bine de la distanță
    return g;
  }

  robberPos(h) {
    const G = this.geo.hexes[h];
    return new THREE.Vector3(G.x + 0.43, TOP, G.z + 0.25);
  }

  setPieces(st) {
    const { buildings, roads, players, robber } = st;
    const want = new Map();
    for (const [v, b] of Object.entries(buildings)) want.set(`b${v}:${b.type}:${players[b.p].color}`, { kind: b.type, v: Number(v), color: players[b.p].color });
    for (const [e, p] of Object.entries(roads)) want.set(`r${e}:${players[p].color}`, { kind: 'road', e: Number(e), color: players[p].color });

    for (const [k, mesh] of this.pieceMeshes) {
      if (!want.has(k)) {
        this.pieceGroup.remove(mesh);
        this.pieceMeshes.delete(k);
      }
    }
    const G = this.geoms();
    const first = this.pieceMeshes.size === 0;
    for (const [k, w] of want) {
      if (this.pieceMeshes.has(k)) continue;
      let mesh;
      if (w.kind === 'road') {
        const E = this.geo.edges[w.e];
        mesh = new THREE.Mesh(G.road, this.pieceMat(w.color));
        mesh.position.set(E.x, TOP + 0.0425, E.z);
        mesh.rotation.y = -E.angle;
      } else {
        const V = this.geo.vertices[w.v];
        mesh = new THREE.Mesh(G[w.kind], this.pieceMat(w.color));
        mesh.position.set(V.x, TOP, V.z);
        mesh.rotation.y = (Math.atan2(V.z, V.x) * -1) + Math.PI / 2;
      }
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.pieceGroup.add(mesh);
      this.pieceMeshes.set(k, mesh);
      if (!first) this.dropIn(mesh);
    }

    // în timpul animației Cavalerului hoțul e „luat” de pe hartă; reapare căzând pe noul teren
    if (this.robberMode === 'carried' || this.robberMode === 'away') {
      this.robberWanted = robber;
      if (this.robberMode === 'away' && robber !== this.robberTakenFrom) this.dropRobber(robber);
      return;
    }
    this.robber.visible = true;
    const target = this.robberPos(robber);
    if (this.robberHex === undefined || this.robberHex === null) {
      this.robber.position.copy(target);
    } else if (this.robberHex !== robber) {
      const from = this.robber.position.clone();
      const t0 = this.clock.elapsedTime;
      this.anims.push((t) => {
        const k = Math.min(1, (t - t0) / 0.8);
        this.robber.position.lerpVectors(from, target, ease(k));
        this.robber.position.y = TOP + Math.sin(Math.PI * k) * 1.1;
        return k < 1;
      });
    }
    this.robberHex = robber;
  }

  robberAway() {
    this.robberMode = 'away';
    if (this.robberWanted !== undefined && this.robberWanted !== this.robberTakenFrom) this.dropRobber(this.robberWanted);
  }

  dropRobber(h) {
    this.robberMode = 'normal';
    this.robberHex = h;
    const target = this.robberPos(h);
    this.robber.visible = true;
    this.robber.rotation.z = 0;
    this.robber.scale.setScalar(1.75);
    const t0 = this.clock.elapsedTime;
    this.anims.push((t) => {
      const k = Math.min(1, (t - t0) / 0.75);
      const fall = k < 0.8 ? 1 - (k / 0.8) ** 2 : Math.sin(((k - 0.8) / 0.2) * Math.PI) * 0.04;
      this.robber.position.set(target.x, TOP + fall * 4, target.z);
      return k < 1;
    });
  }

  playDev(e, color) {
    const c = PLAYER_COLORS[color] || '#ffffff';
    if (e.card === 'knight') knightAnim(this, c);
    else if (e.card === 'roadBuilding') wagonAnim(this, c);
    else if (e.card === 'yearOfPlenty') plentyAnim(this, e.gain);
    else if (e.card === 'monopoly') crownAnim(this);
  }

  dropIn(mesh) {
    const y = mesh.position.y;
    const t0 = this.clock.elapsedTime;
    mesh.position.y = y + 0.8;
    this.anims.push((t) => {
      const k = Math.min(1, (t - t0) / 0.45);
      const b = k < 0.75 ? (k / 0.75) ** 2 : 1 - Math.sin(((k - 0.75) / 0.25) * Math.PI) * 0.06;
      mesh.position.y = y + 0.8 * (1 - b);
      return k < 1;
    });
  }

  flashNumber(n) {
    const mats = this.tokenMats[n] || [];
    const t0 = this.clock.elapsedTime;
    this.anims.push((t) => {
      const k = (t - t0) / 2.4;
      const v = k < 1 ? Math.sin(k * Math.PI * 4) ** 2 * (1 - k) * 0.9 : 0;
      for (const m of mats) m.emissiveIntensity = v;
      return k < 1;
    });
  }

  // ------------------------------------------------------------ indicii de plasare
  setHints(h, color) {
    const sig = JSON.stringify([h, color]);
    if (sig === this._hintSig) return;
    this._hintSig = sig;
    for (const o of this.hintObjs) this.hintGroup.remove(o);
    this.hintObjs = [];
    this.hover = null;
    this.renderer.domElement.style.cursor = '';
    this.hintColor = color || '#ffffff';
    if (!h) return;
    const mk = (geo, kind, id, x, y, z, rotY = 0) => {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: kind === 'h' ? 0.14 : 0.6, depthWrite: false }));
      m.position.set(x, y, z);
      m.rotation.y = rotY;
      m.userData = { kind, id };
      m.renderOrder = 5;
      this.hintGroup.add(m);
      this.hintObjs.push(m);
      return m;
    };
    const vg = new THREE.SphereGeometry(0.085, 20, 14);
    const eg = new RoundedBoxGeometry(0.5, 0.05, 0.09, 2, 0.02);
    const hg = new THREE.CircleGeometry(0.93, 6, Math.PI / 6).rotateX(-Math.PI / 2);
    for (const v of h.vertices || []) {
      const V = this.geo.vertices[v];
      const isCity = h.city;
      mk(vg, 'v', v, V.x, TOP + (isCity ? 0.36 : 0.09), V.z);
    }
    for (const e of h.edges || []) {
      const E = this.geo.edges[e];
      mk(eg, 'e', e, E.x, TOP + 0.04, E.z, -E.angle);
    }
    for (const x of h.hexes || []) {
      const G = this.geo.hexes[x];
      mk(hg, 'h', x, G.x, TOP + 0.075, G.z);
    }
  }

  styleHint(o, on) {
    const m = o.material;
    if (on) {
      m.color.set(this.hintColor);
      m.opacity = o.userData.kind === 'h' ? 0.38 : 0.95;
      if (o.userData.kind !== 'h') o.scale.setScalar(1.35);
    } else {
      m.color.set(0xffffff);
      m.opacity = o.userData.kind === 'h' ? 0.14 : 0.6;
    }
  }

  setAutoRotate(on) {
    this.controls.autoRotate = on;
    this.controls.autoRotateSpeed = 0.4;
  }
}
