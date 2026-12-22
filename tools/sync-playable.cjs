// Publishes the playable hub: apps/playable (source) -> docs/apps/playable (GitHub Pages).
//   npm run sync:playable
//   node tools/sync-playable.cjs <hubDir>   first imports new builds from another hub folder
// Importing only copies <hubDir>/playable/category; the page itself is never overwritten.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SOURCE = path.join(ROOT, 'apps/playable');
const TARGET = path.join(ROOT, 'docs/apps/playable');

if (process.argv[2]) {
  const builds = path.join(path.resolve(process.argv[2]), 'playable/category');
  if (!fs.existsSync(builds)) {
    console.error(`No builds found at ${builds}`);
    process.exit(1);
  }
  fs.cpSync(builds, path.join(SOURCE, 'playable/category'), { recursive: true });
  console.log(`Imported builds from ${builds}. Add new ones to apps/playable/config.js.`);
}

fs.rmSync(TARGET, { recursive: true, force: true });
fs.cpSync(SOURCE, TARGET, { recursive: true });
console.log('Published apps/playable -> docs/apps/playable');
