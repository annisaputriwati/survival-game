// Emberhollow's keeper: the castaway the player walks around the hollow. Her position,
// her health and hunger, the little hoard in her pack, and the rules that wear her down
// and mend her again.

import {
  HUNGER_PER_SECOND, MAX_HEALTH, MAX_HUNGER, MEND_HEALTH_PER_SECOND,
  PLAYER_RADIUS, PLAYER_SPEED, STARVE_HEALTH_PER_SECOND, WORLD_HEIGHT, WORLD_WIDTH,
} from './config.js';
import { circleBlocked, lightAt } from './world.js';

/** A keeper at the landing, fed and whole, with an empty pack. */
export function createPlayer(x, y) {
  return {
    x, y,
    vx: 0, vy: 0,
    facing: 0,
    aimAngle: 0,
    health: MAX_HEALTH,
    hunger: MAX_HUNGER,
    inventory: { wood: 0, stone: 0, berry: 0, fang: 0 },
    selectedBuild: null,
    swingT: 0,
    swingCooldown: 0,
    hurtT: 0,
    stepPhase: 0,
    moving: false,
    dead: false,
  };
}

/**
 * Walk the keeper by an input axis (-1..1 each way), sliding along whatever blocks her:
 * water, trees, rocks, walls and the tent. Her facing follows her step, her aim the mouse.
 */
export function movePlayer(player, world, axis, dt) {
  const length = Math.hypot(axis.x, axis.y);
  player.moving = length > 0.01;
  if (!player.moving) return;
  const nx = axis.x / (length || 1);
  const ny = axis.y / (length || 1);
  player.facing = Math.atan2(ny, nx);
  const step = PLAYER_SPEED * dt;
  const tryX = player.x + nx * step;
  if (!circleBlocked(world, tryX, player.y, PLAYER_RADIUS)) player.x = tryX;
  const tryY = player.y + ny * step;
  if (!circleBlocked(world, player.x, tryY, PLAYER_RADIUS)) player.y = tryY;
  player.x = Math.min(WORLD_WIDTH - PLAYER_RADIUS, Math.max(PLAYER_RADIUS, player.x));
  player.y = Math.min(WORLD_HEIGHT - PLAYER_RADIUS, Math.max(PLAYER_RADIUS, player.y));
  player.stepPhase += dt * 11;
}

/**
 * Wear the keeper down and mend her: hunger drains (faster in the rain), an empty belly
 * costs health, and a fed keeper standing in firelight slowly heals. Sets player.dead
 * when her health runs out — the hollow wins.
 */
export function updateVitals(player, world, clock, dt) {
  const weatherDrain = clock.weather === 'rain' ? 1.15 : 1;
  player.hunger = Math.max(0, player.hunger - HUNGER_PER_SECOND * weatherDrain * dt);
  if (player.hunger <= 0) {
    player.health = Math.max(0, player.health - STARVE_HEALTH_PER_SECOND * dt);
  } else if (player.hunger > 55 && lightAt(world, player.x, player.y) > 0.25) {
    player.health = Math.min(MAX_HEALTH, player.health + MEND_HEALTH_PER_SECOND * dt);
  }
  if (player.swingCooldown > 0) player.swingCooldown -= dt;
  if (player.swingT > 0) player.swingT -= dt;
  if (player.hurtT > 0) player.hurtT -= dt;
  if (player.health <= 0) player.dead = true;
}

/** Can the pack pay a building's cost? */
export function canAfford(player, cost) {
  return Object.entries(cost).every(([kind, n]) => (player.inventory[kind] ?? 0) >= n);
}

/** Take a building's cost out of the pack. */
export function payCost(player, cost) {
  for (const [kind, n] of Object.entries(cost)) player.inventory[kind] -= n;
}
