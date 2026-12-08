'use strict';
/* =====================================================================
 * Directed Aquarium SVG bake.
 *
 * GitHub README SVG is a compact stage, not a full runtime simulation.
 * It uses a fixed 16-creature roster with separate habitat lanes so no
 * unrelated species form a mixed flock or overlap. Canvas boids remain a
 * separate concern in src/aquarium.js.
 * ===================================================================== */

const fs = require('fs');
const path = require('path');
const { fetchProfile, fallback } = require('./fetch-github');

const W = 880;
const H = 360;
const DURATION = '16s';

const SPRITE_META = {
  orange_seahorse: [66, 100], pink_seahorse: [62, 97],
  red_crab: [96, 79], blue_crab: [107, 82], shore_crab: [95, 79],
  cleaner_shrimp: [106, 91], peppermint_shrimp: [97, 92],
  green_turtle_v2: [111, 72], leatherback_turtle: [117, 85],
  blue_dolphin: [98, 73], dolphin: [92, 75], blue_shark: [105, 76]
};

const ROSTER = [
  // Six coral-anchored seahorses: bob only, never turn or join a flock.
  { key: 'orange_seahorse', role: 'seahorse', depth: 'mid', x: 92, y: 225, w: 23, side: 'right', motion: 'bob', phase: '0s' },
  { key: 'pink_seahorse', role: 'seahorse', depth: 'near', x: 166, y: 245, w: 23, side: 'left', motion: 'bob', phase: '-3s' },
  { key: 'orange_seahorse', role: 'seahorse', depth: 'mid', x: 344, y: 220, w: 22, side: 'right', motion: 'bob', phase: '-2s' },
  { key: 'pink_seahorse', role: 'seahorse', depth: 'mid', x: 430, y: 244, w: 22, side: 'left', motion: 'bob', phase: '-5s' },
  { key: 'orange_seahorse', role: 'seahorse', depth: 'mid', x: 652, y: 225, w: 22, side: 'right', motion: 'bob', phase: '-1s' },
  { key: 'pink_seahorse', role: 'seahorse', depth: 'near', x: 779, y: 241, w: 23, side: 'left', motion: 'bob', phase: '-4s' },
  // Bottom corridor: three crabs and two shrimp, grounded with contact shadows.
  { key: 'red_crab', role: 'crab', depth: 'near', x: 154, y: 295, w: 27, side: 'right', motion: 'patrol', dx: 16, phase: '-1s' },
  { key: 'blue_crab', role: 'crab', depth: 'near', x: 400, y: 300, w: 29, side: 'left', motion: 'patrol', dx: -15, phase: '-4s' },
  { key: 'shore_crab', role: 'crab', depth: 'near', x: 705, y: 293, w: 27, side: 'right', motion: 'patrol', dx: 15, phase: '-6s' },
  { key: 'cleaner_shrimp', role: 'shrimp', depth: 'near', x: 283, y: 271, w: 27, side: 'right', motion: 'reef', dx: 10, phase: '-2s' },
  { key: 'peppermint_shrimp', role: 'shrimp', depth: 'near', x: 614, y: 270, w: 28, side: 'left', motion: 'reef', dx: -10, phase: '-5s' },
];

// start = how far into its own cycle each school already is when the SVG is
// first painted. 25-45 fish per school flowing cleanly across the temple center
// (x=160..720, y=80..235 on 880x360 == x=220..980, y=110..330 on 1200x500).
const SCHOOLS = [
  { key: 'blue_tang', label: 'azure school', y: 96, size: 11, count: 28, seconds: 140, start: 0.18, len: 170, thick: 48, seed: 11, depth: 'far' },
  { key: 'yellow_tang_v2', label: 'sunbeam school', y: 66, size: 12, count: 26, seconds: 100, start: 0.34, len: 160, thick: 46, seed: 23, depth: 'mid' },
  { key: 'clownfish_v2', label: 'coral school', y: 132, size: 12, count: 25, seconds: 82, start: 0.14, len: 150, thick: 54, seed: 37, depth: 'near' }
];

const SPECIAL_SPRITES = [
  { id: 'mantaSprite', key: 'manta_ray', w: 64 },
  { id: 'sharkSprite', key: 'blue_shark', w: 46 },
  { id: 'turtleSprite', key: 'green_turtle_v2', w: 68 }
];

function esc(value) {
  return String(value).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
}

function spritePath(key) {
  const soft = path.join(__dirname, '../docs/assets/sprites-soft', key + '.png');
  if (fs.existsSync(soft)) return soft;
  const raw = path.join(__dirname, '../docs/assets/sprites', key + '.png');
  if (fs.existsSync(raw)) return raw;
  throw new Error('Missing aquarium sprite: ' + raw);
}

function spriteUri(key) {
  return 'data:image/png;base64,' + fs.readFileSync(spritePath(key)).toString('base64');
}

function palaceLayerUri(layerName) {
  const filename = 'palace-' + layerName + '-4k.webp';
  const candidates = [
    path.join(__dirname, '../docs/assets', filename),
    path.join(__dirname, '../apps/aquarium/docs/assets', filename)
  ];
  const source = candidates.find(p => fs.existsSync(p));
  if (!source) throw new Error('Missing 4K 3D palace layer: ' + filename);
  return 'data:image/webp;base64,' + fs.readFileSync(source).toString('base64');
}

function spriteHeight(entry) {
  const meta = SPRITE_META[entry.key];
  return Math.round(entry.w * meta[1] / meta[0]);
}

function motionDuration(entry) {
  if (entry.role === 'shark') return '16s';
  if (entry.role === 'turtle') return '13s';
  if (entry.motion === 'patrol') return '8s';
  if (entry.motion === 'reef') return '7s';
  return '12s';
}

