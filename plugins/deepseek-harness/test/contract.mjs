// Deterministic expected behavior; no direct calls to plugin implementation.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
export const fixturePng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1XkAAAAASUVORK5CYII=','base64');
export const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const initial={medium:'mg',mode:'collaborative',intent:'Three paper sheets become an ordered stack',constraints:'Locked text and silence'};
const changed={medium:'mg',mode:'collaborative',intent:'Three paper sheets turn into a paper plane and fly',constraints:'Locked text and silence; revised creative direction'};
const review='Mechanical integration test only; the tool read a 1x1 PNG fixture. No artistic review, playback, audio listening, or human approval was performed.';
const submit={path:'probe.png',review};
const make=(tool,args={},expect={})=>({tool,arguments:args,expect});
const gate='Director gate: use director_begin and director_submit_previs before this formal render.';
const status=(phase,revision,blocked,plan)=>make('director_status',{}, {phase,revision,blocked,plan});
const begin=(plan,phase,revision,blocked)=>make('director_begin',plan,{phase,revision,blocked,plan});
const probe=(error)=>make('avd_probe_render',{},error?{error}:{executed:true});
const previs=(revision)=>make('director_submit_previs',revision===1?submit:{path:'probe.png',review:'Mechanical re-submission for revised planning revision only; the same 1x1 PNG fixture was read. No artistic review, playback, audio listening, or human approval was performed.'},{phase:'previs-ready',revision,blocked:false,plan:revision===1?initial:changed});
const s0=['setup',0],p1=['planning',1],p2=['planning',2],r1=['previs-ready',1],r2=['previs-ready',2];
export const scenarios=[
 {id:'01-setup-block',steps:[status(...s0,true,null),probe(gate),make('director_submit_previs',{path:'probe.png',review:'Premature submission before director_begin; expected to fail.'},{error:'Call director_begin first'}),probe(gate)],stages:Array(5).fill(s0)},
 {id:'02-planning-still-blocked',steps:[begin(initial,...p1,true),status(...p1,true,initial),probe(gate),make('director_submit_previs',{path:'missing.png',review:'Claimed review without an existing file; expected to fail.'},{error:'ENOENT'}),probe(gate)],stages:[s0,...Array(5).fill(p1)]},
 {id:'03-previs-unlock',action:'write',steps:[status(...p1,true,initial),previs(1),status(...r1,false,initial),probe()],stages:[p1,p1,r1,r1,r1]},
 {id:'04-restart-recovery',steps:[status(...r1,false,initial),begin(initial,...r1,false),probe()],stages:Array(4).fill(r1)},
 {id:'05-creative-change-relocks',steps:[begin(changed,...p2,true),status(...p2,true,changed),probe(gate)],stages:[r1,p2,p2,p2]},
 {id:'06-resubmit-revised-plan',steps:[previs(2),status(...r2,false,changed),probe()],stages:[p2,r2,r2,r2]},
 {id:'07-tampered-evidence-blocks',action:'tamper',steps:[probe('Director gate: previs file changed; re-check and resubmit.'),status(...r2,true,changed)],stages:Array(3).fill(r2)},
 {id:'08-removed-evidence-blocks',action:'remove',steps:[probe('Director gate: saved state or previs unavailable/invalid; inspect director_status and restore evidence.'),status(...r2,true,changed)],stages:Array(3).fill(r2)}
];
export const modules={
 setup:['01-director-core.md','11-production-workflow.md'],
 planning:['01-director-core.md','02-visual-storytelling.md','03-art-direction.md','media-mg-animation.md'],
 'previs-ready':['01-director-core.md','04-cinematography.md','05-motion-design.md','08-anti-ai.md','10-quality-control.md']
};
export const names=['director_status','director_begin','director_submit_previs','avd_probe_render'];
export function scriptFor(s){return {id:s.id,final:'AVD_TEST_DONE '+s.id,steps:s.steps.map(({tool,arguments:args})=>({tool,arguments:args}))};}
export function messageText(content){return typeof content==='string'?content:Array.isArray(content)?content.filter(p=>p?.type==='text'&&typeof p.text==='string').map(p=>p.text).join('\n'):'';}
export function extractScript(messages=[]){
 for(let i=messages.length-1;i>=0;i--){
  if(messages[i]?.role!=='user')continue;
  const t=messageText(messages[i].content),marker=t.lastIndexOf('AVD_TEST_SCRIPT');
  if(marker<0)continue;
  try{const script=JSON.parse(t.slice(marker+'AVD_TEST_SCRIPT'.length).trim());if(typeof script.id==='string'&&Array.isArray(script.steps))return {script,index:messages.slice(i+1).filter(m=>m.role==='tool').length};}catch{}
 }
}
export function verifyScenario(s,events,requests,knowledgeRoot,disk){
 const calls=events.filter(e=>e.type==='tool_call'),results=events.filter(e=>e.type==='tool_result');
 assert.equal(calls.length,s.steps.length,s.id+' calls');assert.equal(results.length,calls.length);
 const session=events.find(e=>e.type==='session')?.sessionId;
 assert.ok(session,'missing real DSH session event');
 assert.equal(events.find(e=>e.type==='final')?.reason?.kind,'completed');
 assert.equal(events.find(e=>e.type==='final')?.text,scriptFor(s).final);
 let last,denied=0,executed=0,errors=0;
 for(let i=0;i<calls.length;i++){
  const c=calls[i],r=results[i],step=s.steps[i],x=step.expect;
  assert.equal(c.tool,step.tool);assert.deepEqual(c.input,step.arguments);assert.equal(r.callId,c.callId);
  if(x.error){assert.equal(r.status,'error');assert.ok(r.result.includes(x.error),r.result);errors++;if(c.tool==='avd_probe_render'){assert.ok(!r.result.includes('"executed": true'));denied++;}continue;}
  assert.equal(r.status,'completed',r.result);const parsed=JSON.parse(r.result);
  if(x.executed){assert.deepEqual(parsed,{probe:true,executed:true,message:'Probe executed; no media was rendered.'});executed++;continue;}
  assert.equal(parsed.state.phase,x.phase);assert.equal(parsed.state.revision,x.revision);assert.deepEqual(parsed.state.plan,x.plan);
  assert.equal(parsed.formalRenderBlocked,x.blocked);assert.deepEqual(parsed.guardedTools,['avd_probe_render']);
  assert.deepEqual(parsed.selectedModules,modules[x.phase].map(f=>({path:'references/'+f,sha256:sha(readFileSync(join(knowledgeRoot,'references',f)))})));
  if(x.phase==='previs-ready'){
   assert.equal(parsed.state.evidence.sha256,sha(fixturePng));assert.equal(parsed.state.evidence.revision,x.revision);assert.equal(parsed.state.evidence.reviewKind,'model-reported; not human approval');
   assert.equal(parsed.state.evidence.bytes,fixturePng.length);assert.equal(parsed.state.evidence.format,'png');
  }else assert.equal(parsed.state.evidence,null);
  last=parsed.state;
 }
 assert.ok(last);if(last.phase==='setup')assert.equal(disk,null);else assert.deepEqual(disk,last);
 assert.equal(requests.length,s.stages.length,'actual HTTP model requests for '+s.id);
 for(let i=0;i<requests.length;i++){
  const body=requests[i],extracted=extractScript(body.messages),[phase,revision]=s.stages[i];
  assert.equal(extracted?.script.id,s.id);assert.equal(extracted?.index,i);
  const available=body.tools.map(t=>t.function?.name??t.name);
  for(const n of names)assert.ok(available.includes(n),'missing native tool '+n);
  const block=body.messages.map(m=>messageText(m.content)).filter(t=>t.includes('AI Video Director V1.1 Alpha')&&/Stage: (setup|planning|previs-ready), revision: \d+/.test(t)).at(-1);
  assert.ok(block?.includes('Stage: '+phase+', revision: '+revision+'.'));
  for(const f of modules[phase]){
   const content=readFileSync(join(knowledgeRoot,'references',f),'utf8').trimEnd();
   assert.ok(block.includes('### references/'+f+'\n'+content),'missing exact module '+f);
  }
  for(const f of new Set(Object.values(modules).flat()))if(!modules[phase].includes(f))assert.ok(!block.includes('### references/'+f+'\n'),'stale module '+f);
 }
 return {session,calls:calls.length,errors,denied,executed,requests:requests.length};
}
