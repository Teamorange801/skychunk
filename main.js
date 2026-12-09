import * as THREE from "three";
import { VRButton } from "three/addons/webxr/VRButton.js";
import { CalmMusic } from "./audio.js";

/* ---------------------------------- setup --------------------------------- */

const statusEl = document.querySelector("#status");
const musicBtn = document.querySelector("#musicBtn");
const resetBtn = document.querySelector("#resetBtn");
const music = new CalmMusic();

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = false; // stylized flat look + Quest-friendly perf
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType("local-floor");
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcfe9ff, 45, 190);

const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.05, 1200);
camera.position.set(0, 1.6, 0); // desktop pose; XR overrides this inside the rig

// Player rig: VR/Desktop locomotion moves this. Camera + controllers ride inside.
const rig = new THREE.Group();
rig.position.set(0, 0, 3);

// ?view renders a postcard angle of the whole chunk (handy for previews/thumbnails)
const demoView = new URLSearchParams(window.location.search).has("view");
if (demoView) rig.position.set(16.5, 3.2, 16.5);
rig.add(camera);
scene.add(rig);

const vrButton = VRButton.createButton(renderer);
document.querySelector("#vr-button").appendChild(vrButton);

/* ---------------------------------- lights -------------------------------- */

scene.add(new THREE.HemisphereLight(0xbfe3ff, 0x7aa95c, 1.05));

const sun = new THREE.DirectionalLight(0xfff1cf, 2.4);
sun.position.set(18, 30, 12);
sun.castShadow = false;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -14;
sun.shadow.camera.right = 14;
sun.shadow.camera.top = 14;
sun.shadow.camera.bottom = -14;
sun.shadow.camera.near = 8;
sun.shadow.camera.far = 70;
sun.shadow.bias = -0.0002;
sun.shadow.normalBias = 0.05;
scene.add(sun);

/* ------------------------------- blue sky --------------------------------- */