function creatureMotion(entry) {
  const phase = entry.phase || '0s';
  if (entry.motion === 'bob') {
    return '<animateTransform attributeName="transform" type="translate" values="0 0;0 -7;0 0" dur="6.8s" begin="' + phase + '" repeatCount="indefinite" additive="sum" calcMode="spline" keyTimes="0;.5;1" keySplines=".42 0 .58 1;.42 0 .58 1"/>';
  }
  if (entry.motion === 'patrol') {
    return '<animateTransform attributeName="transform" type="translate" values="0 0;' + entry.dx + ' 0;' + entry.dx + ' 0;0 0;0 0" dur="' + motionDuration(entry) + '" begin="' + phase + '" repeatCount="indefinite" additive="sum" calcMode="spline" keyTimes="0;.45;.54;.96;1" keySplines=".42 0 .58 1;0 0 1 1;.42 0 .58 1;0 0 1 1"/>';
  }
  if (entry.motion === 'reef') {
    return '<animateTransform attributeName="transform" type="translate" values="0 0;' + entry.dx + ' -3;0 0" dur="' + motionDuration(entry) + '" begin="' + phase + '" repeatCount="indefinite" additive="sum" calcMode="spline" keyTimes="0;.5;1" keySplines=".42 0 .58 1;.42 0 .58 1"/>';
  }
  return '<animateTransform attributeName="transform" type="translate" values="0 0;' + entry.dx + ' ' + entry.dy + ';0 0" dur="' + motionDuration(entry) + '" begin="' + phase + '" repeatCount="indefinite" additive="sum" calcMode="spline" keyTimes="0;.5;1" keySplines=".42 0 .58 1;.42 0 .58 1"/>';
}

function facingScale(direction) {
  // All approved side-view PNG sprites face RIGHT natively. Mirror only the
  // left-moving leg; never animate scale through zero.
  return direction === 'left' ? -1 : 1;
}

function cruiseLeg(entry, image, direction, index) {
  const margin = Math.ceil(entry.w * 1.6);
  const leftOutside = -entry.x - margin;
  const rightOutside = W - entry.x + margin;
  const start = direction === 'right' ? leftOutside : rightOutside;
  const end = direction === 'right' ? rightOutside : leftOutside;
  const duration = motionDuration(entry);
  const phase = entry.phase || '0s';
  const firstLeg = index === 0;
  const keyTimes = firstLeg ? '0;.04;.46;1' : '0;.54;.96;1';
  const values = firstLeg
    ? start + ' 0;' + start + ' 0;' + end + ' 0;' + end + ' 0'
    : start + ' 0;' + start + ' 0;' + end + ' 0;' + end + ' 0';
  const splines = firstLeg
    ? '0 0 1 1;.42 0 .58 1;0 0 1 1'
    : '0 0 1 1;.42 0 .58 1;0 0 1 1';
  return '<g><animateTransform attributeName="transform" type="translate" values="' + values +
    '" dur="' + duration + '" begin="' + phase + '" repeatCount="indefinite" additive="sum" calcMode="spline" keyTimes="' + keyTimes + '" keySplines="' + splines + '"/>' +
    '<g transform="scale(' + facingScale(direction) + ' 1)">' + image + '</g></g>';
}

function contactShadow(entry, h) {
  // Spec: width 0.85-1.15x creature width, height 6-10px, fill #061926,
  // opacity 0.32-0.45, feGaussianBlur stdDeviation 3.4.
  if (entry.role === 'crab') {
    const rx = (entry.w * 0.54).toFixed(1);
    const cy = (h * 0.42).toFixed(1);
    return '<ellipse cx="0" cy="' + cy + '" rx="' + rx + '" ry="4.4" fill="#061926" opacity="0.44" filter="url(#contactBlur)"/>';
  }
  if (entry.role === 'shrimp') {
    const rx = (entry.w * 0.50).toFixed(1);
    const cy = (h * 0.41).toFixed(1);
    return '<ellipse cx="0" cy="' + cy + '" rx="' + rx + '" ry="3.8" fill="#061926" opacity="0.40" filter="url(#contactBlur)"/>';
  }
  if (entry.role === 'seahorse') {
    const rx = (entry.w * 0.44).toFixed(1);
    const cy = (h * 0.62).toFixed(1);
    return '<ellipse cx="0" cy="' + cy + '" rx="' + rx + '" ry="3.2" fill="#061926" opacity="0.32" filter="url(#contactBlur)"/>';
  }
  return '';
}

function renderCreature(entry, data, index) {
  const h = spriteHeight(entry);
  const repo = data.fish[index % Math.max(1, data.fish.length)] || { name: entry.role, lang: 'Aquarium' };
  const image = '<use href="#creatureSprite_' + entry.key + '"/>';
  const pulse = entry.role === 'seahorse'
    ? '<animateTransform attributeName="transform" type="scale" values="1 1;.95 1.03;1 1" dur="2.6s" begin="' + (entry.phase || '0s') + '" repeatCount="indefinite" additive="sum" calcMode="spline" keyTimes="0;.5;1" keySplines=".42 0 .58 1;.42 0 .58 1"/>'
    : '<animateTransform attributeName="transform" type="scale" values="1 1;1.04 .96;1 1" dur="1.8s" begin="' + (entry.phase || '0s') + '" repeatCount="indefinite" additive="sum" calcMode="spline" keyTimes="0;.5;1" keySplines=".42 0 .58 1;.42 0 .58 1"/>';
  const poses = entry.motion === 'cruise'
    ? cruiseLeg(entry, image, 'right', 0) + cruiseLeg(entry, image, 'left', 1)
    : '<g transform="scale(' + facingScale(entry.side) + ' 1)">' + pulse + image + '</g>';
  const depthOpacity = entry.depth === 'mid' ? '0.94' : '1';
  const depthFilter = entry.depth === 'mid' ? 'url(#waterTintMid)' : 'url(#creatureBlend)';
  return '<g transform="translate(' + entry.x + ' ' + entry.y + ')" opacity="' + depthOpacity + '">' +
    (entry.motion === 'cruise' ? '' : creatureMotion(entry)) +
    contactShadow(entry, h) +
    '<g filter="' + depthFilter + '">' + poses + '</g>' +
    '<title>' + esc(repo.name) + ' · ' + esc(entry.role) + ' · ' + esc(repo.lang) + '</title></g>';
}

