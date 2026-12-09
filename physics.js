// Minimal physics engine for SkyChunk + direct port of AnotherAxiom's
// GorillaLocomotion Player.cs (GorillaLocomotion.unitypackage, MIT).
//
// Package values read from the unitypackage (Player.cs code defaults and the
// "Gorilla Rig" prefab serialized fields, which set the values Player.cs
// leaves unset):
//   velocityHistorySize 8, maxArmLength 1.5, unStickDistance 1,
//   velocityLimit 0.4, maxJumpSpeed 6.5, jumpMultiplier 1.1,
//   minimumRaycastDistance 0.05, defaultSlideFactor 0.03,
//   defaultPrecision 0.995, hand offsets (0,0,0), locomotionEnabledLayers = layer 0.
//   Head sphere (Main Camera) radius 0.15, centre (0,0,0); body capsule on the
//   "Capsule" child of Main Camera: radius 0.15, height 0.5, direction Y,
//   centre offset (0,-0.24,-0.06) from the camera (Player.cs sets its world
//   rotation to head yaw only each Update, so its axis stays vertical).
//   Hand follower spheres (visual only, no colliders), scale 0.1, at
//   left (0.111,-0.444,-0.013) / right (-0.063,-0.324,0.218) under Gorilla Rig.
//   Rigidbody: mass 1, drag 0, angularDrag 0.05, useGravity, rotation frozen.
// The prefab also carries minimumStickLength 0.01 / stickAssist 0.5 /
// hand stick normals, but those fields do not exist in the shipped Player.cs,
// so they have no effect and are not ported.

export const GRAVITY = 9.8;
export const PHYSICS_SUBSTEP = 1 / 120;
// Prefab colliders have no material (fileID 0) -> Unity default PhysX
// material: dynamic friction 0.6, bounciness 0.
export const CONTACT_FRICTION = 0.6;

const v3 = (x = 0, y = 0, z = 0) => ({ x, y, z });
const clone = (a) => ({ x: a.x, y: a.y, z: a.z });
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const scale = (a, s) => ({ x: a.x * s, y: a.y * s, z: a.z * s });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const length = (a) => Math.hypot(a.x, a.y, a.z);
const normalize = (a) => {
  const l = length(a);
  return l > 1e-12 ? scale(a, 1 / l) : v3(0, 1, 0);
};
const projectOnPlane = (v, n) => sub(v, scale(n, dot(v, n)));

/* --------------------------- island collider ---------------------------- */
// Solid of revolution. Profile (radius, y), clockwise from top centre:
// (0,0) -> (R,0) -> (dirtBottomR, dirtBottomY) -> (0, tipY).
// By symmetry the closest surface point to any point lies in the point's
// azimuthal plane, so closest-point reduces to 2D segment distance in
// (radius, y); outward normal per segment is (-dy, dr) for this winding.
export class IslandCollider {
  constructor({ topRadius = 11, dirtBottomRadius = 7.6, dirtBottomY = -3.2, tipY = -7.4 } = {}) {
    this.profile = [[0, 0], [topRadius, 0], [dirtBottomRadius, dirtBottomY], [0, tipY]];
  }

  closestPoint(p) {
    const r = Math.hypot(p.x, p.z);
    const azx = r > 1e-9 ? p.x / r : 1;
    const azz = r > 1e-9 ? p.z / r : 0;
    let best = null;
    for (let i = 0; i < this.profile.length - 1; i++) {
      const [r1, y1] = this.profile[i];
      const [r2, y2] = this.profile[i + 1];
      const dr = r2 - r1;
      const dy = y2 - y1;
      const len2 = dr * dr + dy * dy;
      const t = len2 > 0 ? Math.min(1, Math.max(0, ((r - r1) * dr + (p.y - y1) * dy) / len2)) : 0;
      const cr = r1 + dr * t;
      const cy = y1 + dy * t;
      const point = { x: azx * cr, y: cy, z: azz * cr };
      const distance = Math.hypot(p.x - point.x, p.y - point.y, p.z - point.z);
      if (!best || distance < best.distance) {
        const nl = Math.sqrt(len2) || 1;
        const nr = -dy / nl;
        const ny = dr / nl;
        best = { point, normal: { x: azx * nr, y: ny, z: azz * nr }, distance };
      }
    }
    return best;
  }

