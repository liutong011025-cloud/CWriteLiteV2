import fs from 'node:fs';
const base='https://www.museaiwrite.com';
let input='';for await(const chunk of process.stdin)input+=chunk;
const credentials=JSON.parse(input);input='';
const report={startedAt:new Date().toISOString(),scope:'Production HTTP connectivity with independent sessions for ONE existing account. Read-only data and recording checks; not distinct-student write capacity.',paidCalls:0,phases:[],errors:[],requests:[]};
const sessions=[];
const allowed=new Set(['/','/api/auth','/api/data','/api/process-recording','/api/ai']);
async function request(path,cookie,body,method){
 if(!allowed.has(path))throw Error('Unapproved test path.');
 if(path==='/api/ai'&&body?.kind!=='connectivity_probe_no_provider')throw Error('Provider requests are prohibited.');
 const start=performance.now();let row={path,method:method||(body?'POST':'GET')};
 try{const response=await fetch(base+path,{method:row.method,headers:{...(cookie?{Cookie:cookie}:{}),...(body?{'Content-Type':'application/json'}:{}),'X-CWrite-Load-Test':'connectivity-20261007'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(35000)});
 const text=await response.text();let data;try{data=JSON.parse(text)}catch{}
 Object.assign(row,{status:response.status,ms:Math.round(performance.now()-start),json:!!data,bytes:text.length,requestId:response.headers.get('x-vercel-id')});
 report.requests.push(row);return {data,response,row};
 }catch(error){Object.assign(row,{status:0,ms:Math.round(performance.now()-start),error:error.name});report.requests.push(row);throw Error(path+' network/timeout '+error.name);}
}
function stats(rows){const ms=rows.map(r=>r.ms).sort((a,b)=>a-b);return {requests:rows.length,statuses:rows.reduce((a,r)=>(a[r.status]=(a[r.status]||0)+1,a),{}),p50Ms:ms[Math.ceil(ms.length*.5)-1],p95Ms:ms[Math.ceil(ms.length*.95)-1],maxMs:ms.at(-1)};}
try{
 const home=await request('/');report.maintenance=home.row.status===503&&home.response.headers.get('x-cwrite-maintenance')==='front-door';
 if(!report.maintenance)throw Error('Maintenance gate changed; stop before generating load.');
 for(const count of [10,50,100]){
  const start=performance.now(),offset=report.requests.length,phase={participants:count};
  const results=await Promise.allSettled(Array.from({length:count},async()=>{
   const auth=await request('/api/auth','',{...credentials,action:'login'});
   if(auth.row.status!==200||!auth.data?.success)throw Error('login HTTP '+auth.row.status);
   const cookie=auth.response.headers.get('set-cookie')?.match(/cwritel_session=[^;]+/)?.[0];if(!cookie)throw Error('Session cookie missing.');sessions.push(cookie);
   const identity=await request('/api/auth',cookie);if(identity.data?.user?.username!==credentials.username)throw Error('Session identity mismatch.');
   const reads=await Promise.all([request('/api/data',cookie),request('/api/process-recording',cookie)]);
   for(const read of reads)if(read.row.status!==200||!read.row.json)throw Error(read.row.path+' HTTP '+read.row.status);
   return cookie;
  }));
  phase.success=results.filter(r=>r.status==='fulfilled').length;phase.failed=count-phase.success;phase.durationMs=Math.round(performance.now()-start);
  phase.groups=Object.fromEntries(['/api/auth','/api/data','/api/process-recording'].map(p=>[p,stats(report.requests.slice(offset).filter(r=>r.path===p))]));
  report.phases.push(phase);for(const item of results)if(item.status==='rejected')report.errors.push(item.reason.message);
  console.log(JSON.stringify({phase}));
  if(phase.failed)throw Error('Stop at first failing concurrency phase.');
 }
 const live=sessions.slice(-100);
 for(let round=0;round<3;round++){
  const offset=report.requests.length;const results=await Promise.allSettled(live.flatMap(cookie=>[request('/api/data',cookie),request('/api/process-recording',cookie)]));
  const failed=results.filter(r=>r.status==='rejected'||r.value.row.status!==200).length;
  report.phases.push({type:'100-session-read-burst',round,failed,summary:stats(report.requests.slice(offset))});
  console.log(JSON.stringify({round,readBurst:stats(report.requests.slice(offset)),failed}));if(failed)throw Error('Stop at failed sustained read burst.');
 }
 // The deployed route rejects this unknown kind BEFORE research events or providers.
 const probes=await Promise.all(live.map(cookie=>request('/api/ai',cookie,{kind:'connectivity_probe_no_provider'})));
 report.aiAuthenticationProbes={...stats(probes.map(p=>p.row)),passed:probes.every(p=>p.row.status===400&&p.data?.error==='Unknown suggestion request.')};
 if(!report.aiAuthenticationProbes.passed)throw Error('AI no-provider guard returned unexpected response.');
 report.passed=true;
}catch(error){report.passed=false;report.failure=error.message;process.exitCode=1;}
finally{
 credentials.password='';
 for(let i=0;i<sessions.length;i+=10){await Promise.all(sessions.slice(i,i+10).map(cookie=>request('/api/auth',cookie,undefined,'DELETE').then(r=>{if(r.row.status!==200)report.errors.push('Test logout failed HTTP '+r.row.status)}).catch(()=>report.errors.push('Test logout failed'))));}
 report.finishedAt=new Date().toISOString();report.sessionCount=sessions.length;report.summary=stats(report.requests);report.uniqueErrors=[...new Set(report.errors)];delete report.errors;
 fs.mkdirSync('outputs/concurrency-20261007',{recursive:true});fs.writeFileSync('outputs/concurrency-20261007/production-connectivity.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify({passed:report.passed,failure:report.failure,sessions:report.sessionCount,summary:report.summary,uniqueErrors:report.uniqueErrors}));
}