function animatedSpriteUse(idPrefix, dur) {
  const vals = [0, 1, 2, 3, 4, 5].map(i => '#' + idPrefix + 'F' + i).join(';');
  return '<use href="#' + idPrefix + 'F0"><animate attributeName="href" values="' + vals +
    '" calcMode="discrete" dur="' + dur + '" repeatCount="indefinite"/></use>';
}

function schoolSpriteDefs() {
  return SCHOOLS.map((school, index) => {
    const source = spritePath(school.key);
    return '<image id="schoolSprite' + index + '" href="data:image/png;base64,' +
      fs.readFileSync(source).toString('base64') + '" x="-' + (school.size / 2) + '" y="-' +
      (school.size * 0.58).toFixed(1) + '" width="' + school.size + '" height="' +
      (school.size * 1.16).toFixed(1) + '" preserveAspectRatio="xMidYMid meet"/>';
  }).join('') + SPECIAL_SPRITES.map((sprite) => {
    const meta = SPRITE_META[sprite.key] || [sprite.w, sprite.w];
    const h = Math.round(sprite.w * meta[1] / meta[0]);
    const animFrames = [];
    for (let i = 0; i < 6; i++) {
      const animPath = path.join(__dirname, '../docs/assets/sprites-anim', sprite.key + '_f' + i + '.webp');
      if (fs.existsSync(animPath)) {
        // Account for 10px padding added around articulated frames
        const bw = (sprite.w * 1.18).toFixed(1);
        const bh = (h * 1.24).toFixed(1);
        animFrames.push('<image id="' + sprite.id + 'F' + i + '" href="data:image/webp;base64,' +
          fs.readFileSync(animPath).toString('base64') + '" x="-' + (bw / 2).toFixed(1) + '" y="-' +
          (bh / 2).toFixed(1) + '" width="' + bw + '" height="' + bh + '" preserveAspectRatio="xMidYMid meet"/>');
      }
    }
    if (animFrames.length === 6) return animFrames.join('');
    const source = spritePath(sprite.key);
    return '<image id="' + sprite.id + 'F0" href="data:image/png;base64,' +
      fs.readFileSync(source).toString('base64') + '" x="-' + (sprite.w / 2) + '" y="-' +
      (h / 2) + '" width="' + sprite.w + '" height="' + h + '" preserveAspectRatio="xMidYMid meet"/>';
  }).join('');
}

function schoolRandom(seed, index) {
  const value = Math.sin(seed * 12.9898 + index * 78.233) * 43758.5453;
  return value - Math.floor(value);
}

function renderSchool(school, schoolIndex) {
  // Compact lens-shaped school with dense core, enforced separation (~1 body),
  // shared heading field and per-fish out-of-phase bobbing.
  const L = school.len || 160;
  const Hh = school.thick || 50;
  const minD = school.size * 1.05;
  const pts = [];
  let k = 0;
  let tries = 0;

  while (pts.length < school.count && tries++ < 20000) {
    const u = schoolRandom(school.seed, k) * 2 - 1;
    const v = schoolRandom(school.seed + 17, k++) * 2 - 1;
    const r2 = u * u + v * v;
    if (r2 > 1) continue;
    const f = Math.pow(Math.sqrt(r2), 0.35);
    const x = u * f * L / 2;
    const y = v * f * Hh / 2;
    if (pts.some(p => (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y) < minD * minD)) continue;
    const heading = Math.sin(x / L * Math.PI * 0.9 + school.seed) * 4;
    const angle = heading + (schoolRandom(school.seed + 73, k) - 0.5) * 4;
    const scale = 0.92 + schoolRandom(school.seed + 41, k) * 0.16;
    const r1 = schoolRandom(school.seed + 53, k);
    const r2b = schoolRandom(school.seed + 97, k);
    pts.push({ x, y, scale, angle, r1, r2: r2b });
  }

  const formation = pts.map(p =>
    '<g transform="translate(' + p.x.toFixed(1) + ' ' + p.y.toFixed(1) +
    ') rotate(' + p.angle.toFixed(1) + ') scale(' + p.scale.toFixed(2) + ')">' +
    '<g><animateTransform attributeName="transform" type="translate" values="0 0;0 -1.4;0 .9;0 0" dur="' +
    (2.4 + p.r1 * 1.4).toFixed(2) + 's" begin="-' + (p.r2 * 3).toFixed(2) +
    's" repeatCount="indefinite" calcMode="spline" keyTimes="0;.33;.66;1" keySplines=".45 0 .55 1;.45 0 .55 1;.45 0 .55 1"/>' +
    '<use href="#schoolSprite' + schoolIndex + '"/></g></g>'
  );
  const shoal = formation.join('');
  const left = -260;
  const right = W + 260;
  const dur = school.seconds + 's';
  const begin = '-' + (school.seconds * school.start).toFixed(2) + 's';
  const restX = Math.round(left + (right - left) * (school.start / 0.5));
  const outbound = '<g opacity="1" transform="translate(' + restX + ' 0)">' +
    '<animate attributeName="opacity" values="1;0" keyTimes="0;.5" calcMode="discrete" dur="' +
    dur + '" begin="' + begin + '" repeatCount="indefinite"/>' +
    '<animateTransform attributeName="transform" type="translate" values="' + left + ' 0;' +
    right + ' 0;' + right + ' 0" keyTimes="0;.5;1" dur="' + dur + '" begin="' + begin +
    '" repeatCount="indefinite"/>' + '<g transform="scale(1 1)">' + shoal + '</g></g>';
  const inbound = '<g opacity="0" transform="translate(' + right + ' 0)">' +
    '<animate attributeName="opacity" values="0;1" keyTimes="0;.5" calcMode="discrete" dur="' +
    dur + '" begin="' + begin + '" repeatCount="indefinite"/>' +
    '<animateTransform attributeName="transform" type="translate" values="' + right + ' 0;' +
    right + ' 0;' + left + ' 0" keyTimes="0;.5;1" dur="' + dur + '" begin="' + begin +
    '" repeatCount="indefinite"/>' + '<g transform="scale(-1 1)">' + shoal + '</g></g>';
  const depthFilter = school.depth === 'far' ? 'url(#waterTintFar)' : (school.depth === 'mid' ? 'url(#waterTintMid)' : 'url(#waterTintNear)');
  return '<g transform="translate(0 ' + school.y + ')" filter="' + depthFilter + '"><title>' +
    school.label + ' · ' + school.count + ' small fish · shared sprite atlas</title>' + outbound + inbound + '</g>';
}

