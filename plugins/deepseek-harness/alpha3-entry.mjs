import {fileURLToPath} from 'node:url';
import {createDirector} from './alpha2-core.mjs';
import {randomUUID} from 'node:crypto';
import {createShellPolicy,createJournal,shortApproval} from './alpha3-production.mjs';
import {createKnowledge,knowledgeIds,statusViews,compactStatus,selectStatus,compactSection,reviewPacket,createMetrics} from './alpha21-context.mjs';
import {dialogueQuestion,dialogueChoices,interpretDialogue,isRoutine} from './alpha42-dialogue.mjs';
import {creativeConfig,creativeQuery,creativePrompt,planCue,studyPacket,media,goals,engines,channels,topics} from './alpha4-creative.mjs';
export const name='ai-video-director';
export const inject=['tools','systemPrompt','userQuestions','subagents'];
const string=description=>({type:'string',description});
const enumOf=(...values)=>({type:'string',enum:values});
const array=(items,minItems=0)=>({type:'array',items,minItems});
const object=(properties,required=Object.keys(properties))=>({type:'object',properties,required,additionalProperties:false});

const planSchema=object({
 medium:enumOf('mg','generated','3d','live'),mode:enumOf('collaborative','execution','autonomous'),
 complexity:enumOf('simple','complex'),complexityReason:string('Cost, uncertainty, reversibility; simple may choose one path'),
 intent:string('Viewer, content purpose and creative intent'),constraints:string('Locked facts, script, brand, rights and user authorization'),
 scriptBasis:string('Actual authoritative script/brief or chat source; do not invent facts'),sourceFiles:array(string('Existing project-relative authoritative file')),
 paths:array(object({id:string('Stable path ID'),expression:string('Substantive visual narrative approach'),tradeoff:string('Benefits, risks and feasibility')}),1),
 selected:string('Selected path ID'),selectionReason:string('Comparison and director recommendation'),artDirection:string('Concrete art language and visual effect, not palette-only'),soundDirection:string('Voice, sound and editing direction; state if silent'),
 segments:array(object({id:string('Stable segment ID'),purpose:string('Content and visual purpose'),continuity:string('Entry/exit visual, temporal and sound continuity')}),1),
 risks:array(object({id:string('Risk ID'),segment:string('Segment ID'),kind:enumOf('frame','clip','audio'),question:string('Specific risk to validate')})),
 creativeStudy:array(object({segment:string('Representative existing segment ID'),basis:string('Observed asset or brief feature and what is unverified (max 400 chars)'),change:string('What visible relationship changes and why (max 400 chars)'),implementation:string('Concrete feasible objects/light/camera/scene/action/effect/edit or intentional restraint, capability limits (max 400 chars)'),test:string('Lowest-cost actual proof and comparison criterion (max 300 chars)')})),
 humanCheckpoint:{type:'boolean',description:'True if existing authority, locked direction, high cost or collaborative direction requires user decision'},checkpointReason:string('Why this checkpoint is needed')
},['medium','complexity','complexityReason','intent','constraints','scriptBasis','paths','selected','selectionReason','artDirection','soundDirection','segments','risks']);
const reviewSchema=object({
 decision:enumOf('ready','revise','escalate'),findings:string('Evidence-grounded judgment. What changes for the viewer? Does it use actual subject/space/light/action and serve content? Intentional simplicity valid. State specific defects and one feasible local alternative, not stylistic quotas.'),verified:string('Exactly observed, method and range'),unverified:string('What was NOT perceived/verified'),
 issues:array(object({id:string('Stable issue ID; preserve existing ID'),segment:string('Segment ID or project'),symptom:string('Actual problem and cause'),recommendation:string('Scoped repair and validation')})),
 resolvedIssueIds:array(string('Current issue IDs explicitly resolved using evidence'))
},['decision','findings','verified','unverified','issues']);
function parseReview(result){
 if(result?.stopReason!=='completed')throw Error('Independent reviewer did not complete: '+(result?.stopReason??'unknown'));
 const raw=result.output.filter(b=>b.type==='text').map(b=>b.text).join('\n').trim();
 const cleaned=raw.replace(/^\s*```(?:json)?\s*/i,'').replace(/\s*```\s*$/,'');
 return JSON.parse(cleaned);
}
export function apply(ctx,config){
 const approvalStyle=config?.approvalStyle??'compact';if(!['compact','conversation'].includes(approvalStyle))throw Error('Invalid approvalStyle');
 const conversation=approvalStyle==='conversation';
 const creative=creativeConfig({...config,creativeAssist:config?.creativeAssist??'off'}),alpha4=config?.creativeAssist!==undefined;
 if(typeof ctx.tools?.guard!=='function'||typeof ctx.tools?.register!=='function'||typeof ctx.systemPrompt?.section!=='function'||typeof ctx.userQuestions?.ask!=='function'||typeof ctx.subagents?.rootOf!=='function')throw Error('Alpha 3 requires actual DSH tool, prompt, human-question and subagent services');
 const knowledgeRoot=config?.knowledgeRoot??fileURLToPath(new URL('../../ai-video-director/',import.meta.url));
 const core=createDirector({...config,knowledgeRoot}),knowledge=createKnowledge(knowledgeRoot),metrics=createMetrics(),policy=createShellPolicy(config?.shellPolicy),journal=createJournal(core.root);
 const output={schema:{type:'object'},render:(_args,v)=>{const text=JSON.stringify(v);metrics.tool(text);return [{type:'text',text}];}};
 const summarize=(v,showCue=false)=>{if(v?.state&&v.phase){metrics.stage(v.phase);const cue=alpha4&&showCue&&v.phase==='planning/previs'?planCue(v.state.plan,creative,v.state.issues.filter(i=>i.open).length):null;return {...compactStatus(v),...(cue?{creativeCue:cue}:{}),...(v.humanReply?{humanReply:v.humanReply}:{}),...(v.renderProfiles.length?{renderProfiles:v.renderProfiles.map(({id,role,kind})=>({id,role,kind}))}:{}),requireManagedDelivery:v.requireManagedDelivery};}return v;};
 function rootOnly(exec){if(!exec?.agent||ctx.subagents.rootOf(exec.agent)!==exec.agent)throw Error('Only the live root project agent may perform this action');return exec.agent;}
 function tool(name,description,parameters,execute,readOnly=false,compact=true){
  ctx.tools.register({name,description,parameters,output,async execute(args,exec){if(!readOnly)rootOnly(exec);const v=await execute(args,exec);return compact?summarize(v,['director_begin','director_request_plan_change'].includes(name)):v;}});
 }
 async function ask(exec,type,req,reason){
  const agent=rootOnly(exec),qid='avd-'+randomUUID(),approve='确认此范围',reject='要求修订或拒绝';
  if(typeof reason!=='string'||!reason.trim()||reason.length>6000)throw Error('Approval reason required (max 6000 characters; prefer concise recommendation)');
  const reportPath='.director/approval-'+qid.slice(4)+'.json';
  const natural=conversation&&isRoutine(type),presentation=natural?dialogueQuestion(type,req,qid.slice(4)):shortApproval(type,req,reason,qid.slice(4));
  const choices=natural?dialogueChoices(type):null;
  const question=natural?{id:qid,...presentation,options:[{label:choices.approve},{label:choices.revise},{label:choices.pause}]}:{id:qid,...presentation,options:[{label:approve,description:'当前版本'},{label:reject,description:'调整或停止'}],intent:{kind:'approval',approve,reject}};
  core.saveApprovalReport(qid,{type,request:req,reason,presentation,createdAt:new Date().toISOString()});
  metrics.approval(JSON.stringify(presentation));
  const answer=await ctx.userQuestions.ask({agent,signal:exec.signal,questions:[question]});
  exec.signal?.throwIfAborted();
  let response;
  if(natural)response=interpretDialogue(type,answer,qid);
  else{
   const record=answer?.answers?.find(a=>a.id===qid);if(!record||record.selected?.length!==1||record.custom||![approve,reject].includes(record.selected[0]))throw Error('No explicit native human decision; no approval recorded');
   response={action:record.selected[0]===approve?'approve':'pause',value:record.selected[0]};
  }
  const receipt={source:'dsh-userQuestions.ask',questionId:qid,callId:String(exec.callId),sessionId:String(agent.id),decision:response.value,reportPath,at:new Date().toISOString()};
  return {accepted:response.action==='approve',action:response.action,feedback:response.feedback,receipt};
 }
 tool('director_status','Read compact status; explicit views recover exact project details. approval view opens report by ID, only if requested or necessary for informed scope. metrics counts plugin bytes.',object({view:enumOf(...statusViews,'approval'),segment:string('Optional stable segment ID for scoped plan/evidence/issues'),reportId:string('Optional displayed approval detail ID; only with approval view')},[]),a=>{
  if(a?.view==='metrics')return metrics.read();if(a?.view==='approval')return core.readApprovalReport(a.reportId);
  const s=core.status();metrics.stage(s.phase);const v=selectStatus(s,a??{});return !a?.view||a.view==='summary'?{...v,renderProfiles:s.renderProfiles,requireManagedDelivery:s.requireManagedDelivery,shellPolicy:policy.describe()}:v;
 },true,false);
 tool('director_knowledge','Read one authoritative V1.0 module or exact rule IDs when needed; do not reread available context.',object({module:enumOf(...knowledgeIds),ruleIds:array(string('Exact rule ID, e.g. WF06.03'))},['module']),a=>knowledge.read(a.module,a.ruleIds),true,false);
 if(alpha4&&creative!=='off')tool('director_creative','Get 2–4 original craft options by medium, creative goal, optional subject topic and actual tool family. Use once at a meaningful creative uncertainty; not a template, not a capability probe, no extra approval.',object({medium:enumOf(...media),goal:enumOf(...goals),topic:{type:'string',maxLength:64,description:'Optional topic hint: '+topics.join(', ')+'. Any other topic uses general; cross-topic references allowed.'},engine:enumOf(...engines),channel:enumOf(...channels),depth:enumOf('light','adaptive','guided'),ids:array(string('Optional 1–3 technique IDs; cross-media allowed'))},[]),a=>creativeQuery(a,creative,core.status().state.plan),true,false);
 tool('director_begin','Record director plan before previs; compare substantive visual mechanisms when complex. Use creativeStudy only for representative uncertainty, preserve locked content and issue budgets.',planSchema,a=>core.begin(a));
 tool('director_request_plan_change','Request a real human decision for changes to locked script, source, scope or autonomy; never grant via model text.',object({plan:planSchema,reason:string('Reason, impact, alternatives, cost')}),async(a,exec)=>{
  const req=core.changeRequest(a.plan),r=await ask(exec,'change',req,a.reason);
  if(!r.accepted)return {accepted:false,message:'Human denied protected change; existing plan preserved.'};
  return core.begin(a.plan,req.stamp,req.nextHash,r.receipt);
 });
 tool('director_submit_previs','Register actual representative frame/clip/audio artifacts with scope, risk IDs and honest observation limits. A still cannot prove motion or sound.',object({items:array(object({path:string('Existing project-relative artifact'),kind:enumOf('frame','clip','audio'),segment:string('Segment ID'),riskIds:array(string('Risk ID')),coverage:string('What segment/time/relationship this evidence covers'),observed:string('What actually observed'),limitations:string('Unverified perception or coverage')}),1)}),a=>core.submit(a));
 tool('director_review','Separate review of current evidence. Use independent for complex/high-risk; self if simple or unavailable. Only actual child result can receive independent provenance.',object({method:enumOf('self','independent'),review:reviewSchema},['method']),async(a,exec)=>{
  if(a.method==='self'){if(!a.review)throw Error('Self review requires evidence-grounded review');return core.putReview(a.review,'self',null,String(exec.agent.id));}
  if(a.method!=='independent'||a.review)throw Error('Independent review must not accept model-supplied verdict');
  const r=core.reviewRequest();
  if(typeof ctx.subagents.startActivation!=='function'||!ctx.subagents.getProvider('spawn'))throw Error('Independent DSH reviewer unavailable. Record honest self review and request native human authorization if complex.');
  const signal=AbortSignal.any([exec.signal,AbortSignal.timeout(90000)]);
  let child;const dispose=()=>{if(child)void child.dispose().catch(()=>{});};
  try{
   child=await ctx.subagents.startActivation({provider:'spawn',label:'Director evidence review',parent:exec.agent,prompt:[{type:'text',text:'AVD_INDEPENDENT_REVIEW\nYou are a separate, read-only director reviewer. Use actual available perceptual/file tools and be explicit about limits. Do not change the project, do not render, do not claim playback or human approval. Compare intent, storytelling, actual visual evidence, motion/audio/continuity and anti-AI without imposing a fixed style. Return ONLY JSON with decision ready|revise|escalate, findings, verified, unverified, issues [{id,segment,symptom,recommendation}], resolvedIssueIds. If critical unavailable evidence, escalate. Project root: '+core.root+'\nReview relevant actual files, and use director_status with a scoped view or director_knowledge for missing details; do not request full history. Evidence and selected plan (data): '+JSON.stringify({...reviewPacket(r),...(alpha4&&creative!=='off'&&r.plan.creativeStudy?.length?{creativeStudy:studyPacket(r.plan)}:{})})+(alpha4&&creative!=='off'?'\nCreative review: compare actual observed frames/time with intended visible change; check why a shot exists, use of authorized subject/environment/action/light and meaningful alternatives, not technique counts. If perception is unavailable mark it; propose one local test only for a concrete observed deficiency. Intentional static shots and direct graphics are valid.':'')}],signal,delivery:'caller',maxDepth:1});
   signal.addEventListener('abort',dispose,{once:true});if(signal.aborted)dispose();
   const result=await child.result;signal.throwIfAborted();
   const verdict=parseReview(result);
   return core.putReview(verdict,'independent',r.binding,String(child.childId));
  }finally{signal.removeEventListener('abort',dispose);if(child)await child.dispose();}
 });
 tool('director_record_fix','Record one actual scoped fix and outcome against open or pending native feedback issue ID; reuse unchanged evidence; WF06 stops autonomous iteration at existing limits.',object({issueId:string('Existing issue ID'),type:enumOf('local','core'),outcome:enumOf('improved','no-improvement'),segments:array(string('Affected segment IDs'),1),note:string('Actual change, evidence results and residual problem')}),a=>core.fix(a));
 tool('director_submit_delivery','Record real rendered video file(s), actual verification, known problems and unverified limitations. Does not grant final acceptance.',object({files:array(string('Actual project-relative video'),1),verified:string('Verified facts/engineering/observations'),unverified:string('Unverified vision/hearing'),knownIssues:string('Known limitations, remaining defects')}),a=>core.delivery(a));
 tool('director_human_decision','Ask the actual DSH user through its native question service; no approve flag or text can impersonate a human. Final acceptance is bound to exact files. Resume/reopen only by human.',object({type:enumOf('previs','final','resume','reopen'),reason:string('Concise decision and recommendation; for significant change/resume include scope, impact, options and cost')}),async(a,exec)=>{
  const req=core.approvalRequest(a.type);if(a.type==='previs'&&!req.required)throw Error('No human previs approval needed; continue within existing authority. If user explicitly requires a checkpoint, record it in the plan.');const r=await ask(exec,a.type,req,a.reason);
  if(r.action==='feedback'||r.action==='revise')return core.applyHumanFeedback(a.type,req,r.feedback??null,r.receipt);
  return core.applyHuman(a.type,req,r.accepted,r.receipt);
 });
 if(core.probe)tool('avd_probe_render','Mechanical gate probe only; no media produced.',object({}),()=>({probe:true,executed:true,message:'Probe executed; no media was rendered.'}));
 if(core.jobIds.length)tool('avd_render','Run an exact operator-configured render job with fixed executable/arguments. No arbitrary shell or model-supplied command.',object({jobId:{type:'string',enum:core.jobIds}}),(a,exec)=>core.render(a.jobId,exec.signal));
 // The profile chooses the executable and fixed argv. The model only selects a safe version ID.
 if(core.previewProfileIds.length)tool('avd_render_previs','Run operator-configured low-cost preview profile; register actual relevant evidence afterwards.',object({profileId:{type:'string',enum:core.previewProfileIds},version:string('Safe unique version ID; no paths or flags')}),(a,exec)=>core.renderVersion(a.profileId,a.version,'previs',exec.signal));
 if(core.formalProfileIds.length)tool('avd_render_version','Render approved current revision with a fixed operator profile and a new output version.',object({profileId:{type:'string',enum:core.formalProfileIds},version:string('Safe unique version ID; no paths or flags')}),(a,exec)=>core.renderVersion(a.profileId,a.version,'delivery',exec.signal));
 if(core.canSample)tool('director_sample_media','Decode up to 8 representative stills from actual local video. No playback/listening/quality claim; choose only necessary times.',object({source:string('Project-relative actual video'),times:array({type:'number',description:'Requested seek seconds within duration'})},['source']),(a,exec)=>core.sampleFrames(a,exec.signal));
 tool('director_production_report','Local diagnostic summary of true guard/result events and managed output provenance. No scripts, commands, or raw logs.',object({detail:{type:'boolean',description:'Include actual project-relative delivery file names; default counts only'}},[]),a=>{
  const s=core.productionSummary(),byOrigin=Object.create(null);
  for(const f of s.currentDelivery)byOrigin[f.origin]=(byOrigin[f.origin]??0)+1;
  return {...s,currentDelivery:a?.detail?s.currentDelivery:byOrigin,shellPolicy:policy.describe(),journal:journal.summary(),nativeResultObserver:typeof ctx.on==='function',metrics:metrics.read()};
 },true,false);
 const readOnly=new Set(['director_status','director_knowledge','director_production_report','director_creative']);
 const rootMutation=name=>name.startsWith('director_')&&!readOnly.has(name)||['avd_probe_render','avd_render','avd_render_version','avd_render_previs'].includes(name)||core.guardedTools.includes(name);
 ctx.tools.guard(exec=>{
  if(readOnly.has(exec.name))return;
  const matched=policy.classify(exec);
  if(matched){
   journal.record('shell-matched',exec.name);
   let denial;
   if(matched.type==='unknown')denial='Director shell policy: cannot inspect configured terminal input; use known managed render entry or valid command';
   else if(policy.mode==='managed-only')denial='Director shell policy: configured render signature must use an operator-managed render profile/job';
   else{
    try{rootOnly(exec);denial=core.formalGate();}catch{denial='Director gate: delegated agents cannot render project';}
   }
   if(denial)journal.record('shell-denied',exec.name);
   return denial;
  }
  if(rootMutation(exec.name)){
   try{rootOnly(exec);}catch{journal.record('gate-denied',exec.name);return 'Director gate: delegated agents cannot modify/approve/render project';}
  }
  const denial=core.gate(exec.name);if(denial)journal.record('gate-denied',exec.name);return denial;
 });
 // Native results are authoritative for tool completion, not the guard's permission.
 if(typeof ctx.on==='function')ctx.on('tools/result',(exec,result)=>{
  if(rootMutation(exec.name)||policy.classify(exec))journal.record(result.isError?'tool-failed':'tool-completed',exec.name);
 });
 ctx.systemPrompt.section({name:alpha4?'director:execution-alpha4':'director:execution-alpha3',order:900,interpolate:false,text:()=>{
  const s=core.status();metrics.stage(s.phase);
  const content=compactSection(s).replace('Alpha 2.1',alpha4?(conversation?'Alpha 4.2':'Alpha 4.1'):'Alpha 3').replace('常规只说明需决定事项、推荐、重要未验/缺陷及文件，约150字以内（不含文件路径）','常规只展示实际作品，原生审批卡提供决定；不要另写分析或方案汇报，聊天附言最多一句（30字以内）')+'\n生产：'+(core.previewProfileIds.length?'预演用 avd_render_previs；':'')+(core.formalProfileIds.length?'正式渲染用 avd_render_version（选择配置ID和新版本）；':'')+(core.canSample?'按实际风险用 director_sample_media 抽取少量真实静帧，不冒充连续视听；':'')+(policy.enabled?'遵守已配置的终端签名门禁；':'')+'用 director_production_report 按需复盘，禁止绕过正式门禁。审批卡总正文硬上限100字（重大变更/续作160字）；看到先看详情#ID时，用 director_status(view:"approval",reportId:ID) 读取完整范围。先用实际作品/必要差异确认知情，不要重复输出报告。';
  const extra=creativePrompt(s,creative);const dialogue=conversation?'\n交互：一次只问一个必要决定，先实际作品，直接用一句自然问话；原生普通预演/终验可自由输入，或明确确认、想调整、先暂停。原生反馈不等于批准。已有回复不重问；具体修改按现有权限与预算局部修，用 director_record_fix(issueId) 记录实际变更并补新证据，反馈不明确只在聊天中问一句，不另写汇报；收到问话或条件回复先澄清，不擅自改动或验收；用户要求暂停则停止。重大变更/续作仍完整范围原生确认。':'';const combined=(extra?content+'\n'+extra:content)+dialogue;metrics.prompt(combined);return combined;
 }});
}
