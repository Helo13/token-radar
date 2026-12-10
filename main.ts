// Token Radar's entry program, radar-4 (Node 22, standard library only).
//
// It reads the sealed snapshot from /input/snapshot.json (or --input
// <file|dir>), scores every pre-token protocol with the OLS-calibrated model
// in lib/model.ts, writes the ranked board to /output/board.json, writes the
// dashboard's data beside it as data.js, copies this repository's dashboard/
// and screenshots/ to /output, and writes /output/dossier.json with the
// vendored make.fun library, exactly as the scorer rebuilds it.
//
// After writing, it reads the outputs back and refuses to report success
// unless the board on disk still passes the gate, the dossier fits its cap,
// and every screenshot fits its cap: the files the grader reads are the
// files this program just wrote, not the ones it meant to write.
//
// The dashboard is a static page with no network: dashboard/index.html,
// dashboard/app.css and dashboard/app.js read /output/data.js, which this
// program writes from the same board the gate checks.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

/** The scorer's own caps: the text cap shapes the bytes, the rest refuse. */
const TEXT_MAX_BYTES = 65_536;
const DOSSIER_MAX_BYTES = 1_572_864;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** --name <value> out of the arguments, or the fallback. */
function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

/** Stop with a message on stderr: a board the gate refuses is not a run. */
function fail(message: string): never {
  process.stderr.write(`token radar: ${message}\n`);
  process.exit(1);
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token radar: no snapshot at ${inputFile}: pass --input <snapshot.json|directory> or mount the sealed /input\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const { board, radar } = buildRadar(snapshot);
const issue = boardIssue(board, snapshot);
if (issue !== null) fail(`the model wrote a board the gate refuses: ${issue}`);

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(out, 'data.js'), dataScript(radar));

/** Copy one directory's regular files into `to`, skipping names that start with a dot. */
function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

const dashFiles = copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyFiles(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3) fail(`screenshots/ holds ${shots.length} image${shots.length === 1 ? '' : 's'}: hand in 3, the board, a detail view and a filtered view`);
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) fail(`screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters`);
  const bytes = statSync(join(out, 'screenshots', name)).size;
  if (bytes > SCREENSHOT_CAPS.max_bytes) fail(`screenshots/${name} is ${bytes} bytes, over the ${SCREENSHOT_CAPS.max_bytes} cap`);
}

// The dossier is written last: the scorer rebuilds it from this /output and compares bytes.
writeFileSync(
  join(out, 'dossier.json'),
  buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES, screenshots: SCREENSHOT_CAPS, dashboard: { max_files: 400, max_bytes: 4_194_304 } }),
);

// Read the outputs back: the grader reads these files, so they are the ones to check.
const dossierBytes = statSync(join(out, 'dossier.json')).size;
if (dossierBytes > DOSSIER_MAX_BYTES) fail(`dossier.json is ${dossierBytes} bytes, over the ${DOSSIER_MAX_BYTES} cap`);
const dataText = readFileSync(join(out, 'data.js'), 'utf8');
if (!dataText.startsWith('window.RADAR=')) fail('data.js does not start with window.RADAR=');
let writtenBoard: unknown;
try {
  writtenBoard = JSON.parse(readFileSync(join(out, 'board.json'), 'utf8'));
} catch {
  fail('board.json on disk is not JSON');
}
if (typeof writtenBoard !== 'object' || writtenBoard === null || !Array.isArray((writtenBoard as Record<string, unknown>).rows)) {
  fail('board.json on disk has no rows array');
}
const rereadIssue = boardIssue((writtenBoard as { rows: typeof board }).rows, snapshot);
if (rereadIssue !== null) fail(`the board on disk fails the gate: ${rereadIssue}`);

const calibratedCount = radar.calibration.length;
const olsCount = radar.calibration.filter((c) => c.source === 'ols').length;
const medianCount = radar.calibration.filter((c) => c.source === 'median').length;
const r2s = radar.calibration.filter((c) => c.fit !== null).map((c) => c.fit!.r2);
const bestR2 = r2s.length > 0 ? Math.max(...r2s) : null;
const worstR2 = r2s.length > 0 ? Math.min(...r2s) : null;
const top = board[0]!;
process.stdout.write(
  `token radar: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${board.length} rows scored (${board.length - snapshot.watchlist.length} beyond it, ${radar.live_size} live set aside)\n` +
    `token radar: ${calibratedCount} categories calibrated from the snapshot's own live-token multiples (${olsCount} OLS fits, ${medianCount} medians)\n` +
    (bestR2 === null
      ? `token radar: no OLS fit qualified in this snapshot\n`
      : `token radar: OLS fits R² from ${worstR2!.toFixed(2)} to ${bestR2.toFixed(2)}\n`) +
    `token radar: rank 1 is ${top.name} at $${top.implied_value_usd.toLocaleString('en-US')} implied\n` +
    `token radar: wrote ${join(out, 'board.json')}, ${join(out, 'data.js')}, ${join(out, 'dashboard')} (${dashFiles.length} files), ${join(out, 'screenshots')} (${shots.length} images) and ${join(out, 'dossier.json')} (${dossierBytes} bytes)\n` +
    `token radar: read back board.json and dossier.json: the files on disk pass the gate\n`,
);
