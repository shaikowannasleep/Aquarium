// Visual, layout and behaviour check for the portfolio (needs `npm run serve` on :8090).
// Usage: node tests/portfolio-visual.cjs   → shots in scratch/shots/, exits 1 on failure.
const path = require('path');
const fs = require('fs');
const { chromium } = require(process.env.PLAYWRIGHT_DIR || 'playwright');

const URL = process.env.PORTFOLIO_URL || 'http://localhost:8090/';
const OUT = path.join(__dirname, '..', 'scratch', 'shots');
const SIZES = [[360, 740], [390, 844], [768, 1024], [844, 390], [667, 375], [1280, 800], [1920, 1080]];
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

async function check(browser, [w, h], reducedMotion) {
  const touch = w < 800, name = `${w}x${h}${reducedMotion === 'reduce' ? '-reduced' : ''}`;
  const page = await browser.newPage({ viewport: { width: w, height: h }, isMobile: touch, hasTouch: touch, reducedMotion });
  const bad = [];
  page.on('pageerror', (e) => bad.push(e.message));
  page.on('console', (m) => (m.type() === 'error' || m.text().startsWith('3D is off')) && bad.push(m.text()));
  page.on('request', (r) => { if (!r.url().startsWith(URL) && !/^(data|blob):/.test(r.url())) bad.push(`remote request ${r.url()}`); });
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.classList.contains('gl') && document.fonts.status === 'loaded');
  await page.waitForTimeout(1500);
  const scenes = await page.locator('main section').count();
  for (let i = 0; i < scenes; i++) {
    const fit = await page.evaluate((n) => {
      document.documentElement.style.scrollBehavior = 'auto';
      const el = document.querySelectorAll('main section')[n], stage = el.querySelector('.stage');
      scrollTo(0, el.getBoundingClientRect().top + scrollY + Math.max(0, el.offsetHeight - innerHeight) * 0.5);
      // a pinned scene cannot be scrolled, so everything in it has to fit on the screen
      const pinned = el.classList.contains('pin') && document.documentElement.classList.contains('motion');
      const top = stage.getBoundingClientRect().top, boxes = [...stage.children].map((c) => c.getBoundingClientRect()).filter((r) => r.width > 2);
      const tall = pinned && boxes.some((r) => r.top < top - 1 || r.bottom > top + stage.clientHeight + 1);
      const [title, notes] = ['h2[data-wide]', '.notes'].map((q) => el.querySelector(q)?.getBoundingClientRect());
      const clash = !!title && notes.top < title.bottom - 2;
      return { over: document.documentElement.scrollWidth > innerWidth, tall, clash, id: el.id || el.className };
    }, i);
    if (fit.over) bad.push(`${fit.id}: page scrolls sideways`);
    if (fit.tall) bad.push(`${fit.id}: content is taller than its stage`);
    if (fit.clash) bad.push(`${fit.id}: text overlaps the title`);
    await page.waitForTimeout(250);
    const shut = await page.evaluate((n) => document.querySelectorAll('main section')[n].classList.contains('shut'), i);
    if (shut) bad.push(`${fit.id}: the footage never opened`);
  }
  fs.mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  await page.close();
  console.log(`${bad.length ? 'FAIL' : 'PASS'} ${name} ${bad.join(' | ')}`);
  return bad.length === 0;
}

(async () => {
  const browser = await chromium.launch({ args: ARGS });
  const jobs = [...SIZES.map((s) => [s, 'no-preference']), [[1280, 800], 'reduce'], [[390, 844], 'reduce']];
  let ok = true;
  while (jobs.length) ok = (await Promise.all(jobs.splice(0, 3).map(([s, r]) => check(browser, s, r)))).every(Boolean) && ok;
  await browser.close();
  process.exit(ok ? 0 : 1);
})();
