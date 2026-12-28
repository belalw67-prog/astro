import assert from 'node:assert/strict';
import test from 'node:test';
import { JAR_HEIGHT, JAR_WIDTH, MAX_TIER, WILD_TIER, getOrbDef } from '../js/orbs.js';
import {
  DANGER_LIMIT_SEC,
  computeDropGuideY,
  consumeEvents,
  createOrbBody,
  createWorld,
  dropCurrentOrb,
  nudgeJar,
  restoreWorld,
  serializeWorld,
  setAimX,
  stepWorld,
  swapCurrentOrb,
} from '../js/physics.js';

test('orb tiers increase monotonically in radius and points', () => {
  for (let i = 1; i <= MAX_TIER; i += 1) {
    assert.ok(getOrbDef(i).radius > getOrbDef(i - 1).radius);
    assert.ok(getOrbDef(i).points > getOrbDef(i - 1).points);
  }
});

test('dropping an orb respects cooldown and clamps within jar walls', () => {
  const w = createWorld('classic');
  setAimX(w, -500);
  const r = getOrbDef(w.currentTier).radius;
  assert.ok(w.aimX >= r + 4);
  setAimX(w, 9999);
  assert.ok(w.aimX <= JAR_WIDTH - r - 4);

  const first = dropCurrentOrb(w);
  assert.ok(first);
  assert.equal(w.orbs.length, 1);
  // Rapid second click during cooldown is blocked cleanly
  assert.equal(dropCurrentOrb(w), null);
  assert.equal(w.orbs.length, 1);

  for (let i = 0; i < 10; i += 1) stepWorld(w, 0.04);
  assert.equal(w.dropCooldown, 0);
});

test('two matching orbs fuse into tier + 1 and score increases', () => {
  const w = createWorld('classic');
  const a = createOrbBody(w.nextId++, 1, 200, 420, 0, 0);
  const b = createOrbBody(w.nextId++, 1, 220, 420, 0, 0);
  w.orbs.push(a, b);
  stepWorld(w, 0.016);

  assert.equal(w.orbs.length, 1);
  assert.equal(w.orbs[0].tier, 2);
  assert.equal(w.merges, 1);
  assert.ok(w.score >= getOrbDef(2).points);
  const events = consumeEvents(w);
  assert.ok(events.some((e) => e.type === 'merge' && e.tier === 2));
});

test('wild comet orb merges with any tier orb', () => {
  const w = createWorld('comet');
  w.orbs.push(
    createOrbBody(w.nextId++, 4, 210, 420, 0, 0),
    createOrbBody(w.nextId++, WILD_TIER, 230, 420, 0, 0)
  );
  stepWorld(w, 0.016);
  assert.equal(w.orbs.length, 1);
  assert.equal(w.orbs[0].tier, 5);
});

test('two Helios (tier 10) orbs trigger Supernova and clear both', () => {
  const w = createWorld('classic');
  w.orbs.push(
    createOrbBody(w.nextId++, MAX_TIER, 200, 420, 0, 0),
    createOrbBody(w.nextId++, MAX_TIER, 240, 420, 0, 0)
  );
  stepWorld(w, 0.016);
  assert.equal(w.orbs.length, 0);
  assert.equal(w.supernovas, 1);
  assert.ok(w.score >= 5000);
  assert.ok(consumeEvents(w).some((e) => e.type === 'supernova'));
});

test('swap, nudge, and drop guide behave accurately', () => {
  const w = createWorld('classic');
  w.currentTier = 0;
  w.nextTier = 3;
  assert.equal(swapCurrentOrb(w), true);
  assert.equal(w.currentTier, 3);
  assert.equal(w.nextTier, 0);
  assert.equal(w.swapsLeft, 2);

  const floorGuide = computeDropGuideY(w, 210, 3);
  assert.equal(floorGuide, JAR_HEIGHT - getOrbDef(3).radius);

  w.orbs.push(createOrbBody(w.nextId++, 2, 210, 500, 0, 0));
  const orbGuide = computeDropGuideY(w, 210, 3);
  assert.ok(orbGuide < floorGuide);

  assert.equal(nudgeJar(w), true);
  assert.equal(w.nudgesLeft, 1);
  assert.ok(w.orbs[0].vy < 0);
});

test('overflow danger line waits for grace age and duration before ending game', () => {
  const w = createWorld('classic');
  const orb = createOrbBody(w.nextId++, 2, 210, 80, 0, 0);
  orb.age = 0;
  w.orbs.push(orb);

  // During initial grace age, timer stays at 0
  stepWorld(w, 0.016);
  assert.equal(w.dangerTimer, 0);
  assert.equal(w.gameOver, false);

  // Once settled above rim, timer climbs and ends cleanly at DANGER_LIMIT_SEC
  orb.age = 2.0;
  orb.y = 70;
  let steps = 0;
  while (!w.gameOver && steps < 120) {
    orb.y = 70;
    orb.vy = 0;
    stepWorld(w, 0.04);
    steps += 1;
  }
  assert.equal(w.gameOver, true);
  assert.equal(w.dangerTimer, DANGER_LIMIT_SEC);
});

test('serializeWorld and restoreWorld preserve state and reject corrupt saves', () => {
  const w = createWorld('classic');
  w.score = 420;
  w.orbs.push(createOrbBody(w.nextId++, 2, 180, 500, 0, 0));
  const raw = JSON.parse(JSON.stringify(serializeWorld(w)));
  const restored = restoreWorld(raw);
  assert.ok(restored);
  assert.equal(restored.score, 420);
  assert.equal(restored.orbs.length, 1);

  assert.equal(restoreWorld(null), null);
  assert.equal(restoreWorld({ version: 1, mode: 'bad' }), null);
  raw.orbs[0].tier = 999;
  assert.equal(restoreWorld(raw), null);
});

test('stability fuzz test: 60 dropped orbs stay finite, clamped inside jar, and never NaN', () => {
  const w = createWorld('comet');
  for (let i = 0; i < 60; i += 1) {
    setAimX(w, 40 + ((i * 73) % 340));
    dropCurrentOrb(w);
    for (let f = 0; f < 30; f += 1) {
      stepWorld(w, 0.016);
      for (const o of w.orbs) {
        assert.ok(Number.isFinite(o.x) && Number.isFinite(o.y));
        assert.ok(Number.isFinite(o.vx) && Number.isFinite(o.vy));
        assert.ok(o.x >= o.r - 0.1 && o.x <= JAR_WIDTH - o.r + 0.1);
        assert.ok(o.y <= JAR_HEIGHT - o.r + 0.1);
      }
      if (w.gameOver) break;
    }
    if (w.gameOver) break;
  }
  assert.ok(w.dropsCount >= 10);
});
