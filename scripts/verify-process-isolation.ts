import assert from 'node:assert/strict';
import {observeProcessRequest, processFetch, subscribeProcess, trackProcess} from '../lib/process-bus';
import {compactProcessPayload} from '../lib/process-payload';

async function main() {
  const body = {kind:'canvas',canvas:{nodes:[{id:'a'},{id:'b'}]}};
  const result = {connections:[{source:'a',target:'b',label:'helps find'}],question:'What happens next?'};
  const beforeBody = structuredClone(body), beforeResult = structuredClone(result);
  const off = subscribeProcess(message => {
    if(message.kind==='request') (message.body as typeof body).canvas.nodes.splice(0);
    if(message.kind==='result') (message.result as typeof result).connections.splice(0);
    throw new Error('Recording failed');
  });
  observeProcessRequest('/api/ai',body)(result);
  assert.deepEqual(body,beforeBody);
  assert.deepEqual(result,beforeResult);
  trackProcess('RS_AI_OUTPUT_SHOWN',{result});
  assert.deepEqual(result,beforeResult);
  off();

  const fetchBefore = globalThis.fetch;
  const failureObserver = subscribeProcess(()=>{throw new Error('Observer unavailable');});
  try {
    let receivedBody:string|undefined;
    globalThis.fetch = async (_path, init) => {receivedBody=init?.body as string;return Response.json(result);};
    const response = await processFetch('/api/ai',{method:'POST',body:JSON.stringify(body)});
    assert.equal(receivedBody,JSON.stringify(body));
    assert.deepEqual(await response.json(),result);
    globalThis.fetch = async()=>{throw new Error('Network unavailable');};
    await assert.rejects(processFetch('/api/ai'),/Network unavailable/);
  } finally {globalThis.fetch=fetchBefore;failureObserver();}
  const large={result,image:'data:image/png;base64,'+'a'.repeat(560000)};
  const original=structuredClone(large);
  compactProcessPayload(large);
  assert.deepEqual(large,original);
  console.log('Passed: observer mutation and exceptions preserve canvas requests, AI results, fetch response bodies, network errors and original media.');
}
void main();
