import {cards,adapters} from './creative-catalog.mjs';
export const media=['3d','mg','live','generated'];
export const goals=['product','explain','suspense','mood','contrast','transition','energy','narrative','document','inform','persuade','open'];
export const topics=['general','product','fiction','documentary','people','history','culture','nature','science','education','news','society','brand','lifestyle','sports','arts'];
export const engines=Object.keys(adapters);
export const channels=[...new Set(cards.map(c=>c.channel))];
export const assists=['off','light','adaptive','guided'];
const glyphs=x=>Array.from(x).length;
const limit=(v,n)=>Array.from(String(v??'')).slice(0,n).join('');
const byId=new Map(cards.map(c=>[c.id,c]));
const artForms={light:'静物摄影、舞台布光',space:'装置艺术、建筑摄影、舞台调度',action:'舞台表演、物件动画、视觉隐喻',cinema:'电影摄影、纪录摄影、商业摄影',edit:'电影蒙太奇、剪辑、静物构图',composition:'编辑设计、信息设计、平面构成',sound:'影视声音设计、广播剧',effect:'影视合成与视觉效果'};
// Routing hints, not an exclusive classification or authorization. Generic publicity/teaser is NOT a product.
const topicRules=[
 ['news',/资讯|新闻|报道|news|journalism/i],
 ['documentary',/纪录片|纪实|采访|documentary|interview/i],
 ['fiction',/剧情|故事片|微电影|虚构|短剧|fiction|drama|short film/i],
 ['history',/历史|史料|档案|文物|history|historic|archive/i],
 ['culture',/文化|非遗|博物馆|传统|culture|heritage|museum/i],
 ['nature',/自然|生态|野生|风光|nature|wildlife|landscape/i],
 ['sports',/运动员|赛事|竞技|体育|sports|athlete/i],
 ['education',/教学|教程|课程|课堂|tutorial|education|lesson/i],
 ['science',/科普|科学|原理|science|scientific/i],
 ['people',/人物|传记|人物故事|portrait|biograph/i],
 ['society',/社会议题|公益|公共服务|social issue|public service/i],
 ['lifestyle',/生活方式|美食|旅行|日常|手艺|lifestyle|cooking|travel|daily life/i],
 ['arts',/艺术|舞蹈|音乐|诗歌|表演|\barts?\b|dance|poetry|performance/i],
 ['product',/产品|商品|主机|机箱|sourced product|\bproduct\b|\bpc\b|computer case/i],
 ['brand',/品牌|企业|机构|brand|company|organization/i],
];
export function inferTopic(plan){
 const headline=String(plan?.intent??''),body=String(plan?.scriptBasis??'');
 return topicRules.find(([,re])=>re.test(headline))?.[0]??topicRules.find(([topic,re])=>topic!=='product'&&re.test(body))?.[0]??'general';
}
export function inferGoal(plan){
 const s=String(plan?.intent??'')+' '+String(plan?.scriptBasis??''),t=inferTopic(plan);
 if(/对比|反差|compare|contrast/i.test(s))return 'contrast';
 if(/悬念|谜|suspense|mystery/i.test(s))return 'suspense';
 if(/氛围|情绪|mood|atmosphere/i.test(s))return 'mood';
 if(t==='news')return 'inform';
 if(t==='documentary'||t==='people')return 'document';
 if(t==='fiction'||t==='history'||t==='culture'||t==='arts')return 'narrative';
 if(t==='nature')return 'document';
 if(t==='education'||t==='science')return 'explain';
 if(t==='product'&&/产品|商品|主机|机箱|\bproduct\b|\bpc\b|computer case/i.test(s))return 'product';
 if(t==='brand'||t==='society')return /宣传|推广|号召|promot|persuad/i.test(s)?'persuade':'narrative';
 if(t==='sports')return 'energy';
 if(t==='lifestyle')return 'narrative';
 if(/解释|讲解|说明|explain|teach/i.test(s))return 'explain';
 return 'open';
}
const productExamples=new Set(['light-reveal','occlusion','object-action','macro-focus','stage-architecture','material-response','match-cut','parallax','stillness','practical-reveal']);
export function creativeConfig(config={}){
 const level=config.creativeAssist??'adaptive';
 if(!assists.includes(level))throw Error('Invalid creativeAssist: use off/light/adaptive/guided');
 return level;
}
export function chooseCards({medium,goal,topic=goal==='product'?'product':'general',engine='generic',level='adaptive',ids,channel}){
 if(!media.includes(medium)||!goals.includes(goal)||!topics.includes(topic)||!engines.includes(engine)||!assists.includes(level))throw Error('Invalid creative query');
 if(channel!==undefined&&!channels.includes(channel))throw Error('Invalid craft channel');
 if(ids!==undefined&&(!Array.isArray(ids)||ids.length<1||ids.length>3||new Set(ids).size!==ids.length||ids.some(id=>!byId.has(id))))throw Error('Choose 1–3 known technique IDs');
 if(level==='off')return [];
 if(ids)return ids.map(id=>byId.get(id)); // Explicit cross-topic/media analogies remain available.
 const n=level==='light'?2:level==='guided'?4:3;
 const pool=cards.filter(c=>c.media.includes(medium)&&(!channel||c.channel===channel)&&(topic==='product'||!productExamples.has(c.id)));
 // Topic is an optional hint. A generic or unrelated subject does not fall into product photography.
 const topical=c=>topic==='product'?productExamples.has(c.id):c.topics.includes(topic);
 const neutral=c=>!productExamples.has(c.id)&&!c.topics.length;
 const match=c=>c.goals.includes(goal)||goal==='open'&&neutral(c);
 const tier=c=>topical(c)&&match(c)?0:neutral(c)&&match(c)?1:topical(c)?2:match(c)?3:neutral(c)?4:5;
 const ranked=[...pool].sort((a,b)=>tier(a)-tier(b));
 const result=[],usedChannels=new Set();
 // Keep both goal and topic relevance ahead of artificial technique diversity. Diversity within the same tier only.
 for(let priority=0;priority<=5;priority++){
  const same=ranked.filter(c=>tier(c)===priority);
  for(const c of same){if(usedChannels.has(c.channel))continue;result.push(c);usedChannels.add(c.channel);if(result.length===n)return result;}
  for(const c of same){if(!result.includes(c))result.push(c);if(result.length===n)return result;}
 }
 return result;
}
export function creativeQuery(a,configured='adaptive',plan=null){
 if(configured==='off')return {enabled:false,note:'创意辅助已禁用，不改变既有导演规则。'};
 const medium=a?.medium??plan?.medium,goal=a?.goal??inferGoal(plan),engine=a?.engine??'generic';
 const requestedTopic=a?.topic??(plan?inferTopic(plan):goal==='product'?'product':'general');
 if(typeof requestedTopic!=='string'||!requestedTopic.trim()||requestedTopic.length>64)throw Error('Invalid topic hint');
 const topic=topics.includes(requestedTopic)?requestedTopic:'general';
 // Model-selected depth may not exceed operator-configured light; no per-model assumptions.
 const level=configured==='light'?'light':configured==='guided'?'guided':a?.depth??(plan?.complexity==='complex'?'guided':'adaptive');
 if(!['light','adaptive','guided'].includes(level))throw Error('Invalid query depth');
 const selected=chooseCards({medium,goal,topic,engine,level,ids:a?.ids,channel:a?.channel});
 const result={medium,goal,topic,...(requestedTopic!==topic?{topicFallback:true}:{}),engine,level,engineStatus:'仅为候选实现路径；Agent须核实现有软件、资产、权限及实际能力。不代表已安装或可用。',
  approach:'题材仅是检索线索，并非风格限定；未知题材也可原创或跨题材参考。先读实际素材/脚本；写出有意义的画面变化。复杂项目比较实质不同机制；挑选适用或自行创造，允许静止和直接信息表达。不要照搬案例。先验证最大视觉风险，不增加例行用户审核。',
  cards:selected.map(({id,title,channel,use,scene,avoid,test,cap})=>({id,title,channel,reference:artForms[channel],use,scene,avoid,test,implementation:adapters[engine][cap]})),
  next:'把实际选择/理由写入已有计划 paths、artDirection、segments；可选 creativeStudy 记录代表段落的依据、画面变化、实现与验证。无需扩写报告，不需要使用全部技法。'};
 if(glyphs(JSON.stringify(result))>4200)throw Error('Creative payload exceeds bounded budget');
 return result;
}
// The cue is a heuristic, not a quality score or a gate. Do not penalize intentional stillness.
// Study is optional and held by the authoritative plan; no separate state or extra approval.
export function planCue(plan,level='adaptive',openIssues=0){
 if(level==='off'||!plan||plan.mode==='execution')return null;
 const goal=inferGoal(plan),topic=inferTopic(plan),selected=plan.paths?.find(x=>x.id===plan.selected)?.expression??'';
 const copy=[selected,plan.artDirection,...(plan.segments??[]).slice(0,6).map(s=>s.purpose)].join(' ');
 const camera=/平移|推拉|拉近|推近|环绕|旋转|特写|zoom|pan|dolly|orbit|close.up|camera (move|rotation)/i.test(copy);
 const other=/遮挡|揭示|光影变化|灯光变化|材质响应|物体交互|场景演化|交互|行为|对照|主体动作|停顿|light (shift|change|reveal)|reveal|occlu|material response|object action|scene evolution|interaction|contrast|cause|stillness/i.test(copy);
 const study=plan.creativeStudy?.length??0;
 const needs=!study&&(level==='guided'||plan.complexity==='complex'||goal==='product')||camera&&!other||openIssues>0;
 if(!needs)return null;
 const candidates=chooseCards({medium:plan.medium,goal,topic,level:level==='light'?'light':'adaptive'}).map(({id,title,scene})=>({id,title,example:limit(scene,65)}));
 return {kind:'advisory',goal,topic,candidates,reason:camera&&!other?'方案文字疑似只描述相机操作；请核对真实主体/光影/空间/动作或克制静止的叙事动机。':openIssues?'针对实际缺陷选一个替代机制，不重新探索已锁定方向。':'代表段落可检查是否有与内容相关的实际视觉变化；有充分理由可保留简单做法。',
  next:'如有实质创意不确定性，按需 director_creative；有依据的成熟方案直接制作。非评分、非阻塞，不要求增加镜头或特效。'};
}
export function creativePrompt(status,level){
 if(level==='off')return '';
 const p=status.state.plan;
 if(status.phase==='setup')return '创意辅助：开放式创作先查实际资产/内容，明确主体特征及许可内可新增元素。'+(level==='light'?'必要时':'建议一次')+'调用 director_creative(媒介/表达目标/题材线索/实际工具)，题材不明确用 general，宣传/预告不等于产品广告；从有意义的画面机制而非机位或参数选择；可原创、静止或简单表达。选中方案登记在 director_begin，可用 creativeStudy；不要增加审批。';
 if(p?.mode==='execution')return '';
 if(status.phase==='planning/previs'){
  const cue=planCue(p,level,status.state.issues.filter(i=>i.open).length);
  return cue?'创意辅助：'+cue.reason+' 候选 '+cue.candidates.map(c=>c.id).join('/')+'；按需取卡、用真实样张/短段验证。无需重新提交已有有效预演。':'创意辅助：按选定的主体、光影/空间、动作或构图实现可见意图；不机械复述旁白，不为复杂而复杂。';
 }
 if(status.phase==='review')return '创意审查：对照实际产物指出镜头带来了什么新信息/情绪、资产特征是否被利用、动作与光影/空间是否有动机；仅静帧/元数据时不得评价连续运动或听感。有具体缺陷才提出一个局部替代及验证，沿用现有返工预算。简单有效可直接通过。';
 return '';
}
export function studyPacket(plan){return (plan.creativeStudy??[]).slice(0,3);}
