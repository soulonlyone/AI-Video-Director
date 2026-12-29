import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createDirector} from '../alpha2-core.mjs';
import {apply} from '../alpha3-entry.mjs';
import {createShellPolicy,createJournal,loadProfiles,shortApproval} from '../alpha3-production.mjs';
import {plan,evidence,ready} from './alpha2-fixtures.mjs';
import {fixturePng} from './contract.mjs';
const knowledgeRoot=fileURLToPath(new URL('../../../ai-video-director/',import.meta.url));
const signal=new AbortController().signal;
function root(t){
 const projectRoot=mkdtempSync(join(tmpdir(),'avd-alpha3-'));t.after(()=>rmSync(projectRoot,{recursive:true,force:true}));mkdirSync(join(projectRoot,'renders'));return projectRoot;
}
const policy={mode:'guard',tools:[{name:'bash',field:'command'},{name:'terminal_send',field:'text'}],signatures:[['ffmpeg','-hide_banner'],['hyperframes','render'],['blender','-b']]};
const deliver=files=>({files,verified:'Actual file only',unverified:'No continuous viewing/listening',knownIssues:'Mechanical fixture'});
function ffmpegPath(){return process.env.AVD_FFMPEG??(process.platform==='win32'?'':spawnSync('which',['ffmpeg'],{encoding:'utf8'}).stdout.trim());}
const ffprobe=process.env.AVD_FFPROBE??'ffprobe';
const clip=['-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=gray:s=64x64:r=24','-t','0.6','-an','-c:v','mpeg4','-n','{output}'];
const frame=['-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=gray:s=64x64','-frames:v','1','-threads','1','-n','{output}'];
function profiles(bin){return [
 {id:'preview',role:'previs',kind:'frame',extension:'png',executable:bin,args:frame,outputDir:'renders',timeoutMs:15000},
 {id:'final',role:'delivery',kind:'delivery',extension:'mp4',executable:bin,args:clip,outputDir:'renders',timeoutMs:15000}
];}
test('literal native shell detection is scoped, quoted paths supported, unknown configured arguments fail closed',()=>{
 const p=createShellPolicy(policy);
 assert.equal(p.classify({name:'bash',arguments:{command:'ls -la'}}),null);
 assert.equal(p.classify({name:'bash',arguments:{command:'ffmpeg -version'}}),null);
 for(const [name,key,command] of [['bash','command','cd project && ffmpeg -hide_banner -i a.mp4 output.mp4'],['bash','command','"C:\\Program Files\\Blender\\blender.exe" -b scene.blend'],['terminal_send','text','npx hyperframes render']]){
  assert.equal(p.classify({name,arguments:{[key]:command}}).type,'match');
 }
 assert.equal(p.classify({name:'read_file',arguments:{command:'ffmpeg -hide_banner'}}),null);
 assert.equal(p.classify({name:'bash',arguments:{command:'"unclosed'}}).type,'unknown');
 assert.equal(p.classify({name:'bash',arguments:{}}).type,'unknown');
 assert.equal(createShellPolicy(undefined).classify({name:'bash',arguments:{command:'ffmpeg -hide_banner'}}),null);
 assert.throws(()=>createShellPolicy({...policy,signatures:[['.*render.*','a b']]}),/Invalid shell policy/);
});
test('real gate reused for detected raw shell, managed-only rejects even after review; diagnostic events are local and compact',async t=>{
 const projectRoot=root(t),config={projectRoot,knowledgeRoot,probe:true,renderTools:['formal_render'],shellPolicy:policy};
 const tools=new Map(),rootAgent={id:'root'},child={id:'child'},exec={agent:rootAgent,signal,callId:'not-logged'};
 let guard,on;
 const ctx={tools:{register(x){tools.set(x.name,x)},guard(x){guard=x}},systemPrompt:{section(){}},subagents:{rootOf:()=>rootAgent},userQuestions:{ask(){throw Error('no user');}},on(name,fn){assert.equal(name,'tools/result');on=fn;}};
 apply(ctx,config);
 const shell={...exec,name:'bash',arguments:{command:'ffmpeg -hide_banner PRIVATE-PROJECT-DATA'}};
 assert.match(guard(shell),/No director plan/);assert.equal(guard({...exec,name:'bash',arguments:{command:'ls'}}),undefined);
 assert.match(guard({...shell,agent:child}),/delegated/);
 const c=createDirector(config);c.begin(plan);writeFileSync(join(projectRoot,'probe.png'),fixturePng);c.submit(evidence());c.putReview(ready,'self');
 assert.equal(guard(shell),undefined);on(shell,{isError:false});
 assert.match(guard({...shell,arguments:{}}),/cannot inspect/);
 const report=await tools.get('director_production_report').execute({},exec);assert.ok(report.journal.counts['shell-denied']>=2);assert.equal(report.journal.counts['tool-completed'],1);
 const log=readFileSync(join(projectRoot,'.director','production-events.jsonl'),'utf8');assert.doesNotMatch(log,/PRIVATE-PROJECT-DATA|not-logged|probe.png/);
 apply(ctx,{...config,shellPolicy:{...policy,mode:'managed-only'}});assert.match(guard(shell),/operator-managed/);
 assert.equal(guard({...exec,name:'read_file'}),undefined);
});
test('operator profiles restrict approved argv and paths',t=>{
 const projectRoot=root(t),internal=join(projectRoot,'.director'),bin=process.execPath;
 const base={id:'final',role:'delivery',kind:'delivery',extension:'mp4',executable:bin,args:['fixed.js','{output}'],outputDir:'renders'};
 assert.equal(loadProfiles({renderProfiles:[base]},projectRoot,internal).size,1);
 for(const bad of [{...base,args:['x']},{...base,args:['x{output}']},{...base,args:['{output}','{output}']},{...base,outputDir:'..'},{...base,role:'previs'},{...base,extension:'exe'}])assert.throws(()=>loadProfiles({renderProfiles:[bad]},projectRoot,internal));
});
test('real versioned previews and formal renders, strict provenance, frame extraction and stale output',async t=>{
 const bin=ffmpegPath();
 if(!isAbsolute(bin)||!existsSync(bin)||spawnSync(ffprobe,['-version']).status!==0){t.skip('ffmpeg/ffprobe unavailable; live contract requires them');return;}
 const projectRoot=root(t),config={projectRoot,knowledgeRoot,ffprobePath:ffprobe,ffmpegPath:bin,renderProfiles:profiles(bin),requireManagedDelivery:true};
 const c=createDirector(config);assert.match(c.gate('avd_render_version'),/No director plan/);
 await assert.rejects(c.renderVersion('preview','a','previs',signal),/Invalid profile/);
 c.begin(plan);await assert.rejects(c.renderVersion('final','a','delivery',signal),/No representative/);
 await assert.rejects(c.renderVersion('preview','../escape','previs',signal),/Invalid profile/);
 const prev=await c.renderVersion('preview','a','previs',signal);assert.equal(prev.role,'previs');assert.match(prev.output.path,/preview-r1-a\.png$/);
 assert.match(c.gate('avd_render_version'),/No representative/);c.submit(evidence(prev.output.path));c.putReview(ready,'self');
 assert.equal(c.gate('avd_render_version'),undefined);
 const r=await c.renderVersion('final','a','delivery',signal);assert.match(r.output.path,/final-r1-a\.mp4$/);
 await assert.rejects(c.renderVersion('final','a','delivery',signal),/Refuse overwrite/);
 const r2=await c.renderVersion('final','b','delivery',signal);assert.notEqual(r.output.path,r2.output.path);
 assert.equal(c.status().state.outputHistory.length,3);
 writeFileSync(join(projectRoot,'external.mp4'),readFileSync(join(projectRoot,r.output.path)));assert.throws(()=>c.delivery(deliver(['external.mp4'])),/requires current managed/);
 const sample=await c.sampleFrames({source:r.output.path,times:[0.1,0.3]},signal);
 assert.equal(sample.frames.length,2);assert.equal(sample.sourceSha256,r.output.sha256);assert.ok(sample.frames.every(f=>existsSync(join(projectRoot,f.path))));
 const m=JSON.parse(readFileSync(join(projectRoot,sample.manifestPath),'utf8'));assert.equal(m.sourceSha256,r.output.sha256);assert.match(m.limitations,/no playback/);
 const reused=await c.sampleFrames({source:r.output.path,times:[0.1,0.3]},signal);assert.equal(reused.reused,true);assert.equal(reused.manifestPath,sample.manifestPath);
 await assert.rejects(c.sampleFrames({source:r.output.path,times:[100]},signal),/within actual duration/);
 c.delivery(deliver([r.output.path]));assert.equal(c.productionSummary().currentDelivery[0].origin,'managed-current');
 const req=c.approvalRequest('final');const f=join(projectRoot,r.output.path);writeFileSync(f,Buffer.concat([readFileSync(f),Buffer.from([1])]));
 assert.equal(c.productionSummary().currentDelivery[0].origin,'stale-file');assert.throws(()=>c.applyHuman('final',req,true,{source:'mock'}),/Output changed/);
 assert.equal(createDirector(config).status().state.accepted,null);
});
test('local diagnostic report tolerates corrupted log lines without turning a denial into permission',t=>{
 const projectRoot=root(t),j=createJournal(projectRoot);j.record('gate-denied','avd_render_version');
 const p=join(projectRoot,'.director','production-events.jsonl');writeFileSync(p,readFileSync(p,'utf8')+'{bad\n');
 const r=createJournal(projectRoot).summary();assert.equal(r.counts['gate-denied'],1);assert.equal(r.malformed,1);
});

