import {createHash,randomUUID} from 'node:crypto';
import {realpathSync,readFileSync,writeFileSync,renameSync,mkdirSync,rmdirSync,readdirSync,lstatSync,statSync,existsSync,openSync,readSync,closeSync,unlinkSync} from 'node:fs';
import {resolve,relative,isAbsolute,sep,dirname,extname} from 'node:path';
import {spawnSync,spawn} from 'node:child_process';
import {loadProfiles,profileJob,outputProvenance,extractFrames} from './alpha3-production.mjs';

const sha=x=>createHash('sha256').update(x).digest('hex');
const hashObject=x=>sha(JSON.stringify(x));
const text=(x,n='text',max=6000)=>{if(typeof x!=='string'||!x.trim()||x.length>max)throw Error(n+' must be nonempty (max '+max+')');return x.trim();};
const list=(x,n,min=0,max=32)=>{if(!Array.isArray(x)||x.length<min||x.length>max)throw Error(n+' must contain '+min+'–'+max+' items');return x;};
const one=(x,xs,n)=>{if(!xs.includes(x))throw Error('Invalid '+n);return x;};
const id=x=>{if(typeof x!=='string'||! /^[a-zA-Z0-9_-]{1,64}$/.test(x))throw Error('Invalid stable id');return x;};
const uniq=(xs,n)=>{if(new Set(xs).size!==xs.length)throw Error('Duplicate '+n);return xs;};
const inside=(root,f)=>{const r=relative(root,f);return r!==''&&!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep);};
const MEDIA={mg:'media-mg-animation.md',generated:'media-generative-video.md','3d':'media-3d-animation.md',live:'media-live-action.md'};
const MODES=['collaborative','execution','autonomous'];
const TYPES=['frame','clip','audio','source','delivery'];
const LIMIT={frame:20*1024**2,clip:128*1024**2,audio:128*1024**2,source:256*1024**2,delivery:2*1024**3};
const PROBE='avd_probe_render',RENDER='avd_render',FEEDBACK_BLOCK='Native human feedback awaits a revision or explicit unchanged-version confirmation';
const defaultState=()=>({schema:2,revision:0,plan:null,evidence:[],review:null,preApproval:null,delivery:null,accepted:null,issues:[],coreRebuilds:0,coreBudget:2,stopped:null,activeRender:null,outputHistory:[],history:[]});
const targetFingerprint=s=>hashObject({revision:s.revision,plan:s.plan,evidence:s.evidence});
const outputsFingerprint=s=>hashObject({target:targetFingerprint(s),delivery:s.delivery});
const stateFingerprint=s=>hashObject(s);
const safeClone=x=>JSON.parse(JSON.stringify(x));
function atomic(file,obj){const tmp=file+'.'+randomUUID()+'.tmp';try{writeFileSync(tmp,JSON.stringify(obj,null,2)+'\n',{flag:'wx',mode:0o600});renameSync(tmp,file);}finally{try{unlinkSync(tmp);}catch(e){if(e.code!=='ENOENT')throw e;}}}
function digestFile(file,limit){
 const before=statSync(file);if(!before.isFile()||before.size<1||before.size>limit)throw Error('Unsupported file size or type');
 const f=openSync(file,'r'),h=createHash('sha256'),buf=Buffer.alloc(1024*1024);let first=Buffer.alloc(0),last=Buffer.alloc(0),n,total=0;
 try{while((n=readSync(f,buf,0,buf.length,null))>0){total+=n;if(total>limit)throw Error('File exceeded size limit');if(!first.length)first=Buffer.from(buf.subarray(0,Math.min(n,128)));last=n>=16?Buffer.from(buf.subarray(n-16,n)):Buffer.concat([last,buf.subarray(0,n)]).subarray(-16);h.update(buf.subarray(0,n));}}finally{closeSync(f);}
 const after=statSync(file);if(before.size!==total||before.mtimeMs!==after.mtimeMs||before.ino!==after.ino)throw Error('File changed while being read');
 return {bytes:total,sha256:h.digest('hex'),first,last};
}
function normalizePlan(a,sourceResolver){
 const mode=one(a.mode??'collaborative',MODES,'mode'), medium=one(a.medium,Object.keys(MEDIA),'medium');
 const complexity=one(a.complexity,['simple','complex'],'complexity');
 const paths=list(a.paths,'creative paths',complexity==='complex'?2:1,8).map(p=>({id:id(p.id),expression:text(p.expression,'visual expression'),tradeoff:text(p.tradeoff,'tradeoff')}));
 uniq(paths.map(x=>x.id),'creative path');uniq(paths.map(x=>x.expression),'identical creative path');
 const selected=id(a.selected);if(!paths.some(x=>x.id===selected))throw Error('Selected path must exist');
 const segments=list(a.segments,'segments',1,100).map(s=>({id:id(s.id),purpose:text(s.purpose,'segment purpose'),continuity:text(s.continuity,'entry/exit continuity')}));
 uniq(segments.map(s=>s.id),'segment');
 const risks=list(a.risks,'risks',0,64).map(r=>({id:id(r.id),segment:id(r.segment),kind:one(r.kind,['frame','clip','audio'],'evidence kind'),question:text(r.question,'risk question')}));
 uniq(risks.map(r=>r.id),'risk');for(const r of risks)if(!segments.some(s=>s.id===r.segment))throw Error('Risk references unknown segment');
 const study=a.creativeStudy===undefined?undefined:list(a.creativeStudy,'creative study',0,3).map(x=>{
  const segment=id(x.segment);if(!segments.some(s=>s.id===segment))throw Error('Creative study references unknown segment');
  return {segment,basis:text(x.basis,'observed basis and limits',400),change:text(x.change,'visible change and purpose',400),implementation:text(x.implementation,'specific feasible implementation and capability limits',400),test:text(x.test,'cheap evidence test and criterion',300)};
 });
 if(study)uniq(study.map(x=>x.segment),'creative study segment');
 const files=list(a.sourceFiles??[],'source files',0,40).map(p=>sourceResolver(p));uniq(files.map(f=>f.path),'source path');
 return {medium,mode,complexity,complexityReason:text(a.complexityReason,'exploration scope'),intent:text(a.intent,'intent'),constraints:text(a.constraints,'locked content'),
   scriptBasis:text(a.scriptBasis,'source/script basis'),sourceFiles:files,paths,selected,selectionReason:text(a.selectionReason,'selection reason'),
   artDirection:text(a.artDirection,'visual direction'),soundDirection:text(a.soundDirection,'sound direction'),segments,risks,
   humanCheckpoint:a.humanCheckpoint===true?text(a.checkpointReason,'human checkpoint reason'):null,...(study?.length?{creativeStudy:study}:{})};
}
function validateStored(s){
 if(!s||s.schema!==2||!Number.isInteger(s.revision)||s.revision<0||!Array.isArray(s.evidence)||!Array.isArray(s.issues)||!Array.isArray(s.history)||!Array.isArray(s.outputHistory)||!Number.isInteger(s.coreRebuilds)||s.coreRebuilds<0||!Number.isInteger(s.coreBudget)||s.coreBudget<2)throw Error('Invalid Alpha 2 state');
 if(s.plan){
  const p=s.plan;
  for(const k of ['paths','segments','risks','sourceFiles'])if(!Array.isArray(p[k]))throw Error('Corrupt plan');
  if(!Object.hasOwn(MEDIA,p.medium)||!MODES.includes(p.mode)||!['complex','simple'].includes(p.complexity)||!p.segments.length||!p.paths.some(x=>x.id===p.selected))throw Error('Corrupt plan');
  for(const f of [...p.sourceFiles,...s.evidence,...(s.delivery?.files??[])])if(typeof f.path!=='string'||!TYPES.includes(f.kind)||! /^[a-f0-9]{64}$/.test(f.sha256))throw Error('Corrupt stored evidence');
  if(p.creativeStudy!==undefined&&(!Array.isArray(p.creativeStudy)||p.creativeStudy.length>3||p.creativeStudy.some(x=>!p.segments.some(g=>g.id===x.segment)||['basis','change','implementation','test'].some(k=>typeof x[k]!=='string'||!x[k].trim()||x[k].length>(k==='test'?300:400)))||new Set(p.creativeStudy.map(x=>x.segment)).size!==p.creativeStudy.length))throw Error('Corrupt creative study');
  for(const r of s.evidence)if(!Array.isArray(r.riskIds)||typeof r.segment!=='string')throw Error('Corrupt evidence scope');
 }else if(s.revision!==0||s.evidence.length||s.review||s.delivery||s.accepted)throw Error('Unexpected state without plan');
 if(s.pendingFeedback!==undefined&&(!s.pendingFeedback||typeof s.pendingFeedback.id!=='string'||!['previs','final'].includes(s.pendingFeedback.type)||typeof s.pendingFeedback.binding!=='string'||!Array.isArray(s.pendingFeedback.basisEvidence)||s.pendingFeedback.basisEvidence.length>128||typeof s.pendingFeedback.receipt!=='object'))throw Error('Corrupt pending human feedback');
 for(const i of s.issues)if(typeof i.id!=='string'||!Array.isArray(i.attempts)||!Number.isInteger(i.localBudget)||i.localBudget<3||!Number.isInteger(i.noImproveBudget)||i.noImproveBudget<2)throw Error('Corrupt issue');
 return s;
}
export function createDirector(config){
 const root=realpathSync(text(config.projectRoot,'projectRoot')),knowledge=realpathSync(text(config.knowledgeRoot,'knowledgeRoot'));
 if(!statSync(root).isDirectory()||!statSync(knowledge).isDirectory())throw Error('Expected project and knowledge directories');
 const internal=resolve(root,'.director'),file=resolve(internal,'state-v2.json'),lock=resolve(internal,'alpha2-write.lock'),legacy=resolve(internal,'state.json');
 const probe=config.probe===true;
 const renderTools=list(config.renderTools??[],'renderTools',0,100);
 for(const t of renderTools)if(typeof t!=='string'||! /^[a-zA-Z0-9_.:-]{1,128}$/.test(t)||t.startsWith('director_'))throw Error('Invalid exact render tool name');
 const jobs=new Map();
 for(const j of list(config.renderJobs??[],'renderJobs',0,32)){
  const name=id(j.id);if(jobs.has(name))throw Error('Duplicate render job');
  if(!isAbsolute(j.executable)||!statSync(j.executable).isFile())throw Error('Render executable must be an existing absolute file');
  const args=list(j.args,'fixed argv',0,128);if(args.some(x=>typeof x!=='string'||x.includes('\0')))throw Error('Invalid fixed argv');
  const output=text(j.output,'output path',1024);const p=resolve(root,output);if(isAbsolute(output)||!inside(root,p)||inside(internal,p))throw Error('Render output must stay in project');
  const timeout=j.timeoutMs??120000;if(!Number.isInteger(timeout)||timeout<1000||timeout>3600000)throw Error('Invalid render timeout');
  const kind=one(j.kind??'delivery',['delivery','clip'],'render output kind');
  jobs.set(name,{id:name,executable:j.executable,args:[...args],output,timeout,kind});
 }
 const profiles=loadProfiles(config,root,internal),formalProfiles=[...profiles.values()].filter(p=>p.role==='delivery'),previewProfiles=[...profiles.values()].filter(p=>p.role==='previs');
 const requireManagedDelivery=config.requireManagedDelivery===true;
 if(requireManagedDelivery&&!jobs.size&&!formalProfiles.length)throw Error('requireManagedDelivery needs a managed formal render profile or job');
 const guarded=new Set(renderTools);if(jobs.size)guarded.add(RENDER);if(formalProfiles.length)guarded.add('avd_render_version');if(probe)guarded.add(PROBE);
 if(!guarded.size)throw Error('Configure explicit renderTools or renderJobs; no unguarded active project');
 if(!probe&&guarded.has(PROBE))throw Error('Probe is opt-in only');
 const ffprobe=config.ffprobePath??'ffprobe';
 function checkDir(create=false){
  if(create)mkdirSync(internal,{recursive:true,mode:0o700});
  if(existsSync(internal)&&(lstatSync(internal).isSymbolicLink()||realpathSync(internal)!==internal))throw Error('Unsafe state directory');
 }
 function read(){checkDir();if(!existsSync(file))return defaultState();if(lstatSync(file).isSymbolicLink())throw Error('Unsafe state file');return validateStored(JSON.parse(readFileSync(file,'utf8')));}
 function write(fn){
  checkDir(true);try{mkdirSync(lock,{mode:0o700});}catch(e){if(e.code==='EEXIST')throw Error('Director state busy or stale lock; do not remove while a writer is active');throw e;}
  try{const s=read();const value=fn(s);validateStored(s);atomic(file,s);return value;}finally{rmdirSync(lock);}
 }
 const audit=(s,event,detail={})=>{if(s.history.length>=3000)throw Error('Project history limit reached; human maintenance required');s.history.push({event,at:new Date().toISOString(),revision:s.revision,...detail});};
 function pathFor(path){
  const raw=text(path,'project-relative path',1024);if(isAbsolute(raw))throw Error('Use project-relative paths');
  const candidate=resolve(root,raw);if(!inside(root,candidate)||inside(internal,candidate))throw Error('File outside project or inside .director');
  const real=realpathSync(candidate);if(!inside(root,real)||inside(internal,real))throw Error('Symlink outside project or into .director');
  return real;
 }
 function inspect(path,kind,metadata=true){
  one(kind,TYPES,'evidence kind');const real=pathFor(path),d=digestFile(real,LIMIT[kind]),a=d.first,b=d.last;
  let format='file',media=null;
  if(kind==='frame'){
   const png=a.length>=24&&a.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&a.subarray(12,16).toString()==='IHDR'&&b.subarray(-8,-4).toString()==='IEND';
   const jpeg=a[0]===255&&a[1]===216&&b.at(-2)===255&&b.at(-1)===217;
   if(!png&&!jpeg)throw Error('Expected PNG/JPEG keyframe markers');
   format=png?'png':'jpeg';
   if(!probe&&png&&(a.readUInt32BE(16)<2||a.readUInt32BE(20)<2))throw Error('1x1 test fixture is not production evidence');
   if(!probe&&metadata)media=probeMedia(real,'frame');
  }else if(kind==='clip'||kind==='audio'||kind==='delivery'){
   if(!['.mp4','.mov','.mkv','.webm','.wav','.mp3','.m4a','.aac','.flac','.ogg'].includes(extname(real).toLowerCase()))throw Error('Unsupported media extension');
   format=extname(real).slice(1).toLowerCase();
   if(metadata)media=probeMedia(real,kind);
  }
  return {path:relative(root,real),kind,sha256:d.sha256,bytes:d.bytes,format,...(media?{media}:{})};
 }
 function probeMedia(real,kind){
  const r=spawnSync(ffprobe,['-v','error','-protocol_whitelist','file,crypto,data','-show_entries','format=duration:stream=codec_type,width,height,duration','-of','json',real],{encoding:'utf8',timeout:15000,maxBuffer:1024*1024,windowsHide:true});
  if(r.error||r.status!==0)throw Error('ffprobe required for '+kind+' evidence; unable to inspect actual file');
  const p=JSON.parse(r.stdout),streams=p.streams??[],v=streams.find(x=>x.codec_type==='video'),audio=streams.some(x=>x.codec_type==='audio');
  const duration=Number(p.format?.duration??v?.duration);
  if(kind==='frame'){if(!v||v.width<2||v.height<2)throw Error('Frame dimensions invalid');}
  else if(kind==='audio'){if(!audio||!Number.isFinite(duration)||duration<=0)throw Error('No measurable audio');}
  else if(!v||v.width<2||v.height<2||!Number.isFinite(duration)||duration<=0)throw Error('No measurable video');
  return {duration:Number.isFinite(duration)?duration:null,width:v?.width??null,height:v?.height??null,audio,method:'ffprobe metadata only'};
 }
 const matches=f=>{try{const x=inspect(f.path,f.kind,false);return x.sha256===f.sha256&&x.bytes===f.bytes;}catch{return false;}};
 const sourceOk=s=>s.plan?.sourceFiles.every(matches);
 const evidenceOk=s=>s.evidence.every(matches);
 const checkMutable=s=>{if(s.activeRender)throw Error('Render is active or interrupted; manual recovery required');if(s.stopped)throw Error('Director stopped: human decision required');if(s.accepted)throw Error('Human accepted this version; reopen via human request before modifying');};
 const needs=s=>{
  if(!s.plan)return ['No director plan'];
  const missing=[];
  if(!sourceOk(s))missing.push('Authoritative source changed or missing');
  if(!s.evidence.length)missing.push('No representative previs');
  if(!s.evidence.some(e=>e.kind==='frame'))missing.push('No representative keyframe');
  if(!evidenceOk(s))missing.push('Evidence changed or missing');
  for(const r of s.plan.risks)if(!s.evidence.some(e=>e.segment===r.segment&&e.kind===r.kind&&e.riskIds.includes(r.id)))missing.push('Missing risk evidence: '+r.id);
  return missing;
 };
 function phase(s){
  if(s.stopped)return 'human-intervention';if(s.accepted)return s.delivery&&s.delivery.files.every(matches)&&evidenceOk(s)&&sourceOk(s)&&s.accepted.binding===outputsFingerprint(s)?'human-accepted':'accepted-version-stale';
  if(s.activeRender)return 'rendering';if(s.pendingFeedback)return 'awaiting-human-feedback';if(!s.plan)return 'setup';if(needs(s).length)return 'planning/previs';
  if(!s.review||s.review.binding!==targetFingerprint(s)||s.review.decision!=='ready')return 'review';
  if(renderReasons(s).length)return 'awaiting-previs-authorization';if(s.delivery)return 'awaiting-final-human';
  return 'render-ready';
 }
 function renderReasons(s){
  const errors=needs(s);if(s.pendingFeedback)errors.push(FEEDBACK_BLOCK);if(s.stopped)errors.push('Stopped; human intervention required');if(s.activeRender)errors.push('Render is active or interrupted');
  if(s.accepted)errors.push('Accepted version is frozen; request human reopen');
  if(s.issues.some(i=>i.open))errors.push('Unresolved issue(s)');
  const binding=targetFingerprint(s);
  if(!s.review||s.review.binding!==binding||s.review.decision!=='ready')errors.push('Current evidence needs a ready review');
  if(s.plan&&(s.plan.humanCheckpoint||(s.plan.complexity==='complex'&&s.review?.origin!=='independent'))&&s.preApproval?.binding!==binding)errors.push('Native human decision required for this previs');
  return errors;
 }
 function formalGate(){
  try{const reasons=renderReasons(read());return reasons.length?'Director gate: '+reasons.join('; '):undefined;}catch{return 'Director gate: invalid project state or evidence; restore/review state.';}
 }
 function gate(name){return guarded.has(name)?formalGate():undefined;}
 function status(){
  const s=read();const active=phase(s),reasons=renderReasons(s);
  return {phase:active,state:s,formalRenderBlocked:!!reasons.length,blockers:reasons,guardedTools:[...guarded],renderJobs:[...jobs.values()].map(({id,output,kind})=>({id,output,kind})),renderProfiles:[...profiles.values()].map(({id,role,kind,outputDir,extension})=>({id,role,kind,outputDir,extension})),requireManagedDelivery,legacyStatePresent:existsSync(legacy),selectedModules:modules(s).map(({path,sha256})=>({path,sha256})),limitations:'Protocol and file integrity only. Model review is not proof of visual/audio perception or human approval. Unregistered tools and direct shell are not sandboxed.'};
 }
 function resetReview(s){s.review=null;s.preApproval=null;s.delivery=null;s.accepted=null;}
 function planInput(a){return normalizePlan(a,p=>inspect(p,'source'));}
 function begin(a,expectedChange=null,approvedPlanHash=null,receipt=null){
  const p=planInput(a);if(approvedPlanHash&&hashObject(p)!==approvedPlanHash)throw Error('Proposed plan or source changed during authorization');
  write(s=>{
   if(expectedChange&&expectedChange!==stateFingerprint(s))throw Error('Plan changed while awaiting authorization');
   checkMutable(s);
   if(s.plan){
    if(JSON.stringify(s.plan)===JSON.stringify(p))return;
    if(protectedChange(s.plan,p)&&!expectedChange)throw Error('Locked content/source/authority changed; use director_request_plan_change');
    if(coreChange(s.plan,p)){
     if(s.coreRebuilds>=s.coreBudget){s.stopped={reason:'Core creative reconstruction budget exhausted',issue:null};audit(s,'stop');return;}
     s.coreRebuilds++;
    }
   }
   s.revision++;s.plan=p;s.evidence=[];resetReview(s);audit(s,'plan',{protectedChange:!!expectedChange,...(receipt?{receipt}:{})});
  });return status();
 }
 function protectedChange(p,q){return p.constraints!==q.constraints||p.scriptBasis!==q.scriptBasis||hashObject(p.sourceFiles)!==hashObject(q.sourceFiles)||(p.mode!=='autonomous'&&q.mode==='autonomous')||(p.mode==='execution'&&coreChange(p,q))||(!!p.humanCheckpoint&&!q.humanCheckpoint);}
 function coreChange(p,q){return p.intent!==q.intent||p.artDirection!==q.artDirection||p.paths.find(x=>x.id===p.selected)?.expression!==q.paths.find(x=>x.id===q.selected)?.expression;}
 function submit(a){
  write(s=>{
   checkMutable(s);if(!s.plan)throw Error('Plan required');
   const entries=list(a.items,'previs evidence',1,32).map(e=>{
    const segment=id(e.segment);if(!s.plan.segments.some(x=>x.id===segment))throw Error('Unknown segment');
    const kind=one(e.kind,['frame','clip','audio'],'previs kind');
    const riskIds=uniq(list(e.riskIds??[],'covered risks',0,64).map(id),'risk');
    for(const r of riskIds)if(!s.plan.risks.some(x=>x.id===r&&x.segment===segment&&x.kind===kind))throw Error('Risk evidence kind/segment mismatch');
    return {...inspect(e.path,kind),segment,riskIds,coverage:text(e.coverage,'scope'),observed:text(e.observed,'observed evidence'),limitations:text(e.limitations,'unverified limits')};
   });
   const merged=s.evidence.filter(x=>!entries.some(e=>e.path===x.path||e.segment===x.segment&&e.kind===x.kind&&e.riskIds.length&&e.riskIds.some(r=>x.riskIds.includes(r))));
   const next=[...merged,...entries].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);if(next.length>128)throw Error('Evidence record limit');
   uniq(next.map(e=>e.path),'evidence file');if(hashObject(next)===hashObject(s.evidence))return;
   s.evidence=next;resetReview(s);audit(s,'previs',{paths:entries.map(e=>e.path)});
  });return status();
 }
 function reviewInput(a){return {decision:one(a.decision,['ready','revise','escalate'],'review decision'),findings:text(a.findings,'review findings'),verified:text(a.verified,'verified scope'),unverified:text(a.unverified,'unverified scope'),issues:list(a.issues??[],'review issues',0,24).map(i=>({id:id(i.id),segment:id(i.segment),symptom:text(i.symptom,'issue symptom'),recommendation:text(i.recommendation,'repair recommendation')}))};}
 function putReview(a,origin,expected=null,reviewer=null){
  const r=reviewInput(a);if(r.decision==='revise'&&!r.issues.length)throw Error('Revision needs actionable issue');
  write(s=>{
   checkMutable(s);if(needs(s).length)throw Error('Evidence incomplete or stale: '+needs(s).join('; '));
   const binding=targetFingerprint(s);if(s.history.slice(s.history.findLastIndex(h=>h.event==='fix'||h.event==='human-decision'&&h.accepted&&['resume','reopen'].includes(h.type))+1).some(h=>h.event==='review'&&h.binding===binding&&h.origin===origin))throw Error('Current evidence already reviewed by this role; improve or request human decision, do not repeat');if(expected&&binding!==expected)throw Error('Evidence changed during independent review');
   for(const i of r.issues){
    if(i.segment!=='project'&&!s.plan.segments.some(x=>x.id===i.segment))throw Error('Unknown issue segment');
    let old=s.issues.find(x=>x.id===i.id||x.segment===i.segment&&x.symptom===i.symptom);
    if(old){if(r.decision!=='ready')old.open=true;old.recommendation=i.recommendation;}else{if(s.issues.length>=128)throw Error('Issue ledger limit');s.issues.push({...i,open:r.decision!=='ready',createdRevision:s.revision,attempts:[],localBudget:3,noImproveBudget:2});}
   }
   if(r.decision==='ready'){
    // A ready decision must explicitly address recorded open issues.
    const addressed=list(a.resolvedIssueIds??[],'resolved issues',0,128).map(id);
    for(const i of s.issues)if(i.open&&addressed.includes(i.id)){
     if(i.feedbackBasis){
      const last=i.attempts.at(-1);
      if(!last||!s.evidence.some(e=>last.segments.includes(e.segment)&&!i.feedbackBasis.some(b=>b.segment===e.segment&&b.kind===e.kind&&b.sha256===e.sha256)))throw Error('Human feedback repair requires changed actual evidence in an affected segment');
     }
     i.open=false;
    }
    if(s.issues.some(i=>i.open))throw Error('Ready review must explicitly resolve all open issues with current evidence');
   }
   s.review={...r,origin,reviewer,binding,observedAt:new Date().toISOString()};s.preApproval=null;s.delivery=null;s.accepted=null;
   if(r.decision==='escalate')s.stopped={reason:'Review requires human decision',issue:null};
   audit(s,'review',{origin,decision:r.decision,binding});
  });return status();
 }
 function fix(a){
  write(s=>{
   checkMutable(s);const issueId=id(a.issueId),pending=s.pendingFeedback?.id===issueId?s.pendingFeedback:null;
   if(pending){
    let issue=s.issues.find(x=>x.id===issueId);
    const symptom=pending.feedback??'Human requested adjustment; clarify the actual change before fixing';
    if(!issue){if(s.issues.length>=128)throw Error('Issue ledger limit');issue={id:issueId,segment:'project',symptom,recommendation:'Scoped repair within existing authority; validate new evidence',open:true,createdRevision:pending.revision,attempts:[],localBudget:3,noImproveBudget:2};s.issues.push(issue);}
    else{issue.open=true;issue.symptom=symptom;}
    issue.feedbackBasis=pending.basisEvidence;
    if(pending.type==='final')issue.feedbackDelivery=pending.basisDelivery;
   }
   const i=s.issues.find(x=>x.id===issueId&&x.open);if(!i)throw Error('Unknown or resolved issue');
   const type=one(a.type,['local','core'],'iteration kind'),outcome=one(a.outcome,['improved','no-improvement'],'iteration outcome');
   if(type==='core'&&(s.revision<=i.createdRevision||i.attempts.some(x=>x.type==='core'&&x.revision===s.revision)))throw Error('Record core outcome only after a distinct director plan revision; core budget is counted by begin');
   const previousLocal=i.attempts.filter(x=>x.type==='local').length;let previousStreak=0;for(const x of [...i.attempts].reverse()){if(x.outcome!=='no-improvement')break;previousStreak++;}
   if(type==='local'&&previousLocal>=i.localBudget||previousStreak>=i.noImproveBudget){s.stopped={reason:'WF06 repair budget exhausted',issue:i.id};audit(s,'stop');return;}
   const note=text(a.note,'changed scope and evidence result');
   const targets=uniq(list(a.segments,'affected segments',1,100).map(id),'segment');
   if(i.segment!=='project'&&!targets.includes(i.segment))throw Error('Fix must cover issue segment');
   if(targets.some(x=>!s.plan.segments.some(k=>k.id===x)))throw Error('Unknown affected segment');
   i.attempts.push({type,outcome,note,segments:targets,revision:s.revision,at:new Date().toISOString()});if(pending)delete s.pendingFeedback;
   const local=i.attempts.filter(x=>x.type==='local').length;
   let streak=0;for(const x of [...i.attempts].reverse()){if(x.outcome!=='no-improvement')break;streak++;}
   s.evidence=s.evidence.filter(e=>!targets.includes(e.segment));resetReview(s);
   if(local>=i.localBudget&&outcome==='no-improvement'||streak>=i.noImproveBudget||s.coreRebuilds>=s.coreBudget&&type==='core'&&outcome==='no-improvement')s.stopped={reason:'WF06 iteration limit reached: local '+local+', no-improvement '+streak+', core '+s.coreRebuilds,issue:i.id};
   audit(s,'fix',{issue:i.id,targets,type,outcome});
  });return status();
 }
 function provenance(s,files){return files.map(f=>({path:f.path,...outputProvenance(s,f,targetFingerprint(s))}));}
 function requireProvenance(s,files){if(requireManagedDelivery&&provenance(s,files).some(f=>f.origin!=='managed-current'))throw Error('Delivery requires current managed formal render provenance');}
 function productionSummary(){
  const s=read(),events=s.history,outputs=s.outputHistory;
  const exact=s.delivery?s.delivery.files.map(f=>!matches(f)?{path:f.path,origin:'stale-file'}:s.delivery.binding!==targetFingerprint(s)||!sourceOk(s)||!evidenceOk(s)?{path:f.path,origin:'stale-scope'}:{path:f.path,...outputProvenance(s,f,targetFingerprint(s))}):[];
  return {revision:s.revision,managed:{formal:outputs.filter(o=>o.role==='delivery').length,previs:outputs.filter(o=>o.role==='previs').length,legacy:outputs.filter(o=>!o.role).length},currentDelivery:exact,requireManagedDelivery,
   repairs:events.filter(e=>e.event==='fix').length,reviews:events.filter(e=>e.event==='review').length,humanDecisions:events.filter(e=>e.event==='human-decision').length,stopped:!!s.stopped,accepted:!!s.accepted&&phase(s)==='human-accepted',
   limits:'Managed provenance is an exact output hash/revision/binding, not artistic quality or proof that all external tools are controlled.'};
 }
 function delivery(a){
  write(s=>{
   checkMutable(s);const reasons=renderReasons(s);if(reasons.length)throw Error('Delivery blocked: '+reasons.join('; '));
   const files=list(a.files,'delivery files',1,12).map(p=>inspect(p,'delivery'));uniq(files.map(f=>f.path),'delivery file');requireProvenance(s,files);
   for(const i of s.issues)if(i.feedbackDelivery?.length&&s.history.findLastIndex(h=>h.event==='fix'&&h.issue===i.id)>s.history.findLastIndex(h=>h.event==='human-decision'&&h.type==='final'&&h.accepted)&&!files.some(f=>!i.feedbackDelivery.includes(f.sha256)))throw Error('Human final feedback repair requires changed actual delivery content');
   s.delivery={files,verified:text(a.verified,'actually checked'),unverified:text(a.unverified,'not checked'),knownIssues:text(a.knownIssues,'known issues'),binding:targetFingerprint(s)};
   s.accepted=null;audit(s,'delivery',{files:files.map(f=>f.path)});
  });return status();
 }
 function approvalRequest(type){
  const s=read();
  if(s.pendingFeedback&&['previs','final'].includes(type)){
   const current=type==='previs'?targetFingerprint(s):outputsFingerprint(s);
   if(s.pendingFeedback.type!==type||s.pendingFeedback.binding!==current)throw Error('Record the pending native feedback fix before approval of changed work');
  }
  if(type==='previs'){checkMutable(s);if(needs(s).length||s.review?.binding!==targetFingerprint(s)||s.review?.decision!=='ready'||s.issues.some(i=>i.open))throw Error('Finish current review before requesting authorization');if(s.preApproval?.binding===targetFingerprint(s))throw Error('Already authorized for current evidence');return {revision:s.revision,required:!!(s.plan.humanCheckpoint||s.plan.complexity==='complex'&&s.review?.origin!=='independent'),stamp:stateFingerprint(s),binding:targetFingerprint(s),detail:{plan:s.plan.intent,selected:s.plan.paths.find(p=>p.id===s.plan.selected),artDirection:s.plan.artDirection,risks:s.plan.risks,review:s.review,reason:s.plan.humanCheckpoint??'complex review fallback',artifacts:s.evidence.map(e=>({path:e.path,coverage:e.coverage,sha256:e.sha256}))}};}
  if(type==='final'){checkMutable(s);if(!s.delivery||s.delivery.binding!==targetFingerprint(s)||!s.delivery.files.every(matches)||renderReasons(s).some(x=>x!==FEEDBACK_BLOCK))throw Error('Current actual delivery and review required');requireProvenance(s,s.delivery.files);return {revision:s.revision,stamp:stateFingerprint(s),binding:outputsFingerprint(s),detail:s.delivery};}
  if(type==='resume'){if(!s.stopped||s.activeRender)throw Error('No stopped issue awaiting human decision');return {revision:s.revision,stamp:stateFingerprint(s),binding:null,detail:{stopped:s.stopped,issues:s.issues,coreRebuilds:s.coreRebuilds}};}
  if(type==='reopen'){if(!s.accepted||s.activeRender)throw Error('No accepted version to reopen');return {revision:s.revision,stamp:stateFingerprint(s),binding:null,detail:s.delivery};}
  throw Error('Unknown decision');
 }
 function applyHuman(type,request,accepted,receipt){
  write(s=>{
   if(request.stamp!==stateFingerprint(s))throw Error('Project changed during question; authorization not applied');
   if(type==='previs'&&(!evidenceOk(s)||!sourceOk(s)))throw Error('Evidence changed during question');
   if(type==='final'&&(!s.delivery?.files.every(matches)||!sourceOk(s)||!evidenceOk(s)))throw Error('Output changed during question');
   if(type==='final')requireProvenance(s,s.delivery.files);
   audit(s,'human-decision',{type,accepted,receipt});
   if(!accepted){if(type==='previs'||type==='final'){s.stopped={reason:'Human paused / declined '+type,issue:null};}return;}
   if(['previs','final'].includes(type))delete s.pendingFeedback;
   if(type==='previs')s.preApproval={binding:request.binding,receipt};
   if(type==='final')s.accepted={binding:request.binding,receipt,at:new Date().toISOString()};
   if(type==='resume'){
    if(s.stopped.issue){const i=s.issues.find(x=>x.id===s.stopped.issue);if(!i)throw Error('Stopped issue missing');i.localBudget=i.attempts.filter(a=>a.type==='local').length+3;i.noImproveBudget=Math.max(i.noImproveBudget,2+(()=>{let n=0;for(const a of [...i.attempts].reverse()){if(a.outcome!=='no-improvement')break;n++;}return n;})());}
    if(s.coreRebuilds>=s.coreBudget&&(s.stopped.reason.startsWith('Core creative')||s.stopped.issue&&s.issues.find(i=>i.id===s.stopped.issue)?.attempts.at(-1)?.type==='core'))s.coreBudget=s.coreRebuilds+2;
    // A pause does not discard unresolved native feedback. Preserve its exact review only
    // while the original artifacts remain unchanged; its blocker still requires resolution.
    const pausedWithFeedback=s.stopped.reason.startsWith('Human paused / declined ')&&s.pendingFeedback&&sourceOk(s)&&evidenceOk(s)&&(s.pendingFeedback.type==='previs'?s.pendingFeedback.binding===targetFingerprint(s):s.delivery?.files.every(matches)&&s.pendingFeedback.binding===outputsFingerprint(s));
    s.stopped=null;if(!pausedWithFeedback)resetReview(s);
   }
   if(type==='reopen'){s.accepted=null;s.delivery=null;s.preApproval=null;s.review=null;}
  });return status();
 }
 function applyHumanFeedback(type,request,feedback,receipt){
  if(!['previs','final'].includes(type)||receipt?.source!=='dsh-userQuestions.ask')throw Error('Native review feedback required');
  if(feedback!==null&&(typeof feedback!=='string'||!feedback.trim()||feedback.length>6000))throw Error('Invalid native feedback');
  let response;
  write(s=>{
   if(request.stamp!==stateFingerprint(s))throw Error('Project changed during question; feedback not applied');
   checkMutable(s);
   if(!evidenceOk(s)||!sourceOk(s))throw Error('Evidence changed during question');
   if(type==='final'){if(!s.delivery?.files.every(matches))throw Error('Output changed during question');requireProvenance(s,s.delivery.files);}
   const lastApproval=s.history.findLastIndex(h=>h.event==='human-decision'&&h.accepted&&h.type===type);
   const thread=s.history.slice(lastApproval+1).findLast(h=>h.event==='human-feedback'&&h.type===type);
   const issueId=thread?.issue??'human-'+randomUUID();
   const state={id:issueId,type,revision:s.revision,binding:request.binding,feedback,receipt,...(type==='final'?{basisDelivery:s.delivery.files.map(f=>f.sha256)}:{}),basisEvidence:s.evidence.map(({segment,kind,sha256})=>({segment,kind,sha256}))};
   s.pendingFeedback=state;
   // Persist the genuine user's reply; no approval, budget extension, or fabricated perception.
   audit(s,'human-feedback',{type,issue:issueId,receipt});
   response={kind:'feedback',issueId,feedback,approved:false,next:feedback?'明确意见：用 director_record_fix 和此 issueId 记录实际局部修订，登记新证据；若仅提问或不明确，只问一句或回答，不改变作品。用户明确确认原样时方可重新请求原版本确认。':'只问一句：你最想调整哪里？确认后沿用该 issueId 局部返工，无需另批续作。'};
  });return {...status(),humanReply:response};
 }
 function modules(s){
  const refs=['SKILL.md','references/01-director-core.md','references/11-production-workflow.md','references/project-state-spec.md'];
  if(!s.plan)refs.push('references/02-visual-storytelling.md','references/03-art-direction.md');
  else {const stage=s.evidence.length?'review':'previs';const specific=stage==='previs'?['02-visual-storytelling.md','03-art-direction.md',MEDIA[s.plan.medium],'04-cinematography.md','05-motion-design.md','06-editing-rhythm.md','07-sound-direction.md','08-anti-ai.md']:['10-quality-control.md','08-anti-ai.md','04-cinematography.md','05-motion-design.md','06-editing-rhythm.md','07-sound-direction.md',MEDIA[s.plan.medium],'09-technical-orchestration.md'];refs.push(...specific.map(f=>'references/'+f));}
  // Main Skill contains the authoritative cross-module rules (including iteration limits).
  return [...new Set(refs)].map(path=>{const real=realpathSync(resolve(knowledge,path));if(!inside(knowledge,real))throw Error('Unsafe knowledge');const content=readFileSync(real,'utf8');return {path,sha256:sha(content),content};});
 }
 function section(){
  const s=read();
  return ['AI Video Director V1.1 Alpha 2 — actual director decisions, not a fixed aesthetic template. Follow V1.0, including DC04/WF06/Q07.',
  'Before formal render: director_begin → representative evidence via director_submit_previs → director_review (independent for complex when available; self review for simple) → native human checkpoint when required. Never claim file checks are actual playback/listening. Do not bypass via generic shell. After actual output, director_submit_delivery and director_human_decision(final); only native human acceptance is final.',
  'Stage: '+phase(s)+', revision: '+s.revision+'. Use director_status to resume. Blockers: '+renderReasons(s).join('; ')+'. Preserve locked content, use small scoped fixes, do not loop on stopped tasks. Do not submit fabricated evidence or user decisions.',
  ...(s.plan?['Project state summary (data): '+JSON.stringify({intent:s.plan.intent,constraints:s.plan.constraints,selected:s.plan.selected,segments:s.plan.segments,risks:s.plan.risks,stopped:s.stopped})]:[]),
  ...modules(s).map(m=>'### '+m.path+'\n'+m.content)].join('\n\n');
 }
 async function render(jobId,signal){
  const j=jobs.get(id(jobId));if(!j)throw Error('Unknown operator-configured job');
  return runManaged({...j,role:'delivery'},signal);
 }
 async function renderVersion(profileId,version,role,signal){
  const p=profiles.get(id(profileId));if(!p||p.role!==role)throw Error('Unknown or wrong-role operator render profile');
  return runManaged(profileJob(p,read().revision,version,root),signal);
 }
 async function runManaged(j,signal){
  let token,binding;const output=resolve(root,j.output);
  write(s=>{
   if(j.expectedRevision!==undefined&&j.expectedRevision!==s.revision)throw Error('Project revision changed before render; retry with current state');
   if(j.role==='previs'){checkMutable(s);if(!s.plan||!sourceOk(s))throw Error('Previs requires current director plan and unchanged sources');}
   else {const errors=renderReasons(s);if(errors.length)throw Error('Director gate: '+errors.join('; '));}
   try{lstatSync(output);throw Error('Refuse overwrite (including symlinks): use distinct output path for new version');}catch(e){if(e.code!=='ENOENT')throw e;}
   const parent=realpathSync(dirname(output));if(parent!==root&&!inside(root,parent)||inside(internal,parent))throw Error('Output parent outside project');
   token=randomUUID();binding=targetFingerprint(s);s.activeRender={token,job:j.id,revision:s.revision,at:new Date().toISOString()};audit(s,'render-start',{job:j.id,role:j.role});
  });
  try{
   await new Promise((ok,fail)=>{
    if(signal?.aborted)return fail(Error('Cancelled'));
    const child=spawn(j.executable,j.args,{cwd:root,shell:false,windowsHide:true,stdio:['ignore','ignore','pipe']});
    let err='',timed=false;const stop=()=>{child.kill('SIGTERM');setTimeout(()=>{if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');},2000).unref();};
    const timer=setTimeout(()=>{timed=true;stop();},j.timeout);
    signal?.addEventListener('abort',stop,{once:true});
    child.stderr.on('data',b=>{if(err.length<8192)err+=b.toString('utf8').slice(0,8192-err.length);});
    child.once('error',e=>{clearTimeout(timer);signal?.removeEventListener('abort',stop);fail(e);});
    child.once('close',code=>{clearTimeout(timer);signal?.removeEventListener('abort',stop);code===0&&!timed&&!signal?.aborted?ok():fail(Error('Render failed/cancelled/timed out: '+code+' '+err.slice(-500)));});
   });
   const result=inspect(j.output,j.kind);
   write(s=>{if(s.activeRender?.token!==token)throw Error('Render ownership lost');s.activeRender=null;s.outputHistory.push({job:j.id,revision:s.revision,role:j.role,binding,result,...(j.version?{version:j.version}:{})});audit(s,'render-complete',{job:j.id,role:j.role,output:result.path});});
   return {job:j.id,role:j.role,output:result,quality:j.role==='previs'?'Actual preview file only; inspect and register relevant evidence.':'Actual file and ffprobe metadata only; submit delivery and human review.'};
  }catch(e){write(s=>{if(s.activeRender?.token===token){s.activeRender=null;
    const last=s.history.findLast(e=>e.revision===s.revision&&e.job===j.id&&e.role===j.role&&['render-complete','render-failed'].includes(e.event));
    if(j.role!=='previs'||last?.event==='render-failed')s.stopped={reason:'Managed render failed; inspect output and ask human before retry',issue:null};
    audit(s,'render-failed',{job:j.id,role:j.role});}});throw e;}
 }
 // Approval report is separate from state; writing it must not change the bound state stamp.
 function saveApprovalReport(qid,record){
  if(!/^avd-[a-f0-9-]{36}$/.test(qid))throw Error('Invalid approval report ID');
  checkDir(true);const filename='approval-'+qid.slice(4)+'.json',target=resolve(internal,filename);
  writeFileSync(target,JSON.stringify(record,null,2)+'\n',{flag:'wx',mode:0o600});
  return relative(root,target);
 }
 function readApprovalReport(prefix){
  checkDir();if(!existsSync(internal))throw Error('No approval report available');
  if(prefix!==undefined&&(typeof prefix!=='string'||!/^[a-f0-9-]{8,36}$/.test(prefix)))throw Error('Use displayed approval report ID');
  const files=readdirSync(internal).filter(n=>/^approval-[a-f0-9-]{36}\.json$/.test(n)).filter(n=>!prefix||n.slice(9).startsWith(prefix));
  if(!files.length)throw Error('No matching approval report');
  if(prefix&&files.length!==1)throw Error('Ambiguous approval report ID; use full ID');
  const safe=files.map(n=>{const p=resolve(internal,n),st=lstatSync(p);if(!st.isFile()||st.isSymbolicLink()||st.size>8*1024*1024)throw Error('Invalid approval report');return {n,p,mtime:st.mtimeMs};}).sort((a,b)=>b.mtime-a.mtime);
  return {reportPath:relative(root,safe[0].p),report:JSON.parse(readFileSync(safe[0].p,'utf8'))};
 }
 modules(read());return {root,status,gate,section,begin,submit,putReview,fix,delivery,approvalRequest,applyHuman,applyHumanFeedback,render,renderVersion,formalGate,productionSummary,saveApprovalReport,readApprovalReport,
  sampleFrames:(a,signal)=>extractFrames({root,source:a.source,inspect,ffmpegPath:config.ffmpegPath,times:a.times,signal}),
  changeRequest:a=>{const s=read();checkMutable(s);const next=planInput(a);if(!s.plan||!protectedChange(s.plan,next))throw Error('No protected change; use director_begin');return {revision:s.revision,stamp:stateFingerprint(s),nextHash:hashObject(next),detail:{before:s.plan.constraints,after:next.constraints,sourceBefore:s.plan.sourceFiles,sourceAfter:next.sourceFiles,modeBefore:s.plan.mode,modeAfter:next.mode,creativeBefore:{intent:s.plan.intent,artDirection:s.plan.artDirection,selected:s.plan.paths.find(p=>p.id===s.plan.selected),...(s.plan.creativeStudy?{creativeStudy:s.plan.creativeStudy}:{})},creativeAfter:{intent:next.intent,artDirection:next.artDirection,selected:next.paths.find(p=>p.id===next.selected),...(next.creativeStudy?{creativeStudy:next.creativeStudy}:{})},checkpointBefore:s.plan.humanCheckpoint,checkpointAfter:next.humanCheckpoint,scriptBefore:s.plan.scriptBasis,scriptAfter:next.scriptBasis}};},
  reviewRequest:()=>{const s=read();checkMutable(s);if(s.review?.binding===targetFingerprint(s)&&s.review.origin==='independent')throw Error('Already completed independent review for this evidence');if(needs(s).length)throw Error(needs(s).join('; '));return {binding:targetFingerprint(s),plan:s.plan,evidence:s.evidence,issues:s.issues.filter(i=>i.open)};},
  jobIds:[...jobs.keys()],formalProfileIds:formalProfiles.map(p=>p.id),previewProfileIds:previewProfiles.map(p=>p.id),canSample:typeof config.ffmpegPath==='string'&&!!config.ffmpegPath.trim(),guardedTools:[...guarded],probe};
}
