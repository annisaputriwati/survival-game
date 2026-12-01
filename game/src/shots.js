// Emberhollow's portrait sitting: the scenes behind ?shot=day|build|night|camp. Each one
// arranges the real game — real clock, real buildings, real hounds — and then lets the
// simulation itself run a few fixed steps, so the frame is a moment the game could truly
// reach, and the same seed always sits for the same portrait.

import { TILE } from './config.js';
import { TILE_SAND, addFloat, addStructure, burstParticles, structureAt, tileBlocked } from './world.js';

/** The nearest cell to (tx, ty) where a building may stand: dry, empty, unclaimed. */
function freeCellNear(world, tx, ty, player) {
  for (let ring = 0; ring < 9; ring += 1) {
    for (let dy = -ring; dy <= ring; dy += 1) {
      for (let dx = -ring; dx <= ring; dx += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        const cx = tx + dx;
        const cy = ty + dy;
        if (tileBlocked(world, cx, cy)) continue;
        if (structureAt(world, cx, cy)) continue;
        const px = cx * TILE + TILE / 2;
        const py = cy * TILE + TILE / 2;
        if (world.nodes.some((n) => !n.gone && Math.abs(n.x - px) < TILE && Math.abs(n.y - py) < TILE)) continue;
        if (player && Math.hypot(px - player.x, py - player.y) < 46) continue;
        return { tx: cx, ty: cy };
      }
    }
  }
  return null;
}

/** Raise a building near a tile, wherever the ground near it allows. */
function buildNear(state, kind, tx, ty) {
  const cell = freeCellNear(state.world, tx, ty, state.player);
  if (cell) addStructure(state.world, kind, cell.tx, cell.ty, state.rng);
  return cell;
}

/** The living node nearest a point — the tree the keeper is about to work on. */
function nearestLivingNode(world, x, y, kinds) {
  let best = null;
  let bestDist = Infinity;
  for (const node of world.nodes) {
    if (node.gone) continue;
    if (kinds && !kinds.includes(node.kind)) continue;
    const d = Math.hypot(node.x - x, node.y - y);
    if (d < bestDist) { best = node; bestDist = d; }
  }
  return best;
}

/** Stand the keeper a tool's length from a node, facing it, tool raised mid-swing. */
function poseKeeperAtWork(state, node) {
  const { player } = state;
  player.x = node.x - 52;
  player.y = node.y + 10;
  player.aimAngle = Math.atan2(node.y - player.y, node.x - player.x);
  player.facing = player.aimAngle;
  player.swingT = 0.1;
  node.hp = Math.max(1, node.maxHp - 1);
  node.shakeT = 0.2;
  burstParticles(state.world, node.x - 8, node.y - 16, '#3c7a4a', 7, state.rng, 110);
}

/** A camp around the landing: fire, tent, torch and a palisade's first walls. */
function raiseCamp(state) {
  const { world, player } = state;
  const home = { tx: Math.floor(player.x / TILE), ty: Math.floor(player.y / TILE) };
  buildNear(state, 'campfire', home.tx - 2, home.ty + 1);
  buildNear(state, 'tent', home.tx + 2, home.ty - 2);
  buildNear(state, 'torch', home.tx - 3, home.ty - 2);
  buildNear(state, 'wall', home.tx - 4, home.ty + 1);
  buildNear(state, 'wall', home.tx - 4, home.ty + 2);
}

/** Ring the campfire with murk hounds, just past where its light gives out. */
function ringHounds(state, count) {
  const fire = state.world.structures.find((s) => s.kind === 'campfire');
  const cx = fire ? fire.x : state.player.x;
  const cy = fire ? fire.y : state.player.y;
  for (let i = 0; i < count; i += 1) {
    const angle = -0.6 + i * 1.15;
    state.creatures.hounds.push({
      x: cx + Math.cos(angle) * 252,
      y: cy + Math.sin(angle) * 218,
      vx: 0, vy: 0, hp: 2, state: 'circle', attackT: 0, hurtT: 0, phase: i * 2.1,
    });
  }
}

/**
 * Arrange the named scene on a fresh game. The caller then steps the simulation a fixed
 * number of fixed steps and draws: what is arranged here is state, never pixels.
 */
