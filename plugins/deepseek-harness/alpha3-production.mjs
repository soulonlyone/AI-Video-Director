// Operator-owned production configuration, bounded native-command detection,
// local diagnostic counters and actual-media frame sampling. No global shell sandbox.
import {realpathSync,lstatSync,statSync,mkdirSync,existsSync,openSync,writeSync,writeFileSync,closeSync,readFileSync,rmSync} from 'node:fs';
import {resolve,relative,isAbsolute,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
const stable=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(x);
const inside=(root,p)=>{const r=relative(root,p);return r!==''&&!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep);};
const extByKind={delivery:['mp4','mov','mkv','webm'],clip:['mp4','mov','mkv','webm'],frame:['png','jpg','jpeg'],audio:['wav','mp3','m4a','aac','flac','ogg']};
export function loadProfiles(config,root,internal){
 const values=config.renderProfiles??[];
 if(!Array.isArray(values)||values.length>24)throw Error('renderProfiles must contain at most 24 operator profiles');
 const profiles=new Map();
 for(const p of values){
  if(!stable(p.id)||profiles.has(p.id))throw Error('Invalid/duplicate render profile ID');
  if(!['previs','delivery'].includes(p.role))throw Error('Invalid render profile role');
  const kind=p.kind??(p.role==='delivery'?'delivery':'clip');
  if(p.role==='delivery'&&kind!=='delivery'||p.role==='previs'&&!['clip','frame','audio'].includes(kind))throw Error('Render profile role and kind mismatch');
  if(!extByKind[kind].includes(p.extension))throw Error('Unsupported render profile extension');
  if(typeof p.executable!=='string'||!isAbsolute(p.executable)||!statSync(p.executable).isFile())throw Error('Render profile executable must be an existing absolute file');
  if(!Array.isArray(p.args)||p.args.length>128||p.args.some(x=>typeof x!=='string'||x.includes('\0'))||p.args.filter(x=>x==='{output}').length!==1||p.args.some(x=>x!=='{output}'&&x.includes('{output}')))throw Error('Render profile requires fixed argv and exactly one standalone {output} argument');
  if(typeof p.outputDir!=='string'||isAbsolute(p.outputDir))throw Error('Render profile requires project-relative outputDir');
  const dir=resolve(root,p.outputDir),real=realpathSync(dir);
  if(!inside(root,dir)||!inside(root,real)||real===internal||inside(internal,real)||!statSync(real).isDirectory())throw Error('Render outputDir must be an existing safe project directory');
  const timeout=p.timeoutMs??120000;
  if(!Number.isInteger(timeout)||timeout<1000||timeout>3600000)throw Error('Invalid render profile timeout');
  profiles.set(p.id,{id:p.id,role:p.role,kind,extension:p.extension,executable:p.executable,args:[...p.args],outputDir:relative(root,real),timeout});
 }
 return profiles;
}
export function profileJob(p,revision,version,root){
 if(!p||!stable(version)||!Number.isInteger(revision)||revision<1)throw Error('Invalid profile, project revision or output version');
 const output=p.outputDir+'/'+p.id+'-r'+revision+'-'+version+'.'+p.extension;
 // Version is a safe identifier, not a path, option, or supplied command.
 return {id:p.id,role:p.role,kind:p.kind,executable:p.executable,args:p.args.map(x=>x==='{output}'?resolve(root,output):x),output,timeout:p.timeout,profileId:p.id,version,expectedRevision:revision};
}
const normalizeToken=t=>t.replace(/\\/g,'/').split('/').at(-1).replace(/\.exe$/i,'').toLowerCase();
// Literal, case-insensitive token matching. Conservative: may classify a quoted
// example/echo or argument as a render; not a shell parser and not anti-evasion.
function tokenize(command){
 if(typeof command!=='string'||!command.trim()||command.length>16000)return null;
 const tokens=[];let current='',quote=null;
 const push=()=>{if(current){tokens.push(normalizeToken(current));current='';}};
 for(const c of command){
  if(quote){if(c===quote){quote=null;}else current+=c;continue;}
  if(c==='"'||c==="'"){quote=c;continue;}
  if(/\s/.test(c)){push();continue;}
  if(/[;&|<>()]/.test(c)){push();tokens.push('\\separator');continue;}
  current+=c;
 }
 if(quote)return null;push();return tokens;
}
export function createShellPolicy(raw){
 if(raw===undefined||raw===null)return {enabled:false,describe:()=>({enabled:false}),classify:()=>null};
 if(typeof raw!=='object'||!['guard','managed-only'].includes(raw.mode)||!Array.isArray(raw.tools)||!raw.tools.length||raw.tools.length>12||!Array.isArray(raw.signatures)||!raw.signatures.length||raw.signatures.length>32)throw Error('shellPolicy needs mode, exact tools/fields and literal signatures');
 const tools=new Map();
 for(const t of raw.tools){
  if(!stable(t.name)||!stable(t.field)||tools.has(t.name)||t.name.startsWith('director_')||t.name.startsWith('avd_'))throw Error('Invalid shell policy tool/field');tools.set(t.name,t.field);
 }
 const signatures=raw.signatures.map(s=>{
  if(!Array.isArray(s)||!s.length||s.length>8||s.some(x=>typeof x!=='string'||!x||/\s|[;&|<>()"']/g.test(x)))throw Error('Invalid shell policy signature (literal tokens only)');
  return s.map(normalizeToken);
 });
 return {enabled:true,mode:raw.mode,describe:()=>({enabled:true,mode:raw.mode,tools:[...tools.keys()],signatures:signatures.length,limits:'Literal known signatures only; aliases, scripts, composed variables, terminal fragmentation and external processes are not a security boundary.'}),
  classify(exec){
   if(!tools.has(exec.name))return null;
   const tokens=tokenize(exec.arguments?.[tools.get(exec.name)]);
   if(!tokens)return {type:'unknown'}; // malformed/uninspectable configured entry fails closed
   const i=signatures.findIndex(s=>tokens.some((_,n)=>s.every((x,j)=>tokens[n+j]===x)));
   return i<0?null:{type:'match',signature:i+1};
  }};
}
const eventSet=new Set(['gate-denied','shell-denied','shell-matched','tool-completed','tool-failed']);
export function createJournal(root){
 const dir=resolve(root,'.director'),file=resolve(dir,'production-events.jsonl');let unavailable=false;
 function safe(create){
  if(create)mkdirSync(dir,{recursive:true,mode:0o700});
  if(!existsSync(dir))return false;
  if(lstatSync(dir).isSymbolicLink()||realpathSync(dir)!==dir)throw Error('Unsafe diagnostic directory');
  if(existsSync(file)&&(lstatSync(file).isSymbolicLink()||!statSync(file).isFile()))throw Error('Unsafe diagnostic file');
  return true;
 }
 return {
  record(event,tool){
   if(!eventSet.has(event)||typeof tool!=='string'||!/^[A-Za-z0-9_.:-]{1,128}$/.test(tool))return;
   try{
    safe(true);if(existsSync(file)&&statSync(file).size>=2*1024*1024){unavailable=true;return;}
    const fd=openSync(file,'a',0o600);try{writeSync(fd,JSON.stringify({at:new Date().toISOString(),event,tool})+'\n');}finally{closeSync(fd);}
   }catch{unavailable=true;} // diagnostics cannot bypass or replace a guard decision
  },
  summary(){
   const counts=Object.create(null),byTool=Object.create(null);let malformed=0,entries=0,limited=unavailable;
   try{
    if(safe(false)&&existsSync(file)){
     if(statSync(file).size>2*1024*1024+1024)throw Error('Oversized diagnostics');
     for(const l of readFileSync(file,'utf8').split('\n').filter(Boolean)){
      try{const x=JSON.parse(l);if(!eventSet.has(x.event)||typeof x.tool!=='string'||!/^[A-Za-z0-9_.:-]{1,128}$/.test(x.tool))throw Error();entries++;counts[x.event]=(counts[x.event]??0)+1;const t=byTool[x.tool]??={};t[x.event]=(t[x.event]??0)+1;}catch{malformed++;}
     }
    }
   }catch{limited=true;}
   return {entries,counts,byTool,malformed,limited,scope:'Local tool/result and guard observations, not proof of visual quality or complete shell coverage. No script, command arguments, model text, file paths or session IDs in journal.'};
  }};
}
export function outputProvenance(s,f,binding){
 const hit=[...s.outputHistory].reverse().find(o=>o.result?.path===f.path&&o.result?.sha256===f.sha256&&o.result?.bytes===f.bytes&&o.revision===s.revision);
 if(!hit)return {origin:'external-or-untracked'};
 if(hit.role==='delivery'&&hit.binding===binding)return {origin:'managed-current',job:hit.job,version:hit.version??null};
 return {origin:'managed-unbound-or-previs',job:hit.job};
}
function runFrame(ffmpeg,args,signal){
 return new Promise((ok,fail)=>{
  if(signal?.aborted)return fail(Error('Sampling cancelled'));
  const p=spawn(ffmpeg,args,{shell:false,windowsHide:true,stdio:['ignore','ignore','pipe']});let err='',timed=false;
  const stop=()=>{p.kill('SIGTERM');setTimeout(()=>{if(p.exitCode===null&&p.signalCode===null)p.kill('SIGKILL');},1500).unref();};
  const timer=setTimeout(()=>{timed=true;stop();},20000);signal?.addEventListener('abort',stop,{once:true});
  const end=()=>{clearTimeout(timer);signal?.removeEventListener('abort',stop);};
  p.stderr.on('data',b=>{if(err.length<2000)err+=b.toString('utf8').slice(0,2000-err.length);});
  p.once('error',e=>{end();fail(e);});p.once('close',code=>{end();code===0&&!timed&&!signal?.aborted?ok():fail(Error('Frame sampling failed: '+code+' '+err.slice(-250)));});
 });
}
export async function extractFrames({root,source,inspect,ffmpegPath,times,signal}){
 if(typeof ffmpegPath!=='string'||!ffmpegPath.trim())throw Error('Operator must configure ffmpegPath');
 const initial=inspect(source,'delivery'),duration=initial.media.duration;
 const limitations='Requested seek positions, not verified exact frame PTS. Actual decoded stills only; no playback, no audio listening, no quality judgment. Inspect the images and register only necessary genuine evidence.';
 const points=times===undefined?Array.from({length:5},(_,i)=>duration*(i+0.5)/5):times;
 if(!Array.isArray(points)||!points.length||points.length>8||points.some(t=>!Number.isFinite(t)||t<0||t>=duration)||new Set(points).size!==points.length)throw Error('Provide 1–8 distinct sample times within actual duration');
 const base=resolve(root,'director-evidence');mkdirSync(base,{recursive:true,mode:0o700});
 if(realpathSync(base)!==base||lstatSync(base).isSymbolicLink())throw Error('Unsafe sample output directory');
 const key=createHash('sha256').update(JSON.stringify({algorithm:'avd-stills-v1',source:initial.path,sha256:initial.sha256,points})).digest('hex').slice(0,32);
 const dir=resolve(base,'samples-'+key),manifestPath=resolve(dir,'manifest.json');
 function sourceUnchanged(){const after=inspect(source,'delivery');if(after.sha256!==initial.sha256||after.bytes!==initial.bytes)throw Error('Source changed during sampling');}
 try{mkdirSync(dir,{mode:0o700});}catch(e){
  if(e.code!=='EEXIST')throw e;
  if(realpathSync(dir)!==dir||lstatSync(dir).isSymbolicLink()||!existsSync(manifestPath)||lstatSync(manifestPath).isSymbolicLink()||statSync(manifestPath).size>65536)throw Error('Existing sample set is incomplete or unsafe; inspect before reusing');
  const m=JSON.parse(readFileSync(manifestPath,'utf8'));
  if(m.source!==initial.path||m.sourceSha256!==initial.sha256||!Array.isArray(m.frames)||m.frames.length!==points.length)throw Error('Existing sample manifest changed');
  const verifiedFrames=[];
  for(const [i,f] of m.frames.entries()){
   const expected=relative(root,resolve(dir,'frame-'+String(i+1).padStart(2,'0')+'.png'));
   if(f.path!==expected||f.requestedSecond!==points[i])throw Error('Existing sample file scope changed');
   const actual=inspect(f.path,'frame');if(actual.sha256!==f.sha256)throw Error('Existing sample file changed; do not silently replace evidence');
   verifiedFrames.push({path:actual.path,requestedSecond:points[i],sha256:actual.sha256,media:actual.media??null});
  }
  sourceUnchanged();return {source:initial.path,sourceSha256:initial.sha256,duration,frames:verifiedFrames,limitations,manifestPath:relative(root,manifestPath),reused:true};
 }
 const frames=[];
 try{
  for(const [i,requestedSecond] of points.entries()){
   signal?.throwIfAborted();
   const out=resolve(dir,'frame-'+String(i+1).padStart(2,'0')+'.png');
   await runFrame(ffmpegPath,['-hide_banner','-loglevel','error','-n','-ss',requestedSecond.toFixed(6),'-protocol_whitelist','file,crypto,data','-i',resolve(root,initial.path),'-map','0:v:0','-frames:v','1','-an','-vf',"scale='min(640,iw)':'min(640,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",'-threads','1',out],signal);
   const f=inspect(relative(root,out),'frame');
   frames.push({path:f.path,requestedSecond,sha256:f.sha256,media:f.media??null});
  }
  sourceUnchanged();
  const manifest={source:initial.path,sourceSha256:initial.sha256,duration,frames,limitations};
  writeFileSync(manifestPath,JSON.stringify(manifest,null,2)+'\n',{flag:'wx',mode:0o600});
  return {...manifest,manifestPath:relative(root,manifestPath),reused:false};
 }catch(e){rmSync(dir,{recursive:true,force:true});throw e;}
}

// Native question body is bounded in Unicode code points, not just a model guideline.
// Scope remains in the exact bound local report; truncated/multiple items explicitly require it.
export function shortApproval(type,req,reason,reportId){
 const d=req.detail,id=reportId.slice(0,8),labels={previs:'预演',final:'终验',resume:'续作',reopen:'重开',change:'变更'};
 let omitted=false;
 const cut=(v,n)=>{const a=Array.from(String(v??'').replace(/\s+/g,' ').trim());if(a.length>n){omitted=true;return a.slice(0,n-1).join('')+'…';}return a.join('');};
 const files=xs=>{if(!xs?.length)return '无';if(xs.length!==1){omitted=true;return xs.length+'个（看全部）';}const name=String(xs[0].path).replace(/\\/g,'/').split('/').at(-1);return cut(name,18);};
 const header=labels[type]+' · r'+req.revision;
 let question,parts,max=100;
 if(type==='previs'){
  question='看完样片，是否进入正式制作？';
  parts=['样片 '+files(d.artifacts),'方向 '+cut(d.selected?.expression??d.plan,20),'未验 '+cut(d.review.unverified,18)];
  if(d.review.origin==='self')parts.push('未独立审阅');
 }else if(type==='final'){
  question='看完、听完成片，是否验收？';
  parts=['成片 '+files(d.files),'未验 '+cut(d.unverified,21),'问题 '+cut(d.knownIssues,19)];
 }else if(type==='resume'){
  question='是否批准追加该问题的返工预算？';max=160;
  parts=['停止 '+cut(d.stopped.reason,42),'建议/代价 '+cut(reason,50)];
  if(d.stopped.issue)parts.push('问题 '+cut(d.stopped.issue,15));omitted=true;
 }else if(type==='reopen'){
  question='重新开启已验收版本？修改后重新验收。';
  parts=['成片 '+files(d?.files),'原因 '+cut(reason,28)];
 }else if(type==='change'){
  question='是否批准锁定范围变更？先核对完整差异与代价。';max=160;omitted=true;
  const diff=[];
  if(d.modeBefore!==d.modeAfter)diff.push('权限 '+d.modeBefore+'→'+d.modeAfter);
  if(d.before!==d.after)diff.push('边界 '+cut(d.before,15)+'→'+cut(d.after,15));
  if(d.scriptBefore!==d.scriptAfter)diff.push('脚本变更');
  if(JSON.stringify(d.sourceBefore)!==JSON.stringify(d.sourceAfter))diff.push('源文件变更');
  if(JSON.stringify(d.creativeBefore)!==JSON.stringify(d.creativeAfter))diff.push('创意变更');
  if(d.checkpointBefore!==d.checkpointAfter)diff.push('审批点变更');
  parts=[diff.join('；'),'建议/代价 '+cut(reason,32)];
 }else throw Error('Unknown approval type');
 const detail=()=>parts.filter(Boolean).join('；')+'。'+(omitted?'先看详情#':'详情#')+id;
 let body=detail();
 // If a pathological input (e.g. huge number of changed fields) exceeds the budget,
 // retain the type and decision plus explicit full-report requirement, never a silent truncation.
 if(Array.from(header+question+body).length>max){
  omitted=true;parts=type==='previs'?['样片 '+(d.artifacts?.length??0)+'个','未验范围需核对',...(d.review.origin==='self'?['未独立审阅']:[])]:type==='final'?['成片 '+(d.files?.length??0)+'个','未验/缺陷须核对']:['范围、风险与代价须核对'];
  body=detail();
 }
 if(Array.from(header+question+body).length>max)throw Error('Approval summary exceeds hard limit');
 return {header,question,detail:body};
}
