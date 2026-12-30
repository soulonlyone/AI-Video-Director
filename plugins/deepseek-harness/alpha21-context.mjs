// Presentation/context layer only. The authoritative V1.0 rules and Alpha 2 gates remain separate.
import {readFileSync,realpathSync,statSync} from 'node:fs';
import {relative,resolve,isAbsolute,sep} from 'node:path';
import {createHash} from 'node:crypto';

const REF={
 core:'references/01-director-core.md',story:'references/02-visual-storytelling.md',
 art:'references/03-art-direction.md',camera:'references/04-cinematography.md',
 motion:'references/05-motion-design.md',editing:'references/06-editing-rhythm.md',
 sound:'references/07-sound-direction.md',antiAI:'references/08-anti-ai.md',
 tech:'references/09-technical-orchestration.md',quality:'references/10-quality-control.md',
 workflow:'references/11-production-workflow.md',cases:'references/12-case-library.md',
 mg:'references/media-mg-animation.md',generated:'references/media-generative-video.md',
 '3d':'references/media-3d-animation.md',live:'references/media-live-action.md',
 state:'references/project-state-spec.md',skill:'SKILL.md',
};
export const knowledgeIds=Object.freeze(Object.keys(REF));
export const statusViews=['summary','plan','evidence','issues','delivery','full','metrics'];
const chars=x=>Array.from(String(x??''));
export const brief=(value,limit)=>{const a=chars(value);return a.length<=limit?a.join(''):a.slice(0,limit).join('')+'…[详见原文]';};
const line=(s,n)=>brief(String(s??'').replace(/\s+/g,' ').trim(),n);
const slice=(a,n)=>({items:a.slice(0,n),total:a.length,omitted:Math.max(0,a.length-n)});
const phaseStage=p=>p==='setup'?'setup':p==='planning/previs'?'previs':p==='review'?'review':p==='awaiting-previs-authorization'?'approval':p==='awaiting-human-feedback'?'feedback':p==='render-ready'||p==='rendering'?'production':p==='awaiting-final-human'?'delivery':p==='human-intervention'?'stopped':'accepted';
const CORE=[
 'AI Video Director V1.1 Alpha 2.1 | V1.0 权威规则不变。先理解目标、脚本、事实、段落意义→创意→工具；画面补充/延伸/反衬/解释旁白，优先场景、行为、物体关系，适当允许直接文字图解。L3+L4 偏L4，表达自由、内容边界严格。以现有人类艺术/摄影/声音实践提炼语言，不照搬，不以配色表、炫技或蓝粒子替代实际效果。DC01/03/05/07–12。',
 'DC02/04/06：自主、协作、执行三模式；意图不明默认协作；已授权低风险判断自行完成，跨权限/锁定内容/不可逆/超预算才询问，重要协作决策请人类。P0事实/权利/锁定>P1用户>P2导演>P3技术。支持按段落动态调整，不扩大授权。复杂选择对比实质不同路径、推荐，简单可单路径。',
 'WF02/03/04：同一项目恢复脚本、锁定、纲领、连续性、证据与预算；只使受影响验证失效。先代表性关键帧，再有实质风险的最低成本动态/声音预演；有效证据复用。先执行 director_begin，director_submit_previs，director_review，再按门禁使用正式渲染；不得绕过通用终端。工具能力真实核实，不能制作就说明。',
 'Q02/03/04/05：依据真实产物评价，不以工程、抽帧、波形冒充观看/听觉，不预测观众留存或虚构评分。区分创作与审阅、客观错误/意图冲突/审美分歧；复杂时独立审阅，有能力不足或实质风险则明确未验。按意图诊断PPT/AI感，不禁用任何合理媒介或风格。',
 'WF06.01/02：局部最多3轮、同问题连续无改善2轮、未锁定核心重构最多2轮，先到即停；保留最佳版本、预算、受影响范围，给方案和推荐由人类定；不能重命名或换Agent规避。Q07.01：真实成片只能由人类最终验收；修改失效，沉默不算批准。',
 'ER02/SD：声画双向协商，授权内可非破坏重剪配音、保留原音和语义/身份；声音服务叙事，有授权且克制，不机械贴合音轨。',
 '需要该阶段专业细则时用 director_knowledge(module, ruleIds?) 取权威原文；首次相关专业决策前，若细则不在当前上下文，读取相关模块而非全库；对同一可用资料不重复读取；上下文压缩、专业任务改变或疑义时补读。使用 director_status(view:"plan"|"evidence"|"issues"|"delivery") 获取需用的完整项目部分；跨会话/压缩先恢复当前实际范围，不能把标注省略的摘要当成完整锁定约束。',
 '人类交互：先展示真实关键帧/样片/成片或明确可访问位置，常规只说明需决定事项、推荐、重要未验/缺陷及文件，约150字以内（不含文件路径）；禁止先生成长篇汇报或逐项参数审批。重大变更/新增成本必须如实说明范围、影响和备选，详细报告由插件保存。只在门禁明确要求、授权边界或最终验收时使用原生确认。',
].join('\n');
const STAGES={
 setup:['从脚本识别段落目标、关键信息、观众理解与事实；用可感知画面推荐方向，确定全片连续性和风险，不先列色板/参数。','core/story/art/workflow/state'],
 previs:['叙事：段落行为与因果、身份/母题连续；美术：主体、层级、光色空间和材质以真实样张验证。镜头：主体运动、相机/观察变化、遮挡揭示各有动机，避免机械平移；按题材选择合理性。运动：起止、力度、层次与停顿服务动作。剪辑：切点/声桥/留白按意义组织；声音：保真、情感、层次、授权。低成本优先验证最大返工风险。','story/art/camera/motion/editing/sound/antiAI'],
 review:['审实际证据位置、范围与版本，先事实/锁定/交付，再美术、镜头、动作、剪辑、声音与连续性；查实际症状与根因，不贴标签。明确可验证与未验证；重要未知升级。修订同问题用稳定ID，只改必要段落。','quality/antiAI/camera/motion/editing/sound'],
 approval:['只在现有门禁或授权边界要求时确认，提供实际预演、推荐与未验证范围；不让用户代替导演判断可逆细节。','core/quality/workflow'],
 feedback:['真实人类反馈未批准。明确意见按权限用原 issueId 局部返工并验证新证据；不明确只问一句，若只是提问则回答。仅在用户要求重新确认原样时重新调用原生确认。','core/quality/workflow'],
 production:['遵守已选方向和有效预演，低成本技术实现、局部复用、锁定和规格验证。不要为了技术复杂度重做已有效成果。','tech/workflow/camera/motion/editing/sound'],
 delivery:['终检实际输出、内容、声画、衔接、规格和可编辑性；显式列未感知部分与已知缺陷。先交付可观看成片，再问人类验收。','quality/workflow/sound/editing'],
 stopped:['停止受影响工作，保留最佳输出和已尝试证据；提出可行选项、代价、推荐，等待人类授权；不要无限审查。','workflow/core/quality'],
 accepted:['人类验收仅绑定当前文件；不自行修改或重复审批。若实质修改需人类重新开启并重新验收。','quality/workflow'],
};
export function createKnowledge(root){
 const base=realpathSync(root),cache=new Map();
 function read(module){
  if(!Object.hasOwn(REF,module))throw Error('Unknown knowledge module');
  if(cache.has(module))return cache.get(module);
  const path=REF[module],real=realpathSync(resolve(base,path)),rel=relative(base,real);
  if(!rel||rel==='..'||rel.startsWith('..'+sep)||isAbsolute(rel)||!statSync(real).isFile())throw Error('Unsafe knowledge path');
  const content=readFileSync(real,'utf8'),sha256=createHash('sha256').update(content).digest('hex');
  const result={module,path,sha256,content};cache.set(module,result);return result;
 }
 return {read(module,ruleIds){
  const m=read(module);
  if(ruleIds===undefined)return {...m};
  if(!Array.isArray(ruleIds)||ruleIds.length>16||ruleIds.some(id=>typeof id!=='string'||!/^[A-Z]+\d+\.\d+$/.test(id)))throw Error('Invalid ruleIds (max 16 exact IDs)');
  if(!ruleIds.length)return {...m};
  const lines=m.content.split(/\r?\n/),found=[...new Set(ruleIds)].map(id=>{
   const l=lines.find(x=>x.startsWith('- **'+id+' '));
   if(!l)throw Error('Rule '+id+' is not defined in '+module+'; use its authoritative module');
   return l;
  });
  return {module,path:m.path,sha256:m.sha256,ruleIds:[...new Set(ruleIds)],content:found.join('\n')};
 }};
}

