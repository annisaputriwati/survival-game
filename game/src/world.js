// Emberhollow's ground: the tile map with its pond and dirt clearings, the trees, rocks
// and berry bushes the keeper gathers from, the things she builds, and whatever lies on
// the grass waiting to be picked up. Also the two questions everything asks it: what
// blocks a step, and how much firelight falls on a point.

import {
  LIGHT_RADII, TILE, WORLD_COLS, WORLD_HEIGHT, WORLD_ROWS, WORLD_WIDTH,
} from './config.js';
import { makeRng, randomRange, tileHash } from './random.js';

export const TILE_GRASS = 0;
export const TILE_DIRT = 1;
export const TILE_SAND = 2;
export const TILE_WATER = 3;
export const TILE_PATH = 4;

/** How many tool hits each gatherable takes, and what it drops when it gives out. */
export const NODE_HEALTH = { pine: 3, oak: 3, rock: 3, bush: 1 };
export const NODE_YIELD = {
  pine: { wood: 3 },
  oak: { wood: 3 },
  rock: { stone: 3 },
  bush: { berry: 3 },
};

/**
 * Grow a world from a seed: a pond in one corner with a sandy shore, dirt clearings,
 * then pines, oaks, boulders and berry bushes scattered with room to walk between them.
 * The middle stays clear: that is the keeper's landing, and where her camp will rise.
 */
export function createWorld(seed) {
  const rng = makeRng(seed * 2654435761);
  const tiles = new Uint8Array(WORLD_COLS * WORLD_ROWS);
  const pond = {
    x: WORLD_WIDTH * randomRange(rng, 0.66, 0.8),
    y: WORLD_HEIGHT * randomRange(rng, 0.6, 0.76),
    rx: randomRange(rng, 300, 380),
    ry: randomRange(rng, 190, 240),
  };
  for (let ty = 0; ty < WORLD_ROWS; ty += 1) {
    for (let tx = 0; tx < WORLD_COLS; tx += 1) {
      const cx = tx * TILE + TILE / 2;
      const cy = ty * TILE + TILE / 2;
      const inPond = ((cx - pond.x) / pond.rx) ** 2 + ((cy - pond.y) / pond.ry) ** 2;
      const inShore = ((cx - pond.x) / (pond.rx + TILE * 1.4)) ** 2 + ((cy - pond.y) / (pond.ry + TILE * 1.4)) ** 2;
      let tile = TILE_GRASS;
      if (inPond < 1) tile = TILE_WATER;
      else if (inShore < 1) tile = TILE_SAND;
      else if (tileHash(tx, ty, seed ^ 0x51ab) > 0.93) tile = TILE_DIRT;
      tiles[ty * WORLD_COLS + tx] = tile;
    }
  }
  carvePath(tiles, rng);
  const world = {
    seed,
    tiles,
    pond,
    nodes: [],
    structures: [],
    pickups: [],
    particles: [],
    floats: [],
    spawn: { x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2 },
  };
  scatterNodes(world, rng, 'pine', 46);
  scatterNodes(world, rng, 'oak', 40);
  scatterNodes(world, rng, 'rock', 36);
  scatterNodes(world, rng, 'bush', 30);
  return world;
}

/**
 * Wear a path into the grass: from the landing at the hollow's heart to the nearest
 * shore of the pond, wandering a little as feet do. It is the keeper's daily road —
 * to the water, and to the shore where a signal fire must stand.
 */