test('native actual approval card hard cap and direct full report lookup; long free-form reasoning never appears by default',async t=>{
 const projectRoot=root(t),config={projectRoot,knowledgeRoot,probe:true,renderTools:['formal_render']},agent={id:'root'},tools=new Map();let q,section;
 apply({tools:{register(x){tools.set(x.name,x)},guard(){}},systemPrompt:{section(x){section=x}},subagents:{rootOf:()=>agent},userQuestions:{async ask(x){q=x.questions[0];return {answers:[{id:q.id,selected:['确认此范围']}]};}}},config);
 const exec={agent,signal,callId:'mock'},invoke=(name,args)=>tools.get(name).execute(args,exec);
 await invoke('director_begin',{...plan,humanCheckpoint:true,checkpointReason:'User confirmation required'});
 writeFileSync(join(projectRoot,'probe.png'),fixturePng);await invoke('director_submit_previs',evidence());
 const unverified='无法审听完整声音。'.repeat(120)+'最终限制必须保留';await invoke('director_review',{method:'self',review:{...ready,unverified}});
 const reason='很长的导演报告。'.repeat(200);
 await invoke('director_human_decision',{type:'previs',reason});
 assert.ok(Array.from(q.header+q.question+q.detail).length<=100);assert.match(q.detail,/先看详情#/);assert.doesNotMatch(q.detail,/很长的导演报告|最终限制必须保留|sha256/);
 const reportId=q.detail.match(/详情#([a-f0-9]{8})/)[1],v=await invoke('director_status',{view:'approval',reportId});
 assert.equal(v.report.reason,reason);assert.equal(v.report.request.detail.review.unverified,unverified);
 assert.match(section.text(),/聊天附言最多一句/);
 await assert.rejects(invoke('director_status',{view:'approval',reportId:'../attack'}),/displayed approval/);
 const final=shortApproval('final',{revision:1,detail:{files:[{path:'renders/final.mp4'}],unverified:'无法听见配乐',knownIssues:'无其他已知问题'}},reason,'1234567890');
 assert.ok(Array.from(final.header+final.question+final.detail).length<=100);assert.match(final.detail,/无法听见配乐/);assert.match(final.detail,/final.mp4/);
 const change=shortApproval('change',{revision:1,detail:{before:'边界'.repeat(200),after:'更改'.repeat(200),modeBefore:'execution',modeAfter:'autonomous'}},reason,'1234567890');
 assert.ok(Array.from(change.header+change.question+change.detail).length<=160);assert.match(change.detail,/先看详情#/);
});
