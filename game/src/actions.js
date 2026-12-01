// Emberhollow's verbs: swing the tool at whatever the keeper faces, eat from the pack,
// and build. Gathering feeds building, building answers the night, and the pack is the
// thread between them: wood and stone come off the land, berries off the bush and the
// keeper herself, fangs off the hounds she drives off.

import {
  BERRY_HUNGER, BUILD_COSTS, BUILD_NAMES, MAX_HUNGER, SWING_SECONDS, TILE, TOOL_REACH,
} from './config.js';
import { killHound } from './creatures.js';
import { canAfford, payCost } from './player.js';
import {
  NODE_YIELD, TILE_SAND, addFloat, addStructure, burstParticles, nearestNode, spawnPickup,
  structureAt, tileAt, tileBlocked, tileOf,
} from './world.js';

const NODE_PARTICLE_COLORS = { pine: '#3c7a4a', oak: '#5d9142', rock: '#9a9aa2', bush: '#c94f6d' };
const RESOURCE_NAMES = { wood: 'Wood', stone: 'Stone', berry: 'Berries', fang: 'Murk Fang' };

/** What the keeper's swing would hit: the nearer of the nearest node and the nearest hound in reach. */
export function swingTarget(state) {
  const { world, player, creatures } = state;
  const node = nearestNode(world, player.x, player.y, TOOL_REACH + 14);
  let hound = null;
  let houndDist = TOOL_REACH + 8;
  for (const h of creatures.hounds) {
    const d = Math.hypot(h.x - player.x, h.y - player.y);
    if (d < houndDist) { hound = h; houndDist = d; }
  }
  const nodeDist = node ? Math.hypot(node.x - player.x, node.y - player.y) : Infinity;
  if (hound && houndDist <= nodeDist) return { kind: 'hound', hound };
  if (node) return { kind: 'node', node };
  return null;
}

/**
 * Swing the tool once (the caller holds the button; the cooldown paces it). A node loses
 * a hit and shakes; when it gives out, its yield spills onto the grass as pickups. A hound
 * is knocked back and, at no health, bursts.
 */
export function trySwing(state, rng) {
  const { world, player } = state;
  if (player.swingCooldown > 0 || player.dead) return;
  const target = swingTarget(state);
  player.swingT = 0.18;
  player.swingCooldown = SWING_SECONDS;
  if (!target) return;
  if (target.kind === 'hound') {
    const hound = target.hound;
    hound.hp -= 1;
    hound.hurtT = 0.25;
    const away = Math.atan2(hound.y - player.y, hound.x - player.x);
    hound.x += Math.cos(away) * 16;
    hound.y += Math.sin(away) * 16;
    burstParticles(world, hound.x, hound.y, '#565e7d', 6, rng, 120);
    if (hound.hp <= 0) killHound(state.creatures, world, hound, rng);
    return;
  }
  const node = target.node;
  node.hp -= 1;
  node.shakeT = 0.22;
  burstParticles(world, node.x, node.y - 14, NODE_PARTICLE_COLORS[node.kind], 6, rng, 110);
  if (node.hp > 0) return;
  node.gone = true;
  if (node.kind === 'bush') node.regrowT = 55;
  const yields = NODE_YIELD[node.kind];
  for (const [kind, count] of Object.entries(yields)) {
    for (let i = 0; i < count; i += 1) spawnPickup(world, kind, node.x, node.y, rng);
  }
}

/** Walk-over gathering: anything loose on the grass near her feet goes into the pack. */
export function collectPickups(state) {
  const { world, player } = state;
  for (const pickup of world.pickups) {
    if (pickup.t < 0.25 || pickup.collected) continue;
    if (Math.hypot(pickup.x - player.x, pickup.y - player.y) < 26) {
      pickup.collected = true;
      player.inventory[pickup.kind] = (player.inventory[pickup.kind] ?? 0) + 1;
      addFloat(world, player.x, player.y - 30, `+1 ${RESOURCE_NAMES[pickup.kind]}`, '#ffe9a8');
    }
  }
  world.pickups = world.pickups.filter((p) => !p.collected);
}

/** Eat a berry from the pack: the simplest trade in the game, food for time. */
export function tryEatBerry(state) {
  const { world, player } = state;
  if (player.inventory.berry <= 0) {
    addFloat(world, player.x, player.y - 30, 'No berries left', '#e8b4a0');
    return;
  }
  if (player.hunger >= MAX_HUNGER - 1) {
    addFloat(world, player.x, player.y - 30, 'Too full to eat', '#e8b4a0');
    return;
  }
  player.inventory.berry -= 1;
  player.hunger = Math.min(MAX_HUNGER, player.hunger + BERRY_HUNGER);
  addFloat(world, player.x, player.y - 30, `Ate a berry  +${BERRY_HUNGER} food`, '#ffd9a0');
}

/** The grid cell the mouse is pointing at, where a building would stand. */
export function ghostCell(state) {
  const { input, camera } = state;
  return tileOf(input.mouse.x + camera.x, input.mouse.y + camera.y);
}

/**
 * May the selected building stand on this cell? Dry, empty, and not under the keeper's
 * feet — and a signal fire has one more law: it must stand on the shore sand, where a
 * boat crossing the pond can see its flame.
 */
export function canPlaceAt(state, tx, ty) {
  const { world, player } = state;
  if (tileBlocked(world, tx, ty)) return false;
  if (structureAt(world, tx, ty)) return false;
  const cx = tx * TILE + TILE / 2;
  const cy = ty * TILE + TILE / 2;
  if (player.selectedBuild === 'signal' && tileAt(world, cx, cy) !== TILE_SAND) return false;
  for (const node of world.nodes) {
    if (!node.gone && Math.abs(node.x - cx) < TILE && Math.abs(node.y - cy) < TILE) return false;
  }
  if (Math.hypot(cx - player.x, cy - player.y) < 30) return false;
  return true;
}

/** Build the selected thing on the ghost cell, if the pack can pay and the ground allows. */
export function tryPlaceSelected(state, rng) {
  const { world, player } = state;
  const kind = player.selectedBuild;
  if (!kind) return false;
  const cost = BUILD_COSTS[kind];
  const { tx, ty } = ghostCell(state);
  if (!canAfford(player, cost)) {
    addFloat(world, player.x, player.y - 30, 'Not enough in the pack', '#e8b4a0');
    return false;
  }
  if (!canPlaceAt(state, tx, ty)) return false;
  payCost(player, cost);
  const built = addStructure(world, kind, tx, ty, rng);
  burstParticles(world, built.x, built.y, '#d9c07a', 10, rng, 100);
  if (kind === 'signal') {
    burstParticles(world, built.x, built.y - 10, '#eda83a', 16, rng, 150);
    addFloat(world, built.x, built.y - 44, 'Signal Fire lit! Watch for dawn.', '#ffe9a8');
  } else {
    addFloat(world, built.x, built.y - 30, `${BUILD_NAMES[kind]} raised`, '#ffe9a8');
  }
  return true;
}