  // Swept sphere via conservative advancement on the distance field.
  // Returns { distance (centre travel at contact), point, normal } or null.
  sphereCast(origin, radius, move, maxDistance) {
    const moveLen = length(move);
    if (moveLen < 1e-9 || maxDistance <= 0) return null;
    const dir = scale(move, 1 / moveLen);
    let cur = clone(origin);
    let travel = 0;
    let c = this.closestPoint(cur);
    if (c.distance <= radius) return { distance: 0, point: c.point, normal: c.normal };
    for (let i = 0; i < 512; i++) {
      c = this.closestPoint(cur);
      const gap = c.distance - radius;
      if (gap <= 1e-5) return { distance: travel, point: c.point, normal: c.normal };
      const remaining = maxDistance - travel;
      if (remaining <= 0) break;
      const step = Math.min(gap, remaining);
      cur = add(cur, scale(dir, step));
      travel += step;
      if (travel >= maxDistance) {
        c = this.closestPoint(cur);
        return c.distance <= radius + 1e-4 ? { distance: travel, point: c.point, normal: c.normal } : null;
      }
    }
    return null;
  }

  rayCast(origin, move, maxDistance) {
    return this.sphereCast(origin, 0, move, maxDistance);
  }
}

/* ------------------------------ rigid bodies ---------------------------- */
// Body: { position:{x,y,z}, velocity:{x,y,z}, spheres:[{offset, radius}] }
// Semi-implicit Euler at fixed substeps, gravity, positional depenetration
// along contact normals, velocity into the surface removed (no bounce).
// Drag 0 (prefab m_Drag: 0).
export class PhysicsWorld {
  constructor(island) {
    this.island = island;
  }

  resolveBody(body, h = PHYSICS_SUBSTEP) {
    let grounded = false;
    let contactNormal = null;
    let contactDepth = 0;
    for (const s of body.spheres) {
      const wp = add(body.position, s.offset);
      const c = this.island.closestPoint(wp);
      const depth = s.radius - c.distance;
      if (depth > 0) {
        const push = scale(c.normal, depth);
        body.position = add(body.position, push);
        const vn = dot(body.velocity, c.normal);
        if (vn < 0) body.velocity = sub(body.velocity, scale(c.normal, vn));
        if (c.normal.y > 0.4) grounded = true;
        if (depth > contactDepth) { contactDepth = depth; contactNormal = c.normal; }
      }
    }
    if (body.capsule) {
      // Vertical-axis capsule (axis stays Y: Player.cs forces yaw-only
      // rotation on the body collider). Distance from the axis segment to
      // the island surface, minimised by coarse sampling + golden refine.
      const { centerOffset, halfHeight, radius } = body.capsule;
      const cy = body.position.y + centerOffset.y;
      const a = { x: body.position.x + centerOffset.x, y: cy - halfHeight, z: body.position.z + centerOffset.z };
      const pointAt = (t) => ({
        x: a.x,
        y: a.y + 2 * halfHeight * t,
        z: a.z,
      });
      const distAt = (t) => this.island.closestPoint(pointAt(t)).distance;
      let bestT = 0;
      let bestD = Infinity;
      const N = 20;
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const d = distAt(t);
        if (d < bestD) { bestD = d; bestT = t; }
      }
      let lo = Math.max(0, bestT - 1 / N);
      let hi = Math.min(1, bestT + 1 / N);
      const gr = (Math.sqrt(5) - 1) / 2;
      let x1 = hi - gr * (hi - lo);
      let x2 = lo + gr * (hi - lo);
      let f1 = distAt(x1);
      let f2 = distAt(x2);
      for (let i = 0; i < 24; i++) {
        if (f1 > f2) { lo = x1; x1 = x2; f1 = f2; x2 = lo + gr * (hi - lo); f2 = distAt(x2); }
        else { hi = x2; x2 = x1; f2 = f1; x1 = hi - gr * (hi - lo); f1 = distAt(x1); }
      }
      bestT = (lo + hi) / 2;
      const c = this.island.closestPoint(pointAt(bestT));
      const depth = radius - c.distance;
      if (depth > 0) {
        const push = scale(c.normal, depth);
        body.position = add(body.position, push);
        const vn = dot(body.velocity, c.normal);
        if (vn < 0) body.velocity = sub(body.velocity, scale(c.normal, vn));
        if (c.normal.y > 0.4) grounded = true;
        if (depth > contactDepth) { contactDepth = depth; contactNormal = c.normal; }
      }
    }
    if (contactNormal) {
      // Coulomb friction against the strongest contact: decelerate the
      // tangential velocity by mu*g*h per substep, stopping at zero.
      const n = contactNormal;
      const vNormal = scale(n, dot(body.velocity, n));
      let vt = sub(body.velocity, vNormal);
      const sp = length(vt);
      if (sp > 0) {
        const decel = CONTACT_FRICTION * GRAVITY * h;
        vt = scale(vt, sp <= decel ? 0 : (sp - decel) / sp);
        body.velocity = add(vNormal, vt);
      }
    }
    return grounded;
  }

  integrateBody(body, dt) {
    if (dt <= 0) return false;
    const steps = Math.max(1, Math.ceil(dt / PHYSICS_SUBSTEP));
    const h = dt / steps;
    let grounded = false;
    for (let i = 0; i < steps; i++) {
      body.velocity.y -= GRAVITY * h;
      body.position.x += body.velocity.x * h;
      body.position.y += body.velocity.y * h;
      body.position.z += body.velocity.z * h;
      if (this.resolveBody(body, h)) grounded = true;
    }
    return grounded;
  }
}

