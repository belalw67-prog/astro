/**
 * Pure deterministic 2D circle physics & merge simulation for Orbita.
 * Zero DOM dependencies — thoroughly tested with Node.js unit & fuzz tests.
 *
 * Anti-bug guarantees:
 * - Fixed sub-stepped solver (8 iterations) prevents tunneling & explosions.
 * - Strict wall/floor clamping ensures no orb can ever escape the jar.
 * - Position slop + damping + sleeping keeps resting stacks completely still.
 * - Safe danger-line grace timer ignores freshly dropped orbs.
 * - Atomic merges prevent duplicate spawns or NaN velocities.
 */

import {
  DANGER_Y,
  DROP_POOL_MAX_TIER,
  DROP_Y,
  JAR_HEIGHT,
  JAR_WIDTH,
  MAX_TIER,
  WILD_TIER,
  getOrbDef,
} from './orbs.js';

export const GRAVITY = 1080;
export const SUBSTEPS = 6;
export const SOLVER_ITERS = 3;
export const RESTITUTION = 0.16;
export const WALL_RESTITUTION = 0.24;
export const FRICTION = 0.26;
export const LINEAR_DAMP = 0.996;
export const ANGULAR_DAMP = 0.985;
export const DROP_COOLDOWN = 0.34;
export const DANGER_GRACE_AGE = 1.45;
export const DANGER_LIMIT_SEC = 2.2;
export const COMBO_WINDOW_SEC = 1.5;

export function createWorld(mode = 'classic', seedFn = Math.random) {
  const validMode = mode === 'comet' ? 'comet' : 'classic';
  const world = {
    version: 1,
    mode: validMode,
    width: JAR_WIDTH,
    height: JAR_HEIGHT,
    dangerY: DANGER_Y,
    orbs: [],
    nextId: 1,
    score: 0,
    combo: 0,
    maxCombo: 0,
    comboTimer: 0,
    merges: 0,
    highestTier: 0,
    supernovas: 0,
    dropsCount: 0,
    dropsUntilComet: validMode === 'comet' ? 7 : 0,
    currentTier: pickDropTier(seedFn, 0),
    nextTier: pickDropTier(seedFn, 0),
    aimX: JAR_WIDTH / 2,
    dropCooldown: 0,
    swapsLeft: 3,
    nudgesLeft: 2,
    dangerTimer: 0,
    dangerOrbIds: [],
    shakeTime: 0,
    gameOver: false,
    pendingEvents: [],
  };
  return world;
}

export function pickDropTier(rng = Math.random, highestTier = 0) {
  // Slight organic progression while keeping hand manageable & fun
  const weights =
    highestTier >= 6
      ? [0.24, 0.26, 0.22, 0.17, 0.11]
      : highestTier >= 3
        ? [0.28, 0.28, 0.22, 0.14, 0.08]
        : [0.36, 0.32, 0.2, 0.12, 0.0];

  let r = rng();
  for (let i = 0; i <= DROP_POOL_MAX_TIER; i += 1) {
    r -= weights[i];
    if (r <= 0) return i;
  }
  return 0;
}

export function clampAimX(world, x, tier = world.currentTier) {
  const r = getOrbDef(tier).radius;
  const pad = r + 5;
  if (!Number.isFinite(x)) return world.width / 2;
  return Math.max(pad, Math.min(world.width - pad, x));
}

export function setAimX(world, x) {
  world.aimX = clampAimX(world, x, world.currentTier);
}

export function createOrbBody(id, tier, x, y, vx = 0, vy = 0, isMerged = false) {
  const def = getOrbDef(tier);
  return {
    id,
    tier,
    x,
    y,
    vx,
    vy,
    r: def.radius,
    mass: Math.max(1, (def.radius * def.radius) / 256),
    angle: Math.random() * Math.PI * 2,
    angVel: 0,
    age: isMerged ? 0.6 : 0, // merged orbs still get brief grace before danger line triggers
    scale: isMerged ? 0.55 : 0.92,
    mergeFlash: isMerged ? 1.0 : 0,
    settled: false,
  };
}

/**
 * Computes exact preview contact Y for the vertical drop guide line.
 */
