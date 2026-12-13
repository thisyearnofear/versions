// Idempotent fix for hosts that execute repo scripts with tsx/node (VPS,
// fresh clones). @arcadiasystems/morse-sdk ships an exports map with only an
// "import" condition — no "require"/"default" — so CJS-resolution entrypoints
// fail with ERR_PACKAGE_PATH_NOT_EXPORTED. Next.js builds are unaffected
// (bundler resolves "import"), which is why this only bites script runs.
// Upstream has not fixed it through 0.12.0; re-check on upgrades and delete
// this script if a release adds a default condition.
//
// Run after `npm install`/`npm ci` on any host that runs scripts/ directly:
//   node scripts/patch-host-deps.mjs

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkgPath = join(root, 'node_modules/@arcadiasystems/morse-sdk/package.json');
if (!existsSync(pkgPath)) {
  console.log('morse-sdk not installed — nothing to patch.');
  process.exit(0);
}
const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
const entry = pkg.exports?.['.'];
if (entry && typeof entry === 'object' && !('default' in entry)) {
  entry.default = entry.import ?? './dist/index.js';
  pkg.main = pkg.main ?? './dist/index.js';
  writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
  console.log('patched @arcadiasystems/morse-sdk exports (added default condition)');
} else {
  console.log('already patched or upstream fixed — no change.');
}