function carvePath(tiles, rng) {
  const start = { tx: Math.floor(WORLD_COLS / 2), ty: Math.floor(WORLD_ROWS / 2) };
  let shore = null;
  let bestDist = Infinity;
  for (let ty = 0; ty < WORLD_ROWS; ty += 1) {
    for (let tx = 0; tx < WORLD_COLS; tx += 1) {
      if (tiles[ty * WORLD_COLS + tx] !== TILE_SAND) continue;
      const d = Math.hypot(tx - start.tx, ty - start.ty);
      if (d < bestDist) { bestDist = d; shore = { tx, ty }; }
    }
  }
  if (!shore) return;
  const wear = (tx, ty) => {
    if (tx < 0 || ty < 0 || tx >= WORLD_COLS || ty >= WORLD_ROWS) return;
    const tile = tiles[ty * WORLD_COLS + tx];
    if (tile === TILE_GRASS || tile === TILE_DIRT) tiles[ty * WORLD_COLS + tx] = TILE_PATH;
  };
  let { tx, ty } = start;
  let guard = 0;
  while ((tx !== shore.tx || ty !== shore.ty) && guard < 400) {
    guard += 1;
    wear(tx, ty);
    if (rng() < 0.3) wear(tx + (rng() < 0.5 ? 1 : 0), ty + (rng() < 0.5 ? 1 : 0));
    const dx = Math.sign(shore.tx - tx);
    const dy = Math.sign(shore.ty - ty);
    if (rng() < 0.16 && dx !== 0 && dy !== 0) {
      // A wander: step the way she is not headed, then come back to the road.
      if (rng() < 0.5) tx += dx; else ty -= dy;
    } else if (Math.abs(shore.tx - tx) >= Math.abs(shore.ty - ty)) {
      tx += dx;
    } else {
      ty += dy;
    }
  }
  wear(shore.tx, shore.ty);
}

/** Place one kind of gatherable at random, on dry land, clear of the landing and its kin. */
function scatterNodes(world, rng, kind, count) {
  let placed = 0;
  let guard = 0;
  while (placed < count && guard < count * 60) {
    guard += 1;
    const x = randomRange(rng, TILE * 1.5, WORLD_WIDTH - TILE * 1.5);
    const y = randomRange(rng, TILE * 1.5, WORLD_HEIGHT - TILE * 1.5);
    if (Math.hypot(x - world.spawn.x, y - world.spawn.y) < 190) continue;
    if (tileAt(world, x, y) === TILE_WATER) continue;
    if (world.nodes.some((n) => Math.hypot(n.x - x, n.y - y) < 74)) continue;
    world.nodes.push({
      kind, x, y,
      hp: NODE_HEALTH[kind],
      maxHp: NODE_HEALTH[kind],
      phase: rng() * Math.PI * 2,
      shakeT: 0,
      regrowT: 0,
      gone: false,
    });
    placed += 1;
  }
}

/** The tile under a world point. */
export function tileAt(world, x, y) {
  const tx = Math.min(WORLD_COLS - 1, Math.max(0, Math.floor(x / TILE)));
  const ty = Math.min(WORLD_ROWS - 1, Math.max(0, Math.floor(y / TILE)));
  return world.tiles[ty * WORLD_COLS + tx];
}

/** The tile coordinate a world point falls in. */
export function tileOf(x, y) {
  return { tx: Math.floor(x / TILE), ty: Math.floor(y / TILE) };
}

/** Does a standing thing (tree, rock, wall, tent) fill the tile at this grid cell? */
export function tileBlocked(world, tx, ty) {
  if (tx < 0 || ty < 0 || tx >= WORLD_COLS || ty >= WORLD_ROWS) return true;
  if (world.tiles[ty * WORLD_COLS + tx] === TILE_WATER) return true;
  const cx = tx * TILE + TILE / 2;
  const cy = ty * TILE + TILE / 2;
  for (const node of world.nodes) {
    if (node.gone || node.kind === 'bush') continue;
    if (Math.abs(node.x - cx) < TILE && Math.abs(node.y - cy) < TILE) return true;
  }
  for (const s of world.structures) {
    if ((s.kind === 'wall' || s.kind === 'tent') && s.tx === tx && s.ty === ty) return true;
  }
  return false;
}

/** True when a circle of the given radius, centred here, would stand on blocked ground. */
export function circleBlocked(world, x, y, radius) {
  const probes = [
    [0, 0], [radius, 0], [-radius, 0], [0, radius], [0, -radius],
    [radius * 0.7, radius * 0.7], [-radius * 0.7, radius * 0.7],
    [radius * 0.7, -radius * 0.7], [-radius * 0.7, -radius * 0.7],
  ];
  for (const [dx, dy] of probes) {
    const { tx, ty } = tileOf(x + dx, y + dy);
    if (tileBlocked(world, tx, ty)) return true;
  }
  return false;
}

/** The nearest living gatherable within `reach` of a point, or null. */
export function nearestNode(world, x, y, reach) {
  let best = null;
  let bestDist = reach;
  for (const node of world.nodes) {
    if (node.gone) continue;
    const d = Math.hypot(node.x - x, node.y - y);
    if (d < bestDist) { best = node; bestDist = d; }
  }
  return best;
}

