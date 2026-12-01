// Emberhollow's hand-in (Node 22, standard library only). The game itself is the game/
// folder beside this file: plain static files a desktop browser plays offline. This
// program copies game/ and screenshots/ into the output directory and writes the
// dossier the judge reads, using the vendored make.fun library, exactly as the kit's
// starter does. Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps for this bounty: at most 4 screenshots of 256 KiB, at most 993
// files and 48 MiB under game/, no path under game/ over 1,000 bytes, and the dossier's
// source text capped at 160 KiB. buildDossier refuses anything over them.
const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // No dossier, no entry: say plainly what the library refused and fail the run, so a
  // local run shows the problem long before a submission would.
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}
