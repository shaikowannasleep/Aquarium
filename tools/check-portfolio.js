// Dependency-free smoke check for the static portfolio and its published routes.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const read = (p) => fs.readFileSync(path.join('docs', p), 'utf8');
const assertFile = (p) => assert.ok(fs.existsSync(path.join('docs', p)), `Missing docs/${p}`);
const html = read('index.html');

for (const id of ['top', 'main', 'work', 'about', 'path', 'skills', 'contact']) assert.ok(html.includes(`id="${id}"`), `Missing #${id}`);
assert.equal((html.match(/<section class="project /g) || []).length, 5, 'Expected five project scenes');
for (const route of ['aquarium', 'idle-rpg', 'abyssal-dive', 'playable']) assert.ok(html.includes(`href="apps/${route}/"`), `Missing route ${route}`);
for (const url of ['https://shaikowannasleep.github.io/sticker-room/', 'https://tgsh-wiki.vercel.app/']) assert.ok(html.includes(url), `Missing live link ${url}`);
assert.ok(html.includes('href="mailto:vandinhdung.work@gmail.com"'), 'Email must be a real link');

// Every local src, href, poster and CSS url() must resolve
for (const [, url] of html.matchAll(/(?:src|href|poster)="([^"]+)"/g)) {
  if (/^(?:https?:|mailto:|#)/.test(url)) continue;
  const clean = url.split(/[?#]/)[0];
  assertFile(clean.endsWith('/') ? `${clean}index.html` : clean);
}
const css = read('assets/site/style.css');
for (const [, url] of css.matchAll(/url\(([^)]+)\)/g)) assertFile(`assets/site/${url}`);

// The page makes no third-party request
const js = ['fish3d.js', 'icons.js', 'school.js', 'stage.js', 'sound.js', 'feed.js', 'main.js'].map((f) => read(`assets/site/${f}`)).join('\n');
assert.ok(!/(?:src|poster)="https?:/.test(html), 'Remote media in docs/index.html');
assert.ok(!/<link rel="(?:stylesheet|preload)" href="https?:/.test(html), 'Remote stylesheet or font in docs/index.html');
assert.ok(!/https?:/.test(css), 'Remote URL in style.css');
assert.ok(!/fetch\(|XMLHttpRequest|import\(/.test(js), 'Runtime request in the site scripts');

// Every scene names a field that main.js knows how to paint
for (const [, field] of html.matchAll(/data-field="([^"]+)"/g)) {
  assert.match(js, new RegExp(`\\b${field}: \\['#`), `No palette for field "${field}"`);
  assert.ok(css.includes(`[data-field=${field}]`), `No CSS fallback for field "${field}"`);
}

// Every project opens with a picture that icons.js can draw
for (const [, icon] of html.matchAll(/data-icon="([^"]+)"/g)) assert.match(js, new RegExp(`\\b${icon}\\(g\\) \\{`), `No picture for icon "${icon}"`);

// SEO, accessibility, motion
for (const tag of ['<link rel="canonical"', 'property="og:image"', 'name="twitter:card"', 'application/ld+json']) assert.ok(html.includes(tag), `Missing ${tag}`);
assertFile(html.match(/og:image" content="https:\/\/shaikowannasleep\.github\.io\/Aquarium\/([^"]+)"/)[1]);
const desc = html.match(/<meta name="description" content="([^"]+)">/);
assert.ok(desc && desc[1].length <= 155, 'Meta description missing or longer than 155 characters');
for (const rule of ['prefers-reduced-motion', ':focus-visible', 'overflow-x:clip']) assert.ok(css.includes(rule), `Missing ${rule} in style.css`);
assert.ok(js.includes('prefers-reduced-motion'), 'main.js must respect prefers-reduced-motion');

// The budget the page talks about applies to the page as well
const bytes = (dir) => fs.readdirSync(dir, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? bytes(path.join(dir, e.name)) : fs.statSync(path.join(dir, e.name)).size), 0);
const total = bytes('docs/assets/site') + html.length;
assert.ok(total <= 5 * 1048576, `Site is ${(total / 1048576).toFixed(1)} MB; the budget is 5 MB`);

console.log(`Portfolio smoke checks passed: routes, local links, no remote requests, fields, SEO, accessibility, ${(total / 1048576).toFixed(2)} MB of 5 MB.`);