function renderFarSpecialCreatures() {
  return '<g id="atlanticFarCreatures" opacity="0.82" filter="url(#waterTintFar)">' +
    '<g transform="translate(0 92)"><animateTransform attributeName="transform" type="translate" additive="sum" values="960 0;-90 6" dur="48s" repeatCount="indefinite"/><g transform="scale(-1 1)">' + animatedSpriteUse('sharkSprite', '1.1s') + '</g><title>Distant shark gliding behind the palace</title></g>' +
    '</g>';
}

function renderMidSpecialCreatures() {
  return '<g id="atlanticLargeCreatures" opacity="0.98" filter="url(#waterTintMid)">' +
    '<g transform="translate(0 48)"><animateTransform attributeName="transform" type="translate" additive="sum" values="-90 0;980 -8" dur="40s" repeatCount="indefinite"/>' + animatedSpriteUse('mantaSprite', '1.35s') + '<title>Manta ray gliding over the Atlantis arch</title></g>' +
    '<g transform="translate(0 150)"><animateTransform attributeName="transform" type="translate" additive="sum" values="980 0;-100 10" dur="64s" repeatCount="indefinite"/><g transform="scale(-1 1)">' + animatedSpriteUse('turtleSprite', '1.5s') + '</g><title>Sea turtle drifting above the ruins</title></g>' +
    '</g>';
}

function bubbleField() {
  const bubbles = [];
  for (let i = 0; i < 26; i++) {
    const x = 20 + ((i * 137) % 840);
    const y = 300 + ((i * 53) % 42);
    const r = 1.5 + (i % 4) * 0.8;
    const rise = 210 + (i % 5) * 28;
    const duration = (7 + (i % 6) * 1.4).toFixed(1);
    const delay = -((i * 1.37) % 9).toFixed(2);
    bubbles.push('<g opacity=".32"><circle cx="0" cy="0" r="' + r.toFixed(1) + '" fill="none" stroke="#bff7f4" stroke-width="1.2"/><animate attributeName="opacity" values=".32;.65;.35;0" keyTimes="0;.12;.75;1" dur="' + duration + 's" begin="' + delay + 's" repeatCount="indefinite"/><animateTransform attributeName="transform" type="translate" values="' + x + ' ' + y + ';' + (x - 8) + ' ' + (y - rise * .45).toFixed(1) + ';' + (x + 7) + ' ' + (y - rise).toFixed(1) + '" dur="' + duration + 's" begin="' + delay + 's" repeatCount="indefinite"/></g>');
  }
  return '<g id="continuousBubbles">' + bubbles.join('') + '</g>';
}

function seaLifeFrame() {
  return '<g id="seaLifeFrame">' +
    '<g fill="#102f43" stroke="#355e6d" stroke-width="2" opacity=".9"><path d="M0 333 L34 291 L72 307 L105 278 L142 321 L176 294 L222 334Z"/><path d="M658 334 L704 294 L738 321 L775 278 L808 307 L846 291 L880 333Z"/></g>' +
    '<g fill="none" stroke-linecap="round"><path d="M13 336 Q-4 281 24 238 Q45 285 33 334" stroke="#173f50" stroke-width="17" opacity=".9"/><path d="M13 336 Q-4 281 24 238 Q45 285 33 334" stroke="#4fbd88" stroke-width="7"/><path d="M69 339 Q44 291 76 251 Q102 292 91 338" stroke="#1d5e59" stroke-width="15"/><path d="M69 339 Q44 291 76 251 Q102 292 91 338" stroke="#58c88e" stroke-width="5"/><path d="M867 336 Q884 281 856 238 Q835 285 847 334" stroke="#173f50" stroke-width="17" opacity=".9"/><path d="M867 336 Q884 281 856 238 Q835 285 847 334" stroke="#4fbd88" stroke-width="7"/><path d="M811 339 Q836 291 804 251 Q778 292 789 338" stroke="#1d5e59" stroke-width="15"/><path d="M811 339 Q836 291 804 251 Q778 292 789 338" stroke="#58c88e" stroke-width="5"/></g>' +
    '<g fill="none" stroke-linecap="round"><path d="M116 344 Q91 304 112 267 M121 344 Q126 295 150 254 M126 344 Q153 310 168 283" stroke="#193d4b" stroke-width="12" opacity=".9"/><path d="M116 344 Q91 304 112 267 M121 344 Q126 295 150 254 M126 344 Q153 310 168 283" stroke="#62d096" stroke-width="4"/><path d="M764 344 Q789 304 768 267 M759 344 Q754 295 730 254 M754 344 Q727 310 712 283" stroke="#193d4b" stroke-width="12" opacity=".9"/><path d="M764 344 Q789 304 768 267 M759 344 Q754 295 730 254 M754 344 Q727 310 712 283" stroke="#62d096" stroke-width="4"/></g>' +
    '<g stroke="#f0b0a1" stroke-width="1.5"><path d="M0 350 Q12 300 27 350 Q39 302 55 350 Q70 310 86 350Z" fill="url(#coralPurple)"/><path d="M82 350 Q98 297 113 350 Q127 304 142 350 Q155 315 173 350Z" fill="url(#coralRed)"/><path d="M707 350 Q725 315 738 350 Q753 304 767 350 Q782 297 798 350Z" fill="url(#coralRed)"/><path d="M794 350 Q810 310 825 350 Q841 302 853 350 Q868 300 880 350Z" fill="url(#coralPurple)"/></g>' +
    '<g fill="#e4ad4e" stroke="#ffe6a1" stroke-width="1"><circle cx="46" cy="325" r="7"/><circle cx="154" cy="330" r="5"/><circle cx="834" cy="325" r="7"/><circle cx="726" cy="330" r="5"/></g>' +
    '<path d="M0 354 Q100 337 205 353 T440 350 T675 353 T880 350 V360 H0Z" fill="#17364a" stroke="none"/>' +
    '<path d="M300 356 L348 333 L391 347 L440 327 L489 347 L532 333 L580 356" fill="none" stroke="#79a59f" stroke-width="4" opacity=".65"/>' +
    '</g>';
}