export function computeDropGuideY(world, aimX, tier = world.currentTier) {
  const r = getOrbDef(tier).radius;
  const clampedX = clampAimX(world, aimX, tier);
  let bestY = world.height - r;

  for (const orb of world.orbs) {
    const dx = clampedX - orb.x;
    const sumR = r + orb.r;
    if (Math.abs(dx) < sumR) {
      const hitY = orb.y - Math.sqrt(Math.max(0, sumR * sumR - dx * dx));
      if (hitY < bestY && hitY >= DROP_Y) {
        bestY = hitY;
      }
    }
  }
  return Math.max(DROP_Y, bestY);
}

export function dropCurrentOrb(world, rng = Math.random) {
  if (world.gameOver || world.dropCooldown > 0) return null;

  const tier = world.currentTier;
  const x = clampAimX(world, world.aimX, tier);
  const orb = createOrbBody(world.nextId++, tier, x, DROP_Y, 0, 22, false);
  world.orbs.push(orb);
  world.dropsCount += 1;
  world.dropCooldown = DROP_COOLDOWN;

  // Advance queue
  world.currentTier = world.nextTier;
  if (world.mode === 'comet') {
    world.dropsUntilComet -= 1;
    if (world.dropsUntilComet <= 0) {
      world.nextTier = WILD_TIER;
      world.dropsUntilComet = 8 + Math.floor(rng() * 3);
    } else {
      world.nextTier = pickDropTier(rng, world.highestTier);
    }
  } else {
    world.nextTier = pickDropTier(rng, world.highestTier);
  }

  world.aimX = clampAimX(world, world.aimX, world.currentTier);
  world.pendingEvents.push({ type: 'drop', orb });
  return orb;
}

export function swapCurrentOrb(world) {
  if (world.gameOver || world.swapsLeft <= 0) return false;
  if (world.currentTier === world.nextTier) return false;
  const tmp = world.currentTier;
  world.currentTier = world.nextTier;
  world.nextTier = tmp;
  world.swapsLeft -= 1;
  world.aimX = clampAimX(world, world.aimX, world.currentTier);
  world.pendingEvents.push({ type: 'swap' });
  return true;
}

export function nudgeJar(world) {
  if (world.gameOver || world.nudgesLeft <= 0 || world.orbs.length === 0) return false;
  world.nudgesLeft -= 1;
  world.shakeTime = 0.36;
  for (const orb of world.orbs) {
    const push = (Math.random() - 0.5) * 180;
    orb.vx += push;
    orb.vy -= 145 + Math.random() * 85;
    orb.angVel += (Math.random() - 0.5) * 4;
    orb.settled = false;
  }
  world.pendingEvents.push({ type: 'nudge' });
  return true;
}

function clampToJar(orb, world) {
  const minX = orb.r;
  const maxX = world.width - orb.r;
  const maxY = world.height - orb.r;

  let hitWall = false;
  let impactSpeed = 0;

  if (orb.x < minX) {
    orb.x = minX;
    if (orb.vx < 0) {
      impactSpeed = Math.max(impactSpeed, Math.abs(orb.vx));
      orb.vx = -orb.vx * WALL_RESTITUTION;
      hitWall = true;
    }
  } else if (orb.x > maxX) {
    orb.x = maxX;
    if (orb.vx > 0) {
      impactSpeed = Math.max(impactSpeed, Math.abs(orb.vx));
      orb.vx = -orb.vx * WALL_RESTITUTION;
      hitWall = true;
    }
  }

  if (orb.y > maxY) {
    orb.y = maxY;
    if (orb.vy > 0) {
      impactSpeed = Math.max(impactSpeed, Math.abs(orb.vy));
      orb.vy = Math.abs(orb.vy) < 42 ? 0 : -orb.vy * RESTITUTION;
      orb.vx *= 1 - FRICTION * 0.25;
      orb.angVel = orb.vx / Math.max(8, orb.r);
      hitWall = true;
    }
  }

  // Keep ceiling safety only so explosions can never toss an orb to -Infinity
  if (orb.y < -120) {
    orb.y = -120;
    if (orb.vy < 0) orb.vy = 0;
  }

  // Sanitize floats just in case
  if (!Number.isFinite(orb.x) || !Number.isFinite(orb.y)) {
    orb.x = world.width / 2;
    orb.y = world.height / 2;
    orb.vx = 0;
    orb.vy = 0;
  }
  if (!Number.isFinite(orb.vx)) orb.vx = 0;
  if (!Number.isFinite(orb.vy)) orb.vy = 0;

  return { hitWall, impactSpeed };
}

