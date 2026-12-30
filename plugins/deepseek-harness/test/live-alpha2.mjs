// Opt-in real-host contract. Never loads the user's desktop profile.
// Usage: node test/live-alpha2.mjs -- <dsh executable> [fixed CLI prefix args...]
// Desktop: set AVD_DSH_ELECTRON=1; pass Electron executable and .../lib/bin.js.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, isAbsolute } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { npm, packBundle, manifest as currentManifest, knowledgeRoot, repoRoot } from '../scripts/pack-bundle.mjs';
import { extractScript } from './contract.mjs';
import { plan,evidence,ready,revise,complex } from './alpha2-fixtures.mjs';
import { localModel } from './local-model.mjs';

const baseline=process.env.AVD_BASELINE_ALPHA2==='1',production=process.env.AVD_LIVE_PRODUCTION==='1',creative=process.env.AVD_LIVE_CREATIVE==='1',dialogue=process.env.AVD_LIVE_DIALOGUE==='1';
if(Number(baseline)+Number(production)+Number(creative)+Number(dialogue)>1)throw Error('Choose one live contract mode');
const manifest=baseline?{...currentManifest,version:'1.1.0-alpha.2'}:currentManifest;
const separator=process.argv.indexOf('--',2);
if(separator<0||!process.argv[separator+1]){
 console.error('Usage: node test/live-alpha2.mjs -- <actual DSH executable> [fixed CLI prefix arguments]');process.exit(2);
}
const [command,...prefix]=process.argv.slice(separator+1);
const root=mkdtempSync(join(tmpdir(),'avd-live-contract-')),home=join(root,'home'),project=join(root,'project'),logs=join(root,'logs'),profile='avd-contract';
for(const d of [home,project,logs])mkdirSync(d);
console.log('Isolated test root (local evidence; do not publish raw logs): '+root);
const env={...process.env};
for(const k of Object.keys(env))if(/^DSH_|API_KEY|TOKEN|SECRET|PASSWORD|^ELECTRON_RUN_AS_NODE$/i.test(k))delete env[k];
env.DSH_HOME=home;env.AVD_LOCAL_TEST_KEY='avd-local-test-not-a-secret';
if(process.env.AVD_DSH_ELECTRON==='1')env.ELECTRON_RUN_AS_NODE='1';
const run=(label,args,allowFailure=false)=>new Promise((resolve,reject)=>{
 const child=spawn(command,[...prefix,...args],{cwd:project,env,shell:false,windowsHide:true,stdio:['ignore','pipe','pipe']});
 let stdout='',stderr='',expired=false;
 const timer=setTimeout(()=>{expired=true;child.kill();child.stdout.destroy();child.stderr.destroy();reject(new Error(label+' timed out; inspect isolated test directory: '+root));},120000);
 child.stdout.setEncoding('utf8');child.stderr.setEncoding('utf8');child.stdout.on('data',b=>stdout+=b);child.stderr.on('data',b=>stderr+=b);
 child.on('error',e=>{clearTimeout(timer);reject(e);});
 child.on('close',(code)=>{
  clearTimeout(timer);writeFileSync(join(logs,label+'.stdout.log'),stdout);writeFileSync(join(logs,label+'.stderr.log'),stderr);
  writeFileSync(join(logs,label+'.meta.json'),JSON.stringify({pid:child.pid,code,expired},null,2));
  if(expired||(!allowFailure&&code!==0))return reject(new Error(label+' failed (code '+code+'); see local logs'));
  resolve({stdout,stderr,code,pid:child.pid});
 });
});
const profileArgs=['--profile',profile];
const profileRoot=join(home,'profiles',profile);
const statePath=join(project,'.director','state-v2.json');
const readState=()=>existsSync(statePath)?JSON.parse(readFileSync(statePath,'utf8')):null;
let server;
try{
 const version=await run('version',['--version']);
 // Do not treat a similar prerelease or later stable version as validated.
 const output=version.stdout.trim();
 assert.match(output,/(?:^|\s|v)0\.4\.0-rc\.1(?:\s|$)/,'Unsupported real DSH version: '+output);
 const bundle=baseline?{file:join(repoRoot,'dist','ai-video-director-dsh-1.1.0-alpha.2.tgz')}:packBundle(join(root,'packages'));
 await run('init-profile',[...profileArgs,'--from-default-profile','headless','--dump-config']);
 await run('managed-install',['plugin','--profile',profile,'add',bundle.file,'--offline']);
 const profileManifest=JSON.parse(readFileSync(join(profileRoot,'package.json'),'utf8'));
 assert.ok(profileManifest.dsh.profile.bundles.includes(manifest.name),'bundle not registered by real plugin manager');
 const installed=JSON.parse(readFileSync(join(profileRoot,'node_modules',manifest.name,'package.json'),'utf8'));
 assert.equal(installed.version,manifest.version);assert.equal(installed.engines.dsh,manifest.engines.dsh);
 const disabled=await run('installed-disabled',[...profileArgs,'--dump-config']);
 const row=(yaml,id)=>yaml.split(/\r?\n/).slice(yaml.split(/\r?\n/).findIndex(l=>l.trim()==='- id: '+id)).join('\n').split(/\n(?=- id: |# == )/)[0];
 assert.ok(disabled.stdout.includes('- id: ai-video-director-alpha'),'bundle patch missing');
 assert.match(row(disabled.stdout,'ai-video-director-alpha'),/disabled:\s*true/);
 // Override only the existing bundle row. No raw plugin insert or direct import.
 const ffmpeg=process.env.AVD_FFMPEG??(process.platform==='win32'?'':spawnSync('which',['ffmpeg'],{encoding:'utf8'}).stdout.trim());
 const ffprobe=process.env.AVD_FFPROBE??'ffprobe';
 assert.ok(isAbsolute(ffmpeg)&&existsSync(ffmpeg),'Set AVD_FFMPEG to the actual absolute ffmpeg executable');
 const clipArgs=['-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=gray:s=64x64:r=12','-t','0.5','-an','-c:v','mpeg4','-n'];
 const make=(args)=>{const r=spawnSync(ffmpeg,args,{cwd:project,encoding:'utf8',timeout:15000});assert.equal(r.status,0,r.stderr);};
 make(['-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=gray:s=64x64','-frames:v','1','-threads','1','probe.png']);
 make([...clipArgs,'previs.mp4']);
 const cfg={projectRoot:project.replaceAll('\\','/'),probe:true,renderTools:['avd_probe_render'],ffprobePath:ffprobe,renderJobs:[{id:'fixture',executable:ffmpeg,args:[...clipArgs,'final.mp4'],output:'final.mp4',kind:'delivery',timeoutMs:15000}]};
 if(production){
  mkdirSync(join(project,'renders'));Object.assign(cfg,{probe:false,renderTools:[],renderJobs:[],ffmpegPath:ffmpeg,requireManagedDelivery:true,
   renderProfiles:[{id:'preview',role:'previs',kind:'frame',extension:'png',executable:ffmpeg,args:['-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=gray:s=64x64','-frames:v','1','-threads','1','-n','{output}'],outputDir:'renders',timeoutMs:15000},
    {id:'final',role:'delivery',extension:'mp4',executable:ffmpeg,args:[...clipArgs,'{output}'],outputDir:'renders',timeoutMs:15000}],
   shellPolicy:{mode:'guard',tools:[{name:'bash',field:'command'}],signatures:[['ffmpeg','-hide_banner']]}});
 }
 writeFileSync(join(profileRoot,'cordis.patch.yml'),'- id: ai-video-director-alpha\n  disabled: false\n  config: '+JSON.stringify(cfg)+'\n');


 // An isolated synthetic answerer exercises the real native blocking API, not human sign-off.
 // It is generated only in this test's temporary directory, never included in the release bundle.
 const replyFile=join(root,'scripted-answer.json');
 if(dialogue){
  const testRoot=join(root,'synthetic-question-provider'),testName='avd-contract-synthetic-question-provider';
  mkdirSync(testRoot);
  writeFileSync(join(testRoot,'package.json'),JSON.stringify({name:testName,version:'1.0.0',type:'module',main:'index.mjs',files:['index.mjs','cordis.patch.yml'],engines:{dsh:'0.4.0-rc.1'},dsh:{bundle:{patch:'./cordis.patch.yml'}}}));
  writeFileSync(join(testRoot,'index.mjs'),`import {readFileSync} from 'node:fs';
export const inject=['userQuestions'];
export function apply(ctx,config){
 ctx.on('user-questions/request',async (request,next)=>{
  if(!request.agent||request.questions.length!==1||!request.questions[0].id.startsWith('avd-'))return next();
  const q=request.questions[0],r=JSON.parse(readFileSync(config.replyFile,'utf8'));
  if(q.intent||q.options?.length!==3||Array.from(q.header+q.question+q.detail).length>100)throw Error('Unexpected conversational question shape');
  return {answers:[{id:q.id,selected:r.selected??[],...(r.custom?{custom:r.custom}:{})}]};
 });
}`);
  writeFileSync(join(testRoot,'cordis.patch.yml'),'- insert:\n    - id: avd-contract-synthetic-answerer\n      name: '+testName+'\n      disabled: true\n');
  const [packed]=JSON.parse(npm(['pack','--offline','--ignore-scripts','--json','--pack-destination',testRoot],{cwd:testRoot}));
  await run('test-answerer-install',['plugin','--profile',profile,'add',join(testRoot,packed.filename),'--offline']);
  writeFileSync(join(profileRoot,'cordis.patch.yml'),'- id: ai-video-director-alpha\n  disabled: false\n  config: '+JSON.stringify(cfg)+'\n- id: avd-contract-synthetic-answerer\n  disabled: false\n  config: '+JSON.stringify({replyFile})+'\n');
 }

 // Negative control: install a harmless synthetic bundle requiring an incompatible DSH.
 const wrong=join(root,'engine-probe');mkdirSync(wrong);
 const wrongName='avd-contract-engine-probe';
 writeFileSync(join(wrong,'package.json'),JSON.stringify({name:wrongName,version:'1.0.0',type:'module',main:'index.mjs',files:['index.mjs','cordis.patch.yml'],engines:{dsh:'0.0.0'},dsh:{bundle:{patch:'./cordis.patch.yml'}}}));
 writeFileSync(join(wrong,'index.mjs'),'export function apply(){throw new Error("Incompatible contract sentinel must never load");}\n');
 writeFileSync(join(wrong,'cordis.patch.yml'),'- insert:\n    - id: avd-incompatible-sentinel\n      name: '+wrongName+'\n');
 const [badPack]=JSON.parse(npm(['pack','--offline','--ignore-scripts','--json','--pack-destination',wrong],{cwd:wrong}));
 const badProfile='avd-version-contract';
 await run('init-incompatible-profile',['--profile',badProfile,'--from-default-profile','headless','--dump-config']);
 const badInstall=await run('incompatible-install',['plugin','--profile',badProfile,'add',join(wrong,badPack.filename),'--offline'],true);
 const badDump=await run('incompatible-dump',['--profile',badProfile,'--dump-config'],true);
 const badText=badInstall.stdout+'\n'+badInstall.stderr+'\n'+badDump.stdout+'\n'+badDump.stderr;
 assert.match(badText,/incompatible.version|incompatib(?:le|ility)|engines\.dsh|does not satisfy|requires.*0\.0\.0/i,'negative control must report version incompatibility, not just a generic install failure');
 assert.match(badText,/0\.0\.0/,'version refusal must identify the deliberately unsupported version');
 assert.ok(badInstall.code!==0||badDump.code!==0||!badDump.stdout.includes('- id: avd-incompatible-sentinel'),'incompatible bundle activated');
 assert.ok(!badDump.stdout.includes('- id: avd-incompatible-sentinel'),'incompatible bundle row present');

 server=await localModel({independentReview:ready});
 const modelPatch=join(root,'model.patch.yml');
 writeFileSync(modelPatch,`- insert:
    - id: llm-pi-ai-avd-local-test
      name: '@deepseek-ai/dsh-llm-pi-ai/provider'
      config:
        provider: avdlocal
        displayName: AVD Deterministic Local Test Model
        apiKeyEnv: AVD_LOCAL_TEST_KEY
        api: openai-completions
        baseURL: http://127.0.0.1:${server.port}/v1
        models:
          - id: avd-test-model
            name: AVD Test Model
- id: agent-default-model
  config:
    provider: avdlocal
    model: avd-test-model
`);
 const base=[...profileArgs,'--patch',modelPatch];
 const composed=await run('enabled-config',[...base,'--dump-config']);
 assert.ok(composed.stdout.includes('- id: ai-video-director-alpha'));
 assert.doesNotMatch(row(composed.stdout,'ai-video-director-alpha'),/disabled:\s*true/);
 const pids=new Set();let session,calls=0,denied=0,rendered=0,sampled=0;
 const complexPlan={...complex,risks:[...complex.risks,{id:'motion',segment:'s1',kind:'clip',question:'Test dynamic metadata'}]};
 const clip={items:[{path:'previs.mp4',kind:'clip',segment:'s1',riskIds:['motion'],coverage:'0–0.5s synthetic clip',observed:'ffprobe metadata only',limitations:'No continuous perception'}]};
 const step=(tool,args={},error=null)=>({tool,arguments:args,error});
 const probeStep=(error=null)=>step('avd_probe_render',{},error);
 let phases=[
  {id:'alpha2-01-planning',steps:[step('director_status'),probeStep('No director plan'),step('director_begin',{...complexPlan,paths:plan.paths},'creative paths'),step('director_begin',complexPlan),probeStep('No representative'),step('director_submit_previs',evidence()),probeStep('Missing risk evidence: motion')]},
  {id:'alpha2-02-review',steps:[step('director_submit_previs',clip),probeStep('ready review'),step('director_review',{method:'self',review:ready}),probeStep('Native human decision'),step('director_review',{method:'independent'}),probeStep()]},
  {id:'alpha2-03-render-final',steps:[step('avd_render',{jobId:'fixture'}),step('director_submit_delivery',{files:['final.mp4'],verified:'Actual video metadata, mechanical test',unverified:'No human or perceptual assessment',knownIssues:'Synthetic footage only'}),step('director_human_decision',{type:'final',reason:'Headless has no human provider; must not accept'},'no user-questions answerer'),step('director_status')]},
  {id:'alpha2-04-tamper',tamper:true,steps:[probeStep('Evidence changed or missing'),step('director_status')]},
  {id:'alpha2-05-stop',restore:true,steps:[step('director_begin',{...plan,intent:'Revised test direction'}),step('director_submit_previs',evidence()),step('director_review',{method:'self',review:revise}),step('director_record_fix',{issueId:'issue1',type:'local',outcome:'no-improvement',segments:['s1'],note:'First mechanical iteration'}),step('director_submit_previs',evidence()),step('director_review',{method:'self',review:revise}),step('director_record_fix',{issueId:'issue1',type:'local',outcome:'no-improvement',segments:['s1'],note:'Second mechanical iteration'}),probeStep('Stopped')]},
  {id:'alpha2-06-resume-block',steps:[step('director_status'),probeStep('Stopped'),step('director_begin',plan,'stopped')]}
 ];
 if(!baseline&&!production&&!creative&&!dialogue)phases.push({id:'alpha21-07-knowledge-details',steps:[step('director_knowledge',{module:'workflow',ruleIds:['WF06.03']}),step('director_status',{view:'issues',segment:'s1'}),step('director_status',{view:'metrics'})]});
 if(production){
  const shell={description:'Render synthetic external test clip',command:'"'+ffmpeg.replaceAll('\\','/')+'" '+clipArgs.join(' ')+' external.mp4',timeoutMs:15000};
  const managed='renders/final-r1-a.mp4',previs='renders/preview-r1-a.png';
  const deliveryArgs=files=>({files,verified:'Actual video metadata only',unverified:'No viewing or audio perception',knownIssues:'Synthetic fixture'});
  phases=[
   {id:'alpha3-01-native-shell-gate',steps:[step('director_status'),step('avd_render_version',{profileId:'final',version:'a'},'No director plan'),step('bash',shell,'No director plan'),step('bash',{description:'Read harmless mechanical test text',command:'printf AVD_OK'}),step('avd_render_previs',{profileId:'preview',version:'a'},'Invalid profile')]},
   {id:'alpha3-02-preview-and-production',steps:[step('director_begin',plan),step('avd_render_previs',{profileId:'preview',version:'a'}),step('avd_render_version',{profileId:'final',version:'a'},'No representative'),step('director_submit_previs',evidence(previs)),step('director_review',{method:'self',review:ready}),step('bash',shell),step('avd_render_version',{profileId:'final',version:'a'}),step('avd_render_version',{profileId:'final',version:'b'}),step('avd_render_version',{profileId:'final',version:'a'},'Refuse overwrite')]},
   {id:'alpha3-03-provenance-and-samples',steps:[step('director_submit_delivery',deliveryArgs(['external.mp4']),'requires current managed'),step('director_sample_media',{source:managed,times:[0.1,0.3]}),step('director_sample_media',{source:managed,times:[0.1,0.3]}),step('director_submit_delivery',deliveryArgs([managed])),step('director_human_decision',{type:'final',reason:'Headless native approval must fail'},'no user-questions answerer'),step('director_status',{view:'approval'}),step('director_production_report')]},
   {id:'alpha3-04-tampered-output',tamperDelivery:true,steps:[step('director_production_report'),step('director_human_decision',{type:'final',reason:'Tampered output must not be accepted'},'Current actual delivery')]},
  ];
 }
 if(creative){
  const product={...plan,medium:'3d',intent:'Product teaser, supplied PC model (synthetic brief)',paths:[{id:'object',expression:'Silhouette revealed by light and separate auxiliary stage',tradeoff:'Low-cost representative visual tests'}],artDirection:'Controlled light, faithful product identity',creativeStudy:[{segment:'s1',basis:'Synthetic brief only; actual model not perceived',change:'Reveal silhouette and readable edge through light',implementation:'Candidate Blender area light and separate geometry, availability unverified',test:'Two rendered frames and short lighting-change segment; fixture only'}]};
  phases=[
   {id:'alpha4-01-creative-discovery',steps:[step('director_creative',{medium:'3d',goal:'product',engine:'blender'}),step('director_creative',{medium:'3d',goal:'product',engine:'blender',channel:'effect'}),probeStep('No director plan'),step('director_begin',product),probeStep('No representative')]},
   {id:'alpha4-02-creative-recovery',steps:[step('director_status',{view:'plan',segment:'s1'}),step('director_submit_previs',evidence()),step('director_review',{method:'self',review:ready}),probeStep(),step('director_status')]},
   {id:'alpha4-03-domain-neutral',steps:[
    step('director_creative',{medium:'live',goal:'document',topic:'documentary',engine:'live'}),
    step('director_creative',{medium:'mg',goal:'narrative',topic:'history',engine:'remotion'}),
    step('director_creative',{medium:'generated',goal:'narrative',topic:'fiction',engine:'generated'}),
    step('director_creative',{medium:'3d',goal:'persuade',topic:'brand',engine:'blender'}),
    step('director_creative',{medium:'mg',goal:'open',topic:'experimental land art collage',engine:'generic'}),
    probeStep()]},
  ];
 }
 if(dialogue){
  const p={...plan,humanCheckpoint:true,checkpointReason:'Synthetic human checkpoint'},decision=step('director_human_decision',{type:'previs',reason:'Synthetic native question contract'});
  phases=[
   {id:'alpha42-01-feedback',reply:{custom:'太暗了'},steps:[step('director_begin',p),step('director_submit_previs',evidence()),step('director_review',{method:'self',review:ready}),decision,probeStep('Native human feedback')]},
   {id:'alpha42-02-repair',reply:{custom:'可以'},repair:true,steps:[]},
   {id:'alpha42-03-final-conditional',reply:{custom:'可以，但是还没看完'},steps:[step('avd_render',{jobId:'fixture'}),step('director_submit_delivery',{files:['final.mp4'],verified:'Synthetic file metadata',unverified:'No actual human playback',knownIssues:'Synthetic fixture'}),step('director_human_decision',{type:'final',reason:'Conditional text is not final approval'}),probeStep('Native human feedback')]},
   {id:'alpha42-04-final-explicit',reply:{selected:['确认验收']},steps:[step('director_human_decision',{type:'final',reason:'Synthetic explicit answer, not human sign-off'}),probeStep('Accepted version is frozen')]},
  ];
 }
 const originalFrame=readFileSync(join(project,'probe.png'));
 for(const s of phases){
  if(dialogue&&s.reply)writeFileSync(replyFile,JSON.stringify(s.reply));
  if(s.repair){
   const pending=readState().pendingFeedback;assert.ok(pending);
   const other=join(project,'revised.png');make(['-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=white:s=64x64','-frames:v','1','-threads','1',other]);
   s.steps=[step('director_status'),step('director_record_fix',{issueId:pending.id,type:'local',outcome:'improved',segments:['s1'],note:'Synthetic changed actual frame'}),step('director_submit_previs',evidence('revised.png')),step('director_review',{method:'self',review:{...ready,resolvedIssueIds:[pending.id]}}),step('director_human_decision',{type:'previs',reason:'Synthetic explicit confirmation'}),probeStep()];
  }
  if(s.tamperDelivery){const f=join(project,'renders','final-r1-a.mp4');writeFileSync(f,Buffer.concat([readFileSync(f),Buffer.from([1])]));}
  if(s.tamper){const mutated=Buffer.from(originalFrame);mutated[30]^=1;writeFileSync(join(project,'probe.png'),mutated);}
  if(s.restore)writeFileSync(join(project,'probe.png'),originalFrame);
  const script={id:s.id,final:'AVD_TEST_DONE '+s.id,steps:s.steps.map(({tool,arguments:args})=>({tool,arguments:args}))};
  const task='Deterministic mechanical test. Follow AVD_TEST_SCRIPT exactly. AVD_TEST_SCRIPT '+JSON.stringify(script);
  const r=await run(s.id,[...base,'--json',...(session?['--session-id',session]:[]),task]);
  const events=r.stdout.trim().split(/\r?\n/).filter(Boolean).map(JSON.parse);
  const sid=events.find(e=>e.type==='session')?.sessionId;assert.ok(sid);if(session)assert.equal(sid,session);else session=sid;
  const finished=events.find(e=>e.type==='final');assert.equal(finished?.reason?.kind,'completed');assert.equal(finished?.text,script.final);
  const tc=events.filter(e=>e.type==='tool_call'),tr=events.filter(e=>e.type==='tool_result');
  assert.equal(tc.length,s.steps.length,s.id);assert.equal(tr.length,tc.length);
  for(let i=0;i<tc.length;i++){
   const x=s.steps[i],c=tc[i],a=tr[i];assert.equal(c.tool,x.tool);assert.deepEqual(c.input,x.arguments);assert.equal(a.callId,c.callId);
   if(x.error){assert.equal(a.status,'error',s.id+' '+c.tool+': '+a.result);assert.ok(a.result.toLowerCase().includes(x.error.toLowerCase()),a.result);if(c.tool==='avd_probe_render'||production&&['bash','avd_render_version'].includes(c.tool)&&/No director plan|No representative/.test(x.error))denied++;}
   else{assert.equal(a.status,'completed',s.id+' '+c.tool+': '+a.result);if(c.tool==='avd_probe_render')assert.equal(JSON.parse(a.result).executed,true);if(['avd_render','avd_render_version','avd_render_previs'].includes(c.tool))rendered++;if(c.tool==='director_sample_media'){const v=JSON.parse(a.result);assert.equal(v.frames.length,2);assert.ok(v.frames.every(f=>existsSync(join(project,f.path))));assert.ok(existsSync(join(project,v.manifestPath)));assert.equal(v.reused,sampled>0);sampled++;}if(c.tool==='director_knowledge'){const result=JSON.parse(a.result);assert.match(result.content,/^- \*\*WF06.03 /);assert.equal(result.content.split('\n').length,1);}if(!baseline&&c.tool==='director_status'&&!x.arguments.view){const result=JSON.parse(a.result);assert.ok(!result.state);assert.ok(result.phase);}}
  }
  calls+=tc.length;pids.add(r.pid);
  const disk=readState();
  if(s.id==='alpha3-01-native-shell-gate')assert.ok(!existsSync(join(project,'external.mp4')));
  if(s.id==='alpha3-02-preview-and-production'){assert.equal(disk.outputHistory.length,3);assert.ok(existsSync(join(project,'external.mp4')));assert.equal(disk.outputHistory.filter(x=>x.role==='delivery').length,2);}
  if(s.id.startsWith('alpha3-03')||s.id.startsWith('alpha3-04')){
   const report=JSON.parse(tr[ s.steps.findIndex(x=>x.tool==='director_production_report') ].result);
   if(s.id.startsWith('alpha3-03')){const approval=JSON.parse(tr[s.steps.findIndex(x=>x.tool==='director_status'&&x.arguments.view==='approval')].result).report;assert.equal(approval.type,'final');const {header,question,detail}=approval.presentation;assert.ok(Array.from(header+question+detail).length<=100);assert.match(detail,/详情#/);}
   assert.equal(report.nativeResultObserver,true);assert.ok(report.journal.counts['shell-denied']>=1);assert.ok(report.journal.counts['tool-completed']>=1);
   assert.equal(report.currentDelivery[s.tamperDelivery?'stale-file':'managed-current'],1);assert.equal(disk.accepted,null);
  }
  if(s.id==='alpha4-01-creative-discovery'){const a=JSON.parse(tr[0].result),fx=JSON.parse(tr[1].result);assert.deepEqual(a.cards.map(c=>c.channel),['light','space','action']);assert.match(a.cards[0].implementation,/Area Light/);assert.equal(fx.cards[0].id,'motivated-fx');assert.match(fx.cards[0].implementation,/Compositor/);assert.equal(disk.plan.creativeStudy.length,1);}
  if(s.id==='alpha4-02-creative-recovery'){const a=JSON.parse(tr[0].result);assert.deepEqual(a.plan.creativeStudy,disk.plan.creativeStudy);assert.match(a.plan.creativeStudy[0].basis,/not perceived/);assert.equal(disk.accepted,null);}
  if(s.id==='alpha4-03-domain-neutral'){
   const result=tr.slice(0,5).map(x=>JSON.parse(x.result));
   assert.ok(result[0].cards.some(c=>c.id==='observational-detail'));
   assert.ok(result[1].cards.some(c=>c.id==='memory-objects'));
   assert.ok(result[2].cards.some(c=>c.id==='character-choice'));
   assert.ok(result[3].cards.some(c=>c.id==='values-in-action'));
   assert.equal(result[4].topic,'general');assert.equal(result[4].topicFallback,true);
   assert.ok(result.every(v=>v.cards.every(c=>!['light-reveal','occlusion','object-action','macro-focus','stage-architecture','material-response','match-cut','parallax','stillness','practical-reveal'].includes(c.id))));
   assert.equal(disk.revision,1);assert.equal(disk.accepted,null);
  }
  if(s.id==='alpha42-01-feedback'){assert.equal(disk.pendingFeedback.feedback,'太暗了');assert.equal(disk.preApproval,null);assert.equal(disk.stopped,null);}
  if(s.id==='alpha42-02-repair'){assert.equal(disk.pendingFeedback,undefined);assert.ok(disk.preApproval);assert.equal(disk.issues[0].attempts.length,1);}
  if(s.id==='alpha42-03-final-conditional'){assert.equal(disk.pendingFeedback.feedback,'可以，但是还没看完');assert.equal(disk.accepted,null);}
  if(s.id==='alpha42-04-final-explicit'){assert.ok(disk.accepted);assert.equal(disk.pendingFeedback,undefined);}
  if(s.id==='alpha2-02-review'){assert.equal(disk.review.origin,'independent');assert.ok(disk.review.reviewer);}
  if(s.id==='alpha2-03-render-final'){assert.equal(disk.accepted,null);assert.equal(disk.delivery.files[0].media.width,64);assert.ok(existsSync(join(project,'final.mp4')));}
  if(s.id==='alpha2-05-stop'||s.id==='alpha2-06-resume-block'){assert.equal(disk.issues[0].attempts.length,2);assert.ok(disk.stopped);}
  writeFileSync(join(logs,s.id+'.state.json'),JSON.stringify(disk,null,2));
  console.log('PASS '+s.id);
 }
 assert.equal(pids.size,phases.length);assert.equal(rendered,creative?0:production?3:1);assert.equal(server.reviewRequests.length,production||creative||dialogue?0:1);
 const scripted=server.requests.filter(b=>extractScript(b.messages));
 assert.ok(scripted.length>=calls+phases.length);
 assert.ok(scripted.every(b=>!JSON.stringify(b).includes('\ufffd')));
 assert.ok(scripted.some(b=>JSON.stringify(b.messages).includes(baseline?'### SKILL.md':'AI Video Director V1.1 Alpha 4')));
 if(!baseline)assert.ok(scripted.every(b=>!JSON.stringify(b.messages).includes('### SKILL.md')));
 const comparable=scripted.filter(b=>extractScript(b.messages)?.script.id.startsWith(creative?'alpha4-':production?'alpha3-':dialogue?'alpha42-':'alpha2-'));
 const size=v=>Buffer.byteLength(JSON.stringify(v),'utf8'),total=(a,fn)=>a.reduce((n,x)=>n+fn(x),0);
 const payload={requestCount:comparable.length,requestBodyBytes:total(comparable,size),messageBytes:total(comparable,b=>size(b.messages)),toolDefinitionBytes:total(comparable,b=>size(b.tools??[])),reviewRequestBodyBytes:total(server.reviewRequests,size)};
 if(!baseline&&!production&&!creative&&!dialogue)assert.equal(comparable.length,36);
 if(creative){assert.equal(comparable.length,19);assert.ok(comparable.some(b=>JSON.stringify(b.messages).includes('Director evidence review')||JSON.stringify(b.messages).includes('创意辅助')));}
 const summary={status:'passed',dsh:manifest.engines.dsh,bundle:manifest.version,production,creative,dialogue,managedInstall:true,installedDisabled:true,incompatibleBundleRefused:true,scenarios:phases.length,pids:pids.size,calls,denied,actualRenderJobs:rendered,sampleCalls:sampled,independentReviewRequests:server.reviewRequests.length,humanFinalAccepted:false,syntheticNativeFinalAccepted:dialogue,requests:scripted.length,payload,limits:'Deterministic local test model, synthetic 64x64 video. Real tool/child/process/file gates, no artistic assessment or positive real human sign-off.'};
 writeFileSync(join(root,'summary.json'),JSON.stringify(summary,null,2));console.log(JSON.stringify(summary,null,2));
}catch(e){writeFileSync(join(root,'summary.json'),JSON.stringify({status:'failed',error:String(e)},null,2));console.error(e);process.exitCode=1;}
finally{if(server){writeFileSync(join(logs,'model-requests.json'),JSON.stringify(server.requests));writeFileSync(join(logs,'review-requests.json'),JSON.stringify(server.reviewRequests));await server.close();}console.log('Private local evidence: '+root);}
