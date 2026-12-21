import fs from 'node:fs';import assert from 'node:assert/strict';import vm from 'node:vm';
const read=p=>fs.readFileSync(p,'utf8');
for(const path of ['index.html','cabinet/index.html']){
 const html=read(path);
 for(const [,body] of html.matchAll(/<script[^>]*>([^]*?)<\/script>/g))new vm.Script(body);
 assert.equal((html.match(/id="fxToggle"/g)||[]).length,1)
}
for(const file of ['assets/js/effects.js','assets/js/app.js','assets/js/gallery.js','assets/js/brush.js','pwa.js','sw.js'])new vm.Script(read(file));
const login=read('cabinet/index.html').split('function login(')[1].split('function passwordPanel')[0];
assert(!login.includes('planner'));assert(login.includes('viaTG'));
JSON.parse(read('manifest.webmanifest'));console.log('Otdelki checks passed');