/** The structure standing on a grid cell, if any. */
export function structureAt(world, tx, ty) {
  return world.structures.find((s) => s.tx === tx && s.ty === ty) ?? null;
}

/** Add a built thing to the world at a grid cell. A signal fire is lit the moment it stands. */
export function addStructure(world, kind, tx, ty, rng) {
  const structure = {
    kind, tx, ty,
    x: tx * TILE + TILE / 2,
    y: ty * TILE + TILE / 2,
    flicker: rng ? rng() * Math.PI * 2 : 0,
    lit: kind === 'signal',
  };
  world.structures.push(structure);
  return structure;
}

/** How much firelight falls on a point: 1 inside a flame's radius, fading to 0 at its edge. */
export function lightAt(world, x, y) {
  let light = 0;
  for (const s of world.structures) {
    const radius = LIGHT_RADII[s.kind] ?? 0;
    if (radius === 0) continue;
    const d = Math.hypot(s.x - x, s.y - y);
    if (d < radius) light = Math.max(light, 1 - d / radius);
  }
  return light;
}

/** Drop a loose resource on the grass, with a little hop so it reads as fallen, not placed. */
export function spawnPickup(world, kind, x, y, rng) {
  const angle = rng() * Math.PI * 2;
  const speed = randomRange(rng, 30, 95);
  world.pickups.push({
    kind, x, y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed - 40,
    t: 0,
  });
}

/** A burst of chips, leaves or sparks at a point. */
export function burstParticles(world, x, y, color, count, rng, speed = 120) {
  for (let i = 0; i < count; i += 1) {
    const angle = rng() * Math.PI * 2;
    const v = randomRange(rng, speed * 0.3, speed);
    world.particles.push({
      x, y,
      vx: Math.cos(angle) * v,
      vy: Math.sin(angle) * v - 50,
      life: randomRange(rng, 0.3, 0.7),
      maxLife: 0.7,
      color,
      size: randomRange(rng, 2, 4.5),
      text: null,
    });
  }
}

/** A word that floats up from the world and fades: "+1 Wood", "Planted", "Ouch". */
export function addFloat(world, x, y, text, color = '#f3ecd8') {
  world.floats.push({ x, y, text, color, life: 1.15, maxLife: 1.15 });
}

/**
 * The rescue boat's crossing, dealt when dawn finds a lit signal fire: from the pond's
 * far side to the shore below the fire. The point eases in, fast over open water and
 * gentle as it grounds.
 */
export function boatRoute(world, fire) {
  const { pond } = world;
  const dx = fire.x - pond.x;
  const dy = fire.y - pond.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  return {
    from: { x: pond.x - ux * pond.rx * 0.3, y: pond.y - uy * pond.ry * 0.3 },
    to: { x: pond.x + ux * pond.rx * 0.8, y: pond.y + uy * pond.ry * 0.8 },
  };
}

/** Where along its crossing the boat sits at t (0 at the far side, 1 at the shore). */
export function boatPoint(route, t) {
  const e = t * t * (3 - 2 * t);
  return {
    x: route.from.x + (route.to.x - route.from.x) * e,
    y: route.from.y + (route.to.y - route.from.y) * e,
  };
}

/** Let fallen things settle, chips fall, and picked bushes grow their berries back. */
export function updateWorld(world, dt) {
  for (const pickup of world.pickups) {
    pickup.t += dt;
    pickup.x += pickup.vx * dt;
    pickup.y += pickup.vy * dt;
    pickup.vx *= 1 - Math.min(1, dt * 6);
    pickup.vy *= 1 - Math.min(1, dt * 6);
  }
  for (const particle of world.particles) {
    particle.life -= dt;
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    // Chips and sparks fall; smoke (flagged float) climbs and thins instead.
    if (particle.float) particle.vy -= 9 * dt;
    else particle.vy += 260 * dt;
  }
  world.particles = world.particles.filter((p) => p.life > 0);
  for (const float of world.floats) {
    float.life -= dt;
    float.y -= 26 * dt;
  }
  world.floats = world.floats.filter((f) => f.life > 0);
  for (const node of world.nodes) {
    if (node.shakeT > 0) node.shakeT -= dt;
    if (node.gone && node.kind === 'bush') {
      node.regrowT -= dt;
      if (node.regrowT <= 0) { node.gone = false; node.hp = node.maxHp; }
    }
  }
}