export function stageShot(state, name) {
  const { world, player, clock, creatures } = state;
  state.screen = 'play';
  clock.weather = 'clear';
  if (name === 'build') {
    clock.day = 1;
    clock.hour = 16.8;
    player.inventory = { wood: 9, stone: 5, berry: 4, fang: 0 };
    player.hunger = 84;
    raiseCamp(state);
    player.selectedBuild = 'wall';
    const cell = freeCellNear(world, Math.floor(player.x / TILE) - 4, Math.floor(player.y / TILE) + 3, player);
    if (cell) {
      state.ghost = { tx: cell.tx, ty: cell.ty, ok: true };
      state.input.mouse.x = cell.tx * TILE + TILE / 2 - state.camera.x;
      state.input.mouse.y = cell.ty * TILE + TILE / 2 - state.camera.y;
    }
    state.promptText = 'Click — Raise Palisade Wall (2 wood)';
    return;
  }
  if (name === 'night') {
    clock.day = 1;
    clock.hour = 23.15;
    player.inventory = { wood: 3, stone: 1, berry: 2, fang: 1 };
    player.health = 82;
    player.hunger = 46;
    raiseCamp(state);
    const fire = world.structures.find((s) => s.kind === 'campfire');
    if (fire) {
      player.x = fire.x + 58;
      player.y = fire.y + 26;
      player.aimAngle = Math.PI;
    }
    ringHounds(state, 3);
    addFloat(world, player.x, player.y - 44, 'They circle the firelight…', '#cfd8f2');
    state.promptText = 'The fire keeps them back. Eat, mend, wait for dawn.';
    return;
  }
  if (name === 'rescue') {
    // Before dawn on day two, in mist: the signal fire she raised on the shore is lit,
    // and the staged steps run long, so the game's own dawn crossing deals the boat and
    // sails it in — the portrait is the rescue itself, not a picture of one.
    clock.day = 2;
    clock.hour = 4.9;
    clock.weather = 'mist';
    player.inventory = { wood: 4, stone: 2, berry: 3, fang: 1 };
    player.health = 88;
    player.hunger = 62;
    creatures.spawnT = 1e9;
    let shore = null;
    let bestDist = Infinity;
    for (let ty = 0; ty < 44; ty += 1) {
      for (let tx = 0; tx < 64; tx += 1) {
        if (world.tiles[ty * 64 + tx] !== TILE_SAND) continue;
        const d = Math.hypot(tx * TILE + TILE / 2 - player.x, ty * TILE + TILE / 2 - player.y);
        if (d < bestDist) { bestDist = d; shore = { tx, ty }; }
      }
    }
    if (shore) {
      addStructure(world, 'signal', shore.tx, shore.ty, state.rng);
      const fire = world.structures[world.structures.length - 1];
      state.signalArmed = true;
      state.prevDaylight = 0;
      // The camera centres on the keeper, so stand her back along the shore road —
      // 370 west and 70 north of the fire — and the fire, the boat grounding beyond
      // it and the pond fill the open right of the frame, clear of the rescue panel.
      player.x = fire.x - 370;
      player.y = fire.y - 70;
      player.aimAngle = Math.atan2(world.pond.y - player.y, world.pond.x - player.x);
    }
    state.promptText = '';
    return;
  }
  if (name === 'camp') {
    clock.day = 2;
    clock.hour = 8.35;
    player.inventory = { wood: 14, stone: 9, berry: 5, fang: 2 };
    player.health = 96;
    player.hunger = 88;
    raiseCamp(state);
    buildNear(state, 'wall', Math.floor(player.x / TILE) - 4, Math.floor(player.y / TILE) + 3);
    const oak = nearestLivingNode(world, player.x + 150, player.y + 40, ['oak']);
    if (oak) poseKeeperAtWork(state, oak);
    const felled = nearestLivingNode(world, player.x - 200, player.y - 140, ['pine', 'oak']);
    if (felled) { felled.gone = true; felled.hp = 0; }
    if (creatures.grazers[0]) {
      creatures.grazers[0].x = player.x - 300;
      creatures.grazers[0].y = player.y + 170;
    }
    state.promptText = 'Hold click — Chop Oak';
    return;
  }
  // The cover, and the default for any other name: a bright morning's gathering.
  clock.day = 1;
  clock.hour = 10.4;
  player.inventory = { wood: 6, stone: 2, berry: 3, fang: 0 };
  player.hunger = 78;
  const pine = nearestLivingNode(world, player.x, player.y, ['pine', 'oak']);
  if (pine) poseKeeperAtWork(state, pine);
  const stump = nearestLivingNode(world, player.x - 170, player.y + 130, ['pine', 'oak']);
  if (stump && stump !== pine) { stump.gone = true; stump.hp = 0; }
  world.pickups.push({ kind: 'wood', x: player.x - 60, y: player.y + 44, vx: 0, vy: 0, t: 1 });
  world.pickups.push({ kind: 'wood', x: player.x - 34, y: player.y + 58, vx: 0, vy: 0, t: 1 });
  if (creatures.grazers[0]) {
    creatures.grazers[0].x = player.x + 300;
    creatures.grazers[0].y = player.y + 150;
  }
  addFloat(world, player.x, player.y - 46, '+1 Wood', '#ffe9a8');
  state.promptText = 'Hold click — Chop Pine';
}