/* ------------------------ GorillaLocomotion port ------------------------ */
export const GORILLA_DEFAULTS = Object.freeze({
  velocityHistorySize: 8,
  maxArmLength: 1.5,
  unStickDistance: 1,
  velocityLimit: 0.4,
  maxJumpSpeed: 6.5,
  jumpMultiplier: 1.1,
  minimumRaycastDistance: 0.05,
  defaultSlideFactor: 0.03,
  defaultPrecision: 0.995,
  headRadius: 0.15,
  bodyCapsuleRadius: 0.15,
  bodyCapsuleHeight: 0.5,
  // Capsule centre relative to the head/camera (prefab Capsule local position).
  bodyCapsuleCenterOffset: { x: 0, y: -0.24, z: -0.06 },
  // Hand follower local positions under Gorilla Rig (= GorillaPlayer origin).
  leftHandFollowerOffset: { x: 0.111, y: -0.444, z: -0.013 },
  rightHandFollowerOffset: { x: -0.063, y: -0.324, z: 0.218 },
  slipSingleHand: 0.001, // Player.cs: slipPercentage fallback for single hand
  gravity: 9.8,
  disableMovement: false,
});

// Direct port of Player.cs Update()/IterativeCollisionSphereCast()/
// CollisionsSphereCast()/StoreVelocities()/Turn() to plain-vector callbacks:
//   inputs.getPlayerPosition()  -> {x,y,z} (rigidbody transform position)
//   inputs.setPlayerPosition(p) -> move transform (teleport, as in Player.cs)
//   inputs.getHeadPosition() / getLeftHandPosition() / getRightHandPosition()
//     -> {x,y,z} world, or null when tracking is lost (hand freezes at last)
// The caller owns the rigidbody velocity: this.velocity mirrors
// playerRigidBody.velocity writes in Player.cs.
export class GorillaLocomotion {
  constructor(island, config = {}) {
    this.island = island;
    this.cfg = { ...GORILLA_DEFAULTS, ...config };
    this.velocity = v3();
    this.wasLeftHandTouching = false;
    this.wasRightHandTouching = false;
    this.needsInit = true;
    this.lastLeftHandPosition = v3();
    this.lastRightHandPosition = v3();
    this.lastHeadPosition = v3();
    this.lastPosition = v3();
    this.currentVelocity = v3();
    this.denormalizedVelocityAverage = v3();
    this.velocityHistory = [];
    this.velocityIndex = 0;
  }

  requestInit() {
    this.needsInit = true;
  }

