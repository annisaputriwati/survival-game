// Emberhollow's sky: the clock that turns day into night, how bright the world is at any
// hour, and the weather each new day brings. The hounds read the same light the player sees.

import { DAY_SECONDS, START_HOUR } from './config.js';
import { makeRng } from './random.js';

/** A fresh clock: day one, morning, with the weather the seed deals for that day. */
export function createClock(seed) {
  const clock = { day: 1, hour: START_HOUR, seed, weather: 'clear' };
  clock.weather = weatherForDay(seed, 1);
  return clock;
}

/** The weather of one day, dealt from the seed: most days clear, some rain, a few mist. */
export function weatherForDay(seed, day) {
  const roll = makeRng(seed * 7919 + day * 131)();
  if (roll < 0.58) return 'clear';
  if (roll < 0.85) return 'rain';
  return 'mist';
}

/** Turn the clock forward; crossing midnight starts a new day with new weather. */
export function advanceClock(clock, dt) {
  clock.hour += (dt * 24) / DAY_SECONDS;
  while (clock.hour >= 24) {
    clock.hour -= 24;
    clock.day += 1;
    clock.weather = weatherForDay(clock.seed, clock.day);
  }
}

/**
 * How much daylight there is, 0 at deep night and 1 at full day: dawn climbs from 5:00,
 * dusk falls from 18:30, and the ramps are smooth so the dark creeps rather than snaps.
 */
export function daylightAt(hour) {
  const keys = [
    [0, 0], [4.5, 0], [7.5, 1], [17.5, 1], [21, 0], [24, 0],
  ];
  for (let i = 0; i < keys.length - 1; i += 1) {
    const [h0, v0] = keys[i];
    const [h1, v1] = keys[i + 1];
    if (hour >= h0 && hour <= h1) {
      const t = (hour - h0) / (h1 - h0);
      const smooth = t * t * (3 - 2 * t);
      return v0 + (v1 - v0) * smooth;
    }
  }
  return 0;
}

/** True once the light is low enough for murk hounds to come out of the tree line. */
export function isNight(clock) {
  return daylightAt(clock.hour) < 0.25;
}

/** The clock as a player reads it: "14:20". */
export function formatHour(hour) {
  const h = Math.floor(hour);
  const m = Math.floor((hour - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** A word for the time of day, for the HUD: Dawn, Morning, Midday, Dusk, Night... */
export function phaseName(hour) {
  if (hour < 4.5) return 'Deep Night';
  if (hour < 7.5) return 'Dawn';
  if (hour < 11) return 'Morning';
  if (hour < 14) return 'Midday';
  if (hour < 17.5) return 'Afternoon';
  if (hour < 21) return 'Dusk';
  return 'Night';
}
