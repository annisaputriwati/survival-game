// Emberhollow tuning: every number the rest of the game shares lives here, so the world,
// the creatures and the hand-in all agree on sizes, speeds, costs and the day's length.

/** The canvas is a fixed 1280 by 800 stage; CSS scales it to the window. */
export const VIEW_WIDTH = 1280;
export const VIEW_HEIGHT = 800;

/** One world tile, in pixels. The world is a grid of these, bigger than the screen. */
export const TILE = 40;
export const WORLD_COLS = 64;
export const WORLD_ROWS = 44;
export const WORLD_WIDTH = WORLD_COLS * TILE;
export const WORLD_HEIGHT = WORLD_ROWS * TILE;

/** A full day and night take this many real seconds; the first morning starts at 8:00. */
export const DAY_SECONDS = 240;
export const START_HOUR = 8;

/** The keeper: how fast she walks, how far her tool reaches, how big her collision circle is. */
export const PLAYER_SPEED = 178;
export const PLAYER_RADIUS = 13;
export const TOOL_REACH = 78;
export const SWING_SECONDS = 0.38;

/** Vitals. Hunger empties over roughly a day; an empty belly bleeds health; a fed keeper
 *  resting by fire or canvas mends. */
export const MAX_HEALTH = 100;
export const MAX_HUNGER = 100;
export const HUNGER_PER_SECOND = 100 / 300;
export const STARVE_HEALTH_PER_SECOND = 1.6;
export const MEND_HEALTH_PER_SECOND = 1.5;
export const BERRY_HUNGER = 24;

/** What each building costs, in the order the build cards show them. */
export const BUILD_KINDS = ['campfire', 'wall', 'torch', 'tent', 'signal'];
export const BUILD_COSTS = {
  campfire: { wood: 5, stone: 3 },
  wall: { wood: 2, stone: 0 },
  torch: { wood: 2, stone: 1 },
  tent: { wood: 8, stone: 4 },
  signal: { wood: 10, stone: 0, fang: 2 },
};
export const BUILD_NAMES = {
  campfire: 'Campfire',
  wall: 'Palisade Wall',
  torch: 'Torch',
  tent: 'Canvas Tent',
  signal: 'Signal Fire',
};

/** Light radii, in pixels: where a flame pushes the dark (and the hounds) back. */
export const LIGHT_RADII = { campfire: 185, torch: 105, tent: 0, wall: 0, signal: 175 };
export const KEEPER_LIGHT_RADIUS = 74;

/** The murk hounds: how hard one bite lands, and how many a night may hold at once. */
export const HOUND_BITE = 8;
export const HOUND_BASE_CAP = 3;

/** The palette, one set of colours for the world and the HUD alike. */
export const COLORS = {
  grassLight: '#79a84f',
  grassDark: '#6d9c46',
  dirt: '#9a7d55',
  path: '#a0825c',
  pathDark: '#967950',
  sand: '#d9c07a',
  water: '#3e7ca6',
  waterDeep: '#35688c',
  pineDark: '#2e5d3a',
  pineLight: '#3c7a4a',
  oakLeaf: '#5d9142',
  oakLeafDark: '#4c7a36',
  trunk: '#6d4c2f',
  rock: '#8d8d94',
  rockDark: '#6f6f76',
  berry: '#c94f6d',
  berryLeaf: '#557f3d',
  cloak: '#2f7f7a',
  cloakDark: '#256662',
  skin: '#f0c297',
  hair: '#5a3a22',
  hat: '#e3a93c',
  hatBand: '#b8452f',
  scarf: '#cf4436',
  scarfDark: '#a93427',
  wood: '#a4713e',
  stone: '#9a9aa2',
  fang: '#e8e2d0',
  panel: 'rgba(24, 30, 22, 0.82)',
  panelEdge: '#c9b458',
  text: '#f3ecd8',
  textDim: '#cbbf9d',
  health: '#d84f4f',
  hunger: '#e09a3e',
};