  _init(inputs) {
    const head = inputs.getHeadPosition() || v3(0, 1.6, 0);
    this.lastHeadPosition = clone(head);
    // Player.cs InitializeValues seeds last hand positions from the follower
    // transforms; with tracked grips available those are the spawn equivalent
    // in a floor-origin rig, otherwise fall back to the prefab offsets.
    const playerPos = inputs.getPlayerPosition();
    this.lastLeftHandPosition = clone(inputs.getLeftHandPosition() || add(playerPos, this.cfg.leftHandFollowerOffset));
    this.lastRightHandPosition = clone(inputs.getRightHandPosition() || add(playerPos, this.cfg.rightHandFollowerOffset));
    this.lastPosition = clone(playerPos);
    this.velocityHistory = Array.from({ length: this.cfg.velocityHistorySize }, () => v3());
    this.velocityIndex = 0;
    this.currentVelocity = v3();
    this.denormalizedVelocityAverage = v3();
    this.velocity = v3();
    this.wasLeftHandTouching = false;
    this.wasRightHandTouching = false;
    this.needsInit = false;
  }

  // Player.cs CurrentLeft/RightHandPosition: hand offsets are (0,0,0) in the
  // prefab, so PositionWithOffset is the raw hand world position, clamped to
  // maxArmLength from the head.
  _currentHandPosition(side, inputs) {
    const last = side === "left" ? this.lastLeftHandPosition : this.lastRightHandPosition;
    const raw = (side === "left" ? inputs.getLeftHandPosition() : inputs.getRightHandPosition()) || clone(last);
    const head = inputs.getHeadPosition() || clone(this.lastHeadPosition);
    const diff = sub(raw, head);
    if (length(diff) < this.cfg.maxArmLength) return clone(raw);
    return add(head, scale(normalize(diff), this.cfg.maxArmLength));
  }

  // Player.cs CollisionsSphereCast (see physics.js header for values).
  _collisionsSphereCast(start, radius, movement, precision) {
    const miss = { hit: false, finalPosition: v3(), point: v3(), normal: v3(0, 1, 0), distance: 0 };
    const moveLen = length(movement);
    if (moveLen < 1e-9) {
      const c = this.island.closestPoint(start);
      return c.distance <= radius
        ? { hit: true, finalPosition: clone(start), point: c.point, normal: c.normal, distance: 0 }
        : miss;
    }
    const first = this.island.sphereCast(start, radius * precision, movement, moveLen + radius * (1 - precision));
    if (first) {
      let finalPosition = add(first.point, scale(first.normal, radius));
      const toFinal = sub(finalPosition, start);
      const toFinalLen = length(toFinal);
      const inner = toFinalLen > 1e-9
        ? this.island.sphereCast(start, radius * precision * precision, toFinal, toFinalLen + radius * (1 - precision * precision))
        : null;
      if (inner) {
        const adjusted = Math.max(0, first.distance - radius * (1 - precision * precision));
        finalPosition = toFinalLen > 1e-9 ? add(start, scale(normalize(toFinal), adjusted)) : clone(start);
        return { hit: true, finalPosition, point: inner.point, normal: inner.normal, distance: adjusted };
      }
      const ray = this.island.rayCast(start, toFinal, toFinalLen + radius * precision * precision * 0.999);
      if (ray) return { hit: true, finalPosition: clone(start), point: ray.point, normal: ray.normal, distance: 0 };
      return { hit: true, finalPosition, point: first.point, normal: first.normal, distance: first.distance };
    }
    const anti = this.island.rayCast(start, movement, moveLen + radius * precision * 0.999);
    if (anti) return { hit: true, finalPosition: clone(start), point: anti.point, normal: anti.normal, distance: 0 };
    return miss;
  }

  // Player.cs IterativeCollisionSphereCast. SkyChunk has no Surface
  // components, so slipPercentage is the hardcoded fallback from Player.cs.
  _iterativeCollisionSphereCast(start, radius, movement, precision, singleHand) {
    const first = this._collisionsSphereCast(start, radius, movement, precision);
    if (first.hit) {
      const slipPercentage = singleHand ? this.cfg.slipSingleHand : this.cfg.defaultSlideFactor;
      const slide = scale(
        projectOnPlane(sub(add(start, movement), first.finalPosition), first.normal),
        slipPercentage,
      );
      const second = this._collisionsSphereCast(first.finalPosition, radius, slide, precision * precision);
      if (second.hit) return second;
      const from = add(first.finalPosition, slide);
      const third = this._collisionsSphereCast(from, radius, sub(add(start, movement), from), precision * precision * precision);
      if (third.hit) return third;
      return { hit: true, finalPosition: first.finalPosition, point: first.point, normal: first.normal, distance: first.distance };
    }
    const ml = length(movement);
    if (ml < 1e-9) return { hit: false, finalPosition: v3(), point: v3(), normal: v3(0, 1, 0), distance: 0 };
    const sanity = this._collisionsSphereCast(
      start,
      radius * precision * 0.66,
      scale(normalize(movement), ml + radius * precision * 0.34),
      precision * 0.66,
    );
    if (sanity.hit) return { hit: true, finalPosition: clone(start), point: sanity.point, normal: sanity.normal, distance: 0 };
    return { hit: false, finalPosition: v3(), point: v3(), normal: v3(0, 1, 0), distance: 0 };
  }

