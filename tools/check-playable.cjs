// Dependency-free checks for the playable hub: catalog, assets, offline rule, published copy.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const ROOT = path.join(__dirname, '..');
const SOURCE = path.join(ROOT, 'apps/playable');
const TARGET = path.join(ROOT, 'docs/apps/playable');
const read = (file) => fs.readFileSync(path.join(SOURCE, file), 'utf8');

require(path.join(SOURCE, 'config.js'));
require(path.join(SOURCE, 'app/devices.js'));
require(path.join(SOURCE, 'app/bridge.js'));
require(path.join(SOURCE, 'app/world.js'));
const { WORLDS, APP_CONFIG, DEVICES, CUTOUTS, AdBridge } = globalThis;

// Catalog entries match the files on disk
for (const game of APP_CONFIG.games) {
  assert.ok(fs.existsSync(path.join(SOURCE, `assets/posters/${game.folder}.webp`)), `${game.folder}: missing poster`);
  for (const [version, bytes] of Object.entries(game.versions)) {
    const file = path.join(SOURCE, APP_CONFIG.buildsPath, game.folder, `${version}.html`);
    assert.ok(fs.existsSync(file), `Missing build ${file}`);
    assert.equal(fs.statSync(file).size, bytes, `${game.folder}/${version}: update bytes in config.js`);
  }
}

// Each game's world exists and so does all of its art
for (const game of APP_CONFIG.games.filter((item) => item.world)) {
  const world = WORLDS[game.world];
  assert.ok(world, `${game.folder}: unknown world ${game.world}`);
  const art = [world.still, world.hero && world.hero.art, ...world.props.map(([name]) => name)].filter(Boolean);
  for (const name of art) assert.ok(fs.existsSync(path.join(SOURCE, `assets/worlds/${name}.webp`)), `${game.world}: missing ${name}.webp`);
}

// Text stays readable on every game colour (WCAG AA)
const luminance = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
for (const game of APP_CONFIG.games) {
  const [a, b] = [luminance(game.field), luminance(game.on)].sort((x, y) => y - x);
  assert.ok((a + 0.05) / (b + 0.05) >= 4.5, `${game.folder}: text contrast on field is below 4.5`);
}

// Devices
assert.equal(new Set(DEVICES.map((device) => device.key)).size, DEVICES.length, 'Duplicate device key');
for (const device of DEVICES) {
  assert.ok(CUTOUTS[device.cut], `${device.key}: unknown cutout`);
  assert.ok(device.h > device.w, `${device.key}: size must be portrait`);
}

// Bridge lands at the top of <head> and replaces mraid.js, for every published build
const config = { base: 'http://x/', origin: 'http://x', dpr: 1, os: 'ios', muted: false, block: true };
for (const game of APP_CONFIG.games) {
  for (const version of Object.keys(game.versions)) {
    const html = fs.readFileSync(path.join(SOURCE, APP_CONFIG.buildsPath, game.folder, `${version}.html`), 'utf8');
    const wrapped = AdBridge.wrap(html, config);
    assert.ok(wrapped.indexOf('function adBridge') < wrapped.indexOf('<script', wrapped.indexOf('function adBridge')), 'Bridge must run first');
    assert.equal(wrapped.split('function adBridge').length, 2, 'Bridge must be injected once');
    assert.ok(!/<script[^>]+src=["']?mraid\.js/i.test(wrapped), `${game.folder}: mraid.js still requested`);
  }
}
assert.match(AdBridge.wrap('<!doctype html><p>x', config), /^<!doctype html><base/i, 'Doctype must stay first');

// No external requests from the page itself, and every local file it names exists
const html = read('index.html');
for (const [, url] of html.matchAll(/<(?:script|link|img)[^>]+(?:src|href)="([^"]+)"/g)) {
  if (/rel="canonical"/.test(html.slice(html.lastIndexOf('<', html.indexOf(url)), html.indexOf(url)))) continue;
  assert.ok(!/^https?:/.test(url), `External asset ${url}`);
  assert.ok(fs.existsSync(path.join(SOURCE, url)), `Missing ${url}`);
}
for (const [, url] of read('style.css').matchAll(/url\(([^)]+)\)/g)) {
  assert.ok(fs.existsSync(path.join(SOURCE, url)), `Missing ${url}`);
}

// Every id the controller looks up is in the page
for (const [, id] of read('app/main.js').matchAll(/\$\('([A-Za-z]+)'\)/g)) {
  assert.ok(html.includes(`id="${id}"`), `Missing #${id} in index.html`);
}

// docs copy is current
const list = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => path.relative(dir, path.join(entry.parentPath || entry.path, entry.name))).sort();
assert.deepEqual(list(TARGET), list(SOURCE), 'docs/apps/playable is stale, run npm run sync:playable');
for (const file of list(SOURCE)) {
  assert.ok(fs.readFileSync(path.join(SOURCE, file)).equals(fs.readFileSync(path.join(TARGET, file))), `docs copy of ${file} is stale, run npm run sync:playable`);
}
console.log(`Playable hub checks passed: ${APP_CONFIG.games.length} games, ${DEVICES.length} devices, bridge, contrast, local assets, docs copy.`);
