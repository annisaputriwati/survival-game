// Emberhollow's eyes: everything the player sees, drawn with canvas 2D in one palette for
// the world and the HUD alike. Tiles and tufts first, then everything that stands on the
// grass sorted by depth, then the dark itself — an overlay with the firelight cut out of
// it — then weather, then the panels: health and hunger, the day's clock, the pack, and
// the build cards.

import {
  BUILD_COSTS, BUILD_KINDS, BUILD_NAMES, COLORS, KEEPER_LIGHT_RADIUS, LIGHT_RADII,
  TILE, VIEW_HEIGHT, VIEW_WIDTH, WORLD_HEIGHT, WORLD_WIDTH,
} from './config.js';
import { daylightAt, formatHour, phaseName } from './daynight.js';
import { tileHash } from './random.js';
import { TILE_GRASS, TILE_PATH, TILE_SAND, TILE_WATER, tileAt } from './world.js';

let lightCanvas = null;

/** The camera: the world's top-left corner as it sits on screen, centred on the keeper. */
export function createCamera() {
  return { x: 0, y: 0 };
}

/** Centre the camera on the keeper, never showing past the hollow's edge. */
export function updateCamera(camera, player) {
  camera.x = Math.min(WORLD_WIDTH - VIEW_WIDTH, Math.max(0, player.x - VIEW_WIDTH / 2));
  camera.y = Math.min(WORLD_HEIGHT - VIEW_HEIGHT, Math.max(0, player.y - VIEW_HEIGHT / 2));
}