  // Player.cs StoreVelocities()
  _storeVelocities(inputs) {
    const size = this.cfg.velocityHistorySize;
    this.velocityIndex = (this.velocityIndex + 1) % size;
    const oldestVelocity = this.velocityHistory[this.velocityIndex];
    const pos = inputs.getPlayerPosition();
    this.currentVelocity = scale(sub(pos, this.lastPosition), 1 / this._dt);
    this.denormalizedVelocityAverage = add(
      this.denormalizedVelocityAverage,
      scale(sub(this.currentVelocity, oldestVelocity), 1 / size),
    );
    this.velocityHistory[this.velocityIndex] = clone(this.currentVelocity);
    this.lastPosition = clone(pos);
  }

  // Player.cs Turn(): rotate stored velocities (caller rotates the player).
  Turn(degrees) {
    const rad = (degrees * Math.PI) / 180;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const rot = (a) => ({ x: a.x * c + a.z * s, y: a.y, z: -a.x * s + a.z * c });
    this.currentVelocity = rot(this.currentVelocity);
    this.denormalizedVelocityAverage = rot(this.denormalizedVelocityAverage);
    this.velocityHistory = this.velocityHistory.map(rot);
  }

  // Player.cs Update(), line for line.
  update(dt, inputs) {
    if (dt <= 0) return { leftHandColliding: false, rightHandColliding: false };
    this._dt = dt;
    if (this.needsInit) {
      this._init(inputs);
      return { leftHandColliding: false, rightHandColliding: false };
    }
    const cfg = this.cfg;
    let leftHandColliding = false;
    let rightHandColliding = false;
    let firstIterationLeftHand = v3();
    let firstIterationRightHand = v3();

    // left hand
    let distanceTraveled = add(
      sub(this._currentHandPosition("left", inputs), this.lastLeftHandPosition),
      v3(0, -2 * cfg.gravity * dt * dt, 0),
    );
    let cast = this._iterativeCollisionSphereCast(
      this.lastLeftHandPosition, cfg.minimumRaycastDistance, distanceTraveled, cfg.defaultPrecision, true,
    );
    if (cast.hit) {
      firstIterationLeftHand = this.wasLeftHandTouching
        ? sub(this.lastLeftHandPosition, this._currentHandPosition("left", inputs))
        : sub(cast.finalPosition, this._currentHandPosition("left", inputs));
      this.velocity = v3();
      leftHandColliding = true;
    }

    // right hand
    distanceTraveled = add(
      sub(this._currentHandPosition("right", inputs), this.lastRightHandPosition),
      v3(0, -2 * cfg.gravity * dt * dt, 0),
    );
    cast = this._iterativeCollisionSphereCast(
      this.lastRightHandPosition, cfg.minimumRaycastDistance, distanceTraveled, cfg.defaultPrecision, true,
    );
    if (cast.hit) {
      firstIterationRightHand = this.wasRightHandTouching
        ? sub(this.lastRightHandPosition, this._currentHandPosition("right", inputs))
        : sub(cast.finalPosition, this._currentHandPosition("right", inputs));
      this.velocity = v3();
      rightHandColliding = true;
    }

    // average or add
    const bothHands = (leftHandColliding || this.wasLeftHandTouching) && (rightHandColliding || this.wasRightHandTouching);
    let rigidBodyMovement = bothHands
      ? scale(add(firstIterationLeftHand, firstIterationRightHand), 0.5)
      : add(firstIterationLeftHand, firstIterationRightHand);

    // check valid head movement
    const headCurrent = inputs.getHeadPosition() || clone(this.lastHeadPosition);
    const headMove = sub(add(headCurrent, rigidBodyMovement), this.lastHeadPosition);
    cast = this._iterativeCollisionSphereCast(
      this.lastHeadPosition, cfg.headRadius, headMove, cfg.defaultPrecision, false,
    );
    if (cast.hit) {
      rigidBodyMovement = sub(cast.finalPosition, this.lastHeadPosition);
      const rayVec = add(sub(headCurrent, this.lastHeadPosition), rigidBodyMovement);
      const ray = this.island.rayCast(
        this.lastHeadPosition, rayVec, length(rayVec) + cfg.headRadius * cfg.defaultPrecision * 0.999,
      );
      if (ray) rigidBodyMovement = sub(this.lastHeadPosition, headCurrent);
    }

    if (length(rigidBodyMovement) > 0) {
      inputs.setPlayerPosition(add(inputs.getPlayerPosition(), rigidBodyMovement));
    }

    this.lastHeadPosition = clone(inputs.getHeadPosition() || this.lastHeadPosition);

    // do final left hand position
    distanceTraveled = sub(this._currentHandPosition("left", inputs), this.lastLeftHandPosition);
    cast = this._iterativeCollisionSphereCast(
      this.lastLeftHandPosition, cfg.minimumRaycastDistance, distanceTraveled, cfg.defaultPrecision, !bothHands,
    );
    if (cast.hit) {
      this.lastLeftHandPosition = clone(cast.finalPosition);
      leftHandColliding = true;
    } else {
      this.lastLeftHandPosition = this._currentHandPosition("left", inputs);
    }

    // do final right hand position
    distanceTraveled = sub(this._currentHandPosition("right", inputs), this.lastRightHandPosition);
    cast = this._iterativeCollisionSphereCast(
      this.lastRightHandPosition, cfg.minimumRaycastDistance, distanceTraveled, cfg.defaultPrecision, !bothHands,
    );
    if (cast.hit) {
      this.lastRightHandPosition = clone(cast.finalPosition);
      rightHandColliding = true;
    } else {
      this.lastRightHandPosition = this._currentHandPosition("right", inputs);
    }

    this._storeVelocities(inputs);

    if ((rightHandColliding || leftHandColliding) && !cfg.disableMovement) {
      const mag = length(this.denormalizedVelocityAverage);
      if (mag > cfg.velocityLimit) {
        this.velocity = mag * cfg.jumpMultiplier > cfg.maxJumpSpeed
          ? scale(normalize(this.denormalizedVelocityAverage), cfg.maxJumpSpeed)
          : scale(this.denormalizedVelocityAverage, cfg.jumpMultiplier);
      }
    }

    // check to see if left hand is stuck and we should unstick it
    {
      const cur = this._currentHandPosition("left", inputs);
      const head = inputs.getHeadPosition() || clone(this.lastHeadPosition);
      const toHand = sub(cur, head);
      if (
        leftHandColliding &&
        length(sub(cur, this.lastLeftHandPosition)) > cfg.unStickDistance &&
        !this.island.sphereCast(
          head, cfg.minimumRaycastDistance * cfg.defaultPrecision, toHand,
          length(toHand) - cfg.minimumRaycastDistance,
        )
      ) {
        this.lastLeftHandPosition = clone(cur);
        leftHandColliding = false;
      }
    }

    // check to see if right hand is stuck and we should unstick it
    {
      const cur = this._currentHandPosition("right", inputs);
      const head = inputs.getHeadPosition() || clone(this.lastHeadPosition);
      const toHand = sub(cur, head);
      if (
        rightHandColliding &&
        length(sub(cur, this.lastRightHandPosition)) > cfg.unStickDistance &&
        !this.island.sphereCast(
          head, cfg.minimumRaycastDistance * cfg.defaultPrecision, toHand,
          length(toHand) - cfg.minimumRaycastDistance,
        )
      ) {
        this.lastRightHandPosition = clone(cur);
        rightHandColliding = false;
      }
    }

    this.wasLeftHandTouching = leftHandColliding;
    this.wasRightHandTouching = rightHandColliding;
    return { leftHandColliding, rightHandColliding };
  }
}
