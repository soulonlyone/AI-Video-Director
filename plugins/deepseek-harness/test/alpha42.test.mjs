import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createDirector} from '../alpha2-core.mjs';
import {apply} from '../alpha3-entry.mjs';
import {interpretDialogue,dialogueQuestion} from '../alpha42-dialogue.mjs';
import {plan,evidence,ready} from './alpha2-fixtures.mjs';
import {fixturePng} from './contract.mjs';
const knowledgeRoot=fileURLToPath(new URL('../../../ai-video-director/',import.meta.url));
const signal=new AbortController().signal;
const checkpoint={...plan,humanCheckpoint:true,checkpointReason:'User requested checkpoint'};
const ask=(type='previs')=>({type,reason:'Synthetic contract, verify actual artifact scope'});
const actual=(q,custom)=>({answers:[{id:q.id,selected:[],custom}]});
const choice=(q,label)=>({answers:[{id:q.id,selected:[label]}]});
function fixture(t){
 const projectRoot=mkdtempSync(join(tmpdir(),'avd-dialogue-'));t.after(()=>rmSync(projectRoot,{recursive:true,force:true}));
 const cfg={projectRoot,knowledgeRoot,probe:true,renderTools:['formal_render'],approvalStyle:'conversation',creativeAssist:'adaptive'};
 const tools=new Map(),agent={id:'root'},exec={agent,signal,callId:'test-only'};let q,answer,section,asked=0;
 apply({tools:{register(x){tools.set(x.name,x)},guard(){}},systemPrompt:{section(x){section=x}},subagents:{rootOf:()=>agent},userQuestions:{async ask(x){assert.equal(x.questions.length,1);q=x.questions[0];asked++;return answer(q);}}},cfg);
 const core=createDirector(cfg),invoke=(name,args)=>tools.get(name).execute(args,exec),human=(text,type='previs')=>{answer=q=>actual(q,text);return invoke('director_human_decision',ask(type));};
 const init=(p=checkpoint)=>{core.begin(p);writeFileSync(join(projectRoot,'probe.png'),fixturePng);writeFileSync(join(projectRoot,'other.png'),fixturePng);core.submit(evidence());core.submit(evidence('other.png','s2',[]));core.putReview(ready,'self');};
 // Marker-only fixture follows the protocol test; no claim of image quality.
 const change=(n=1)=>{const b=Buffer.from(fixturePng);b[30]^=n;writeFileSync(join(projectRoot,'probe.png'),b);core.submit(evidence());};
 const fix=(id,outcome='improved')=>core.fix({issueId:id,type:'local',outcome,segments:['s1'],note:'Synthetic scoped change'});
 return {cfg,core,invoke,human,init,change,fix,question:()=>q,section:()=>section.text(),asked:()=>asked,answer:a=>{answer=a;}};
}
test('conversation native question is single, short, free-text enabled; full report retains limitations',async t=>{
 const f=fixture(t);f.init();f.answer(q=>choice(q,'可以继续'));
 const r=await f.invoke('director_human_decision',ask()),q=f.question();
 assert.equal(q.intent,undefined);assert.equal(q.options.length,3);assert.deepEqual(q.options.map(x=>x.label),['可以继续','想调整','先暂停']);assert.equal(f.asked(),1);
 assert.ok(Array.from(q.header+q.question+q.detail).length<=100);assert.equal(q.question.match(/？/g).length,1);assert.match(q.detail,/未验/);
 const report=await f.invoke('director_status',{view:'approval',reportId:q.detail.match(/详情#([a-f0-9]{8})/)[1]});assert.equal(report.report.request.detail.review.unverified,ready.unverified);
 assert.equal(r.phase,'render-ready');assert.equal(f.core.formalGate(),undefined);assert.match(f.section(),/一次只问一个必要决定/);
 await assert.rejects(f.invoke('director_human_decision',ask()),/Already authorized/);
 const long=dialogueQuestion('final',{detail:{files:[{path:'long'.repeat(100)+'.mp4'}],unverified:'无法听见音乐'.repeat(80),knownIssues:'未解决缺陷'.repeat(100)}},'12345678');
 assert.ok(Array.from(long.header+long.question+long.detail).length<=100);assert.match(long.detail,/先看详情#/);assert.match(long.detail,/未验/);
});
test('only exact native affirmation approves; ambiguity, conditional replies, question, malformed response fail closed',()=>{
 const q={id:'id'},parse=s=>interpretDialogue('final',actual(q,s),q.id);
 for(const v of ['确认验收','可以。','验收通过！'])assert.equal(parse(v).action,'approve');
 for(const v of ['可以，但是太暗了','如果再亮点就通过','可以吗？','我觉得可能可以','配乐是什么？','不行'])assert.equal(parse(v).action,'feedback');
 for(const v of ['先暂停制作','停止','等等','先不要继续'])assert.equal(parse(v).action,'pause');
 for(const a of [null,{answers:[]},actual({id:'wrong'},'确认'),{answers:[{id:'id',selected:['确认验收'],custom:'确认'}]},{answers:[{id:'id',selected:['确认验收','想调整']}]},actual(q,'a'.repeat(6001)),choice(q,'unknown')])assert.throws(()=>interpretDialogue('final',a,q.id));
});
test('native feedback persists and locks formal gate; scoped repair reuses unrelated evidence and requires new evidence',async t=>{
 const f=fixture(t);f.init();const a=await f.human('太暗了');assert.equal(a.phase,'awaiting-human-feedback');assert.equal(a.humanReply.approved,false);assert.equal(a.humanReply.feedback,'太暗了');
 const id=a.humanReply.issueId,c=createDirector(f.cfg);assert.equal(c.status().state.pendingFeedback.id,id);assert.match(c.formalGate(),/Native human feedback/);assert.match(f.section(),/真实人类反馈未批准/);
 const other=c.status().state.evidence.find(e=>e.segment==='s2').sha256;
 f.fix(id);assert.equal(c.status().state.pendingFeedback,undefined);assert.equal(c.status().state.stopped,null);assert.equal(c.status().state.evidence[0].sha256,other);
 c.submit(evidence());assert.throws(()=>c.putReview({...ready,resolvedIssueIds:[id]},'self'),/changed actual evidence/);
 f.change();c.putReview({...ready,resolvedIssueIds:[id]},'self');assert.match(c.formalGate(),/Native human decision required/);
 assert.equal((await f.human('可以')).phase,'render-ready');assert.equal(c.formalGate(),undefined);assert.equal(c.status().state.issues[0].attempts.length,1);
});
test('a question or selection of revise does not force repair or a separate resume approval; unchanged confirmation must be explicit',async t=>{
 const f=fixture(t);f.init();const a=await f.human('这个配乐是什么？');assert.equal(a.humanReply.approved,false);assert.equal(f.core.status().state.stopped,null);
 f.answer(q=>choice(q,'想调整'));const b=await f.invoke('director_human_decision',ask());assert.equal(b.humanReply.issueId,a.humanReply.issueId);assert.equal(b.humanReply.feedback,null);assert.equal(f.core.status().state.issues.length,0);
 await f.human('可以');assert.equal(f.core.formalGate(),undefined);assert.equal(f.core.status().state.pendingFeedback,undefined);
});
test('repeated native rejection preserves issue ID and local budget; pause uses protected resume intent',async t=>{
 const f=fixture(t);f.init();let id;
 for(let n=1;n<=3;n++){const a=await f.human('还需要调整');id??=a.humanReply.issueId;assert.equal(a.humanReply.issueId,id);f.fix(id);f.change(n);f.core.putReview({...ready,resolvedIssueIds:[id]},'self');}
 const r=await f.human('再调一下');assert.equal(r.humanReply.issueId,id);f.fix(id);assert.match(f.core.status().state.stopped.reason,/budget exhausted/);assert.match(f.core.formalGate(),/human intervention/);
 f.answer(q=>{assert.equal(q.intent.kind,'approval');return choice(q,'确认此范围');});await f.invoke('director_human_decision',ask('resume'));assert.equal(f.core.status().state.stopped,null);assert.equal(f.core.status().state.issues[0].attempts.length,3);assert.equal(f.core.status().state.issues[0].localBudget,6);
});
test('explicit pause does not become a fix; protected plan change keeps fixed native intent',async t=>{
 const f=fixture(t);f.init();await f.human('先暂停制作，明天再说');assert.equal(f.core.status().phase,'human-intervention');assert.equal(f.core.status().state.pendingFeedback,undefined);
 f.answer(q=>choice(q,'确认此范围'));await f.invoke('director_human_decision',ask('resume'));
 f.answer(q=>{assert.equal(q.intent.kind,'approval');return choice(q,'要求修订或拒绝');});const original=f.core.status().state.plan.constraints;const out=await f.invoke('director_request_plan_change',{plan:{...checkpoint,constraints:'New locked scope'},reason:'Synthetic protected change'});assert.equal(out.accepted,false);assert.equal(f.core.status().state.plan.constraints,original);
});
test('final feedback holds exact delivery and only native final confirmation accepts; changed files invalidate it',async t=>{
 if(spawnSync('ffmpeg',['-version']).status!==0||spawnSync('ffprobe',['-version']).status!==0){t.skip('requires ffmpeg and ffprobe');return;}
 const f=fixture(t);f.init(plan);const path=join(f.cfg.projectRoot,'final.mp4');const proc=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=gray:s=64x64:r=24','-t','0.25','-an','-c:v','mpeg4',path]);assert.equal(proc.status,0,proc.stderr?.toString());
 const d={files:['final.mp4'],verified:'File only',unverified:'No actual listening',knownIssues:'Synthetic fixture'};
 f.core.delivery(d);const r=await f.human('可以，但是还想看看','final');assert.equal(r.humanReply.approved,false);assert.equal(f.core.status().state.accepted,null);assert.match(f.core.formalGate(),/Native human feedback/);
 const id=r.humanReply.issueId;f.fix(id);f.change();f.core.putReview({...ready,resolvedIssueIds:[id]},'self');assert.throws(()=>f.core.delivery(d),/changed actual delivery content/);
 const proc2=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=black:s=64x64:r=24','-t','0.25','-an','-c:v','mpeg4','-y',path]);assert.equal(proc2.status,0,proc2.stderr?.toString());
 f.core.delivery(d);await f.human('配乐是什么？','final');f.answer(q=>{writeFileSync(path,Buffer.concat([readFileSync(path),Buffer.from([1])]));return choice(q,'确认验收');});await assert.rejects(f.invoke('director_human_decision',ask('final')),/Output changed/);assert.equal(f.core.status().state.accepted,null);
});
test('final unchanged delivery may be explicitly accepted by native reply but not by tool arguments',async t=>{
 if(spawnSync('ffmpeg',['-version']).status!==0||spawnSync('ffprobe',['-version']).status!==0){t.skip('requires ffmpeg and ffprobe');return;}
 const f=fixture(t);f.init(plan);const path=join(f.cfg.projectRoot,'final.mp4');assert.equal(spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=gray:s=64x64:r=24','-t','0.25','-an','-c:v','mpeg4',path]).status,0);
 f.core.delivery({files:['final.mp4'],verified:'File metadata',unverified:'Visual/audio',knownIssues:'Synthetic fixture'});
 f.answer(q=>actual(q,'还没看完'));await f.invoke('director_human_decision',{...ask('final'),approved:true});assert.equal(f.core.status().state.accepted,null);
 await f.human('确认验收','final');assert.equal(f.core.status().phase,'human-accepted');assert.equal(f.core.status().state.pendingFeedback,undefined);
});

test('pause after feedback preserves the unanswered issue through native resume',async t=>{
 const f=fixture(t);f.init();const r=await f.human('太暗了');await f.human('先暂停');
 assert.equal(f.core.status().phase,'human-intervention');assert.equal(f.core.status().state.pendingFeedback.id,r.humanReply.issueId);
 f.answer(q=>choice(q,'确认此范围'));await f.invoke('director_human_decision',ask('resume'));
 assert.equal(f.core.status().phase,'awaiting-human-feedback');assert.match(f.core.formalGate(),/Native human feedback/);
 f.fix(r.humanReply.issueId);f.change();f.core.putReview({...ready,resolvedIssueIds:[r.humanReply.issueId]},'self');await f.human('可以继续');assert.equal(f.core.formalGate(),undefined);
});
