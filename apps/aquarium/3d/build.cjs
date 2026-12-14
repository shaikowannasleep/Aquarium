const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const root = path.resolve(__dirname, '../../..');
const app = path.join(root, 'apps/aquarium');
const read = name => fs.readFileSync(name, 'utf8');
const oldPage = read(path.join(app,'docs/index.html'));
const embedded = oldPage.match(/id="profile">(.+?)<\/script>/);
const [, name, repos, followers] = oldPage.match(/<b>(.+?)<\/b> · (\d+) repos · (\d+) followers/) || [];
const profile = embedded ? JSON.parse(embedded[1]) : {
  name, publicRepos:Number(repos), followers:Number(followers), user:'shaikowannasleep',
  fish:JSON.parse(oldPage.match(/const FISH_DATA = (.+);/)[1])
};
const license = read(path.join(path.dirname(require.resolve('three')), '../LICENSE'));
const script = esbuild.buildSync({
  banner:{js:'/*! '+license+' */'},
  entryPoints:[path.join(__dirname,'main.js')], bundle:true, write:false,
  minify:true, nodePaths:require.resolve.paths('three'),target:'es2020'
}).outputFiles[0].text;
const page = read(path.join(__dirname,'page.html'))
  .replace('PROFILE_DATA',()=>JSON.stringify(profile).replaceAll('<','\\u003c'))
  .replace('APP_CODE',()=>read(path.join(app,'src/encounter-wave-director.js'))+'\n'+script);
fs.writeFileSync(path.join(__dirname,'index.html'),page);
