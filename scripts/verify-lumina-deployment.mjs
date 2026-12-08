import fs from 'node:fs/promises';
import crypto from 'node:crypto';
const sha='ec37dbcae6086e4f70575c946950d619689007c7';
const headers={'User-Agent':'Codex-Lumina-verification'};
const statuses=await(await fetch('https://api.github.com/repos/liutong011025-cloud/CWriteLite/deployments/7276267958/statuses',{headers})).json();
const files=['components/stages/user-profile-page.tsx','components/lite/lumina-library.tsx','components/lite/lumina-library.css','lib/lumina-library-demo.ts','public/lumina-library.svg'];
const verified=[];
for(const file of files){const r=await fetch(`https://raw.githubusercontent.com/liutong011025-cloud/CWriteLite/${sha}/${file}`);if(!r.ok)throw Error(file+': '+r.status);const remote=(await r.text()).replaceAll('\r\n','\n');const local=(await fs.readFile('outputs/lumina-library-20261023/upload/'+file,'utf8')).replaceAll('\r\n','\n');if(remote!==local)throw Error('File mismatch: '+file);verified.push(file);}
const origin='https://www.museaiwrite.com';
const r=await fetch(origin);const html=await r.text();
const scripts=[...new Set([...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map(m=>m[1]))];
const matched=[];
for(const src of scripts){const response=await fetch(new URL(src,origin));const code=await response.text();if(code.includes('lumina-farm-entry'))matched.push({src,hasLibrary:code.includes('Lumina Library'),hasSampleStories:code.includes('Two Tickets to the Moon'),hasCommentForm:code.includes('Add my note')});}
const icon=await fetch(origin+'/lumina-library.svg');
const iconMatch=icon.ok && (await icon.text()).replaceAll('\r\n','\n')===(await fs.readFile('public/lumina-library.svg','utf8')).replaceAll('\r\n','\n');
const report={sha,environment:'Production',deploymentId:7276267958,status:statuses[0]?.state,verifiedFiles:verified,site:origin,httpStatus:r.status,iconMatch,matched};
await fs.writeFile('outputs/lumina-library-20261023/deployment.json',JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
if(report.status!=='success'||!matched.length||!iconMatch)process.exitCode=1;
