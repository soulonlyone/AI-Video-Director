import {cards,adapters} from './alpha4-catalog.mjs';
export const media=['3d','mg','live','generated'];
export const goals=['product','explain','suspense','mood','contrast','transition','energy'];
export const engines=Object.keys(adapters);
export const channels=[...new Set(cards.map(c=>c.channel))];
export const assists=['off','light','adaptive','guided'];
const glyphs=x=>Array.from(x).length;
const limit=(v,n)=>Array.from(String(v??'')).slice(0,n).join('');
const byId=new Map(cards.map(c=>[c.id,c]));
const artForms={light:'静物摄影、舞台布光',space:'装置艺术、建筑摄影、舞台调度',action:'舞台表演、物件动画、视觉隐喻',cinema:'商业摄影、电影摄影',edit:'电影蒙太奇、剪辑、静物构图',composition:'编辑设计、信息设计、平面构成',sound:'影视声音设计、广播剧',effect:'影视合成与视觉效果'};
export function inferGoal(plan){
 const s=[plan?.intent,plan?.scriptBasis].join(' ');
 if(/产品|主机|预告|广告|宣传|品牌|product|teaser|commercial|launch|showcase/i.test(s))return 'product';
 if(/对比|反差|compare|contrast/i.test(s))return 'contrast';
 if(/悬念|谜|suspense|mystery/i.test(s))return 'suspense';
 if(/氛围|情绪|mood|atmosphere/i.test(s))return 'mood';
 return 'explain';
}
export function creativeConfig(config={}){
 const level=config.creativeAssist??'adaptive';
 if(!assists.includes(level))throw Error('Invalid creativeAssist: use off/light/adaptive/guided');
 return level;
}
export function chooseCards({medium,goal,engine='generic',level='adaptive',ids,channel}){
 if(!media.includes(medium)||!goals.includes(goal)||!engines.includes(engine)||!assists.includes(level))throw Error('Invalid creative query');
 if(channel!==undefined&&!channels.includes(channel))throw Error('Invalid craft channel');
 if(ids!==undefined&&(!Array.isArray(ids)||ids.length<1||ids.length>3||new Set(ids).size!==ids.length||ids.some(id=>!byId.has(id))))throw Error('Choose 1–3 known technique IDs');
 if(level==='off')return [];
 if(ids)return ids.map(id=>byId.get(id)); // permitted cross-media analogies, adapter still conditional
 const n=level==='light'?2:level==='guided'?4:3;
 const pool=cards.filter(c=>c.media.includes(medium)&&(!channel||c.channel===channel));
 const ranked=pool.filter(c=>c.goals.includes(goal));
 const matches=ranked.length?ranked:pool;
 const result=[],usedChannels=new Set();
 for(const c of matches){if(usedChannels.has(c.channel))continue;result.push(c);usedChannels.add(c.channel);if(result.length===n)return result;}
 for(const c of matches){if(!result.includes(c))result.push(c);if(result.length===n)break;}
 return result;
}
export function creativeQuery(a,configured='adaptive',plan=null){
 if(configured==='off')return {enabled:false,note:'创意辅助已禁用，不改变既有导演规则。'};
 const medium=a?.medium??plan?.medium,goal=a?.goal??inferGoal(plan),engine=a?.engine??'generic';
 // Model-selected depth may not exceed operator-configured light; no per-model assumptions.
 const level=configured==='light'?'light':configured==='guided'?'guided':a?.depth??(plan?.complexity==='complex'?'guided':'adaptive');
 if(!['light','adaptive','guided'].includes(level))throw Error('Invalid query depth');
 const selected=chooseCards({medium,goal,engine,level,ids:a?.ids,channel:a?.channel});
 const result={medium,goal,engine,level,engineStatus:'仅为候选实现路径；Agent须核实现有软件、资产、权限及实际能力。不代表已安装或可用。',
  approach:'先读真实资产或脚本；写出画面发生何种有意义的变化。复杂项目比较实质不同机制；挑选适用或自行创造，允许静止和直接信息表达。不要照搬案例。先验证最大视觉风险，不增加例行用户审核。',
  cards:selected.map(({id,title,channel,use,scene,avoid,test,cap})=>({id,title,channel,reference:artForms[channel],use,scene,avoid,test,implementation:adapters[engine][cap]})),
  next:'把实际选择/理由写入已有计划 paths、artDirection、segments；可选 creativeStudy 记录代表段落的依据、画面变化、实现与验证。无需扩写报告，不需要使用全部技法。'};
 if(glyphs(JSON.stringify(result))>4200)throw Error('Creative payload exceeds bounded budget');
 return result;
}
// The cue is a heuristic, not a quality score or a gate. Do not penalize intentional stillness.
// Study is optional and held by the authoritative plan; no separate state or extra approval.
export function planCue(plan,level='adaptive',openIssues=0){
 if(level==='off'||!plan||plan.mode==='execution')return null;
 const goal=inferGoal(plan),selected=plan.paths?.find(x=>x.id===plan.selected)?.expression??'';
 const copy=[selected,plan.artDirection,...(plan.segments??[]).slice(0,6).map(s=>s.purpose)].join(' ');
 const camera=/平移|推拉|拉近|推近|环绕|旋转|特写|zoom|pan|dolly|orbit|close.up|camera (move|rotation)/i.test(copy);
 const other=/遮挡|揭示|光影变化|灯光变化|材质响应|物体交互|场景演化|交互|行为|对照|主体动作|停顿|light (shift|change|reveal)|reveal|occlu|material response|object action|scene evolution|interaction|contrast|cause|stillness/i.test(copy);
 const study=plan.creativeStudy?.length??0;
 const needs=!study&&(level==='guided'||plan.complexity==='complex'||goal==='product')||camera&&!other||openIssues>0;
 if(!needs)return null;
 const candidates=chooseCards({medium:plan.medium,goal,level:level==='light'?'light':'adaptive'}).map(({id,title,scene})=>({id,title,example:limit(scene,65)}));
 return {kind:'advisory',goal,candidates,reason:camera&&!other?'方案文字疑似只描述相机操作；请核对真实主体/光影/空间/动作或克制静止的叙事动机。':openIssues?'针对实际缺陷选一个替代机制，不重新探索已锁定方向。':'代表段落可检查是否有与内容相关的实际视觉变化；有充分理由可保留简单做法。',
  next:'如有实质创意不确定性，按需 director_creative；有依据的成熟方案直接制作。非评分、非阻塞，不要求增加镜头或特效。'};
}
export function creativePrompt(status,level){
 if(level==='off')return '';
 const p=status.state.plan;
 if(status.phase==='setup')return '创意辅助：开放式创作先查实际资产/内容，明确主体特征及许可内可新增元素。'+(level==='light'?'必要时':'建议一次')+'调用 director_creative(媒介/目标/实际工具)，从有意义的画面机制而非机位或参数选择；可原创、静止或简单表达。选中方案登记在 director_begin，可用 creativeStudy；不要增加审批。';
 if(p?.mode==='execution')return '';
 if(status.phase==='planning/previs'){
  const cue=planCue(p,level,status.state.issues.filter(i=>i.open).length);
  return cue?'创意辅助：'+cue.reason+' 候选 '+cue.candidates.map(c=>c.id).join('/')+'；按需取卡、用真实样张/短段验证。无需重新提交已有有效预演。':'创意辅助：按选定的主体、光影/空间、动作或构图实现可见意图；不机械复述旁白，不为复杂而复杂。';
 }
 if(status.phase==='review')return '创意审查：对照实际产物指出镜头带来了什么新信息/情绪、资产特征是否被利用、动作与光影/空间是否有动机；仅静帧/元数据时不得评价连续运动或听感。有具体缺陷才提出一个局部替代及验证，沿用现有返工预算。简单有效可直接通过。';
 return '';
}
export function studyPacket(plan){return (plan.creativeStudy??[]).slice(0,3);}
