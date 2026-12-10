import {mkdir,copyFile,writeFile,cp} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const out=path.join(root,'dist-relay');await mkdir(out,{recursive:true});
await copyFile(path.join(root,'src/worker.js'),path.join(out,'_worker.js'));
await copyFile(path.join(root,'src/client.user.js'),path.join(out,'client-template.txt'));
for (const file of ['_log.js','_monitor.js','_game-links.js','game-config.js','game-links.js','site-i18n.js','runtime.js','panel.css','index.html','site.css','icon.webp']) await copyFile(path.join(root,'src',file),path.join(out,file));
await writeFile(path.join(out,'_routes.json'),JSON.stringify({version:1,include:['/api/monitor','/api/game-links','/api/game-link-status','/socket.io/*','/api/relay-status','/install.user.js'],exclude:[]}));
await writeFile(path.join(out,'_headers'),'/*\n  Cache-Control: no-store\n  Referrer-Policy: no-referrer\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n');
console.log('Built dist-relay: official-page test only; no upstream download or CDN required.');
await cp(path.join(root,'src/monitor'),path.join(out,'monitor'),{recursive:true});

await writeFile(path.join(out,'_redirects'),'/monitor /monitor/ 301\n');
