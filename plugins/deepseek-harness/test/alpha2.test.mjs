import test from 'node:test';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,mkdirSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createDirector} from '../alpha2-core.mjs';
import {apply} from '../alpha2-entry.mjs';
import {plan,evidence,ready,revise,complex} from './alpha2-fixtures.mjs';
import {fixturePng} from './contract.mjs';
const knowledgeRoot=fileURLToPath(new URL('../../../ai-video-director/',import.meta.url));
function fixture(t,extra={}){
 const projectRoot=mkdtempSync(join(tmpdir(),'avd-alpha2-'));t.after(()=>rmSync(projectRoot,{recursive:true,force:true}));
 const cfg={projectRoot,knowledgeRoot,probe:true,renderTools:['formal_render'],...extra};
 return {projectRoot,cfg,core:createDirector(cfg)};
}
function prepare(f,p=plan){f.core.begin(p);writeFileSync(join(f.projectRoot,'probe.png'),fixturePng);f.core.submit(evidence());}
test('plan, real risk evidence, and review are required; exact unrelated tools remain untouched',t=>{
 const f=fixture(t);assert.match(f.core.gate('formal_render'),/No director plan/);assert.equal(f.core.gate('read_file'),undefined);
 assert.throws(()=>f.core.begin({...complex,paths:plan.paths}),/creative paths/);
 f.core.begin(plan);assert.match(f.core.gate('formal_render'),/No representative/);assert.throws(()=>f.core.submit(evidence('missing.png')));
 writeFileSync(join(f.projectRoot,'probe.png'),fixturePng);f.core.submit(evidence());assert.match(f.core.gate('formal_render'),/ready review/);
 f.core.putReview(ready,'self');assert.equal(f.core.gate('formal_render'),undefined);
 assert.match(f.core.section(),/WF06.01/);
 const resumed=createDirector(f.cfg);assert.equal(resumed.gate('formal_render'),undefined);
 rmSync(join(f.projectRoot,'probe.png'));assert.match(resumed.gate('formal_render'),/changed or missing/);
});
test('complex plan cannot render on self review alone; native approval or actual independent provenance needed',t=>{
 const f=fixture(t);prepare(f,complex);f.core.putReview(ready,'self');
 assert.match(f.core.gate('formal_render'),/Native human/);
 const request=f.core.reviewRequest();f.core.putReview(ready,'independent',request.binding,'child-test');
 assert.equal(f.core.gate('formal_render'),undefined);
 assert.throws(()=>f.core.putReview(ready,'independent',request.binding,'child-test'),/already reviewed/);
 f.core.submit(evidence());assert.equal(f.core.gate('formal_render'),undefined);
 assert.throws(()=>f.core.putReview(ready,'self'),/already reviewed/);
});
test('protected changes are rejected, source edits invalidate gate, no stale evidence after new plan',t=>{
 const f=fixture(t);writeFileSync(join(f.projectRoot,'script.txt'),'locked');prepare(f,{...plan,sourceFiles:['script.txt']});
 f.core.putReview(ready,'self');assert.equal(f.core.gate('formal_render'),undefined);
 writeFileSync(join(f.projectRoot,'script.txt'),'changed');assert.match(f.core.gate('formal_render'),/source changed/);
 assert.throws(()=>f.core.begin({...plan,sourceFiles:['script.txt']}),/Locked content/);
 const p={...plan,sourceFiles:['script.txt']},r=f.core.changeRequest(p);
 f.core.begin(p,r.stamp,r.nextHash,{source:'mock-human-test'});
 assert.equal(f.core.status().state.evidence.length,0);
 assert.match(f.core.gate('formal_render'),/No representative/);
});
test('scope-local fix preserves unrelated evidence, consecutive no improvement stops, cannot reset via restart',t=>{
 const f=fixture(t);prepare(f);writeFileSync(join(f.projectRoot,'other.png'),fixturePng);f.core.submit(evidence('other.png','s2',[]));
 f.core.putReview(revise,'self');
 const a={issueId:'issue1',type:'local',outcome:'no-improvement',segments:['s1'],note:'Fixture repair attempt with no improvement'};
 f.core.fix(a);const s=f.core.status().state;assert.deepEqual(s.evidence.map(x=>x.segment),['s2']);assert.equal(s.stopped,null);
 f.core.submit(evidence());f.core.putReview(revise,'self');f.core.fix(a);
 const restarted=createDirector(f.cfg);assert.match(restarted.gate('formal_render'),/Stopped/);
 assert.throws(()=>restarted.begin(plan),/stopped/);assert.throws(()=>restarted.fix(a),/stopped/);
 const req=restarted.approvalRequest('resume');restarted.applyHuman('resume',req,true,{source:'mock-human-only'});
 assert.equal(restarted.status().state.issues[0].attempts.length,2);assert.equal(restarted.status().state.coreBudget,2);
});
test('core revision budget retained, change does not silently bypass existing stop',t=>{
 const f=fixture(t);prepare(f);
 f.core.begin({...plan,intent:'Revision 1'});f.core.begin({...plan,intent:'Revision 2'});f.core.begin({...plan,intent:'Revision 3'});
 assert.equal(f.core.status().state.coreRebuilds,2);assert.ok(f.core.status().state.stopped);
});
test('legacy evidence not adopted and corrupt or locked state fails closed',t=>{
 const f=fixture(t);mkdirSync(join(f.projectRoot,'.director'));writeFileSync(join(f.projectRoot,'.director','state.json'),'{"schema":1,"phase":"previs-ready"}');
 assert.equal(f.core.status().legacyStatePresent,true);assert.match(f.core.gate('formal_render'),/No director plan/);
 mkdirSync(join(f.projectRoot,'.director','alpha2-write.lock'));assert.throws(()=>f.core.begin(plan),/busy/);rmSync(join(f.projectRoot,'.director','alpha2-write.lock'),{recursive:true});f.core.begin(plan);
 writeFileSync(join(f.projectRoot,'.director','state-v2.json'),'{');assert.match(f.core.gate('formal_render'),/invalid/);
});
test('native approval result is required, delegated caller cannot grant it, mocked positive bound to exact evidence',async t=>{
 const f=fixture(t);const tools=new Map();let guard;const root={id:'root'},child={id:'child'};
 const ctx={tools:{register(x){tools.set(x.name,x)},guard(g){guard=g}},systemPrompt:{section(){}},subagents:{rootOf:()=>root},userQuestions:{async ask({questions}){return {answers:[{id:questions[0].id,selected:['确认此范围']}]};}}};
 apply(ctx,f.cfg);const exec={agent:root,callId:'fake-human-unit-test',signal:new AbortController().signal};
 await tools.get('director_begin').execute({...complex,humanCheckpoint:true,checkpointReason:'Mocked human approval test'},exec);
 writeFileSync(join(f.projectRoot,'probe.png'),fixturePng);await tools.get('director_submit_previs').execute(evidence(),exec);
 await tools.get('director_review').execute({method:'self',review:ready},exec);
 assert.match(guard({name:'formal_render',...exec}),/Native human/);assert.match(guard({name:'director_human_decision',...exec,agent:child}),/delegated/);
 const v=await tools.get('director_human_decision').execute({type:'previs',reason:'Mock service, not real human'},exec);
 assert.equal(v.state.preApproval.receipt.source,'dsh-userQuestions.ask');assert.equal(guard({name:'formal_render',...exec}),undefined);
 const mutated=Buffer.from(fixturePng);mutated[30]^=1;writeFileSync(join(f.projectRoot,'probe.png'),mutated);
 assert.match(guard({name:'formal_render',...exec}),/changed/);
});

