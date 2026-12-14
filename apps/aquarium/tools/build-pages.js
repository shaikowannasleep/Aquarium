'use strict';
/* Generates docs/index.html: the interactive aquarium for GitHub Pages.
 * Inlines engine.js and the fish data so the page is a single file with
 * no external requests, exactly like the playable-ad build. */

const fs = require('fs');
const path = require('path');
const { fetchProfile, fallback } = require('./fetch-github');

async function main() {
  const user = process.argv[2] || process.env.GH_USER || 'shaikowannasleep';
  let data;
  try { data = await fetchProfile(user); }
  catch (e) { console.error('warn: ' + e.message); data = fallback(user); }

  // 3D Three.js build (apps/aquarium/3d/index.html) is a prebuilt single file; only the profile slot is refreshed.
  const slot = /(<script type="application\/json" id="profile">).*?(<\/script>)/;
  const template = fs.readFileSync(path.join(__dirname, '../3d/index.html'), 'utf8');
  if (!slot.test(template)) throw new Error('Missing aquarium profile slot');
  const json = JSON.stringify(data).replaceAll('<', '\\u003c');
  const html = template.replace(slot, (_, open, close) => open + json + close);

  const rootDir = path.resolve(__dirname, '..');
  const isSubApp = path.basename(rootDir) === 'aquarium';
  const projectRoot = isSubApp ? path.resolve(rootDir, '../..') : rootDir;
  const targets = [
    path.join(projectRoot, 'docs/apps/aquarium/index.html'),
    path.join(projectRoot, 'apps/aquarium/docs/index.html')
  ];
  targets.forEach(t => {
    fs.mkdirSync(path.dirname(t), { recursive: true });
    fs.writeFileSync(t, html);
    console.log(t + '  ' + (Buffer.byteLength(html) / 1024).toFixed(1) + ' KB  (' + data.fish.length + ' fish)');

    // Ensure assets/sprites/ has catalog synced
    const targetCatalog = path.join(path.dirname(t), 'assets/sprites/sprite-catalog.json');
    const srcCatalog = path.join(projectRoot, 'docs/assets/sprites/sprite-catalog.json');
    if (fs.existsSync(srcCatalog)) {
      fs.mkdirSync(path.dirname(targetCatalog), { recursive: true });
      fs.copyFileSync(srcCatalog, targetCatalog);
    }
  });
}

if (require.main === module) main();
