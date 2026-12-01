// Emberhollow's wildlife: mossbacks that graze the day away, and the murk hounds that
// own the night. A hound hunts the keeper through the dark but will not cross firelight:
// it circles at the edge of a campfire's glow, snapping when she strays, and at dawn it
// runs for the tree line and is gone.

import { HOUND_BASE_CAP, HOUND_BITE, KEEPER_LIGHT_RADIUS } from './config.js';
import { daylightAt, isNight } from './daynight.js';
import { makeRng, randomRange } from './random.js';
import { addFloat, burstParticles, circleBlocked, lightAt, spawnPickup } from './world.js';

const HOUND_SPEED = 118;
const HOUND_RADIUS = 13;
const GRAZER_SPEED = 26;

/** An empty menagerie; grazers are stocked once, hounds arrive with the dark. */
export function createCreatures() {
  return { hounds: [], grazers: [], spawnT: 4 };
}

/** Set a few mossbacks grazing around the hollow. They want nothing from anyone. */
export function stockGrazers(creatures, world, rng) {
  for (let i = 0; i < 6; i += 1) {
    creatures.grazers.push({
      x: randomRange(rng, 200, 2360),
      y: randomRange(rng, 200, 1560),
      angle: rng() * Math.PI * 2,
      grazeT: randomRange(rng, 1, 5),
      moving: false,
      phase: rng() * Math.PI * 2,
    });
  }
}

/** Where a new hound slips in: just past the edge of sight, in the dark. */
function houndSpawnPoint(world, player, rng) {
  const angle = rng() * Math.PI * 2;
  const distance = randomRange(rng, 560, 720);
  return {
    x: Math.min(2540, Math.max(20, player.x + Math.cos(angle) * distance)),
    y: Math.min(1740, Math.max(20, player.y + Math.sin(angle) * distance)),
  };
}

/**
 * Move every creature one step. Hounds spawn while it is night, hunt, circle firelight
 * and bite; grazers wander and graze. Events the keeper must feel (a bite landing) are
 * written into the world as floats and particles, and onto the player as damage.
 */
export function updateCreatures(creatures, world, player, clock, dt, rng) {
  const night = isNight(clock);
  const cap = HOUND_BASE_CAP + Math.floor((clock.day - 1) / 1);
  creatures.spawnT -= dt;
  if (night && creatures.spawnT <= 0 && creatures.hounds.length < cap && !player.dead) {
    creatures.spawnT = randomRange(rng, 5, 9);
    const at = houndSpawnPoint(world, player, rng);
    if (!circleBlocked(world, at.x, at.y, HOUND_RADIUS)) {
      creatures.hounds.push({
        x: at.x, y: at.y, vx: 0, vy: 0, hp: 2, state: 'hunt', attackT: 0, hurtT: 0, phase: rng() * Math.PI * 2,
      });
      addFloat(world, at.x, at.y - 30, 'A howl in the dark…', '#b9c7e8');
    }
  }
  const dawn = daylightAt(clock.hour) > 0.35;
  for (const hound of creatures.hounds) {
    if (hound.hurtT > 0) hound.hurtT -= dt;
    if (hound.attackT > 0) hound.attackT -= dt;
    hound.phase += dt * 7;
    let wantX = 0;
    let wantY = 0;
    let speed = HOUND_SPEED;
    if (dawn) {
      hound.state = 'flee';
      wantX = hound.x - player.x;
      wantY = hound.y - player.y;
      speed = HOUND_SPEED * 1.25;
    } else {
      const toPlayerX = player.x - hound.x;
      const toPlayerY = player.y - hound.y;
      const dist = Math.hypot(toPlayerX, toPlayerY) || 1;
      const lit = Math.max(lightAt(world, hound.x, hound.y), dist < KEEPER_LIGHT_RADIUS + 26 ? 0.65 : 0);
      if (lit > 0.12 && dist > 44) {
        // At the firelight's edge: circle it, watching, never crossing.
        hound.state = 'circle';
        wantX = -toPlayerY / dist;
        wantY = toPlayerX / dist;
        speed = HOUND_SPEED * 0.55;
      } else {
        hound.state = 'hunt';
        wantX = toPlayerX / dist;
        wantY = toPlayerY / dist;
      }
      if (dist < 30 && hound.attackT <= 0 && !player.dead) {
        hound.attackT = 0.95;
        player.health = Math.max(0, player.health - HOUND_BITE);
        player.hurtT = 0.35;
        addFloat(world, player.x, player.y - 34, `-${HOUND_BITE}  Bitten!`, '#ff9a8a');
        burstParticles(world, player.x, player.y, '#c94f4f', 7, rng, 130);
      }
    }
    const stepX = hound.x + wantX * speed * dt;
    if (!circleBlocked(world, stepX, hound.y, HOUND_RADIUS)) hound.x = stepX;
    const stepY = hound.y + wantY * speed * dt;
    if (!circleBlocked(world, hound.x, stepY, HOUND_RADIUS)) hound.y = stepY;
  }
  creatures.hounds = creatures.hounds.filter((hound) => {
    if (hound.hp <= 0) return false;
    if (dawn && Math.hypot(hound.x - player.x, hound.y - player.y) > 780) return false;
    return true;
  });
  for (const grazer of creatures.grazers) {
    grazer.grazeT -= dt;
    grazer.phase += dt * (grazer.moving ? 6 : 1.5);
    if (grazer.grazeT <= 0) {
      grazer.moving = !grazer.moving;
      grazer.grazeT = grazer.moving ? randomRange(rng, 2, 5) : randomRange(rng, 2.5, 6);
      if (grazer.moving) grazer.angle = rng() * Math.PI * 2;
    }
    if (grazer.moving) {
      const stepX = grazer.x + Math.cos(grazer.angle) * GRAZER_SPEED * dt;
      const stepY = grazer.y + Math.sin(grazer.angle) * GRAZER_SPEED * dt;
      if (!circleBlocked(world, stepX, stepY, 15)) { grazer.x = stepX; grazer.y = stepY; }
      else grazer.angle += Math.PI / 2;
    }
  }
}

/** A hound dies: it bursts into murk and drops what it stole from the bushes. */
export function killHound(creatures, world, hound, rng) {
  hound.hp = 0;
  burstParticles(world, hound.x, hound.y, '#3a3f55', 14, rng, 150);
  spawnPickup(world, 'fang', hound.x, hound.y, rng);
  spawnPickup(world, 'berry', hound.x, hound.y, rng);
  addFloat(world, hound.x, hound.y - 26, 'The murk bursts!', '#cfd8f2');
}

/** A throwaway generator for staging, so screenshot scenes deal the same cards twice. */
export function stagingRng(seed) {
  return makeRng(seed ^ 0x5eed);
}