export function compactStatus(status){
 const {state:s}=status,p=s.plan;
 return {
  phase:status.phase,revision:s.revision,formalRenderBlocked:status.formalRenderBlocked,
  blockers:status.blockers.slice(0,8),blockerCount:status.blockers.length,blockersOmitted:Math.max(0,status.blockers.length-8),
  ...(p?{mode:p.mode,medium:p.medium,complexity:p.complexity,selected:p.selected,intent:brief(p.intent,120),
   evidenceCount:s.evidence.length,segments:p.segments.length,risks:p.risks.length,
   needsHumanPrevis:status.blockers.some(x=>x.includes('Native human decision')),
   review:s.review?{origin:s.review.origin,decision:s.review.decision,unverified:brief(s.review.unverified,120)}:null,
   ...(s.pendingFeedback?{pendingFeedback:{id:s.pendingFeedback.id,type:s.pendingFeedback.type,feedback:brief(s.pendingFeedback.feedback??'待说明修改意见',120)}}:{}),
   openIssues:slice(s.issues.filter(i=>i.open).map(i=>({id:i.id,segment:i.segment,symptom:brief(i.symptom,80),attempts:i.attempts.length,localBudget:i.localBudget,noImproveBudget:i.noImproveBudget})),3),
   coreRebuilds:s.coreRebuilds,coreBudget:s.coreBudget,
   stopped:s.stopped?{reason:brief(s.stopped.reason,200),issue:s.stopped.issue}:null,
   deliveryCount:s.delivery?.files.length??0,humanAccepted:!!s.accepted&&status.phase==='human-accepted'}:{}),
  guardedTools:status.guardedTools,renderJobs:status.renderJobs,legacyStatePresent:status.legacyStatePresent,
  detail:'完整项目原文：director_status(view:"plan"/"evidence"/"issues"/"delivery"/"full")。摘要不等于完整授权或质量证明。',
 };
}
export function selectStatus(status,{view='summary',segment}={}){
 if(!statusViews.includes(view)||view==='metrics')throw Error('Invalid status view');
 const s=status.state;
 if(segment!==undefined&&(!s.plan||!s.plan.segments.some(x=>x.id===segment)))throw Error('Unknown segment ID');
 if(view==='summary')return compactStatus(status);
 if(view==='full')return status;
 const scope={phase:status.phase,revision:s.revision,...(segment?{segment}:{})};
 if(view==='plan')return {...scope,plan:s.plan&&segment?{...s.plan,segments:s.plan.segments.filter(x=>x.id===segment),risks:s.plan.risks.filter(x=>x.segment===segment),...(s.plan.creativeStudy?{creativeStudy:s.plan.creativeStudy.filter(x=>x.segment===segment)}:{})}:s.plan};
 if(view==='evidence')return {...scope,evidence:s.evidence.filter(x=>!segment||x.segment===segment),review:s.review,preApproval:s.preApproval};
 if(view==='issues')return {...scope,issues:s.issues.filter(x=>!segment||x.segment===segment||x.segment==='project'),coreRebuilds:s.coreRebuilds,coreBudget:s.coreBudget,stopped:s.stopped,...(s.pendingFeedback?{pendingFeedback:s.pendingFeedback}:{})};
 return {...scope,delivery:s.delivery,accepted:s.accepted,outputHistory:s.outputHistory};
}
export function compactSection(status){
 const s=status.state,p=s.plan,[guidance,refs]=STAGES[phaseStage(status.phase)];
 return [CORE,'本阶段：'+status.phase+' | revision '+s.revision+' | 门禁：'+(status.blockers.length?status.blockers.slice(0,4).join('; ')+(status.blockers.length>4?'；另'+(status.blockers.length-4)+'项，查status':''):'无阻塞'),
  '阶段判断：'+guidance,
  '按需模块 ID：'+refs+(p?' / '+p.medium:'')+'；其他：skill/cases/state（权威原文，不把摘要当全部规则）。',
  ...(p?['项目定位（截短会标明）：'+JSON.stringify({mode:p.mode,medium:p.medium,selected:p.selected,intent:brief(p.intent,120),constraints:brief(p.constraints,360),segmentCount:p.segments.length,riskCount:p.risks.length,openIssues:s.issues.filter(i=>i.open).length,stopped:s.stopped?.reason??null})]:[])].join('\n');
}

