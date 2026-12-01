// Emberhollow's heartbeat: it builds the game from the page's seed, runs the simulation
// in fixed steps (the same step the screenshot scenes use, so a portrait is a real moment
// of play), routes the player's clicks and keys to the verbs, and draws every frame.
// With ?shot=<name> it stages that scene instead of the title and freezes on it, ready
// for its portrait; window.__EMBER_READY says when the frame is settled.

import { collectPickups, ghostCell, canPlaceAt, swingTarget, tryEatBerry, tryPlaceSelected, trySwing } from './actions.js';
import { BUILD_KINDS, BUILD_NAMES, BUILD_COSTS } from './config.js';
import { createCreatures, stockGrazers, updateCreatures } from './creatures.js';
import { advanceClock, createClock, daylightAt } from './daynight.js';
import { consumeClick, consumePress, consumeRightClick, createInput, endInputFrame, inputAxis } from './input.js';
import { canAfford, createPlayer, movePlayer, updateVitals } from './player.js';
import { makeRng } from './random.js';
import { createCamera, drawScene, updateCamera } from './render.js';
import { stageShot } from './shots.js';
import { createWorld, updateWorld } from './world.js';

const STEP = 1 / 60;
const SHOT_STEPS = 42;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(window.location.search);
const seed = Number.parseInt(params.get('seed') ?? '7', 10) || 7;
const input = createInput(canvas);

let state = newGame(seed);
const shotName = params.get('shot');
if (shotName) {
  stageShot(state, shotName);
  updateCamera(state.camera, state.player);
  // If the scene staged a build ghost, put the mouse truly on its cell now the camera
  // has settled, so the simulation's own ghost agrees with the staged one.
  if (state.ghost) {
    input.mouse.x = state.ghost.tx * 40 + 20 - state.camera.x;
    input.mouse.y = state.ghost.ty * 40 + 20 - state.camera.y;
  }
  // Play the staged moment forward: in the gathering scenes her held tool lands one real
  // swing, so chips fly and the tree comes down exactly as it would in play.
  for (let i = 0; i < SHOT_STEPS; i += 1) {
    if (shotName === 'day' || shotName === 'camp') input.mouse.down = i >= 2 && i <= 9;
    stepPlay(state, STEP);
  }
  input.mouse.down = false;
  // Freeze the gathering scenes mid-swing, tool raised, so the still shows the work.
  if (shotName === 'day' || shotName === 'camp') state.player.swingT = 0.09;
  window.__EMBER_READY = true;
}

let last = performance.now();
let accumulator = 0;
function frame(now) {
  requestAnimationFrame(frame);
  let elapsed = (now - last) / 1000;
  last = now;
  if (elapsed > 0.25) elapsed = 0.25;
  accumulator += elapsed;
  if (!shotName) {
    while (accumulator >= STEP) {
      step(state, STEP);
      accumulator -= STEP;
    }
  }
  drawScene(ctx, state);
  endInputFrame(input);
}
requestAnimationFrame(frame);

/** A whole fresh game: world, keeper, clock and creatures, all from the one seed. */
function newGame(gameSeed) {
  const rng = makeRng(gameSeed ^ 0xa11ce);
  const world = createWorld(gameSeed);
  const player = createPlayer(world.spawn.x, world.spawn.y);
  const creatures = createCreatures();
  stockGrazers(creatures, world, rng);
  return {
    seed: gameSeed,
    rng,
    world,
    player,
    clock: createClock(gameSeed),
    creatures,
    camera: createCamera(),
    input,
    screen: 'title',
    time: 0,
    promptText: '',
    ghost: null,
    ui: {},
    deathCause: '',
  };
}

/** One frame of the game, whatever screen it is on. */
function step(game, dt) {
  if (game.screen === 'title') {
    advanceClock(game.clock, dt * 0.2);
    updateWorld(game.world, dt);
    updateCamera(game.camera, game.player);
    if (consumePress(game.input, 'Enter') || consumeClick(game.input)) game.screen = 'play';
    return;
  }
  if (game.screen === 'over') {
    updateWorld(game.world, dt);
    if (consumePress(game.input, 'KeyR') || consumeClick(game.input)) {
      const fresh = newGame(game.seed);
      fresh.screen = 'play';
      Object.assign(game, fresh);
    }
    return;
  }
  stepPlay(game, dt);
}