test('actual delivery metadata, mocked human final approval, stale output and accepted-version freeze',t=>{
 const bin=process.env.AVD_FFMPEG??'ffmpeg';const pp=process.env.AVD_FFPROBE??'ffprobe';
 if(spawnSync(bin,['-version']).status!==0||spawnSync(pp,['-version']).status!==0){t.skip('FFmpeg/ffprobe unavailable; real live contract requires both');return;}
 const f=fixture(t,{probe:false,ffprobePath:pp});
 const make=(args,output)=>{const r=spawnSync(bin,['-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=gray:s=64x64:r=12',...args,output],{cwd:f.projectRoot,encoding:'utf8',timeout:15000});assert.equal(r.status,0,r.stderr);};
 f.core.begin(plan);make(['-frames:v','1','-threads','1'],'probe.png');f.core.submit(evidence());f.core.putReview(ready,'self');
 make(['-t','0.5','-c:v','mpeg4'],'final.mp4');
 f.core.delivery({files:['final.mp4'],verified:'ffprobe metadata only',unverified:'Art and motion not evaluated',knownIssues:'Synthetic fixture'});
 const req=f.core.approvalRequest('final'),path=join(f.projectRoot,'final.mp4'),original=readFileSync(path);
 writeFileSync(path,Buffer.concat([original,Buffer.from([1])]));assert.throws(()=>f.core.applyHuman('final',req,true,{source:'mock-human-test'}),/Output changed/);
 writeFileSync(path,original);f.core.applyHuman('final',req,true,{source:'mock-human-test'});
 assert.equal(f.core.status().phase,'human-accepted');assert.throws(()=>f.core.begin(plan),/Human accepted/);
 writeFileSync(path,Buffer.concat([original,Buffer.from([1])]));assert.equal(f.core.status().phase,'accepted-version-stale');
});
