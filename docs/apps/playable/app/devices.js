/**
 * Device models. w/h are the portrait viewport in CSS pixels, so an ad lays out
 * exactly as it would on the phone, whatever the preview zoom.
 *   side/end: bezel thickness on the long and short edges
 *   r:        screen corner radius    body: outer corner radius
 */
(function (global) {
  'use strict';

  global.DEVICES = [
    { key: 'iphone-se', name: 'iPhone SE', w: 375, h: 667, cut: 'none', r: 0, side: 17, end: 92, body: 58, os: 'ios', button: true },
    { key: 'iphone-14', name: 'iPhone 14', w: 390, h: 844, cut: 'notch', r: 46, side: 13, end: 13, body: 58, os: 'ios', bar: true },
    { key: 'iphone-15-pro-max', name: 'iPhone 15 Pro Max', short: '15 Pro Max', w: 430, h: 932, cut: 'island', r: 54, side: 11, end: 11, body: 64, os: 'ios', bar: true },
    { key: 'pixel-8', name: 'Pixel 8', w: 412, h: 915, cut: 'punch', r: 40, side: 13, end: 14, body: 52, os: 'android', bar: true },
    { key: 'galaxy-s24', name: 'Galaxy S24', w: 360, h: 780, cut: 'punch', r: 34, side: 9, end: 9, body: 42, os: 'android', bar: true },
    { key: 'galaxy-a15', name: 'Galaxy A15', w: 384, h: 832, cut: 'teardrop', r: 26, side: 14, end: 20, body: 38, os: 'android', bar: true },
    { key: 'galaxy-tab', name: 'Galaxy Tab', w: 800, h: 1280, cut: 'none', r: 14, side: 34, end: 34, body: 44, os: 'android', bar: true },
    { key: 'ipad', name: 'iPad', w: 810, h: 1080, cut: 'none', r: 0, side: 38, end: 88, body: 46, os: 'ios', button: true },
    { key: 'custom', name: 'Custom', w: 390, h: 844, cut: 'none', r: 30, side: 13, end: 13, body: 43, os: 'android', bar: true, custom: true }
  ];

  global.CUTOUTS = {
    none: 'None',
    notch: 'Notch',
    'notch-wide': 'Wide notch',
    teardrop: 'Teardrop',
    island: 'Dynamic Island',
    punch: 'Punch hole, centre',
    'punch-left': 'Punch hole, left',
    'punch-right': 'Punch hole, right',
    'pill-left': 'Pill, left',
    'pill-right': 'Pill, right'
  };
})(typeof window !== 'undefined' ? window : globalThis);
