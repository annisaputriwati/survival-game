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
import { addFloat, boatPoint, boatRoute, createWorld, updateWorld } from './world.js';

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
  // swing, so chips fly and the tree comes down exactly as it would in play. The rescue
  // scene runs far longer: it starts before dawn, so the real dawn crossing must deal
  // the boat and sail it in, exactly as a player's morning would.
  const totalSteps = shotName === 'rescue' ? 900 : SHOT_STEPS;
  for (let i = 0; i < totalSteps; i += 1) {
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
    boat: null,
    signalArmed: false,
    prevDaylight: 1,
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
  if (game.screen === 'over' || game.screen === 'rescued') {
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
  tendRescue(game, dt);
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

/**
 * The way out, watched one step at a time. A standing signal fire arms the rescue; the
 * first dawn that rises over it deals the boat, which sails the pond in five seconds
 * and grounds at the shore — and if the keeper is still alive to see it, she is rescued.
 */
function tendRescue(game, dt) {
  const { world, clock } = game;
  const daylight = daylightAt(clock.hour);
  const fire = world.structures.find((s) => s.kind === 'signal');
  if (fire && !game.signalArmed) {
    game.signalArmed = true;
    addFloat(world, fire.x, fire.y - 64, 'The signal fire is lit!', '#ffe9a8');
  }
  if (fire && game.signalArmed && !game.boat && game.prevDaylight <= 0.35 && daylight > 0.35) {
    const route = boatRoute(world, fire);
    game.boat = { t: 0, from: route.from, to: route.to, x: route.from.x, y: route.from.y };
    addFloat(world, game.player.x, game.player.y - 48, 'A sail! A boat is coming!', '#ffe9a8');
  }
  if (game.boat && game.boat.t < 1) {
    game.boat.t = Math.min(1, game.boat.t + dt / 5);
    const point = boatPoint(game.boat, game.boat.t);
    game.boat.x = point.x;
    game.boat.y = point.y;
    if (game.boat.t >= 1 && !game.player.dead) game.screen = 'rescued';
  }
  game.prevDaylight = daylight;
}

/** Campfires and torches breathe embers into the air; the world update ages them. */
function tendFires(game, dt) {
  for (const s of game.world.structures) {
    if (s.kind === 'signal') {
      // The signal fire smokes by day and sparks by night: a grey column over the shore.
      if (game.rng() < dt * 5) {
        game.world.particles.push({
          x: s.x + (game.rng() - 0.5) * 9,
          y: s.y - 30,
          vx: (game.rng() - 0.5) * 7,
          vy: -28 - game.rng() * 15,
          life: 1.9,
          maxLife: 1.9,
          color: '#a3a8b0',
          size: 5 + game.rng() * 4,
          text: null,
          float: true,
        });
      }
      if (game.rng() < dt * 9) {
        game.world.particles.push({
          x: s.x + (game.rng() - 0.5) * 14,
          y: s.y - 10,
          vx: (game.rng() - 0.5) * 16,
          vy: -40 - game.rng() * 26,
          life: 1,
          maxLife: 1,
          color: game.rng() > 0.4 ? '#eda83a' : '#e06426',
          size: 2.6,
          text: null,
        });
      }
      continue;
    }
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
    const parts = [];
    if (cost.wood) parts.push(`${cost.wood} wood`);
    if (cost.stone) parts.push(`${cost.stone} stone`);
    if (cost.fang) parts.push(`${cost.fang} fang`);
    const where = kind === 'signal' ? ' on the shore' : '';
    game.promptText = canAfford(player, cost)
      ? `Click — Raise ${BUILD_NAMES[kind]}${where} (${parts.join(' · ')})`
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