// Full authoritative data remains available to the child via director_status; remove hashes/history,
// rejected creative paths, and duplicate test metadata from its initial review packet.
export function reviewPacket(r){
 const p=r.plan;
 return {
  plan:{medium:p.medium,mode:p.mode,intent:p.intent,constraints:p.constraints,scriptBasis:p.scriptBasis,
   sourceFiles:p.sourceFiles.map(f=>f.path),selected:p.paths.find(x=>x.id===p.selected),
   artDirection:p.artDirection,soundDirection:p.soundDirection,segments:p.segments,risks:p.risks},
  evidence:r.evidence.map(({path,kind,segment,riskIds,coverage,observed,limitations,media})=>({path,kind,segment,riskIds,coverage,observed,limitations,...(media?{media}:{})})),
  issues:r.issues.map(({id,segment,symptom,recommendation,attempts,localBudget,noImproveBudget})=>({id,segment,symptom,recommendation,attemptCount:attempts.length,localBudget,noImproveBudget})),
 };
}
const title={previs:'确认预演',final:'验收成片',resume:'继续返工',reopen:'重新开启已验收版本',change:'变更锁定内容或权限'};
const paths=(files=[])=>{const names=files.slice(0,3).map(x=>x.path);return names.join('、')+(files.length>3?' 等'+files.length+'项（先核对完整清单）':'');};
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function changes(d){
 const parts=[];
 if(d.modeBefore!==d.modeAfter)parts.push('权限：'+d.modeBefore+' → '+d.modeAfter);
 for(const [label,b,a] of [['内容边界',d.before,d.after],['脚本',d.scriptBefore,d.scriptAfter],['审批点',d.checkpointBefore,d.checkpointAfter]]){
  if(!equal(b,a))parts.push(label+'：'+line(typeof b==='string'?b:JSON.stringify(b),35)+' → '+line(typeof a==='string'?a:JSON.stringify(a),35));
 }
 for(const [label,b,a] of [['意图',d.creativeBefore?.intent,d.creativeAfter?.intent],['美术',d.creativeBefore?.artDirection,d.creativeAfter?.artDirection],['表达路线',d.creativeBefore?.selected?.expression,d.creativeAfter?.selected?.expression]]){
  if(!equal(b,a))parts.push(label+'：'+line(b,35)+' → '+line(a,35));
 }
 if(!equal(d.sourceBefore,d.sourceAfter))parts.push('权威源文件变化：'+paths(d.sourceAfter)+'（包括内容哈希变化，核对清单）');
 return parts;
}
export function approvalPresentation(type,req,reason,reportPath){
 const d=req.detail,sign='详情清单：'+reportPath+'（可让Agent打开；截短内容须先核对）';
 const rec='建议：'+line(reason,55);
 let lines,question;
 switch(type){
  case 'previs':
   question='请查看实际预演，再决定是否进入正式制作。';
   lines=['方向：'+line(d.selected?.expression??d.plan,30),'建议：'+line(reason,35),'样片：'+paths(d.artifacts),'未验：'+line(d.review.unverified,45),
    ...(d.review.origin==='self'?['独立审阅未完成；需你确认。']:[])];break;
  case 'final':
   question='请实际观看、试听全部成片，再验收此版本。';
   lines=['成片：'+paths(d.files),'已验：'+line(d.verified,30),'未验：'+line(d.unverified,40),'已知问题：'+line(d.knownIssues,40)];break;
  case 'resume':
   question='是否批准针对停止问题追加原有规则允许的预算？';
   lines=['建议与选项：'+line(reason,120),'停止：'+line(d.stopped.reason,65),...(d.stopped.issue?['问题：'+d.stopped.issue]:[])];break;
  case 'reopen':
   question='是否允许修改已验收版本？修改后必须重新验收。';
   lines=[rec,'原成片：'+paths(d?.files)];break;
  case 'change':
   question='以下锁定范围发生变化；请核对影响、替代方案和成本后确认。';
   lines=['建议与代价：'+line(reason,120),...changes(d),'重大变更：完整前后值及影响/代价请查详情清单。'];break;
  default:throw Error('Unknown approval type');
 }
 return {header:title[type]+' · 版本 r'+req.revision,question,detail:[...lines.filter(Boolean),sign].join('\n')};
}

export function createMetrics(){
 let stage='setup';const phases={};
 const count=(name,value)=>{const s=phases[stage]??=( {promptBuilds:0,promptBytes:0,toolResponses:0,toolBytes:0,approvalDisplays:0,approvalBytes:0} );
  const bytes=Buffer.byteLength(value,'utf8');s[name+'Bytes']+=bytes;s[name==='prompt'?'promptBuilds':name==='tool'?'toolResponses':'approvalDisplays']++;};
 return {stage:p=>{stage=p;},prompt:s=>count('prompt',s),tool:s=>count('tool',s),approval:s=>count('approval',s),
  read:()=>({phases:JSON.parse(JSON.stringify(phases)),scope:'本进程插件构建的 UTF-8 字节和次数；不是模型账单Token，不含宿主历史、缓存、模型生成或其他工具。重启清零。'})};
}