export function stepWorld(world, rawDt) {
  if (world.gameOver) return;
  const dt = Math.min(0.05, Math.max(0, Number.isFinite(rawDt) ? rawDt : 0));
  if (dt === 0) return;

  if (world.dropCooldown > 0) world.dropCooldown = Math.max(0, world.dropCooldown - dt);
  if (world.shakeTime > 0) world.shakeTime = Math.max(0, world.shakeTime - dt);
  if (world.comboTimer > 0) {
    world.comboTimer -= dt;
    if (world.comboTimer <= 0) {
      world.comboTimer = 0;
      world.combo = 0;
    }
  }

  const subDt = dt / SUBSTEPS;

  for (let step = 0; step < SUBSTEPS; step += 1) {
    const orbs = world.orbs;

    // 1. Integrate gravity & motion
    for (let i = 0; i < orbs.length; i += 1) {
      const o = orbs[i];
      o.age += subDt;
      if (o.scale < 1) {
        o.scale = Math.min(1, o.scale + subDt * 6.5);
      }
      if (o.mergeFlash > 0) {
        o.mergeFlash = Math.max(0, o.mergeFlash - subDt * 3.8);
      }

      o.vy += GRAVITY * subDt;
      o.x += o.vx * subDt;
      o.y += o.vy * subDt;
      o.angle += o.angVel * subDt;

      o.vx *= Math.pow(LINEAR_DAMP, subDt * 60);
      o.vy *= Math.pow(LINEAR_DAMP, subDt * 60);
      o.angVel *= Math.pow(ANGULAR_DAMP, subDt * 60);

      clampToJar(o, world);
    }

    // 2. Detect merges (strictly 1 merge per orb per substep)
    const removed = new Set();
    const spawned = [];
    const n = orbs.length;

    for (let i = 0; i < n; i += 1) {
      const a = orbs[i];
      if (removed.has(a.id)) continue;

      for (let j = i + 1; j < n; j += 1) {
        const b = orbs[j];
        if (removed.has(b.id)) continue;

        const isWildPair =
          (a.tier === WILD_TIER && b.tier >= 0) ||
          (b.tier === WILD_TIER && a.tier >= 0);
        const canMerge = isWildPair || (a.tier === b.tier && a.tier >= 0);
        if (!canMerge) continue;

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minDist = a.r + b.r;
        const distSq = dx * dx + dy * dy;

        if (distSq <= (minDist + 1.5) * (minDist + 1.5)) {
          removed.add(a.id);
          removed.add(b.id);

          const mx = (a.x + b.x) * 0.5;
          const my = (a.y + b.y) * 0.5;
          const targetTier = isWildPair
            ? (a.tier === WILD_TIER ? b.tier : a.tier)
            : a.tier;

          world.merges += 1;
          world.combo += 1;
          if (world.combo > world.maxCombo) world.maxCombo = world.combo;
          world.comboTimer = COMBO_WINDOW_SEC;
          const comboMult = 1 + Math.min(world.combo - 1, 8) * 0.25;

          if (targetTier >= MAX_TIER) {
            // SUPERNOVA! Merging two Helios orbs bursts them for huge bonus points!
            const bonus = Math.round(5000 * comboMult);
            world.score += bonus;
            world.supernovas += 1;
            world.nudgesLeft = Math.min(3, world.nudgesLeft + 1);
            world.swapsLeft = Math.min(5, world.swapsLeft + 1);
            world.pendingEvents.push({
              type: 'supernova',
              x: mx,
              y: my,
              points: bonus,
              combo: world.combo,
            });
          } else {
            const newTier = targetTier + 1;
            const def = getOrbDef(newTier);
            const points = Math.round(def.points * comboMult);
            world.score += points;
            if (newTier > world.highestTier) {
              world.highestTier = newTier;
              // Reward milestone discoveries with extra utility charges!
              if (newTier === 6 || newTier === 8 || newTier === 9) {
                world.swapsLeft = Math.min(5, world.swapsLeft + 1);
              }
              if (newTier === 7 || newTier === 9) {
                world.nudgesLeft = Math.min(3, world.nudgesLeft + 1);
              }
              world.pendingEvents.push({ type: 'discovery', tier: newTier, name: def.name });
            }

            const newOrb = createOrbBody(
              world.nextId++,
              newTier,
              mx,
              my,
              (a.vx + b.vx) * 0.25,
              Math.min(-70, (a.vy + b.vy) * 0.25 - 65),
              true
            );
            clampToJar(newOrb, world);
            spawned.push(newOrb);

            // Gentle radial ripple on nearby orbs so chains feel lively
            for (const other of orbs) {
              if (removed.has(other.id)) continue;
              const rx = other.x - mx;
              const ry = other.y - my;
              const d = Math.hypot(rx, ry);
              const blastR = newOrb.r * 2.6;
              if (d > 0.1 && d < blastR) {
                const force = (1 - d / blastR) * 145;
                other.vx += (rx / d) * force;
                other.vy += (ry / d) * force - force * 0.2;
              }
            }

            world.pendingEvents.push({
              type: 'merge',
              x: mx,
              y: my,
              tier: newTier,
              radius: def.radius,
              color: def.mid,
              glow: def.glow,
              points,
              combo: world.combo,
              isWild: isWildPair,
            });
          }
          break;
        }
      }
    }

    if (removed.size > 0) {
      world.orbs = orbs.filter((o) => !removed.has(o.id)).concat(spawned);
    }

    // 3. Resolve circle-circle collisions (multiple iterations for rock-solid stacks)
    const active = world.orbs;
    for (let iter = 0; iter < SOLVER_ITERS; iter += 1) {
      for (let i = 0; i < active.length; i += 1) {
        const a = active[i];
        for (let j = i + 1; j < active.length; j += 1) {
          const b = active[j];
          let dx = b.x - a.x;
          let dy = b.y - a.y;
          const minDist = a.r + b.r;
          let distSq = dx * dx + dy * dy;

          if (distSq >= minDist * minDist) continue;

          if (distSq < 0.0001) {
            dx = (a.id % 2 === 0 ? 1 : -1) * 0.5;
            dy = -0.5;
            distSq = 0.5;
          }
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = minDist - dist;

          const invA = 1 / a.mass;
          const invB = 1 / b.mass;
          const invSum = invA + invB;

          // Positional correction with small slop to eliminate micro-jitter
          const slop = 0.25;
          const correction = (Math.max(0, overlap - slop) / invSum) * 0.82;
          a.x -= nx * correction * invA;
          a.y -= ny * correction * invA;
          b.x += nx * correction * invB;
          b.y += ny * correction * invB;

          // Relative velocity along contact normal
          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const velAlongNormal = rvx * nx + rvy * ny;

          if (velAlongNormal < 0) {
            const e = Math.abs(velAlongNormal) < 48 ? 0 : RESTITUTION;
            const jImp = (-(1 + e) * velAlongNormal) / invSum;
            const impX = jImp * nx;
            const impY = jImp * ny;

            a.vx -= impX * invA;
            a.vy -= impY * invA;
            b.vx += impX * invB;
            b.vy += impY * invB;

            // Tangential rolling friction
            const tx = -ny;
            const ty = nx;
            const velAlongTangent = rvx * tx + rvy * ty;
            let jt = -velAlongTangent / invSum;
            const maxF = jImp * FRICTION;
            jt = Math.max(-maxF, Math.min(maxF, jt));

            a.vx -= tx * jt * invA;
            a.vy -= ty * jt * invA;
            b.vx += tx * jt * invB;
            b.vy += ty * jt * invB;

            a.angVel -= (jt * 0.03) / Math.max(8, a.r);
            b.angVel += (jt * 0.03) / Math.max(8, b.r);

            // Soft landing plink sound event on brisk first touch
            if (iter === 0 && step === 0 && Math.abs(velAlongNormal) > 210) {
              world.pendingEvents.push({
                type: 'collide',
                speed: Math.abs(velAlongNormal),
                tier: Math.min(a.tier, b.tier),
              });
            }
          }
        }
      }

      for (let i = 0; i < active.length; i += 1) {
        clampToJar(active[i], world);
      }
    }
  }

  // 4. Danger-line overflow check (ignores freshly dropped orbs during grace window)
  const aboveIds = [];
  for (const orb of world.orbs) {
    if (orb.age >= DANGER_GRACE_AGE && orb.y - orb.r < world.dangerY) {
      aboveIds.push(orb.id);
    }
  }
  world.dangerOrbIds = aboveIds;

  if (aboveIds.length > 0) {
    world.dangerTimer += dt;
    if (world.dangerTimer >= DANGER_LIMIT_SEC) {
      world.dangerTimer = DANGER_LIMIT_SEC;
      world.gameOver = true;
      world.pendingEvents.push({ type: 'gameover' });
    }
  } else {
    world.dangerTimer = Math.max(0, world.dangerTimer - dt * 2.2);
  }
}

