import test from 'node:test';
import assert from 'node:assert/strict';
import { localModel } from './local-model.mjs';
import { scenarios,scriptFor,extractScript,verifyScenario } from './contract.mjs';
test('contract matrix is fixed at 8 scenarios, 26 calls, 7 gate denials and 3 allowed probes',()=>{
 assert.equal(scenarios.length,8);
 const steps=scenarios.flatMap(s=>s.steps);
 assert.equal(steps.length,26);
 assert.equal(steps.filter(s=>s.tool==='avd_probe_render'&&s.expect.error).length,7);
 assert.equal(steps.filter(s=>s.tool==='avd_probe_render'&&s.expect.executed).length,3);
 assert.equal(scenarios.reduce((n,s)=>n+s.stages.length,0),34);
 assert.throws(()=>verifyScenario(scenarios[0],[],[],'',null),/calls/);
});
test('local test model produces scripted tool choice, not a fabricated tool result',async t=>{
 const model=await localModel();t.after(()=>model.close());
 const s=scriptFor(scenarios[0]),user={role:'user',content:'AVD_TEST_SCRIPT '+JSON.stringify(s)};
 assert.equal(extractScript([user]).index,0);
 const url='http://127.0.0.1:'+model.port+'/v1/chat/completions';
 const req=async(messages,stream)=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:'avd-test-model',messages,stream})});
 const first=await (await req([user],false)).json();
 assert.equal(first.choices[0].message.tool_calls[0].function.name,'director_status');
 const second=await (await req([user,{role:'tool',content:'DSH actual result fixture'}],true)).text();
 assert.match(second,/"name":"avd_probe_render"/);assert.match(second,/data: \[DONE\]/);
 assert.ok(!second.includes('"executed"'),'model must not fabricate tool execution');
 assert.equal(model.requests.length,2);
});