const sky = new THREE.Mesh(
  new THREE.SphereGeometry(500, 32, 20),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(0x2d8cff) },
      horizon: { value: new THREE.Color(0xcfeeff) },
      bottom: { value: new THREE.Color(0xeaf7ff) },
      sunDir: { value: new THREE.Vector3(18, 30, 12).normalize() },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; uniform vec3 sunDir;
      varying vec3 vDir;
      void main() {
        float h = normalize(vDir).y;
        vec3 col = h > 0.0
          ? mix(horizon, top, pow(clamp(h, 0.0, 1.0), 0.62))
          : mix(horizon, bottom, clamp(-h * 2.4, 0.0, 1.0));
        float sunGlow = pow(max(dot(normalize(vDir), sunDir), 0.0), 220.0);
        float sunHalo = pow(max(dot(normalize(vDir), sunDir), 0.0), 8.0);
        col += vec3(1.0, 0.93, 0.72) * sunGlow * 1.4 + vec3(1.0, 0.95, 0.8) * sunHalo * 0.10;
        gl_FragColor = vec4(col, 1.0);
      }`,
  }),
);
scene.add(sky);

/* ------------------------- the one chunk of grass ------------------------- */

const TOP_RADIUS = 11;
const TOP_Y = 0;
const DIRT_BOTTOM_Y = -3.2;
const TIP_Y = -7.4;

function radiusAtY(y) {
  if (y >= TOP_Y) return TOP_RADIUS;
  if (y >= DIRT_BOTTOM_Y) {
    const t = (TOP_Y - y) / (TOP_Y - DIRT_BOTTOM_Y);
    return THREE.MathUtils.lerp(TOP_RADIUS, 7.6, t);
  }
  if (y >= TIP_Y) {
    const t = (DIRT_BOTTOM_Y - y) / (DIRT_BOTTOM_Y - TIP_Y);
    return THREE.MathUtils.lerp(7.6, 0, t);
  }
  return 0;
}

const island = new THREE.Group();
scene.add(island);

// Grass top
const grassTop = new THREE.Mesh(
  new THREE.CircleGeometry(TOP_RADIUS, 72),
  new THREE.MeshStandardMaterial({ color: 0x5db45a, roughness: 0.95 }),
);
grassTop.rotation.x = -Math.PI / 2;
grassTop.receiveShadow = false; // shadows are disabled globally (perf + flat stylized look)
island.add(grassTop);

// Slightly darker / lighter grass patches
const patchColors = [0x57ad55, 0x72c75f, 0x4da84f, 0x7fce6a];
for (let i = 0; i < 30; i++) {
  const r = Math.random() * 9.4;
  const a = Math.random() * Math.PI * 2;
  const patch = new THREE.Mesh(
    new THREE.CircleGeometry(0.6 + Math.random() * 1.7, 20),
    new THREE.MeshStandardMaterial({
      color: patchColors[i % patchColors.length],
      roughness: 1,
      transparent: true,
      opacity: 0.38,
    }),
  );
  patch.rotation.x = -Math.PI / 2;
  patch.position.set(Math.cos(a) * r, 0.008 + i * 0.0004, Math.sin(a) * r);
  patch.scale.y = 0.55 + Math.random() * 0.7;
  patch.receiveShadow = false;
  island.add(patch);
}

// Dirt body and rocky tip
const dirt = new THREE.Mesh(
  new THREE.CylinderGeometry(TOP_RADIUS, 7.6, 3.2, 72, 3, true),
  new THREE.MeshStandardMaterial({ color: 0x8a5a36, roughness: 1, flatShading: true }),
);
dirt.position.y = -1.6;
island.add(dirt);

const tip = new THREE.Mesh(
  new THREE.ConeGeometry(7.6, DIRT_BOTTOM_Y - TIP_Y, 48, 3),
  new THREE.MeshStandardMaterial({ color: 0x79604c, roughness: 1, flatShading: true }),
);
tip.rotation.x = Math.PI;
tip.position.y = (DIRT_BOTTOM_Y + TIP_Y) / 2;
island.add(tip);

// Dirt strata rings hugging the side
for (const [y, color] of [[-0.9, 0x754b2c], [-1.9, 0x9b6b40], [-2.7, 0x6e4527]]) {
  const ring = new THREE.Mesh(
    new THREE.CylinderGeometry(radiusAtY(y) + 0.04, radiusAtY(y) + 0.04, 0.28, 72, 1, true),
    new THREE.MeshStandardMaterial({ color, roughness: 1, flatShading: true }),
  );
  ring.position.y = y;
  island.add(ring);
}

// Loose rocks tucked around the underside and edge
const rockMat = new THREE.MeshStandardMaterial({ color: 0x8d8d84, roughness: 1, flatShading: true });
for (let i = 0; i < 22; i++) {
  const a = Math.random() * Math.PI * 2;
  const y = -Math.random() * 4.4 - 0.4;
  const rad = Math.max(radiusAtY(y) - 0.25, 0.4);
  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22 + Math.random() * 0.5, 0), rockMat);
  rock.position.set(Math.cos(a) * rad, y, Math.sin(a) * rad);
  rock.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
  rock.scale.y = 0.65;
  island.add(rock);
}

// Thousands of grass blades (instanced for performance)
{
  const bladeGeo = new THREE.ConeGeometry(0.021, 0.2, 4);
  bladeGeo.translate(0, 0.09, 0);
  const bladeMat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
  const count = 5200;
  const blades = new THREE.InstancedMesh(bladeGeo, bladeMat, count);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const r = Math.sqrt(Math.random()) * (TOP_RADIUS - 0.25);
    const a = Math.random() * Math.PI * 2;
    dummy.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    dummy.rotation.set((Math.random() - 0.5) * 0.5, Math.random() * Math.PI, (Math.random() - 0.5) * 0.5);
    const s = 0.55 + Math.random() * 0.75;
    dummy.scale.set(s, s * (0.75 + Math.random() * 0.55), s);
    dummy.updateMatrix();
    blades.setMatrixAt(i, dummy.matrix);
    color.setHSL(0.29 + Math.random() * 0.06, 0.5 + Math.random() * 0.18, 0.32 + Math.random() * 0.16);
    blades.setColorAt(i, color);
  }
  blades.receiveShadow = false;
  island.add(blades);
}

// Little flowers scattered in the grass
{
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x3f8f3e, roughness: 1 });
  const headMats = [0xffffff, 0xffd94a, 0xff9ec6, 0xb79cff].map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, emissive: c, emissiveIntensity: 0.08 }),
  );
  const stemGeo = new THREE.CylinderGeometry(0.015, 0.02, 0.32, 5);
  stemGeo.translate(0, 0.16, 0);
  const headGeo = new THREE.SphereGeometry(0.052, 10, 8);
  for (let i = 0; i < 70; i++) {
    const r = 1.2 + Math.sqrt(Math.random()) * 9.2;
    const a = Math.random() * Math.PI * 2;
    const flower = new THREE.Group();
    const stem = new THREE.Mesh(stemGeo, stemMat);
    const head = new THREE.Mesh(headGeo, headMats[i % headMats.length]);
    head.position.y = 0.33;
    head.scale.y = 0.6;
    head.castShadow = true;
    flower.add(stem, head);
    flower.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    flower.rotation.z = (Math.random() - 0.5) * 0.25;
    island.add(flower);
  }
}

/* --------------------------------- clouds --------------------------------- */

const clouds = [];
{
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 1,
    transparent: true,
    opacity: 0.96,
    emissive: 0xffffff,
    emissiveIntensity: 0.14,
    flatShading: true,
  });
  for (let i = 0; i < 18; i++) {
    const cloud = new THREE.Group();
    const puffs = 4 + Math.floor(Math.random() * 4);
    for (let j = 0; j < puffs; j++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), cloudMat);
      puff.position.set(
        j * 0.95 - puffs * 0.45 + (Math.random() - 0.5) * 0.5,
        (Math.random() - 0.35) * 0.55,
        (Math.random() - 0.5) * 1.0,
      );
      puff.scale.set(0.95 + Math.random() * 0.7, 0.72 + Math.random() * 0.35, 0.85 + Math.random() * 0.45);
      cloud.add(puff);
    }
    const angle = Math.random() * Math.PI * 2;
    const dist = i < 7 ? rand(17, 30) : rand(35, 95);
    const y = i < 7 ? rand(-15, -9) : rand(-18, 15);
    cloud.position.set(Math.cos(angle) * dist, y, Math.sin(angle) * dist);
    const s = rand(1.3, i < 7 ? 2.6 : 4.2);
    cloud.scale.setScalar(s);
    scene.add(cloud);
    clouds.push({ group: cloud, speed: rand(0.12, 0.4) * (Math.random() > 0.5 ? 1 : -1) });
  }
}

function rand(a, b) { return a + Math.random() * (b - a); }

/* ------------------------- pollen + butterflies --------------------------- */

let pollen, pollenVel;
{
  const count = 260;
  const pos = new Float32Array(count * 3);
  pollenVel = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const r = Math.sqrt(Math.random()) * 13;
    const a = Math.random() * Math.PI * 2;
    pos[i * 3] = Math.cos(a) * r;
    pos[i * 3 + 1] = rand(0.2, 3.2);
    pos[i * 3 + 2] = Math.sin(a) * r;
    pollenVel[i * 3] = rand(-0.08, 0.08);
    pollenVel[i * 3 + 1] = rand(-0.05, 0.1);
    pollenVel[i * 3 + 2] = rand(-0.08, 0.08);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  // Round soft sprite so pollen does not render as squares
  const spriteCanvas = document.createElement("canvas");
  spriteCanvas.width = spriteCanvas.height = 64;
  const sctx = spriteCanvas.getContext("2d");
  const grad = sctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.4, "rgba(255,255,255,0.6)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, 64, 64);
  const sprite = new THREE.CanvasTexture(spriteCanvas);
  pollen = new THREE.Points(geo, new THREE.PointsMaterial({
    color: 0xfff3b0, size: 0.09, map: sprite, transparent: true, opacity: 0.75,
    depthWrite: false, alphaTest: 0.01,
  }));
  scene.add(pollen);
}

const butterflies = [];
for (const [color, offset] of [[0xff9f43, 0], [0xffffff, 2.4]]) {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.8, side: THREE.DoubleSide });
  const wingGeo = new THREE.PlaneGeometry(0.24, 0.17);
  wingGeo.translate(0.12, 0, 0);
  const left = new THREE.Group();
  const right = new THREE.Group();
  const lw = new THREE.Mesh(wingGeo, mat); lw.rotation.x = -Math.PI / 2;
  const rw = new THREE.Mesh(wingGeo, mat); rw.rotation.x = -Math.PI / 2; rw.scale.x = -1;
  left.add(lw); right.add(rw);
  group.add(left, right);
  scene.add(group);
  butterflies.push({ group, left, right, offset, radius: rand(3.5, 7), speed: rand(0.16, 0.26) });
}

/* ------------------------------ gorilla hands ----------------------------- */

function makeHand() {
  const hand = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x4a3525, roughness: 0.85 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x2e2118, roughness: 0.9 });

  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.095, 18, 14), mat);
  palm.scale.set(1, 0.62, 1.25);
  hand.add(palm);

  // Four knuckle bumps at the front
  for (let i = 0; i < 4; i++) {
    const knuckle = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), mat);
    knuckle.position.set(-0.055 + i * 0.037, -0.01, -0.105);
    hand.add(knuckle);
  }
  // Thumb
  const thumb = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 10), mat);
  thumb.position.set(0.085, -0.015, -0.045);
  thumb.scale.set(0.75, 0.6, 1.25);
  thumb.rotation.y = -0.5;
  hand.add(thumb);
  // Dark wrist cuff so the controller disappears into the hand
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.09, 14), darkMat);
  cuff.rotation.x = Math.PI / 2;
  cuff.position.set(0, 0.01, 0.1);
  hand.add(cuff);

  hand.position.set(0, -0.015, -0.035);
  return hand;
}

const controllers = [];
for (let i = 0; i < 2; i++) {
  const grip = renderer.xr.getControllerGrip(i);
  grip.add(makeHand());
  rig.add(grip);

  const state = {
    grip,
    prevRigPos: null,
    hapticCooldown: 0,
    squeezing: false,
  };
  grip.addEventListener("connected", (e) => {
    state.handedness = e.data?.handedness;
    grip.userData.inputSource = e.data;
  });
  grip.addEventListener("disconnected", () => { state.prevRigPos = null; state.squeezing = false; });
  controllers.push(state);
}

/* ------------------------ Gorilla Tag locomotion -------------------------- */

const playerVel = new THREE.Vector3();
let grounded = true;
let respawnCooldown = 0;
const squeezeState = [false, false];

for (let i = 0; i < 2; i++) {
  const c = renderer.xr.getController(i);
  c.addEventListener("squeezestart", () => { squeezeState[i] = true; });
  c.addEventListener("squeezeend", () => { squeezeState[i] = false; });
  rig.add(c);
}

function surfaceContact(worldPos) {
  const radial = Math.hypot(worldPos.x, worldPos.z);
  // Grass top
  if (worldPos.y <= 0.24 && worldPos.y >= -0.45 && radial <= TOP_RADIUS + 0.15) {
    return { normal: new THREE.Vector3(0, 1, 0), kind: "top" };
  }
  // Dirt side / rocky cone
  if (worldPos.y < 0.22 && worldPos.y > TIP_Y && radial > 0.01) {
    const surfaceR = radiusAtY(worldPos.y);
    if (Math.abs(radial - surfaceR) < 0.42) {
      const normal = new THREE.Vector3(worldPos.x / radial, worldPos.y < DIRT_BOTTOM_Y ? 0.45 : 0, worldPos.z / radial).normalize();
      return { normal, kind: "side" };
    }
  }
  return null;
}

function pulseHaptic(index, strength) {
  const input = controllers[index]?.grip?.userData?.inputSource;
  const act = input?.gamepad?.hapticActuator;
  if (act?.pulse) {
    try { act.pulse(Math.min(1, strength), 35); } catch { /* some runtimes throw */ }
  }
}

const _world = new THREE.Vector3();
const _rig = new THREE.Vector3();

function updateGorillaLocomotion(dt) {
  if (dt <= 0) return;
  rig.updateMatrixWorld(true);

  let totalHandDelta = new THREE.Vector3();
  let airSwing = new THREE.Vector3();
  let airSwingHands = 0;
  let strongestUp = 0;
  let strongestForward = new THREE.Vector3();
  let contact = false;

  for (let i = 0; i < controllers.length; i++) {
    const hand = controllers[i];
    hand.grip.getWorldPosition(_world);
    // Ignore lost tracking (controllers sometimes report the origin).
    if (_world.lengthSq() < 0.0001) { hand.prevRigPos = null; continue; }

    _rig.copy(_world);
    rig.worldToLocal(_rig);

    if (!hand.prevRigPos) {
      hand.prevRigPos = _rig.clone();
      continue;
    }

    const delta = _rig.clone().sub(hand.prevRigPos); // movement in rig space
    hand.prevRigPos.copy(_rig);
    if (delta.length() > 0.45) continue; // tracking glitch guard

    const handVel = delta.clone().divideScalar(dt);
    const hit = surfaceContact(_world);
    const speed = handVel.length();

    if (hit && speed > 0.25) {
      // Planted hand: the world moves opposite the hand in rig space.
      // Push down on grass -> body rises. Pull down a wall -> body climbs.
      // Swing a planted hand backwards -> body runs forwards.
      totalHandDelta.addScaledVector(delta, -0.88);
      contact = true;

      const intoSurface = -handVel.dot(hit.normal);
      if (intoSurface > 0.4) {
        strongestUp = Math.max(strongestUp, -handVel.y);
        strongestForward.lerp(new THREE.Vector3(-handVel.x, 0, -handVel.z), 0.5);
        hand.hapticCooldown -= dt;
        if (hand.hapticCooldown <= 0 && intoSurface > 1.1) {
          pulseHaptic(i, 0.25 + intoSurface * 0.12);
          hand.hapticCooldown = 0.18;
        }
      }
    } else if (!hit && handVel.y < -1.4 && _rig.y < 1.35) {
      // Air-swing assist: fast downward arm swings still scoot you along,
      // like pumping your arms mid-run. Deliberately weaker than pushing.
      airSwing.add(new THREE.Vector3(-handVel.x, 0, -handVel.z));
      airSwingHands++;
    }
  }

  if (airSwingHands > 0) {
    airSwing.divideScalar(airSwingHands);
    const target = airSwing.multiplyScalar(0.32);
    playerVel.x += (target.x - playerVel.x) * Math.min(1, dt * 5);
    playerVel.z += (target.z - playerVel.z) * Math.min(1, dt * 5);
  }

  // Direct planted-hand movement (climbing + running while in contact)
  if (totalHandDelta.lengthSq() > 0) {
    rig.position.add(totalHandDelta);
  }

  // Launch velocity when you shove off hard — lets jumps actually leave the ground.
  if (strongestUp > 1.2) {
    playerVel.y = Math.max(playerVel.y, strongestUp * 0.42);
    playerVel.x += (strongestForward.x * 0.4 - playerVel.x) * 0.25;
    playerVel.z += (strongestForward.z * 0.4 - playerVel.z) * 0.25;
  }

  // Gravity + ballistic motion
  playerVel.y -= 11.5 * dt;
  playerVel.y = Math.max(playerVel.y, -14);
  rig.position.addScaledVector(playerVel, dt);

  // While a hand is planted, bleed off fall speed so climbing feels sticky.
  if (contact && playerVel.y < 0) playerVel.y *= Math.pow(0.02, dt);

  // Land on the grass top (= feet height, since the rig origin sits at the floor)
  const feetRadial = Math.hypot(rig.position.x, rig.position.z);
  grounded = feetRadial <= TOP_RADIUS && rig.position.y <= 0.001;
  if (feetRadial <= TOP_RADIUS && rig.position.y < 0) {
    rig.position.y = 0;
    if (playerVel.y < 0) playerVel.y = 0;
    grounded = true;
  }

  // Keep your head/camera out of the dirt while climbing the side
  camera.getWorldPosition(_world);
  const camRadial = Math.hypot(_world.x, _world.z);
  if (_world.y < 0.05 && camRadial > 0.001) {
    const allowed = radiusAtY(_world.y) + 0.3;
    if (camRadial < allowed) {
      const push = allowed - camRadial;
      rig.position.x += (_world.x / camRadial) * push;
      rig.position.z += (_world.z / camRadial) * push;
    }
  }

  // Double-squeeze respawn (with debounce)
  respawnCooldown -= dt;
  if (squeezeState[0] && squeezeState[1] && respawnCooldown <= 0) {
    respawnCooldown = 1;
    resetPlayer();
  }
}

/* --------------------------- desktop fallback ----------------------------- */

const keys = new Set();
let yaw = demoView ? Math.PI / 4 : 0;
let pitch = demoView ? -0.14 : 0;
let pointerLocked = false;

window.addEventListener("keydown", (e) => { keys.add(e.code); if (e.code === "Space") e.preventDefault(); });
window.addEventListener("keyup", (e) => keys.delete(e.code));

document.addEventListener("pointerlockchange", () => {
  pointerLocked = document.pointerLockElement === renderer.domElement;
});
document.addEventListener("mousemove", (e) => {
  if (!pointerLocked || renderer.xr.isPresenting) return;
  yaw -= e.movementX * 0.0021;
  pitch = THREE.MathUtils.clamp(pitch - e.movementY * 0.0021, -1.45, 1.45);
});

renderer.domElement.addEventListener("click", () => {
  music.start().then(updateMusicButton);
  if (!renderer.xr.isPresenting && !pointerLocked) {
    renderer.domElement.requestPointerLock?.();
  }
});

function updateDesktop(dt) {
  camera.rotation.set(pitch, yaw, 0, "YXZ");
  if (demoView) return; // hold the postcard framing; no gravity/keys

  // Build wish direction from keys in camera space
  const wish = new THREE.Vector3();
  const f = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
  const r = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  if (keys.has("KeyW") || keys.has("ArrowUp")) wish.add(f);
  if (keys.has("KeyS") || keys.has("ArrowDown")) wish.sub(f);
  if (keys.has("KeyD") || keys.has("ArrowRight")) wish.add(r);
  if (keys.has("KeyA") || keys.has("ArrowLeft")) wish.sub(r);
  if (wish.lengthSq() > 0) wish.normalize();

  const run = keys.has("ShiftLeft") || keys.has("ShiftRight");
  const speed = run ? 7.5 : 4.2;
  rig.position.x += wish.x * speed * dt;
  rig.position.z += wish.z * speed * dt;

  playerVel.y -= 11.5 * dt;
  rig.position.y += playerVel.y * dt;
  const feetRadial = Math.hypot(rig.position.x, rig.position.z);
  grounded = feetRadial <= TOP_RADIUS && rig.position.y <= 0.001;
  if (feetRadial <= TOP_RADIUS && rig.position.y < 0) {
    rig.position.y = 0;
    if (playerVel.y < 0) playerVel.y = 0;
    grounded = true;
  }
  if ((keys.has("Space")) && grounded) {
    playerVel.y = 4.6;
    rig.position.y += 0.02;
    grounded = false;
  }

  // Desktop head-vs-dirt nudge (same idea as VR climbing)
  camera.getWorldPosition(_world);
  const camRadial = Math.hypot(_world.x, _world.z);
  if (_world.y < 0.05 && camRadial > 0.001) {
    const allowed = radiusAtY(_world.y) + 0.3;
    if (camRadial < allowed) {
      const push = allowed - camRadial;
      rig.position.x += (_world.x / camRadial) * push;
      rig.position.z += (_world.z / camRadial) * push;
    }
  }
}

/* --------------------------------- respawn -------------------------------- */

function resetPlayer() {
  rig.position.set(0, 0, 3);
  playerVel.set(0, 0, 0);
  yaw = 0; pitch = 0;
  for (const h of controllers) h.prevRigPos = null;
}

resetBtn.addEventListener("click", resetPlayer);

/* ---------------------------------- music --------------------------------- */

function updateMusicButton() {
  musicBtn.textContent = music.playing ? "🔇 Stop music" : "🎵 Start calming music";
}
musicBtn.addEventListener("click", async () => {
  await music.toggle();
  updateMusicButton();
});

/* ------------------------------ XR lifecycle ------------------------------ */

renderer.xr.addEventListener("sessionstart", () => {
  camera.position.set(0, 0, 0);
  camera.rotation.set(0, 0, 0);
  for (const h of controllers) h.prevRigPos = null;
  music.start().then(updateMusicButton);
  statusEl.textContent = "You are in VR — swing your arms to run!";
});
renderer.xr.addEventListener("sessionend", () => {
  camera.position.set(0, 1.6, 0);
  camera.rotation.set(pitch, yaw, 0, "YXZ");
  for (const h of controllers) h.prevRigPos = null;
  statusEl.textContent = pointerLocked ? "Desktop mode" : "Click the scene, then WASD + mouse to explore.";
});

if ("xr" in navigator) {
  navigator.xr.isSessionSupported("immersive-vr").then((supported) => {
    statusEl.textContent = supported
      ? "VR headset found — put it on and press Enter VR."
      : "No VR headset detected — desktop mode: click scene, WASD + mouse, Space to jump.";
  }).catch(() => {
    statusEl.textContent = "Desktop mode: click the scene, then WASD + mouse.";
  });
} else {
  statusEl.textContent = "Desktop mode: click the scene, then WASD + mouse, Space to jump.";
}

/* ------------------------------ environment ------------------------------- */

function updateEnvironment(t, dt) {
  for (const c of clouds) {
    c.group.position.x += c.speed * dt;
    if (c.group.position.x > 120) c.group.position.x = -120;
    if (c.group.position.x < -120) c.group.position.x = 120;
  }

  // Drifting pollen
  const pos = pollen.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i) + pollenVel[i * 3] * dt + Math.sin(t * 0.7 + i) * 0.0015;
    let y = pos.getY(i) + pollenVel[i * 3 + 1] * dt;
    let z = pos.getZ(i) + pollenVel[i * 3 + 2] * dt;
    if (y > 3.4) y = 0.2;
    if (y < 0.1) y = 3.2;
    if (Math.hypot(x, z) > 14) { x *= 0.9; z *= 0.9; }
    pos.setXYZ(i, x, y, z);
  }
  pos.needsUpdate = true;

  // Butterflies looping lazily over the grass
  for (const b of butterflies) {
    const a = t * b.speed + b.offset;
    const x = Math.cos(a) * b.radius;
    const z = Math.sin(a * 1.3) * b.radius * 0.8;
    const y = 1.1 + Math.sin(t * 0.9 + b.offset) * 0.55 + Math.sin(t * 3.1 + b.offset) * 0.08;
    const prev = b.group.position.clone();
    b.group.position.set(x, y, z);
    if (prev.lengthSq() > 0) {
      const dir = b.group.position.clone().sub(prev);
      if (dir.lengthSq() > 0.000001) b.group.rotation.y = Math.atan2(dir.x, dir.z);
    }
    const flap = Math.sin(t * 16 + b.offset) * 0.95;
    b.left.rotation.z = flap;
    b.right.rotation.z = -flap;
  }
}

/* --------------------------------- main loop ------------------------------ */

const clock = new THREE.Clock();

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  if (renderer.xr.isPresenting) {
    updateGorillaLocomotion(dt);
  } else {
    updateDesktop(dt);
  }

  // Fell off the world? Drift back to the grass.
  if (rig.position.y < -18) resetPlayer();

  updateEnvironment(t, dt);
  renderer.render(scene, camera);
});

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