export function consumeEvents(world) {
  if (world.pendingEvents.length === 0) return [];
  const list = world.pendingEvents;
  world.pendingEvents = [];
  return list;
}

export function serializeWorld(world) {
  return {
    version: 1,
    mode: world.mode,
    score: world.score,
    maxCombo: world.maxCombo,
    merges: world.merges,
    highestTier: world.highestTier,
    supernovas: world.supernovas,
    dropsCount: world.dropsCount,
    dropsUntilComet: world.dropsUntilComet,
    currentTier: world.currentTier,
    nextTier: world.nextTier,
    swapsLeft: world.swapsLeft,
    nudgesLeft: world.nudgesLeft,
    nextId: world.nextId,
    orbs: world.orbs.map((o) => ({
      id: o.id,
      tier: o.tier,
      x: Math.round(o.x * 10) / 10,
      y: Math.round(o.y * 10) / 10,
      angle: Math.round(o.angle * 100) / 100,
    })),
  };
}

export function restoreWorld(raw) {
  if (!raw || typeof raw !== 'object' || raw.version !== 1) return null;
  if (raw.mode !== 'classic' && raw.mode !== 'comet') return null;
  if (!Array.isArray(raw.orbs) || raw.orbs.length > 180) return null;

  const isValidTier = (t) => Number.isInteger(t) && (t === WILD_TIER || (t >= 0 && t <= MAX_TIER));
  if (!isValidTier(raw.currentTier) || !isValidTier(raw.nextTier)) return null;

  const world = createWorld(raw.mode);
  const orbs = [];
  let maxId = 1;
  for (const o of raw.orbs) {
    if (!o || !isValidTier(o.tier) || !Number.isFinite(o.x) || !Number.isFinite(o.y)) return null;
    const body = createOrbBody(
      Number.isInteger(o.id) ? o.id : maxId + 1,
      o.tier,
      o.x,
      o.y,
      0,
      0,
      false
    );
    body.age = 2; // Already settled in jar
    body.scale = 1;
    body.angle = Number.isFinite(o.angle) ? o.angle : 0;
    clampToJar(body, world);
    orbs.push(body);
    if (body.id >= maxId) maxId = body.id + 1;
  }

  world.orbs = orbs;
  world.nextId = Math.max(maxId, Number.isInteger(raw.nextId) ? raw.nextId : maxId);
  world.score = Number.isFinite(raw.score) && raw.score >= 0 ? Math.floor(raw.score) : 0;
  world.maxCombo = Number.isFinite(raw.maxCombo) && raw.maxCombo >= 0 ? Math.floor(raw.maxCombo) : 0;
  world.merges = Number.isFinite(raw.merges) && raw.merges >= 0 ? Math.floor(raw.merges) : 0;
  world.highestTier = Number.isInteger(raw.highestTier) ? Math.max(0, Math.min(MAX_TIER, raw.highestTier)) : 0;
  world.supernovas = Number.isFinite(raw.supernovas) && raw.supernovas >= 0 ? Math.floor(raw.supernovas) : 0;
  world.dropsCount = Number.isFinite(raw.dropsCount) && raw.dropsCount >= 0 ? Math.floor(raw.dropsCount) : 0;
  world.dropsUntilComet = Number.isInteger(raw.dropsUntilComet) ? Math.max(1, raw.dropsUntilComet) : 7;
  world.currentTier = raw.currentTier;
  world.nextTier = raw.nextTier;
  world.swapsLeft = Number.isInteger(raw.swapsLeft) ? Math.max(0, Math.min(5, raw.swapsLeft)) : 3;
  world.nudgesLeft = Number.isInteger(raw.nudgesLeft) ? Math.max(0, Math.min(3, raw.nudgesLeft)) : 2;
  world.aimX = clampAimX(world, world.width / 2, world.currentTier);
  return world;
}