/** One fixed step of play: sky, keeper, verbs, beasts, vitals, in that order. */
function stepPlay(game, dt) {
  const { player, world, clock } = game;
  game.time += dt;
  advanceClock(clock, dt);
  player.aimAngle = Math.atan2(
    game.input.mouse.y + game.camera.y - player.y,
    game.input.mouse.x + game.camera.x - player.x,
  );
  movePlayer(player, world, inputAxis(game.input), dt);
  routeActions(game);
  updateCreatures(game.creatures, world, player, clock, dt, game.rng);
  collectPickups(game);
  tendFires(game, dt);
  updateWorld(world, dt);
  updateVitals(player, world, clock, dt);
  updateCamera(game.camera, player);
  refreshPrompt(game);
  if (player.dead && game.screen === 'play') {
    game.screen = 'over';
    game.deathCause = player.hunger <= 0
      ? 'Hunger took her, a stone’s throw from her own campfire.'
      : 'The murk hounds dragged her down in the dark.';
  }
}

/** Keys and clicks, turned into the game's verbs: build, place, eat, swing, cancel. */
function routeActions(game) {
  const { player, input: inp } = game;
  BUILD_KINDS.forEach((kind, i) => {
    if (consumePress(inp, `Digit${i + 1}`)) {
      player.selectedBuild = player.selectedBuild === kind ? null : kind;
    }
  });
  if (consumePress(inp, 'KeyF')) tryEatBerry(game);
  if (consumePress(inp, 'Escape')) player.selectedBuild = null;
  if (consumeRightClick(inp)) player.selectedBuild = null;
  if (player.selectedBuild) {
    const cell = ghostCell(game);
    game.ghost = { tx: cell.tx, ty: cell.ty, ok: canPlaceAt(game, cell.tx, cell.ty) };
  } else {
    game.ghost = null;
  }
  if (consumeClick(inp)) {
    const { x, y } = inp.mouse;
    const card = Object.entries(game.ui.buildCards ?? {}).find(([, r]) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
    if (card) {
      player.selectedBuild = player.selectedBuild === card[0] ? null : card[0];
    } else if (game.ui.slots?.berry && x >= game.ui.slots.berry.x && x <= game.ui.slots.berry.x + 72 && y >= game.ui.slots.berry.y && y <= game.ui.slots.berry.y + 54) {
      tryEatBerry(game);
    } else if (player.selectedBuild) {
      tryPlaceSelected(game, game.rng);
    }
  }
  if (!player.selectedBuild && (inp.mouse.down || inp.keys.has('Space'))) {
    trySwing(game, game.rng);
  }
}

/** Campfires and torches breathe embers into the air; the world update ages them. */
function tendFires(game, dt) {
  for (const s of game.world.structures) {
    if (s.kind !== 'campfire' && s.kind !== 'torch') continue;
    if (game.rng() < dt * (s.kind === 'campfire' ? 7 : 3)) {
      game.world.particles.push({
        x: s.x + (game.rng() - 0.5) * 12,
        y: s.y - 8,
        vx: (game.rng() - 0.5) * 14,
        vy: -34 - game.rng() * 22,
        life: 0.9,
        maxLife: 0.9,
        color: game.rng() > 0.4 ? '#eda83a' : '#e06426',
        size: 2.4,
        text: null,
      });
    }
  }
}

/** The line under the pack: what the next click or held button would do right now. */
function refreshPrompt(game) {
  const { player } = game;
  if (game.screen !== 'play') return;
  if (player.selectedBuild) {
    const kind = player.selectedBuild;
    const cost = BUILD_COSTS[kind];
    game.promptText = canAfford(player, cost)
      ? `Click — Raise ${BUILD_NAMES[kind]} (${cost.wood ? `${cost.wood} wood` : ''}${cost.wood && cost.stone ? ' · ' : ''}${cost.stone ? `${cost.stone} stone` : ''})`
      : `Not enough in the pack for a ${BUILD_NAMES[kind]}`;
    return;
  }
  const target = swingTarget(game);
  if (!target) {
    game.promptText = daylightAt(game.clock.hour) < 0.25 ? 'Night. Stay near the fire.' : '';
    return;
  }
  if (target.kind === 'hound') game.promptText = 'Hold click — Drive off the Murk Hound!';
  else if (target.node.kind === 'bush') game.promptText = 'Hold click — Pick Berry Bush';
  else if (target.node.kind === 'rock') game.promptText = 'Hold click — Mine Boulder';
  else game.promptText = `Hold click — Chop ${target.node.kind === 'pine' ? 'Pine' : 'Oak'}`;
}
