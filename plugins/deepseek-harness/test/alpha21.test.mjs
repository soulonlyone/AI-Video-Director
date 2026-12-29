import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createDirector} from '../alpha2-core.mjs';
import {apply} from '../alpha21-entry.mjs';
import {approvalPresentation,reviewPacket} from '../alpha21-context.mjs';
import {plan,evidence,ready,complex} from './alpha2-fixtures.mjs';
import {fixturePng} from './contract.mjs';

const knowledgeRoot=fileURLToPath(new URL('../../../ai-video-director/',import.meta.url));
const bytes=x=>Buffer.byteLength(typeof x==='string'?x:JSON.stringify(x),'utf8');
function fixture(t,answer){
 const projectRoot=mkdtempSync(join(tmpdir(),'avd-alpha21-'));t.after(()=>rmSync(projectRoot,{recursive:true,force:true}));
 const config={projectRoot,knowledgeRoot,probe:true,renderTools:['formal_render']};
 const old=createDirector(config),tools=new Map(),agent={id:'root'},child={id:'child'},questions=[];
 let guard,section;
 const ctx={tools:{register(x){tools.set(x.name,x)},guard(x){guard=x}},systemPrompt:{section(x){section=x}},
  subagents:{rootOf:()=>agent},userQuestions:{async ask(req){questions.push(req.questions[0]);if(answer)return answer(req,projectRoot);return {answers:[{id:req.questions[0].id,selected:['确认此范围']}]};}}};
 apply(ctx,config);
 const exec={agent,callId:'unit-mock',signal:new AbortController().signal};
 const call=(tool,args={})=>tools.get(tool).execute(args,exec);
 const prompt=()=>section.text();
 const putFrame=()=>writeFileSync(join(projectRoot,'probe.png'),fixturePng);
 return {projectRoot,old,tools,exec,child,guard:x=>guard(x),questions,call,prompt,putFrame};
}
test('compact stage prompt, authoritative knowledge on demand, exact recovery and measured plugin payload',async t=>{
 const f=fixture(t);
 const oldSetup=bytes(f.old.section()),newSetup=bytes(f.prompt());assert.ok(newSetup<oldSetup*.3);
 assert.match(f.prompt(),/WF06.01/);assert.match(f.prompt(),/Q07.01/);assert.doesNotMatch(f.prompt(),/### SKILL.md/);
 const summary=await f.call('director_status');assert.equal(summary.phase,'setup');assert.ok(!summary.state);
 const m=await f.call('director_knowledge',{module:'workflow',ruleIds:['WF06.03']});
 assert.match(m.content,/^- \*\*WF06.03 /);assert.equal(m.content.split('\n').length,1);
 const full=await f.call('director_knowledge',{module:'cases'});assert.equal(full.content,readFileSync(join(knowledgeRoot,'references/12-case-library.md'),'utf8'));
 await assert.rejects(f.call('director_knowledge',{module:'../private'}),/Unknown knowledge/);
 await assert.rejects(f.call('director_knowledge',{module:'workflow',ruleIds:['Q07.01']}),/not defined/);
 const longConstraint='限定内容。'.repeat(600)+'终点必须保留';
 const longPlan={...plan,constraints:longConstraint,segments:Array.from({length:40},(_,i)=>({id:'s'+(i+1),purpose:'段落用途。'.repeat(25),continuity:'前后连续。'.repeat(25)}))};
 const v=await f.call('director_begin',longPlan);assert.equal(v.phase,'planning/previs');assert.equal(v.state,undefined);
 const oldPlanning=bytes(f.old.section()),newPlanning=bytes(f.prompt());
 assert.ok(newPlanning<oldPlanning*.2);assert.match(f.prompt(),/详见原文/);assert.doesNotMatch(f.prompt(),/终点必须保留/);
 const scoped=await f.call('director_status',{view:'plan',segment:'s35'});assert.equal(scoped.plan.constraints,longConstraint);assert.equal(scoped.plan.segments[0].id,'s35');
 const raw=await f.call('director_status',{view:'full'});assert.deepEqual(raw.state.plan.segments,longPlan.segments);
 assert.ok(bytes(v)<bytes(raw)*.1);
 f.tools.get('director_status').output.render({},v);
 const metrics=await f.call('director_status',{view:'metrics'});assert.ok(metrics.phases.setup.promptBuilds>0);assert.ok(metrics.phases['planning/previs'].toolBytes>0);assert.match(metrics.scope,/不是模型账单Token/);
 t.diagnostic(JSON.stringify({setup:{before:oldSetup,after:newSetup},longPlanning:{before:oldPlanning,after:newPlanning},toolResult:{before:bytes(raw),after:bytes(v)}}));
});
test('same mechanical gate, unnecessary and repeated approvals blocked, full approval scope on disk',async t=>{
 const f=fixture(t);assert.match(f.guard({name:'formal_render',...f.exec}),/No director plan/);
 await f.call('director_begin',plan);f.putFrame();await f.call('director_submit_previs',evidence());
 assert.match(f.guard({name:'formal_render',...f.exec}),/ready review/);
 await f.call('director_review',{method:'self',review:ready});
 assert.equal(f.guard({name:'formal_render',...f.exec}),undefined);
 await assert.rejects(f.call('director_human_decision',{type:'previs',reason:'No extra review'}),/No human previs approval needed/);
 assert.equal(f.questions.length,0);
 // Obtain an actually required checkpoint without downgrading the existing guard.
 await f.call('director_begin',{...complex,humanCheckpoint:true,checkpointReason:'Human requested a decision'});
 await f.call('director_submit_previs',evidence());
 const review={...ready,unverified:'无法听音。'+'长篇未验证范围。'.repeat(60)+'所有限制须保留'};
 await f.call('director_review',{method:'self',review});
 assert.match(f.guard({name:'formal_render',...f.exec}),/Native human/);
 assert.match(f.guard({name:'director_human_decision',...f.exec,agent:f.child}),/delegated/);
 const reason='推荐本次动态设计。'+'详细论证。'.repeat(80);
 const v=await f.call('director_human_decision',{type:'previs',reason});
 assert.equal(v.formalRenderBlocked,false);assert.equal(f.questions.length,1);
 const q=f.questions[0];assert.match(q.question,/实际预演/);assert.match(q.detail,/probe.png/);assert.match(q.detail,/方向：/);assert.match(q.detail,/详见原文/);assert.match(q.detail,/独立审阅未完成/);
 assert.ok(Array.from(q.detail).length<300);assert.doesNotMatch(q.detail,/sha256|resolvedIssueIds|所有限制须保留/);
 const raw=await f.call('director_status',{view:'full'}),receipt=raw.state.preApproval.receipt;
 const report=JSON.parse(readFileSync(join(f.projectRoot,receipt.reportPath),'utf8'));
 assert.equal(report.reason,reason);assert.equal(report.request.detail.review.unverified,review.unverified);assert.equal(report.request.binding,raw.state.preApproval.binding);
 assert.equal(report.presentation.detail,q.detail);
 await assert.rejects(f.call('director_human_decision',{type:'previs',reason:'Repeat'}),/Already authorized/);
 assert.equal(f.questions.length,1);
 const mutated=Buffer.from(fixturePng);mutated[30]^=1;writeFileSync(join(f.projectRoot,'probe.png'),mutated);
 assert.match(f.guard({name:'formal_render',...f.exec}),/changed/);
});
test('changed evidence during native approval remains blocked',async t=>{
 const f=fixture(t,async(req,root)=>{rmSync(join(root,'probe.png'));return {answers:[{id:req.questions[0].id,selected:['确认此范围']}]};});
 await f.call('director_begin',complex);f.putFrame();await f.call('director_submit_previs',evidence());await f.call('director_review',{method:'self',review:ready});
 await assert.rejects(f.call('director_human_decision',{type:'previs',reason:'Mock human'}),/Evidence changed/);
 assert.ok(f.guard({name:'formal_render',...f.exec}));assert.equal(f.old.status().state.preApproval,null);
});
test('approval presentation shows significant changed scope and final perceptual limitations without dumping JSON',()=>{
 const req={revision:4,detail:{files:[{path:'final.mp4',sha256:'deadbeef'}],verified:'文件与分辨率',unverified:'无法听见配乐',knownIssues:'无其他已知问题'}};
 const q=approvalPresentation('final',req,'unused','.director/approval.json');
 assert.match(q.question,/观看、试听/);assert.match(q.detail,/无法听见配乐/);assert.match(q.detail,/final.mp4/);assert.doesNotMatch(q.detail,/deadbeef|sha256/);
 const d={modeBefore:'execution',modeAfter:'autonomous',before:'品牌名锁定',after:'品牌名改动',scriptBefore:'原文',scriptAfter:'新文',sourceBefore:[],sourceAfter:[],creativeBefore:'same',creativeAfter:'same',checkpointBefore:null,checkpointAfter:null};
 const p=approvalPresentation('change',{revision:4,detail:d},'变更将影响原有制作预算','.director/approval.json');
 for(const x of ['execution → autonomous','品牌名锁定','品牌名改动','完整前后值','预算'])assert.ok(p.detail.includes(x),p.detail);
});
test('independent reviewer receives complete governing constraints and evidence observations but not duplicated history or hashes',t=>{
 const f=fixture(t);f.old.begin(complex);f.putFrame();f.old.submit(evidence());
 const r=f.old.reviewRequest(),p=reviewPacket(r);
 assert.equal(p.plan.constraints,r.plan.constraints);assert.equal(p.plan.scriptBasis,r.plan.scriptBasis);
 assert.equal(p.evidence[0].limitations,r.evidence[0].limitations);assert.equal(p.evidence[0].sha256,undefined);
 assert.equal(p.plan.paths,undefined);assert.deepEqual(p.plan.selected,r.plan.paths.find(x=>x.id===r.plan.selected));
 assert.ok(bytes(p)<bytes(r));
});
