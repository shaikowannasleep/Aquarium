/**
 * Pictures the school makes before each project opens. Drawn on a 160 × 100 board;
 * every fish takes the colour of the spot it lands on.
 */
(function (global) {
  'use strict';
  const TAU = Math.PI * 2;
  const shape = (g, fill, path) => { g.fillStyle = fill; g.beginPath(); path(); g.fill(); };

  global.Icons = {
    bowl(g) { // a fish bowl
      shape(g, '#d9fbff', () => g.arc(80, 52, 47, 0, TAU));
      g.clearRect(40, 0, 80, 11);
      shape(g, '#d9fbff', () => g.roundRect(48, 5, 64, 9, 4));
      shape(g, '#1fb6d9', () => { g.arc(80, 52, 40, -0.12 * Math.PI, 1.12 * Math.PI); g.closePath(); });
      shape(g, '#ffcf1a', () => { g.arc(80, 52, 40, 0.24 * Math.PI, 0.76 * Math.PI); g.closePath(); });
      shape(g, '#ff5a1f', () => { g.ellipse(84, 55, 19, 12, 0, 0, TAU); g.moveTo(68, 55); g.lineTo(52, 43); g.lineTo(52, 67); });
      shape(g, '#ffffff', () => g.rect(82, 43, 6, 24));
    },
    sword(g) { // shield and sword
      shape(g, '#f0c95a', () => { g.moveTo(40, 12); g.lineTo(120, 12); g.lineTo(120, 46); g.quadraticCurveTo(118, 82, 80, 99); g.quadraticCurveTo(42, 82, 40, 46); });
      shape(g, '#7d4dff', () => { g.moveTo(48, 20); g.lineTo(112, 20); g.lineTo(112, 46); g.quadraticCurveTo(110, 76, 80, 90); g.quadraticCurveTo(50, 76, 48, 46); });
      shape(g, '#ffffff', () => { g.moveTo(74, 16); g.lineTo(80, 3); g.lineTo(86, 16); g.lineTo(86, 64); g.lineTo(74, 64); });
      shape(g, '#ff5a1f', () => { g.rect(60, 62, 40, 8); g.rect(75, 68, 10, 17); g.arc(80, 87, 6, 0, TAU); });
    },
    lantern(g) { // the lamp in Abyssal Dive
      for (const [r, c] of [[48, '#17408f'], [38, '#2f6be0']]) shape(g, c, () => g.arc(80, 56, r, 0, TAU));
      shape(g, '#ffffff', () => { g.arc(80, 17, 15, Math.PI, 0); g.arc(80, 17, 9, 0, Math.PI, true); });
      shape(g, '#ffffff', () => { g.roundRect(58, 18, 44, 11, 4); g.roundRect(54, 80, 52, 13, 4); });
      shape(g, '#ffd400', () => g.roundRect(60, 29, 40, 51, 8));
      shape(g, '#fff6c4', () => g.ellipse(80, 57, 10, 17, 0, 0, TAU));
      shape(g, '#ff8a1f', () => g.ellipse(80, 63, 5, 9, 0, 0, TAU));
    },
    heart(g) { // a sticker with a face
      const heart = (k) => { const x = 80, y = 55; g.moveTo(x, y + 43 * k); g.bezierCurveTo(x - 72 * k, y + 2 * k, x - 48 * k, y - 62 * k, x, y - 24 * k); g.bezierCurveTo(x + 48 * k, y - 62 * k, x + 72 * k, y + 2 * k, x, y + 43 * k); };
      shape(g, '#ffffff', () => heart(1.12));
      shape(g, '#ff3f8a', () => heart(0.93));
      shape(g, '#2b1030', () => { g.arc(64, 48, 6, 0, TAU); g.arc(96, 48, 6, 0, TAU); });
      g.strokeStyle = '#2b1030'; g.lineWidth = 5; g.beginPath(); g.arc(80, 54, 10, 0.12 * Math.PI, 0.88 * Math.PI); g.stroke();
      shape(g, '#ffc0da', () => { g.ellipse(52, 60, 7, 4, 0, 0, TAU); g.ellipse(108, 60, 7, 4, 0, 0, TAU); });
    },
    book(g) { // the wiki, open
      shape(g, '#ff3347', () => { g.moveTo(80, 24); g.quadraticCurveTo(46, 4, 8, 16); g.lineTo(8, 92); g.quadraticCurveTo(46, 82, 80, 98); g.quadraticCurveTo(114, 82, 152, 92); g.lineTo(152, 16); g.quadraticCurveTo(114, 4, 80, 24); });
      shape(g, '#ffffff', () => { g.moveTo(77, 28); g.quadraticCurveTo(46, 12, 17, 21); g.lineTo(17, 82); g.quadraticCurveTo(46, 74, 77, 88); });
      shape(g, '#ffffff', () => { g.moveTo(83, 28); g.quadraticCurveTo(114, 12, 143, 21); g.lineTo(143, 82); g.quadraticCurveTo(114, 74, 83, 88); });
      shape(g, '#4d86ff', () => { g.arc(47, 48, 17, 0, TAU); g.arc(47, 48, 9, 0, TAU, true); });
      shape(g, '#f2b134', () => { for (const y of [32, 45, 58]) g.roundRect(94, y, 39, 6, 2); });
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
