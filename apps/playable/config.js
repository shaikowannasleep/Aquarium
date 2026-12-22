/**
 * Playable catalog. To add a build:
 *   1. drop the file at playable/category/<folder>/<version>.html
 *   2. add an entry below (bytes = exact file size, used for the download bar)
 *   3. save a portrait screenshot as assets/posters/<folder>.webp
 *   4. run: npm run sync:playable && npm run test:playable
 */
(function (global) {
  'use strict';

  global.APP_CONFIG = {
    buildsPath: 'playable/category',
    /** Budget the size check compares against. */
    sizeLimitMB: 5,
    /** Search and category tabs only appear once the list is longer than this. */
    searchFrom: 6,

    categories: {
      playable: 'Playable ads',
      casual: 'Casual',
      puzzle: 'Puzzle',
      action: 'Action',
      simulation: 'Simulation'
    },

    /**
     * field: page colour while this game is selected, taken from its own art.
     * on:    text colour that reads on that field.
     */
    games: [
      {
        folder: 'casual-garan',
        name: 'Idle RPG',
        tag: 'Three.js 3D',
        category: 'playable',
        blurb: 'Craft weapons, arm the camp and hold the wall against the Void Scorpion.',
        versions: { v1: 4870210 },
        field: '#17635a',
        on: '#ffffff'
      },
      {
        folder: 'comrade-act-normal',
        name: 'Comrade, Act Normal',
        tag: 'First-person sim',
        category: 'playable',
        blurb: 'An absurdist first-person posting at a border nobody explains.',
        note: 'Needs keyboard and mouse',
        orientation: 'landscape',
        versions: { v1: 914851 },
        field: '#d8c99b',
        on: '#221f14'
      },
      {
        folder: 'stage-6-applovin',
        name: 'Treasure Tycoon Stage 6',
        tag: 'AppLovin',
        category: 'playable',
        blurb: 'Tap to drop chips, then buy upgrades until the machine drops them for you.',
        versions: { v1: 2819849 },
        field: '#f7b916',
        on: '#2a1a00'
      },
      {
        folder: 'sandbus-applovin',
        name: 'Sandbus',
        tag: 'AppLovin',
        category: 'playable',
        blurb: 'Send the right buses out of the jam to clear the sand picture by colour.',
        versions: { v1: 3111412 },
        field: '#4d62bf',
        on: '#ffffff'
      }
    ]
  };
})(typeof window !== 'undefined' ? window : globalThis);