function drawText(ctx, str, x, y, options = {}) {
  const { size = 14, color = COLORS.text, align = 'left', bold = false } = options;
  ctx.font = `${bold ? '700 ' : ''}${size}px system-ui, sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function panel(ctx, x, y, w, h) {
  roundRect(ctx, x, y, w, h, 10);
  ctx.fillStyle = COLORS.panel;
  ctx.fill();
  ctx.strokeStyle = COLORS.panelEdge;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

/** The whole frame: world, dark, weather, HUD, and any screen laid over the top. */
export function drawScene(ctx, state) {
  const { world, clock, camera } = state;
  ctx.clearRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  drawTiles(ctx, state);
  drawPickups(ctx, state);
  drawStanding(ctx, state);
  drawParticles(ctx, state);
  if (state.screen === 'play' && state.player.selectedBuild) drawBuildGhost(ctx, state);
  drawLighting(ctx, state);
  if (clock.weather === 'rain') drawRain(ctx, state);
  if (clock.weather === 'mist') drawMist(ctx, state);
  drawNightLife(ctx, state);
  drawFloats(ctx, state);
  drawHud(ctx, state);
  if (state.screen === 'title') drawTitleScreen(ctx, state);
  if (state.screen === 'over') drawGameOverScreen(ctx, state);
  if (state.screen === 'rescued') drawRescuedScreen(ctx, state);
  void camera;
}

/**
 * The ground, laid in layers so the hollow reads as a place, not a grid: broad patches
 * of grass in four greens dealt by hash, finer mottling over them, tufts and the odd
 * flower, dirt clearings with pebbles, the worn path to the pond, the sandy shore, and
 * the pond itself, shimmering.
 */
function drawTiles(ctx, state) {
  const { world, camera, time } = state;
  const tx0 = Math.max(0, Math.floor(camera.x / TILE));
  const ty0 = Math.max(0, Math.floor(camera.y / TILE));
  const tx1 = Math.min(63, Math.ceil((camera.x + VIEW_WIDTH) / TILE));
  const ty1 = Math.min(43, Math.ceil((camera.y + VIEW_HEIGHT) / TILE));
  for (let ty = ty0; ty <= ty1; ty += 1) {
    for (let tx = tx0; tx <= tx1; tx += 1) {
      const sx = tx * TILE - camera.x;
      const sy = ty * TILE - camera.y;
      const tile = world.tiles[ty * 64 + tx];
      if (tile === TILE_WATER) {
        const shimmer = Math.sin(time * 1.4 + (tx + ty) * 0.9) > 0.55;
        ctx.fillStyle = shimmer ? COLORS.water : COLORS.waterDeep;
        ctx.fillRect(sx, sy, TILE + 1, TILE + 1);
        continue;
      }
      if (tile === TILE_SAND) {
        const speck = tileHash(tx, ty, world.seed ^ 0x5eed);
        ctx.fillStyle = speck > 0.5 ? COLORS.sand : '#d2b672';
        ctx.fillRect(sx, sy, TILE + 1, TILE + 1);
        ctx.fillStyle = 'rgba(146, 118, 70, 0.45)';
        ctx.beginPath();
        ctx.arc(sx + 8 + speck * 22, sy + 12 + speck * 14, 1.6, 0, Math.PI * 2);
        ctx.arc(sx + 30 - speck * 16, sy + 30 - speck * 8, 1.3, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      if (tile === TILE_PATH) {
        const worn = tileHash(tx, ty, world.seed ^ 0x2b2b);
        ctx.fillStyle = worn > 0.5 ? COLORS.path : COLORS.pathDark;
        ctx.fillRect(sx, sy, TILE + 1, TILE + 1);
        ctx.fillStyle = 'rgba(96, 74, 46, 0.5)';
        ctx.beginPath();
        ctx.arc(sx + 7 + worn * 20, sy + 11, 1.8, 0, Math.PI * 2);
        ctx.arc(sx + 31 - worn * 14, sy + 29, 1.5, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      // Grass: a broad patch tone from a coarse hash, a fine tone over it.
      const patch = tileHash(tx >> 2, ty >> 2, world.seed ^ 0x3f3f);
      const fine = tileHash(tx, ty, world.seed ^ 0x61ab);
      const v = patch * 0.62 + fine * 0.38;
      ctx.fillStyle = v < 0.24 ? '#6d9c46' : v < 0.48 ? '#74a34d' : v < 0.72 ? '#7cab54' : '#85b45e';
      ctx.fillRect(sx, sy, TILE + 1, TILE + 1);
      if (tile === 1) {
        ctx.fillStyle = COLORS.dirt;
        ctx.beginPath();
        ctx.ellipse(sx + TILE / 2, sy + TILE / 2, TILE * 0.46, TILE * 0.4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(110, 86, 54, 0.55)';
        ctx.beginPath();
        ctx.arc(sx + 11 + fine * 16, sy + 15, 1.7, 0, Math.PI * 2);
        ctx.arc(sx + 29 - fine * 12, sy + 27, 1.4, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      // A soft darker mottle where the fine hash runs high, so no two tiles agree.
      if (fine > 0.86) {
        ctx.fillStyle = 'rgba(52, 84, 34, 0.13)';
        ctx.beginPath();
        ctx.ellipse(sx + 12 + fine * 14, sy + 24, 13, 8, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      const tuft = tileHash(tx, ty, world.seed ^ 0x7a55);
      if (tile === TILE_GRASS && tuft > 0.5) {
        ctx.strokeStyle = tuft > 0.82 ? '#8fbc63' : '#649040';
        ctx.lineWidth = 2;
        const gx = sx + 7 + tuft * 20;
        const gy = sy + TILE - 5;
        const sway = Math.sin(time * 1.6 + tuft * 9) * 1.6;
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.lineTo(gx + sway, gy - 10);
        ctx.moveTo(gx + 5, gy);
        ctx.lineTo(gx + 5 + sway, gy - 8);
        ctx.moveTo(gx + 10, gy);
        ctx.lineTo(gx + 10 + sway * 0.7, gy - 6);
        ctx.stroke();
      }
      // Now and then, flowers: three pinpoints of colour in the grass.
      const bloom = tileHash(tx, ty, world.seed ^ 0xf10a);
      if (tile === TILE_GRASS && bloom > 0.9) {
        const petal = bloom > 0.96 ? '#e88bb0' : bloom > 0.93 ? '#f2e38a' : '#f5f0e0';
        ctx.fillStyle = petal;
        const fx = sx + 9 + bloom * 18;
        const fy = sy + 10 + (bloom - 0.9) * 160;
        for (const [dx, dy] of [[0, 0], [6, 3], [3, 7]]) {
          ctx.beginPath();
          ctx.arc(fx + dx, fy + dy, 1.9, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }
}

/** A loose resource on the grass, bobbing so the eye catches it. */
function drawPickups(ctx, state) {
  const { world, camera, time } = state;
  for (const pickup of world.pickups) {
    const sx = pickup.x - camera.x;
    const sy = pickup.y - camera.y + Math.sin(time * 4 + pickup.x) * 2.5 - 4;
    if (pickup.kind === 'wood') drawLogIcon(ctx, sx, sy, 1);
    else if (pickup.kind === 'stone') drawStoneIcon(ctx, sx, sy, 1);
    else if (pickup.kind === 'berry') drawBerryIcon(ctx, sx, sy, 1);
    else drawFangIcon(ctx, sx, sy, 1);
  }
}

function drawLogIcon(ctx, x, y, scale) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = COLORS.wood;
  roundRect(ctx, -11, -5, 22, 10, 5);
  ctx.fill();
  ctx.fillStyle = '#c99a5f';
  ctx.beginPath();
  ctx.ellipse(9, 0, 4.5, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawStoneIcon(ctx, x, y, scale) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = COLORS.stone;
  ctx.beginPath();
  ctx.moveTo(-10, 5);
  ctx.lineTo(-6, -6);
  ctx.lineTo(3, -8);
  ctx.lineTo(10, 1);
  ctx.lineTo(7, 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#b5b5bd';
  ctx.beginPath();
  ctx.moveTo(-6, -6);
  ctx.lineTo(3, -8);
  ctx.lineTo(5, -1);
  ctx.lineTo(-3, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawBerryIcon(ctx, x, y, scale) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = COLORS.berry;
  for (const [dx, dy] of [[-5, 2], [5, 2], [0, -5]]) {
    ctx.beginPath();
    ctx.arc(dx, dy, 5.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = COLORS.berryLeaf;
  ctx.beginPath();
  ctx.ellipse(2, -9, 6, 3, 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawFangIcon(ctx, x, y, scale) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = COLORS.fang;
  ctx.beginPath();
  ctx.moveTo(-4, -8);
  ctx.quadraticCurveTo(6, -6, 3, 8);
  ctx.quadraticCurveTo(0, 2, -4, -2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Everything that stands: nodes, buildings, beasts and the keeper, sorted by depth. */
function drawStanding(ctx, state) {
  const { world, creatures, camera } = state;
  const items = [];
  for (const node of world.nodes) items.push({ y: node.y, draw: () => drawNode(ctx, state, node) });
  for (const s of world.structures) items.push({ y: s.y + 14, draw: () => drawStructure(ctx, state, s) });
  for (const g of creatures.grazers) items.push({ y: g.y, draw: () => drawGrazer(ctx, state, g) });
  for (const h of creatures.hounds) items.push({ y: h.y, draw: () => drawHound(ctx, state, h) });
  if (state.boat) items.push({ y: state.boat.y + 10, draw: () => drawBoat(ctx, state) });
  items.push({ y: state.player.y, draw: () => drawPlayer(ctx, state) });
  items.sort((a, b) => a.y - b.y);
  for (const item of items) item.draw();
}

function shadow(ctx, x, y, rx, ry) {
  ctx.fillStyle = 'rgba(20, 30, 16, 0.28)';
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawNode(ctx, state, node) {
  const { camera, time } = state;
  const sx = node.x - camera.x;
  const sy = node.y - camera.y;
  if (sx < -90 || sy < -140 || sx > VIEW_WIDTH + 90 || sy > VIEW_HEIGHT + 60) return;
  const shake = node.shakeT > 0 ? Math.sin(time * 72) * 2.4 * node.shakeT : 0;
  if (node.gone) {
    if (node.kind === 'bush') {
      ctx.strokeStyle = '#6d4c2f';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(sx - 7, sy + 4);
      ctx.lineTo(sx - 2, sy - 7);
      ctx.moveTo(sx + 6, sy + 4);
      ctx.lineTo(sx + 3, sy - 6);
      ctx.stroke();
    } else if (node.kind === 'rock') {
      ctx.fillStyle = COLORS.rockDark;
      ctx.beginPath();
      ctx.ellipse(sx, sy + 3, 13, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#7d5a36';
      ctx.beginPath();
      ctx.ellipse(sx, sy + 2, 12, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#c99a5f';
      ctx.beginPath();
      ctx.ellipse(sx, sy, 10, 4.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }
  if (node.kind === 'rock') {
    shadow(ctx, sx, sy + 8, 20, 6);
    ctx.fillStyle = COLORS.rock;
    ctx.beginPath();
    ctx.moveTo(sx - 19, sy + 9);
    ctx.lineTo(sx - 13, sy - 12);
    ctx.lineTo(sx + 2, sy - 20);
    ctx.lineTo(sx + 17, sy - 6);
    ctx.lineTo(sx + 19, sy + 9);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#a8a8b0';
    ctx.beginPath();
    ctx.moveTo(sx - 13, sy - 12);
    ctx.lineTo(sx + 2, sy - 20);
    ctx.lineTo(sx + 8, sy - 4);
    ctx.lineTo(sx - 4, sy - 1);
    ctx.closePath();
    ctx.fill();
    return;
  }
  if (node.kind === 'bush') {
    shadow(ctx, sx, sy + 7, 19, 5.5);
    ctx.fillStyle = COLORS.berryLeaf;
    for (const [dx, dy, r] of [[-11, 0, 12], [11, 0, 12], [0, -9, 14]]) {
      ctx.beginPath();
      ctx.arc(sx + dx, sy + dy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = COLORS.berry;
    for (let i = 0; i < 6; i += 1) {
      const a = node.phase + i * 1.13;
      ctx.beginPath();
      ctx.arc(sx + Math.cos(a) * 11, sy - 3 + Math.sin(a) * 8, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }
  // Trees: a trunk, then a pine's stacked skirts or an oak's round crown, swaying.
  // Each tree's phase deals it a slightly different green and, for oaks, a crown size,
  // so a wood of forty trees is forty trees, not one tree forty times.
  const sway = Math.sin(time * 0.9 + node.phase) * 2.2;
  const tint = node.phase - Math.floor(node.phase);
  shadow(ctx, sx, sy + 9, 17, 5.5);
  ctx.fillStyle = COLORS.trunk;
  ctx.fillRect(sx - 4 + shake, sy - 16, 8, 24);
  if (node.kind === 'pine') {
    ctx.fillStyle = tint < 0.33 ? COLORS.pineDark : tint < 0.66 ? '#2a5434' : '#33653e';
    const tiers = [[30, -34], [24, -52], [17, -68]];
    for (const [half, top] of tiers) {
      ctx.beginPath();
      ctx.moveTo(sx - half + shake + sway * ((68 + top) / 68), sy - 12 + (top + 68) * 0.28);
      ctx.lineTo(sx + shake + sway, sy + top);
      ctx.lineTo(sx + half + shake + sway * ((68 + top) / 68), sy - 12 + (top + 68) * 0.28);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = tint < 0.5 ? COLORS.pineLight : '#448552';
    ctx.beginPath();
    ctx.moveTo(sx - 12 + shake + sway, sy - 48);
    ctx.lineTo(sx + shake + sway, sy - 68);
    ctx.lineTo(sx + 12 + shake + sway, sy - 48);
    ctx.closePath();
    ctx.fill();
  } else {
    const crown = 0.92 + tint * 0.22;
    ctx.fillStyle = tint < 0.5 ? COLORS.oakLeafDark : '#527f38';
    ctx.beginPath();
    ctx.arc(sx - 13 * crown + shake, sy - 34, 16 * crown, 0, Math.PI * 2);
    ctx.arc(sx + 13 * crown + shake, sy - 34, 16 * crown, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = tint < 0.5 ? COLORS.oakLeaf : '#67a047';
    ctx.beginPath();
    ctx.arc(sx + shake + sway * 0.4, sy - 44, 21 * crown, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6fa34c';
    ctx.beginPath();
    ctx.arc(sx - 6 + shake + sway * 0.4, sy - 50, 9 * crown, 0, Math.PI * 2);
    ctx.fill();
  }
  if (node.hp < node.maxHp) drawHealthPip(ctx, sx, sy - 84, node.hp / node.maxHp);
}

/** A small damage bar over a half-gathered node or a hurt hound. */
function drawHealthPip(ctx, x, y, share) {
  ctx.fillStyle = 'rgba(16, 20, 14, 0.75)';
  ctx.fillRect(x - 16, y - 3, 32, 6);
  ctx.fillStyle = share > 0.4 ? '#a8c256' : '#d84f4f';
  ctx.fillRect(x - 15, y - 2, 30 * Math.max(0, share), 4);
}

function drawStructure(ctx, state, s) {
  const { camera, time } = state;
  const sx = s.x - camera.x;
  const sy = s.y - camera.y;
  if (sx < -80 || sy < -80 || sx > VIEW_WIDTH + 80 || sy > VIEW_HEIGHT + 80) return;
  if (s.kind === 'wall') {
    shadow(ctx, sx, sy + 13, 21, 5);
    ctx.fillStyle = '#8a6136';
    for (const dx of [-13, 0, 13]) {
      roundRect(ctx, sx + dx - 6, sy - 24, 12, 38, 4);
      ctx.fill();
    }
    ctx.fillStyle = '#75512c';
    ctx.fillRect(sx - 19, sy - 16, 38, 6);
    ctx.fillRect(sx - 19, sy + 2, 38, 6);
    return;
  }
  if (s.kind === 'torch') {
    ctx.fillStyle = '#6d4c2f';
    ctx.fillRect(sx - 2.5, sy - 16, 5, 30);
    drawFlame(ctx, sx, sy - 24, 0.55 + Math.sin(time * 12 + s.flicker) * 0.07);
    return;
  }
  if (s.kind === 'tent') {
    shadow(ctx, sx, sy + 13, 30, 7);
    ctx.fillStyle = '#c8b083';
    ctx.beginPath();
    ctx.moveTo(sx - 30, sy + 14);
    ctx.lineTo(sx, sy - 30);
    ctx.lineTo(sx + 30, sy + 14);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#a8906144';
    ctx.beginPath();
    ctx.moveTo(sx, sy - 30);
    ctx.lineTo(sx + 30, sy + 14);
    ctx.lineTo(sx + 8, sy + 14);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#5d4a30';
    ctx.beginPath();
    ctx.moveTo(sx - 8, sy + 14);
    ctx.lineTo(sx, sy - 12);
    ctx.lineTo(sx + 8, sy + 14);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#6d4c2f';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(sx, sy - 34);
    ctx.lineTo(sx, sy - 26);
    ctx.stroke();
    return;
  }
  if (s.kind === 'signal') {
    // The signal fire: a stone-ringed pyre on the shore, logs leaned to a point, a tall
    // flame, and a red pennant on a pole so the shore itself seems to wave at the pond.
    shadow(ctx, sx, sy + 12, 30, 7);
    ctx.strokeStyle = '#6d4c2f';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(sx + 19, sy + 12);
    ctx.lineTo(sx + 19, sy - 54);
    ctx.stroke();
    ctx.fillStyle = COLORS.scarf;
    const flutter = Math.sin(time * 6 + s.flicker) * 2.4;
    ctx.beginPath();
    ctx.moveTo(sx + 19, sy - 54);
    ctx.lineTo(sx + 35, sy - 49 + flutter);
    ctx.lineTo(sx + 19, sy - 43);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = COLORS.rockDark;
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(sx + Math.cos(a) * 21, sy + 7 + Math.sin(a) * 7, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#6d4c2f';
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.moveTo(sx - 15, sy + 9);
    ctx.lineTo(sx + 2, sy - 22);
    ctx.moveTo(sx + 15, sy + 9);
    ctx.lineTo(sx - 2, sy - 22);
    ctx.moveTo(sx, sy + 12);
    ctx.lineTo(sx, sy - 24);
    ctx.stroke();
    const breathe = 1 + Math.sin(time * 8 + s.flicker) * 0.09 + Math.sin(time * 21 + s.flicker * 2) * 0.05;
    drawFlame(ctx, sx, sy - 8, 1.6 * breathe);
    return;
  }
  // Campfire: a ring of stones, crossed logs, and a flame that breathes.
  shadow(ctx, sx, sy + 10, 24, 6);
  ctx.fillStyle = COLORS.rockDark;
  for (let i = 0; i < 7; i += 1) {
    const a = (i / 7) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(sx + Math.cos(a) * 17, sy + 6 + Math.sin(a) * 6, 4.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#6d4c2f';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(sx - 11, sy + 8);
  ctx.lineTo(sx + 10, sy - 2);
  ctx.moveTo(sx + 11, sy + 8);
  ctx.lineTo(sx - 10, sy - 2);
  ctx.stroke();
  const breathe = 1 + Math.sin(time * 9 + s.flicker) * 0.1 + Math.sin(time * 23 + s.flicker * 2) * 0.05;
  drawFlame(ctx, sx, sy - 4, breathe);
}

/** One flame: three nested teardrops, gold inside orange inside red. */
function drawFlame(ctx, x, y, scale) {
  const layers = [
    ['#e06426', 15],
    ['#eda83a', 10.5],
    ['#ffe9a8', 6],
  ];
  for (const [color, size] of layers) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x - size * 0.62 * scale, y);
    ctx.quadraticCurveTo(x - size * 0.5 * scale, y - size * scale, x, y - size * 1.9 * scale);
    ctx.quadraticCurveTo(x + size * 0.5 * scale, y - size * scale, x + size * 0.62 * scale, y);
    ctx.quadraticCurveTo(x, y + size * 0.34 * scale, x - size * 0.62 * scale, y);
    ctx.fill();
  }
}

/**
 * The keeper herself: teal cloak, a red scarf that streams behind her, a mustard hat
 * with a red band, and the tool mid-swing when she works. The scarf and hat are her
 * colours — at any distance, that splash of red and gold is how you know it is her.
 */
function drawPlayer(ctx, state) {
  const { player, camera, time } = state;
  const sx = player.x - camera.x;
  const sy = player.y - camera.y;
  const bob = player.moving ? Math.abs(Math.sin(player.stepPhase)) * 2.4 : Math.sin(time * 2) * 0.7;
  shadow(ctx, sx, sy + 13, 14, 5);
  const flip = Math.cos(player.aimAngle) < 0 ? -1 : 1;
  // The scarf's tail streams behind her, fluttering as she walks.
  const flutter = Math.sin(time * 7 + player.stepPhase * 1.4) * 2.2;
  ctx.fillStyle = COLORS.scarfDark;
  ctx.beginPath();
  ctx.moveTo(sx - flip * 6, sy - 10 - bob);
  ctx.quadraticCurveTo(sx - flip * 17, sy - 8 - bob + flutter, sx - flip * 21, sy - 2 - bob + flutter * 1.4);
  ctx.quadraticCurveTo(sx - flip * 12, sy - 3 - bob, sx - flip * 6, sy - 3 - bob);
  ctx.closePath();
  ctx.fill();
  // The tool arm swings an arc off her aim side while swingT runs down.
  if (player.swingT > 0) {
    const swing = 1 - player.swingT / 0.18;
    const angle = player.aimAngle - 1.15 + swing * 1.9;
    const hx = sx + Math.cos(player.aimAngle) * 13;
    const hy = sy - 6 - bob;
    ctx.strokeStyle = '#8a6136';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(hx + Math.cos(angle) * 19, hy + Math.sin(angle) * 19);
    ctx.stroke();
    ctx.fillStyle = '#b9bcc4';
    ctx.beginPath();
    const ax = hx + Math.cos(angle) * 21;
    const ay = hy + Math.sin(angle) * 21;
    ctx.arc(ax, ay, 6, angle, angle + 2.4);
    ctx.lineTo(ax, ay);
    ctx.fill();
  }
  ctx.fillStyle = player.hurtT > 0 ? '#c9544a' : COLORS.cloak;
  ctx.beginPath();
  ctx.moveTo(sx - 11, sy + 12 - bob);
  ctx.quadraticCurveTo(sx - 12, sy - 12 - bob, sx, sy - 14 - bob);
  ctx.quadraticCurveTo(sx + 12, sy - 12 - bob, sx + 11, sy + 12 - bob);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = COLORS.cloakDark;
  ctx.fillRect(sx - 11, sy + 6 - bob, 22, 4);
  // The scarf's wrap around her neck, over the cloak.
  ctx.fillStyle = COLORS.scarf;
  roundRect(ctx, sx - 8.5, sy - 12.5 - bob, 17, 5.5, 2.5);
  ctx.fill();
  ctx.fillStyle = COLORS.skin;
  ctx.beginPath();
  ctx.arc(sx + flip * 2, sy - 17 - bob, 7.4, 0, Math.PI * 2);
  ctx.fill();
  // A fringe of hair at the sides, then the hat: a wide mustard brim, a red band, a dome.
  ctx.fillStyle = COLORS.hair;
  ctx.fillRect(sx + flip * 2 - 8, sy - 19 - bob, 3.4, 6);
  ctx.fillRect(sx + flip * 2 + 4.6, sy - 19 - bob, 3.4, 6);
  ctx.fillStyle = COLORS.hat;
  ctx.beginPath();
  ctx.ellipse(sx + flip * 2, sy - 21.5 - bob, 11.5, 3.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(sx + flip * 2, sy - 21.5 - bob, 7, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = COLORS.hatBand;
  ctx.fillRect(sx + flip * 2 - 7, sy - 23.4 - bob, 14, 2.8);
  ctx.fillStyle = '#2b2b26';
  ctx.beginPath();
  ctx.arc(sx + flip * 4.6, sy - 16.6 - bob, 1.3, 0, Math.PI * 2);
  ctx.fill();
}

/** A murk hound: a low dark shape, all snout and amber eyes, that the dark made. */
function drawHound(ctx, state, hound) {
  const { camera } = state;
  const sx = hound.x - camera.x;
  const sy = hound.y - camera.y;
  if (sx < -70 || sy < -70 || sx > VIEW_WIDTH + 70 || sy > VIEW_HEIGHT + 70) return;
  const dir = Math.sign(state.player.x - hound.x) || 1;
  const trot = Math.sin(hound.phase) * 2;
  shadow(ctx, sx, sy + 10, 19, 5.5);
  ctx.strokeStyle = '#23262f';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(sx - 8, sy + 4);
  ctx.lineTo(sx - 9, sy + 11 + trot);
  ctx.moveTo(sx + 9, sy + 4);
  ctx.lineTo(sx + 10, sy + 11 - trot);
  ctx.stroke();
  ctx.fillStyle = hound.hurtT > 0 ? '#6d7288' : '#2e3242';
  ctx.beginPath();
  ctx.ellipse(sx, sy - 2, 21, 10.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(sx + dir * 22, sy - 7, 10.5, 7.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(sx + dir * 15, sy - 13);
  ctx.lineTo(sx + dir * 19, sy - 21);
  ctx.lineTo(sx + dir * 22, sy - 12);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#23262f';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(sx - dir * 20, sy - 6);
  ctx.quadraticCurveTo(sx - dir * 29, sy - 12 + trot, sx - dir * 31, sy - 4);
  ctx.stroke();
  // The eyes are what you see first at night: two amber coals.
  ctx.fillStyle = '#ffb347';
  ctx.beginPath();
  ctx.arc(sx + dir * 24, sy - 8.5, 2.1, 0, Math.PI * 2);
  ctx.arc(sx + dir * 18.6, sy - 8.5, 2.1, 0, Math.PI * 2);
  ctx.fill();
  if (hound.hp < 2) drawHealthPip(ctx, sx, sy - 30, hound.hp / 2);
}

/** A mossback: a slow green dome that grazes, unbothered by keepers and hounds alike. */
function drawGrazer(ctx, state, grazer) {
  const { camera } = state;
  const sx = grazer.x - camera.x;
  const sy = grazer.y - camera.y;
  if (sx < -70 || sy < -70 || sx > VIEW_WIDTH + 70 || sy > VIEW_HEIGHT + 70) return;
  const dir = Math.cos(grazer.angle) >= 0 ? 1 : -1;
  const headDip = grazer.moving ? 0 : 5 + Math.sin(grazer.phase) * 1.6;
  shadow(ctx, sx, sy + 11, 23, 6);
  ctx.fillStyle = '#7a6a45';
  ctx.beginPath();
  ctx.ellipse(sx + dir * 25, sy - 2 + headDip, 9, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#5d7a3c';
  ctx.beginPath();
  ctx.ellipse(sx, sy - 6, 25, 16, 0, Math.PI * 0.5, Math.PI * 1.5);
  ctx.quadraticCurveTo(sx, sy - 26, sx + 25, sy - 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#6d8a48';
  ctx.beginPath();
  ctx.arc(sx - 8, sy - 14, 6.5, 0, Math.PI * 2);
  ctx.arc(sx + 9, sy - 17, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#33402a';
  ctx.beginPath();
  ctx.arc(sx + dir * 28, sy - 4 + headDip, 1.5, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * The rescue boat: a dark hull and a pale sail crossing the pond at dawn, a lantern
 * burning at its bow. It faces the way it travels and bobs as it comes.
 */
function drawBoat(ctx, state) {
  const { camera, time } = state;
  const boat = state.boat;
  const sx = boat.x - camera.x;
  const sy = boat.y - camera.y + Math.sin(time * 2.1) * 1.6;
  if (sx < -90 || sy < -90 || sx > VIEW_WIDTH + 90 || sy > VIEW_HEIGHT + 90) return;
  const dir = Math.sign(boat.to.x - boat.from.x) || 1;
  shadow(ctx, sx, sy + 12, 30, 6);
  // The wake: two pale strokes trailing the hull.
  ctx.strokeStyle = 'rgba(230, 240, 248, 0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(sx - dir * 24, sy + 8);
  ctx.lineTo(sx - dir * 44, sy + 12);
  ctx.moveTo(sx - dir * 24, sy + 12);
  ctx.lineTo(sx - dir * 40, sy + 17);
  ctx.stroke();
  // Mast and sail first, so the hull overlaps their feet.
  ctx.strokeStyle = '#4a3826';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(sx, sy + 2);
  ctx.lineTo(sx, sy - 40);
  ctx.stroke();
  ctx.fillStyle = '#ece4cd';
  ctx.beginPath();
  ctx.moveTo(sx + 2, sy - 38);
  ctx.quadraticCurveTo(sx + dir * 20, sy - 20, sx + 2, sy - 4);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#d9cdb2';
  ctx.beginPath();
  ctx.moveTo(sx - 2, sy - 34);
  ctx.lineTo(sx - dir * 13, sy - 6);
  ctx.lineTo(sx - 2, sy - 6);
  ctx.closePath();
  ctx.fill();
  // The hull: a long dark crescent with a rim of worn wood.
  ctx.fillStyle = '#33302e';
  ctx.beginPath();
  ctx.moveTo(sx - 30, sy);
  ctx.lineTo(sx + 30, sy);
  ctx.quadraticCurveTo(sx + 22, sy + 13, sx, sy + 14);
  ctx.quadraticCurveTo(sx - 22, sy + 13, sx - 30, sy);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#6d4c2f';
  ctx.fillRect(sx - 30, sy - 2.5, 60, 4);
  // The bow lantern: the boat's own small fire, answering the signal's.
  const glow = ctx.createRadialGradient(sx + dir * 27, sy - 6, 0.5, sx + dir * 27, sy - 6, 11);
  glow.addColorStop(0, 'rgba(255, 201, 92, 0.75)');
  glow.addColorStop(1, 'rgba(255, 201, 92, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(sx + dir * 27, sy - 6, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath();
  ctx.arc(sx + dir * 27, sy - 6, 2.6, 0, Math.PI * 2);
  ctx.fill();
}

/** Chips and sparks: small squares with gravity, already aged by the world update.
 *  Smoke rides the same list flagged float, and is drawn as a soft round puff. */
function drawParticles(ctx, state) {
  const { world, camera } = state;
  for (const p of world.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    if (p.float) {
      ctx.beginPath();
      ctx.arc(p.x - camera.x, p.y - camera.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillRect(p.x - camera.x - p.size / 2, p.y - camera.y - p.size / 2, p.size, p.size);
    }
  }
  ctx.globalAlpha = 1;
}

/** Floating words, drawn after the dark so they stay readable at night. */
function drawFloats(ctx, state) {
  const { world, camera } = state;
  for (const f of world.floats) {
    ctx.globalAlpha = Math.min(1, f.life / (f.maxLife * 0.5));
    drawText(ctx, f.text, f.x - camera.x, f.y - camera.y, { size: 14.5, color: f.color, align: 'center', bold: true });
  }
  ctx.globalAlpha = 1;
}

/** The translucent green or red cell that shows where the selected building would stand. */
function drawBuildGhost(ctx, state) {
  const { input, camera, player } = state;
  const cell = state.ghost;
  if (!cell) return;
  const sx = cell.tx * TILE - camera.x;
  const sy = cell.ty * TILE - camera.y;
  ctx.fillStyle = cell.ok ? 'rgba(140, 220, 120, 0.4)' : 'rgba(230, 90, 80, 0.42)';
  ctx.fillRect(sx + 1, sy + 1, TILE - 2, TILE - 2);
  ctx.strokeStyle = cell.ok ? '#baf0a4' : '#ff9a8a';
  ctx.lineWidth = 2;
  ctx.strokeRect(sx + 1, sy + 1, TILE - 2, TILE - 2);
  void input;
  void player;
}

/**
 * The dark: an overlay the colour of deep water, with holes cut where flames burn and a
 * small one around the keeper, so a camp at night is an island of gold in a black hollow.
 * Mist thins it; full day skips it.
 */
function drawLighting(ctx, state) {
  const { world, clock, camera, player } = state;
  const daylight = daylightAt(clock.hour);
  const mistLift = clock.weather === 'mist' ? 0.16 : 0;
  const darkness = Math.min(0.86, (1 - daylight) * 0.88 - mistLift);
  if (darkness <= 0.02) return;
  if (!lightCanvas) lightCanvas = document.createElement('canvas');
  lightCanvas.width = VIEW_WIDTH;
  lightCanvas.height = VIEW_HEIGHT;
  const lctx = lightCanvas.getContext('2d');
  lctx.clearRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  lctx.fillStyle = `rgba(13, 16, 44, ${darkness})`;
  lctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  lctx.globalCompositeOperation = 'destination-out';
  const cut = (x, y, radius, strength) => {
    const gradient = lctx.createRadialGradient(x, y, radius * 0.12, x, y, radius);
    gradient.addColorStop(0, `rgba(0, 0, 0, ${strength})`);
    gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
    lctx.fillStyle = gradient;
    lctx.beginPath();
    lctx.arc(x, y, radius, 0, Math.PI * 2);
    lctx.fill();
  };
  const rainShrink = clock.weather === 'rain' ? 0.82 : 1;
  for (const s of world.structures) {
    const radius = (LIGHT_RADII[s.kind] ?? 0) * rainShrink;
    if (radius > 0) cut(s.x - camera.x, s.y - camera.y, radius, 0.96);
  }
  cut(player.x - camera.x, player.y - camera.y, KEEPER_LIGHT_RADIUS, 0.8);
  lctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(lightCanvas, 0, 0);
  // A breath of gold over each flame, so the light feels warm, not just less dark.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const s of world.structures) {
    const radius = (LIGHT_RADII[s.kind] ?? 0) * rainShrink;
    if (radius === 0) continue;
    const gradient = ctx.createRadialGradient(s.x - camera.x, s.y - camera.y, 4, s.x - camera.x, s.y - camera.y, radius * 0.7);
    gradient.addColorStop(0, 'rgba(255, 166, 66, 0.13)');
    gradient.addColorStop(1, 'rgba(255, 166, 66, 0)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(s.x - camera.x, s.y - camera.y, radius * 0.7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * What the dark itself shows, drawn over it: the murk hounds' amber eyes, two coals for
 * each watcher at the firelight's edge, and fireflies drifting over the night grass.
 * Without this pass the hounds would drown in the overlay they are meant to haunt.
 */
function drawNightLife(ctx, state) {
  const { world, clock, camera, creatures, time } = state;
  const daylight = daylightAt(clock.hour);
  if (daylight > 0.55) return;
  const strength = 1 - daylight / 0.55;
  for (const hound of creatures.hounds) {
    const sx = hound.x - camera.x;
    const sy = hound.y - camera.y;
    if (sx < -40 || sy < -40 || sx > VIEW_WIDTH + 40 || sy > VIEW_HEIGHT + 40) continue;
    const dir = Math.sign(state.player.x - hound.x) || 1;
    for (const ex of [sx + dir * 24, sx + dir * 18.6]) {
      const glow = ctx.createRadialGradient(ex, sy - 8.5, 0.5, ex, sy - 8.5, 8);
      glow.addColorStop(0, `rgba(255, 179, 71, ${0.5 * strength})`);
      glow.addColorStop(1, 'rgba(255, 179, 71, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(ex, sy - 8.5, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(255, 205, 120, ${strength})`;
      ctx.beginPath();
      ctx.arc(ex, sy - 8.5, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = '#ffe98a';
  for (let i = 0; i < 22; i += 1) {
    const baseX = tileHash(i, 23, 733) * VIEW_WIDTH;
    const baseY = tileHash(i, 29, 733) * VIEW_HEIGHT;
    const x = baseX + Math.sin(time * 0.6 + i * 1.7) * 16;
    const y = baseY + Math.cos(time * 0.45 + i * 2.3) * 11;
    const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(time * 1.3 + i * 2.9));
    ctx.globalAlpha = twinkle * strength * 0.85;
    ctx.beginPath();
    ctx.arc(x, y, 1.9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Ember wisps: motes of light that drift and circle inside each fire's glow, slow
  // as ash on a still night. They belong to the flames, not the field.
  for (const s of world.structures) {
    const radius = LIGHT_RADII[s.kind] ?? 0;
    if (radius === 0) continue;
    for (let i = 0; i < 5; i += 1) {
      const angle = time * (0.22 + i * 0.045) + i * 1.256 + s.flicker;
      const orbit = radius * (0.3 + 0.13 * Math.sin(i * 7.3 + s.flicker));
      const x = s.x - camera.x + Math.cos(angle) * orbit;
      const y = s.y - camera.y + Math.sin(angle * 1.3) * orbit * 0.38 - 16 + Math.sin(time * 0.9 + i * 2.0) * 5;
      const pulse = 0.5 + 0.5 * Math.sin(time * 1.7 + i * 2.4 + s.flicker);
      const glow = ctx.createRadialGradient(x, y, 0.5, x, y, 7);
      glow.addColorStop(0, `rgba(255, 196, 96, ${(0.28 + 0.3 * pulse) * strength})`);
      glow.addColorStop(1, 'rgba(255, 196, 96, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(255, 226, 160, ${(0.5 + 0.4 * pulse) * strength})`;
      ctx.beginPath();
      ctx.arc(x, y, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** Rain: slanted streaks dealt from fixed hashes, so every frame agrees with the last. */
function drawRain(ctx, state) {
  ctx.strokeStyle = 'rgba(190, 214, 235, 0.4)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (let i = 0; i < 110; i += 1) {
    const baseX = tileHash(i, 3, 991) * (VIEW_WIDTH + 240);
    const baseY = tileHash(i, 7, 991) * (VIEW_HEIGHT + 120);
    const x = ((baseX - state.time * 130) % (VIEW_WIDTH + 240) + VIEW_WIDTH + 240) % (VIEW_WIDTH + 240) - 120;
    const y = ((baseY + state.time * 640) % (VIEW_HEIGHT + 120)) - 60;
    ctx.moveTo(x, y);
    ctx.lineTo(x - 4, y + 13);
  }
  ctx.stroke();
}

/** Mist: slow white banks drifting over the grass, thinning sight to a few tiles. */
function drawMist(ctx, state) {
  ctx.fillStyle = 'rgba(226, 232, 238, 0.16)';
  for (let i = 0; i < 7; i += 1) {
    const baseX = tileHash(i, 11, 517) * VIEW_WIDTH;
    const y = tileHash(i, 13, 517) * VIEW_HEIGHT;
    const x = ((baseX + state.time * (6 + i * 2)) % (VIEW_WIDTH + 320)) - 160;
    ctx.beginPath();
    ctx.ellipse(x, y, 170, 30, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** One labelled bar: health or hunger, with its number at the end. */
function drawBar(ctx, x, y, w, label, value, max, color) {
  drawText(ctx, label, x, y + 7, { size: 12.5, color: COLORS.textDim, bold: true });
  const bx = x + 52;
  roundRect(ctx, bx, y, w, 13, 6);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.fill();
  if (value > 0) {
    roundRect(ctx, bx, y, Math.max(8, (w * value) / max), 13, 6);
    ctx.fillStyle = color;
    ctx.fill();
  }
  drawText(ctx, `${Math.ceil(value)}`, bx + w + 10, y + 7, { size: 13, bold: true });
}

/** The sun or moon that rides the clock chip: a disc by day, a crescent by night. */
function drawSkyDisc(ctx, x, y, daylight) {
  if (daylight > 0.3) {
    ctx.strokeStyle = '#f2c14e';
    ctx.lineWidth = 2;
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * 10, y + Math.sin(a) * 10);
      ctx.lineTo(x + Math.cos(a) * 14, y + Math.sin(a) * 14);
      ctx.stroke();
    }
    ctx.fillStyle = '#f7cf5a';
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = '#dfe6f5';
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = COLORS.panel;
    ctx.beginPath();
    ctx.arc(x + 3.4, y - 2, 6.8, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** The HUD: name and vitals top-left, the day's clock top-centre, pack and builds below. */
function drawHud(ctx, state) {
  const { player, clock } = state;
  if (state.screen === 'title') return;
  const daylight = daylightAt(clock.hour);
  // Name and vitals.
  panel(ctx, 14, 14, 268, 92);
  drawText(ctx, 'EMBERHOLLOW', 28, 33, { size: 15.5, color: COLORS.panelEdge, bold: true });
  drawBar(ctx, 28, 48, 168, 'Health', player.health, 100, COLORS.health);
  drawBar(ctx, 28, 72, 168, 'Food', player.hunger, 100, COLORS.hunger);
  // The clock chip.
  panel(ctx, 486, 14, 308, 46);
  drawSkyDisc(ctx, 512, 37, daylight);
  drawText(ctx, `Day ${clock.day} · ${formatHour(clock.hour)} · ${phaseName(clock.hour)}`, 534, 37, { size: 14.5, bold: true });
  drawText(ctx, clock.weather === 'rain' ? 'Rain' : clock.weather === 'mist' ? 'Mist' : 'Clear', 780, 37, { size: 12.5, color: COLORS.textDim, align: 'right' });
  // The goal, always on screen: the one way out of the hollow.
  panel(ctx, 396, 68, 488, 30);
  drawFlame(ctx, 416, 90, 0.34);
  const signal = state.world.structures.find((s) => s.kind === 'signal');
  const goalText = state.screen === 'rescued'
    ? 'Rescued at dawn — the boat came.'
    : state.boat
      ? 'A sail on the pond — rescue is coming!'
      : signal
        ? 'The signal burns — hold on until dawn!'
        : 'Goal · Light a Signal Fire on the shore to be rescued';
  drawText(ctx, goalText, 646, 83, { size: 12.5, bold: true, align: 'center' });
  // The pack: four slots along the bottom, right of the build cards.
  const slotKinds = ['wood', 'stone', 'berry', 'fang'];
  const slotNames = { wood: 'Wood', stone: 'Stone', berry: 'Berry · F', fang: 'Fang' };
  const slotX = 710;
  panel(ctx, slotX - 10, VIEW_HEIGHT - 84, 350, 70);
  state.ui.slots = {};
  slotKinds.forEach((kind, i) => {
    const x = slotX + i * 84;
    const y = VIEW_HEIGHT - 76;
    roundRect(ctx, x, y, 72, 54, 8);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(201, 180, 88, 0.5)';
    ctx.lineWidth = 1;
    ctx.stroke();
    if (kind === 'wood') drawLogIcon(ctx, x + 22, y + 24, 1.05);
    else if (kind === 'stone') drawStoneIcon(ctx, x + 22, y + 24, 1.05);
    else if (kind === 'berry') drawBerryIcon(ctx, x + 22, y + 24, 1.05);
    else drawFangIcon(ctx, x + 22, y + 24, 1.05);
    drawText(ctx, `${player.inventory[kind]}`, x + 56, y + 20, { size: 16, bold: true, align: 'center' });
    drawText(ctx, slotNames[kind], x + 36, y + 44, { size: 10.5, color: COLORS.textDim, align: 'center' });
    state.ui.slots[kind] = { x, y, w: 72, h: 54 };
  });
  // The build cards, bottom-left: what she can raise, what it costs, what it takes.
  state.ui.buildCards = {};
  BUILD_KINDS.forEach((kind, i) => {
    const x = 14 + i * 108;
    const y = VIEW_HEIGHT - 96;
    const cost = BUILD_COSTS[kind];
    const afford = Object.entries(cost).every(([k, n]) => player.inventory[k] >= n);
    const selected = player.selectedBuild === kind;
    roundRect(ctx, x, y, 100, 82, 9);
    ctx.fillStyle = selected ? 'rgba(84, 74, 34, 0.92)' : COLORS.panel;
    ctx.fill();
    ctx.strokeStyle = selected ? '#ffe9a8' : COLORS.panelEdge;
    ctx.lineWidth = selected ? 2.4 : 1.2;
    ctx.stroke();
    roundRect(ctx, x + 5, y + 6, 13, 13, 4);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
    ctx.fill();
    drawText(ctx, `${i + 1}`, x + 11.5, y + 13.5, { size: 10, color: COLORS.textDim, bold: true, align: 'center' });
    drawText(ctx, BUILD_NAMES[kind], x + 55, y + 15, { size: 11, bold: true, align: 'center' });
    drawText(ctx, costText(cost), x + 50, y + 38, { size: 11.5, color: afford ? COLORS.text : '#e88a7a', align: 'center' });
    drawText(ctx, buildBlurb(kind), x + 50, y + 60, { size: 10.5, color: COLORS.textDim, align: 'center' });
    state.ui.buildCards[kind] = { x, y, w: 100, h: 82 };
  });
  // The moment's prompt: what a click or a held button would do right now.
  if (state.promptText) {
    panel(ctx, 700, VIEW_HEIGHT - 140, 350, 34);
    drawText(ctx, state.promptText, 875, VIEW_HEIGHT - 123, { size: 13, align: 'center', bold: true });
  }
  // A whisper of controls, top-right, until they are second nature.
  drawText(ctx, 'WASD move · Mouse aim · Hold click: work · 1–5 build · F eat', 1266, 30, {
    size: 11.5, color: 'rgba(243, 236, 216, 0.66)', align: 'right',
  });
}

function costText(cost) {
  const parts = [];
  if (cost.wood) parts.push(`${cost.wood} wood`);
  if (cost.stone) parts.push(`${cost.stone} stone`);
  if (cost.fang) parts.push(`${cost.fang} fang`);
  return parts.join(' · ');
}

function buildBlurb(kind) {
  return {
    campfire: 'light + healing',
    wall: 'blocks the murk',
    torch: 'a small light',
    tent: 'rest and mend',
    signal: 'rescue at dawn',
  }[kind];
}

/** The title laid over the living hollow: name, promise, and how to play. */
function drawTitleScreen(ctx, state) {
  ctx.fillStyle = 'rgba(10, 14, 10, 0.45)';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  panel(ctx, 340, 168, 600, 400);
  drawText(ctx, 'EMBERHOLLOW', 640, 232, { size: 52, color: COLORS.panelEdge, align: 'center', bold: true });
  drawText(ctx, 'A tiny survival in a haunted hollow', 640, 276, { size: 18, color: COLORS.text, align: 'center' });
  drawText(ctx, 'Gather by day. Build before dark. The murk hounds', 640, 330, { size: 15.5, align: 'center' });
  drawText(ctx, 'will not cross firelight — so keep a fire between you.', 640, 356, { size: 15.5, align: 'center' });
  drawText(ctx, 'Raise a Signal Fire on the shore, and the next dawn brings a boat.', 640, 384, { size: 15.5, color: '#ffe9a8', align: 'center' });
  drawText(ctx, 'WASD / arrows — walk        Mouse — aim', 640, 404, { size: 14.5, color: COLORS.textDim, align: 'center' });
  drawText(ctx, 'Hold left click — chop, mine, fight', 640, 430, { size: 14.5, color: COLORS.textDim, align: 'center' });
  drawText(ctx, '1–5 — choose a building, click to raise it', 640, 456, { size: 14.5, color: COLORS.textDim, align: 'center' });
  drawText(ctx, 'F — eat a berry        Eat, or starve in the dark', 640, 482, { size: 14.5, color: COLORS.textDim, align: 'center' });
  drawText(ctx, 'Press ENTER or click to begin', 640, 528, { size: 17, color: '#ffe9a8', align: 'center', bold: true });
  void state;
}

/** The end: how long she lasted, and what took her. */
function drawGameOverScreen(ctx, state) {
  ctx.fillStyle = 'rgba(24, 8, 8, 0.62)';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  panel(ctx, 340, 218, 600, 300);
  drawText(ctx, 'THE HOLLOW CLAIMS YOU', 640, 282, { size: 36, color: '#e88a7a', align: 'center', bold: true });
  drawText(ctx, state.deathCause ?? 'The dark took her.', 640, 330, { size: 16.5, align: 'center' });
  drawText(ctx, `You survived ${state.clock.day - 1} full day${state.clock.day - 1 === 1 ? '' : 's'} of the hollow`, 640, 372, { size: 16.5, align: 'center' });
  drawText(ctx, `Wood ${state.player.inventory.wood} · Stone ${state.player.inventory.stone} · Berries ${state.player.inventory.berry} · Fangs ${state.player.inventory.fang}`, 640, 404, { size: 14.5, color: COLORS.textDim, align: 'center' });
  drawText(ctx, 'Press R or click to try again', 640, 462, { size: 16.5, color: '#ffe9a8', align: 'center', bold: true });
}

/** The other end: the dawn the signal fire bought her, and the boat that answered it. */
function drawRescuedScreen(ctx, state) {
  ctx.fillStyle = 'rgba(12, 18, 30, 0.5)';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  panel(ctx, 340, 218, 600, 300);
  drawText(ctx, 'RESCUED', 640, 282, { size: 40, color: '#ffe9a8', align: 'center', bold: true });
  drawText(ctx, 'At dawn the boat crossed the pond and took her home.', 640, 330, { size: 16.5, align: 'center' });
  drawText(ctx, `You survived ${state.clock.day - 1} full day${state.clock.day - 1 === 1 ? '' : 's'} of the hollow`, 640, 372, { size: 16.5, align: 'center' });
  drawText(ctx, `Wood ${state.player.inventory.wood} · Stone ${state.player.inventory.stone} · Berries ${state.player.inventory.berry} · Fangs ${state.player.inventory.fang}`, 640, 404, { size: 14.5, color: COLORS.textDim, align: 'center' });
  drawText(ctx, 'Press R or click to play again', 640, 462, { size: 16.5, color: '#ffe9a8', align: 'center', bold: true });
}
