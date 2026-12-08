const {spawn,spawnSync}=require('node:child_process');
const fs=require('node:fs');
const log=fs.openSync('outputs/lumina-library-20261023/preview.log','w');
const server=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--webpack','-p','3012','-H','127.0.0.1'],{env:{...process.env,CWRITE_BUILD_DIR:'.next-lumina-check'},stdio:['ignore',log,log],windowsHide:true});
(async()=>{try{let ready=false;for(let i=0;i<45;i++){try{await fetch('http://127.0.0.1:3012',{signal:AbortSignal.timeout(1500)});ready=true;break;}catch{}await new Promise(r=>setTimeout(r,1000));}if(!ready)throw Error('Preview did not start');const test=spawnSync(process.execPath,['scripts/check-lumina-library.cjs'],{env:{...process.env,LUMINA_TEST_URL:'http://127.0.0.1:3012'},stdio:'inherit',windowsHide:true});process.exitCode=test.status||0;}finally{spawnSync('taskkill',['/PID',String(server.pid),'/T','/F'],{stdio:'ignore',windowsHide:true});}})().catch(e=>{console.error(e);process.exitCode=1;});