function angelPalace() {
  // Original six-wing angelic ruin: architectural language and composition are
  // intentionally distinct from the supplied reference image.
  return '<g id="cartoonPalace" stroke="#80b8b6" stroke-width="2.2" stroke-linejoin="round">' +
    '<path d="M0 320 H880 V360 H0Z" fill="#102c40" stroke="none"/>' +
    '<path d="M0 306 L150 292 L270 306 L440 285 L610 306 L730 292 L880 306" fill="none" stroke="#8bb8b1" stroke-width="3" opacity=".7"/>' +
    '<g filter="url(#stoneShadow)"><path d="M-42 320 V48 Q20 8 82 48 V320Z" fill="url(#columnStone)" stroke="#83aaa9" stroke-width="3"/><path d="M798 320 V48 Q860 8 922 48 V320Z" fill="url(#columnStone)" stroke="#83aaa9" stroke-width="3"/></g>' +
    '<g fill="none" stroke="#b7d6c6" stroke-width="2" opacity=".5"><path d="M-24 92 Q20 62 64 92 M-30 128 Q20 98 70 128 M-34 164 Q20 134 74 164 M-38 200 Q20 170 78 200"/><path d="M904 92 Q860 62 816 92 M910 128 Q860 98 810 128 M914 164 Q860 134 806 164 M918 200 Q860 170 802 200"/></g>' +
    '<g fill="#315d6f" stroke="#8ac6c0"><path d="M54 320 V102 L101 65 L148 102 V320Z"/><path d="M732 320 V102 L779 65 L826 102 V320Z"/></g>' +
    '<g fill="#547f86" stroke="#b4d9ca"><path d="M146 320 V128 L198 88 L250 128 V320Z"/><path d="M630 320 V128 L682 88 L734 128 V320Z"/></g>' +
    '<path d="M242 320 V86 L440 18 L638 86 V320Z" fill="#477783" stroke="#b1d4c6"/>' +
    '<path d="M270 320 V125 Q440 8 610 125 V320Z" fill="#0c2f47" stroke="#a9d6ca" stroke-width="4"/>' +
    '<path d="M310 320 V166 Q440 72 570 166 V320Z" fill="#061e37" stroke="#83c1bd" stroke-width="3"/>' +
    '<path d="M350 320 V216 Q440 145 530 216 V320Z" fill="#031629" stroke="#d1e6ce" stroke-width="3"/>' +
    '<path d="M370 230 Q440 169 510 230" fill="none" stroke="#f3cf70" stroke-width="5"/>' +
    // Six-wing guardian crest above the gate.
    '<g transform="translate(440 91) scale(.62)" opacity=".62" fill="#86b7af" stroke="#c4e2cf"><circle cy="-8" r="13" fill="#e7cf88"/>' +
    '<path d="M-13 4 Q-64 -42 -104 -15 Q-67 8 -18 22Z"/><path d="M13 4 Q64 -42 104 -15 Q67 8 18 22Z"/>' +
    '<path d="M-14 13 Q-72 11 -92 51 Q-42 54 -8 30Z"/><path d="M14 13 Q72 11 92 51 Q42 54 8 30Z"/>' +
    '<path d="M-10 20 Q-35 58 -24 85 Q-3 62 0 31Z"/><path d="M10 20 Q35 58 24 85 Q3 62 0 31Z"/></g>' +
    '<g fill="#a7d9cf" stroke="#315d6f"><path d="M92 166 L122 137 L152 166 V200 H92Z"/><path d="M728 166 L758 137 L788 166 V200 H728Z"/><path d="M176 146 L198 125 L220 146 V174 H176Z"/><path d="M660 146 L682 125 L704 146 V174 H660Z"/></g>' +
    '<g fill="#f1d27b" stroke="none"><circle cx="122" cy="183" r="5"/><circle cx="758" cy="183" r="5"/><circle cx="198" cy="158" r="4"/><circle cx="682" cy="158" r="4"/></g>' +
    '<path d="M200 320 L270 287 L330 305 L385 273 L440 300 L495 273 L550 305 L610 287 L680 320" fill="#597b80" stroke="#9cc4bb"/>' +
    '<path d="M440 320 L440 270 M440 320 L383 292 M440 320 L497 292 M383 292 L335 306 M497 292 L545 306" fill="none" stroke="#bad4c9" stroke-width="4" opacity=".75"/>' +
    '<g fill="none" stroke="#b8d8c8" stroke-width="2" opacity=".6"><path d="M16 122 Q36 103 56 122 M16 158 Q36 139 56 158 M824 122 Q844 103 864 122 M824 158 Q844 139 864 158"/><path d="M74 118 l14 16 l-14 16 l14 16 M806 118 l-14 16 l14 16 l-14 16"/></g>' +
    '<g fill="none" stroke="#496f79" stroke-width="5" opacity=".75"><path d="M8 230 Q35 197 62 230"/><path d="M818 230 Q845 197 872 230"/></g>' +
    '<g fill="#254d60" stroke="#9ccbc3"><path d="M20 320 V100 Q45 76 70 100 V320Z"/><path d="M810 320 V100 Q835 76 860 100 V320Z"/></g>' +
    '<g fill="none" stroke="#d0e3c9" stroke-width="3" opacity=".7"><path d="M28 145 q17 -22 34 0 l-10 14 l10 14 l-17 16 l-17 -16 l10 -14Z"/><path d="M818 145 q17 -22 34 0 l-10 14 l10 14 l-17 16 l-17 -16 l10 -14Z"/></g>' +
    '<g fill="none" stroke-linecap="round"><path d="M8 104 Q28 119 17 151 M23 103 Q44 121 31 160 M854 104 Q834 119 845 151 M839 103 Q818 121 831 160" stroke="#153e39" stroke-width="9"/><path d="M8 104 Q28 119 17 151 M23 103 Q44 121 31 160 M854 104 Q834 119 845 151 M839 103 Q818 121 831 160" stroke="#4b9d70" stroke-width="3"/><path d="M304 126 Q326 142 315 166 M576 126 Q554 142 565 166" stroke="#245949" stroke-width="8"/><path d="M304 126 Q326 142 315 166 M576 126 Q554 142 565 166" stroke="#6bb583" stroke-width="2.5"/></g>' +
    '<g stroke="#799e9b" stroke-width="5" opacity=".65"><path d="M30 230 Q45 206 60 230"/><path d="M820 230 Q835 206 850 230"/></g>' +
    '</g>';
}

function atlantisBackdrop() {
  return '<g id="atlantisBackdrop"><path d="M0 0 H880 V360 H0Z" fill="#061b32" opacity=".25"/>' +
    '<g fill="#c7f6ef" opacity=".11"><path d="M75 0 H116 L250 310 H166Z"/><path d="M366 0 H408 L474 300 H397Z"/><path d="M642 0 H684 L758 310 H681Z"/></g>' +
    '<path d="M0 328 Q140 306 280 324 T440 322 T600 324 T880 328 V360 H0Z" fill="#0b2b43" opacity=".92"/>' +
    '</g>';
}

function creatureSpriteDefs() {
  const seen = new Set();
  return ROSTER.filter((entry) => {
    if (seen.has(entry.key)) return false;
    seen.add(entry.key);
    return true;
  }).map((entry) => {
    const h = spriteHeight(entry);
    return '<image id="creatureSprite_' + entry.key + '" href="' + spriteUri(entry.key) +
      '" x="' + (-entry.w / 2) + '" y="' + (-h / 2) + '" width="' + entry.w +
      '" height="' + h + '" preserveAspectRatio="xMidYMid meet"/>';
  }).join('');
}

function buildSvg(data) {
  const body = [];
  body.push('<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(data.name) + ' directed aquarium">');
  body.push('<defs>' +
    '<linearGradient id="godRayDiag" x1="0.20" y1="0" x2="0.65" y2="1"><stop offset="0" stop-color="#d9f7ff" stop-opacity=".18"/><stop offset=".55" stop-color="#d9f7ff" stop-opacity=".07"/><stop offset="1" stop-color="#d9f7ff" stop-opacity="0"/></linearGradient>' +
    '<radialGradient id="depthVignette" cx="50%" cy="46%" r="68%"><stop offset=".58" stop-color="#011426" stop-opacity="0"/><stop offset="1" stop-color="#011020" stop-opacity=".36"/></radialGradient>' +
    '<filter id="contactBlur" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="3.4"/></filter>' +
    '<filter id="rayBlur" x="-20%" y="-10%" width="140%" height="120%"><feGaussianBlur stdDeviation="10"/></filter>' +
    '<filter id="waveBlur" x="-5%" y="-80%" width="110%" height="260%"><feGaussianBlur stdDeviation="2.0"/></filter>' +
    '<filter id="mossFilter" x="-15%" y="-15%" width="130%" height="130%"><feTurbulence type="fractalNoise" baseFrequency="0.025 0.06" numOctaves="3" seed="7" result="noise"/><feDisplacementMap in="SourceGraphic" in2="noise" scale="9" xChannelSelector="R" yChannelSelector="G"/></filter>' +
    '<filter id="spriteShadow" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="2" stdDeviation="1.4" flood-color="#061926" flood-opacity=".34"/></filter>' +
    // Crisp vivid harmony for near main creatures (no pale washout)
    '<filter id="creatureBlend" x="-20%" y="-20%" width="140%" height="140%"><feColorMatrix type="saturate" values="1.06" result="s"/><feColorMatrix in="s" type="matrix" values="0.96 0 0 0 0.008  0 0.96 0 0 0.019  0 0 0.96 0 0.022  0 0 0 1 0"/></filter>' +
    // Near water tint: 4% #347D92 blend, vivid saturation
    '<filter id="waterTintNear" x="-20%" y="-20%" width="140%" height="140%"><feColorMatrix type="saturate" values="1.05" result="s"/><feColorMatrix in="s" type="matrix" values="0.96 0 0 0 0.008  0 0.96 0 0 0.019  0 0 0.96 0 0.022  0 0 0 1 0"/></filter>' +
    // Far water tint: 28% #347D92 blend + subtle atmospheric blur
    '<filter id="waterTintFar" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="0.4" result="b"/><feColorMatrix in="b" type="saturate" values="0.85" result="s"/><feColorMatrix in="s" type="matrix" values="0.72 0 0 0 0.057  0 0.72 0 0 0.137  0 0 0.72 0 0.159  0 0 0 1 0"/></filter>' +
    // Mid water tint: 12% #347D92 blend, keeps colors rich
    '<filter id="waterTintMid" x="-20%" y="-20%" width="140%" height="140%"><feColorMatrix type="saturate" values="0.96" result="s"/><feColorMatrix in="s" type="matrix" values="0.88 0 0 0 0.024  0 0.88 0 0 0.059  0 0 0.88 0 0.068  0 0 0 1 0"/></filter>' +
    '<filter id="uiShadow"><feDropShadow dx="0" dy="2" stdDeviation="2" flood-opacity=".45"/></filter>' +
    '<image id="palaceBg4k" href="' + palaceLayerUri('bg') + '" x="0" y="0" width="' + W + '" height="' + H + '" preserveAspectRatio="xMidYMid slice"/>' +
    '<image id="palaceMid4k" href="' + palaceLayerUri('mid') + '" x="0" y="0" width="' + W + '" height="' + H + '" preserveAspectRatio="xMidYMid slice"/>' +
    '<image id="palaceFg4k" href="' + palaceLayerUri('fg') + '" x="0" y="0" width="' + W + '" height="' + H + '" preserveAspectRatio="xMidYMid slice"/>' +
    creatureSpriteDefs() + schoolSpriteDefs() + '</defs>');
  // Depth 0: 4K realistic water surface, sand ripples, pebbles, distant canyon ridges & sunken ruins
  body.push('<use href="#palaceBg4k"/>');
  // Depth Haze over distant mountains & far background water (#0e3b54, opacity 0.20)
  body.push('<rect id="farDepthHaze" width="880" height="285" fill="#0e3b54" opacity="0.20" pointer-events="none"/>');
  // Grounded contact shadows beneath the 3D sand pebbles + subtle organic sand ripples
  body.push('<g id="pebbleContactShadows" fill="#061926" opacity="0.38" filter="url(#contactBlur)" pointer-events="none">' +
    '<ellipse cx="304" cy="322" rx="13" ry="3.8"/>' +
    '<ellipse cx="306" cy="347" rx="18" ry="4.6"/>' +
    '<ellipse cx="394" cy="336" rx="10" ry="3.4"/>' +
    '<ellipse cx="599" cy="324" rx="20" ry="4.8"/>' +
    '<ellipse cx="540" cy="358" rx="15" ry="3.8"/>' +
    '</g>');
  body.push('<g id="sandRipples" fill="none" stroke="#6b8582" stroke-width="1.2" stroke-linecap="round" opacity="0.20">' +
    '<path d="M235 298 Q315 292 395 299 T560 296 T655 301"/>' +
    '<path d="M210 314 Q300 307 405 316 T580 312 T675 318"/>' +
    '<path d="M195 332 Q295 325 415 334 T600 329 T690 335"/>' +
    '<path d="M220 348 Q330 342 440 350 T640 346"/>' +
    '</g>');
  // Depth 1 (BEHIND 3D Palace): Far school + distant shark with #1c6ea4 water tint
  body.push(renderSchool(SCHOOLS[0], 0));
  body.push(renderFarSpecialCreatures());
  // Depth 2: 4K 3D Atlantis Palace + flanking rocky reef ledges & kelp
  body.push('<use href="#palaceMid4k"/>');
  // Subtle mid-water atmospheric veil separating temple from foreground creatures
  body.push('<rect id="midDepthHaze" width="880" height="275" fill="#0e3b54" opacity="0.12" pointer-events="none"/>');
  // Organic moss & patina patches along temple steps & columns (feTurbulence + feDisplacementMap)
  body.push('<g id="palaceMossPatina" filter="url(#mossFilter)" pointer-events="none">' +
    '<ellipse cx="298" cy="285" rx="46" ry="12" fill="#1f5c58" opacity="0.28"/>' +
    '<ellipse cx="566" cy="282" rx="38" ry="10" fill="#143d44" opacity="0.26"/>' +
    '<ellipse cx="186" cy="242" rx="18" ry="26" fill="#1f5c58" opacity="0.22"/>' +
    '<ellipse cx="696" cy="228" rx="16" ry="22" fill="#143d44" opacity="0.24"/>' +
    '<path d="M332 252 Q362 246 390 256 L385 268 Q355 264 328 265Z" fill="#1f5c58" opacity="0.24"/>' +
    '<path d="M510 170 Q522 195 516 226 L528 228 Q536 196 525 168Z" fill="#143d44" opacity="0.20"/>' +
    '</g>');
  // Soft blurred water surface waves in y=12..34 (stdDeviation 2.0, opacity 0.28-0.40)
  body.push('<g id="surfaceWaves" fill="none" filter="url(#waveBlur)">' +
    '<path d="M0 15 Q55 7 110 15 T220 15 T330 15 T440 15 T550 15 T660 15 T770 15 T880 15" stroke="#d8f6ff" stroke-width="2.2" opacity="0.40"><animate attributeName="d" dur="9s" repeatCount="indefinite" values="M0 15 Q55 7 110 15 T220 15 T330 15 T440 15 T550 15 T660 15 T770 15 T880 15;M0 15 Q55 23 110 15 T220 15 T330 15 T440 15 T550 15 T660 15 T770 15 T880 15;M0 15 Q55 7 110 15 T220 15 T330 15 T440 15 T550 15 T660 15 T770 15 T880 15"/></path>' +
    '<path d="M0 29 Q110 20 220 29 T440 29 T660 29 T880 29" stroke="#bff5ef" stroke-width="1.6" opacity="0.28"><animate attributeName="d" dur="12s" repeatCount="indefinite" values="M0 29 Q110 20 220 29 T440 29 T660 29 T880 29;M0 29 Q110 38 220 29 T440 29 T660 29 T880 29;M0 29 Q110 20 220 29 T440 29 T660 29 T880 29"/></path>' +
    '</g>');
  // Depth 3 (IN FRONT of Palace, BEHIND Foreground Reef & Kelp): Mid/near schools, manta, turtle, bubbles & grounded reef creatures
  body.push(renderMidSpecialCreatures());
  body.push(renderSchool(SCHOOLS[1], 1));
  body.push(bubbleField());
  body.push(renderSchool(SCHOOLS[2], 2));
  ROSTER.forEach((entry, index) => body.push(renderCreature(entry, data, index)));
  // Depth 4 (Foreground Occluder): Close-up 3D rocky reef, branching corals & tall kelp framing left/right
  body.push('<use href="#palaceFg4k" pointer-events="none"/>');
  // 3 Soft Slanted God Rays from y=12 down to y=285 (#d9f7ff 0.18->0, screen blend, blur 10)
  body.push('<g id="diagonalGodRays" fill="url(#godRayDiag)" filter="url(#rayBlur)" style="mix-blend-mode:screen" pointer-events="none">' +
    '<polygon points="110,12 190,12 315,285 195,285"><animate attributeName="opacity" values=".58;.96;.58" dur="11s" repeatCount="indefinite" calcMode="spline" keyTimes="0;.5;1" keySplines=".42 0 .58 1;.42 0 .58 1"/></polygon>' +
    '<polygon points="340,12 435,12 575,295 445,295"><animate attributeName="opacity" values=".68;1;.68" dur="13s" begin="-3s" repeatCount="indefinite" calcMode="spline" keyTimes="0;.5;1" keySplines=".42 0 .58 1;.42 0 .58 1"/></polygon>' +
    '<polygon points="575,14 655,14 780,275 670,275"><animate attributeName="opacity" values=".50;.86;.50" dur="10s" begin="-6s" repeatCount="indefinite" calcMode="spline" keyTimes="0;.5;1" keySplines=".42 0 .58 1;.42 0 .58 1"/></polygon>' +
    '</g>');
  // Subtle underwater depth vignette
  body.push('<rect width="880" height="360" fill="url(#depthVignette)" pointer-events="none"/>');
  body.push('<g transform="translate(16 16)" filter="url(#uiShadow)"><rect width="172" height="42" rx="10" fill="#06233b" fill-opacity=".86" stroke="#6ed8f4" stroke-opacity=".5"/><text x="13" y="16" fill="#d9f7ff" font-family="ui-sans-serif,Arial" font-size="10" font-weight="700">AQUARIUM HAPPINESS</text><rect x="13" y="23" width="145" height="10" rx="5" fill="#123b56"/><rect x="13" y="23" width="113" height="10" rx="5" fill="#46dc87"><animate attributeName="width" values="113;113;121;121;113" keyTimes="0;.625;.65;.72;1" dur="8s" repeatCount="indefinite" calcMode="spline" keySplines=".42 0 .58 1;.42 0 .58 1;.42 0 .58 1;.42 0 .58 1"/></rect><text x="162" y="32" text-anchor="end" fill="#fff" font-family="ui-monospace,monospace" font-size="9">78%</text></g>');
  body.push('<g transform="translate(283 211)" opacity="0"><circle r="4" fill="#ffd45e"/><path d="M-7 0 L-13 -4 M-7 0 L-13 4" stroke="#ffd45e" stroke-width="1.7" stroke-linecap="round"/><animate attributeName="opacity" values="0;0;1;1;0;0" keyTimes="0;.375;.39;.625;.63;1" dur="8s" repeatCount="indefinite"/><animateTransform attributeName="transform" type="translate" values="283 211;283 211;283 263;283 263;283 211" keyTimes="0;.375;.5;.625;.63;1" dur="8s" repeatCount="indefinite" calcMode="spline" keySplines=".42 0 .58 1;.42 0 .58 1;.42 0 .58 1;.42 0 .58 1"/></g><g transform="translate(283 246)" opacity="0"><text text-anchor="middle" font-family="ui-sans-serif,Arial" font-size="14" fill="#ff4d62">❤<animate attributeName="font-size" values="14;14;26;22;22" keyTimes="0;.625;.64;.70;1" dur="8s" repeatCount="indefinite" calcMode="spline" keySplines=".42 0 .58 1;.42 0 .58 1;.42 0 .58 1;.42 0 .58 1"/></text><animate attributeName="opacity" values="0;0;1;1;0;0" keyTimes="0;.625;.64;.70;.72;1" dur="8s" repeatCount="indefinite"/><animateTransform attributeName="transform" type="translate" values="283 246;283 246;283 218;283 218;283 246" keyTimes="0;.625;.64;.70;.72;1" dur="8s" repeatCount="indefinite" calcMode="spline" keySplines=".42 0 .58 1;.42 0 .58 1;.42 0 .58 1;.42 0 .58 1"/></g>');
  body.push('</svg>');
  return body.join('');
}

async function getData(user) {
  try { return await fetchProfile(user); }
  catch (error) {
    console.error('warn: ' + error.message);
    return fallback(user);
  }
}

async function main() {
  const user = process.argv[2] || process.env.GH_USER || 'shaikowannasleep';
  const data = await getData(user);
  const svg = buildSvg(data);
  const appRoot = path.resolve(__dirname, '..');
  const projectRoot = path.resolve(appRoot, '../..');
  const targets = [
    path.join(appRoot, 'docs/aquarium.svg'),
    path.join(projectRoot, 'docs/aquarium.svg'),
    path.join(projectRoot, 'docs/apps/aquarium/aquarium.svg')
  ];
  for (const target of targets) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, svg);
    console.log(target + '  ' + (Buffer.byteLength(svg) / 1024).toFixed(1) + ' KB');
  }
  console.log('built directed SVG: ' + ROSTER.length + ' creatures');
}

if (require.main === module) main();
module.exports = { buildSvg, ROSTER, SCHOOLS };
