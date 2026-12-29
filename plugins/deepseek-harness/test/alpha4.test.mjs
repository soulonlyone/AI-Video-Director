import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {cards,adapters} from '../alpha4-catalog.mjs';
import {chooseCards,creativeQuery,creativeConfig,planCue,inferGoal,inferTopic,media,goals,engines,topics} from '../alpha4-creative.mjs';
import {apply} from '../alpha3-entry.mjs';
import {createDirector} from '../alpha2-core.mjs';
import {plan,evidence,ready} from './alpha2-fixtures.mjs';
import {fixturePng} from './contract.mjs';
const knowledgeRoot=fileURLToPath(new URL('../../../ai-video-director/',import.meta.url));
const signal=new AbortController().signal;
const product={...plan,medium:'3d',intent:'Product teaser for supplied desktop PC',paths:[{id:'object',expression:'Camera pans, orbits and zooms around product',tradeoff:'Easy to render'}],artDirection:'Neutral studio',segments:[{id:'s1',purpose:'Show exterior',continuity:'Keep product identity'}],risks:[{id:'visual',segment:'s1',kind:'frame',question:'Can product shape be seen?'}]};
const study={segment:'s1',basis:'Asset inspection identified side panel silhouette; interior details unverified',change:'Side panel emerges from dark silhouette to readable edge; authorized auxiliary geometry frames the product',implementation:'Separate mesh stage and animated area light in duplicate Blender scene; verify actual material response',test:'Render two same-camera frames and short sweep; compare shape readability; no claims about unplayed motion'};
function fixture(t,level='adaptive'){
 const projectRoot=mkdtempSync(join(tmpdir(),'avd-creative-'));t.after(()=>rmSync(projectRoot,{recursive:true,force:true}));
 const config={projectRoot,knowledgeRoot,probe:true,renderTools:['avd_probe_render'],creativeAssist:level};
 const tools=new Map(),agent={id:'root'},child={id:'child'};let guard,section,reviewPrompt;
 const ctx={tools:{register(x){tools.set(x.name,x)},guard(x){guard=x}},systemPrompt:{section(x){section=x}},userQuestions:{ask(){throw Error('No extra human approval should be requested');}},subagents:{rootOf:()=>agent,getProvider:()=>true,async startActivation(x){reviewPrompt=x.prompt[0].text;return {childId:'separate',result:Promise.resolve({stopReason:'completed',output:[{type:'text',text:JSON.stringify(ready)}]}),dispose:async()=>{}};}}};
 const open=()=>apply(ctx,config);open();
 const exec={agent,signal,callId:'synthetic'};
 const invoke=(name,args)=>tools.get(name).execute(args,exec);
 return {config,projectRoot,tools,agent,child,invoke,open,guard:(name,who=agent)=>guard({name,agent:who}),section:()=>section.text(),reviewPrompt:()=>reviewPrompt};
}
test('original technique library routes to every medium and goal with bounded payload and complete adapter mapping',()=>{
 assert.equal(new Set(cards.map(c=>c.id)).size,cards.length);assert.ok(cards.length>=20);
 for(const c of cards)for(const e of engines)assert.ok(adapters[e][c.cap]);
 for(const medium of media)for(const goal of goals)for(const engine of engines){
  const r=creativeQuery({medium,goal,engine,depth:'guided'});
  assert.ok(r.cards.length>=1&&r.cards.length<=4);
  assert.ok(r.cards.every(c=>cards.find(x=>x.id===c.id).media.includes(medium)));
  assert.ok(Array.from(JSON.stringify(r)).length<=4200);
 }
});
test('product teaser default creative routes include light, space, and meaningful object interaction; specific effects retrievable',()=>{
 const r=creativeQuery({medium:'3d',goal:'product',engine:'blender'});
 assert.deepEqual(r.cards.map(c=>c.channel),['light','space','action']);
 assert.match(r.cards[0].implementation,/Area Light/);
 assert.match(r.cards[1].implementation,/collection/);assert.match(r.cards[2].implementation,/mesh/);
 assert.ok(r.cards.every(c=>c.avoid&&c.test&&c.scene));
 assert.match(r.engineStatus,/不代表已安装/);
 const fx=creativeQuery({medium:'3d',goal:'product',engine:'blender',channel:'effect'});
 assert.equal(fx.cards[0].id,'motivated-fx');assert.match(fx.cards[0].implementation,/Compositor/);
 const scene=creativeQuery({medium:'mg',goal:'explain',engine:'remotion',ids:['light-reveal','cause-effect']});
 assert.equal(scene.cards.length,2);assert.match(scene.cards[0].implementation,/渐变/);
 assert.throws(()=>creativeQuery({medium:'3d',goal:'product',engine:'unknown'}),/Invalid creative query/);
 assert.throws(()=>creativeQuery({medium:'3d',goal:'product',ids:['missing']}),/known technique IDs/);
});
test('operator assist preference controls payload, not model identity; light vs guided, off and simple valid static plans',()=>{
 assert.equal(creativeQuery({medium:'3d',goal:'product',depth:'guided'},'light').cards.length,2);
 assert.equal(creativeQuery({medium:'3d',goal:'product'},'guided').cards.length,4);
 assert.equal(creativeQuery({},'off').enabled,false);
 assert.throws(()=>creativeConfig({creativeAssist:'deepseek'}));
 assert.equal(planCue({...product,mode:'execution'}),null);
 assert.equal(planCue({...product,creativeStudy:[study],paths:[{id:'object',expression:'Intentional static composition with clear product silhouette'}]}),null);
 assert.ok(planCue(product));assert.equal(planCue(product,'off'),null);
});
test('integration: real tool registration, creative cue, original plan persistence and existing gate/approval semantics',async t=>{
 const f=fixture(t);assert.match(f.section(),/Alpha 4/);assert.match(f.section(),/director_creative/);
 const r=await f.invoke('director_creative',{medium:'3d',goal:'product',engine:'blender'});
 assert.equal(r.cards.length,3);assert.equal(f.guard('director_creative',f.child),undefined);
 assert.match(f.guard('avd_probe_render'),/No director plan/);
 const first=await f.invoke('director_begin',product);assert.equal(first.creativeCue.kind,'advisory');
 assert.match(first.creativeCue.reason,/相机操作/);
 assert.match(f.guard('avd_probe_render'),/No representative/);
 // Selected direction still uses the authoritative existing plan. No creative quota or extra gate.
 const improved={...product,paths:[{id:'object',expression:'Light reveal and authorized auxiliary stage change the product silhouette',tradeoff:'Two inexpensive visual tests'}],creativeStudy:[study]};
 await f.invoke('director_begin',improved);
 const saved=JSON.parse(readFileSync(join(f.projectRoot,'.director','state-v2.json'),'utf8'));
 assert.deepEqual(saved.plan.creativeStudy,[study]);f.open();
 const status=await f.invoke('director_status',{view:'plan'});assert.deepEqual(status.plan.creativeStudy,[study]);
 writeFileSync(join(f.projectRoot,'probe.png'),fixturePng);await f.invoke('director_submit_previs',evidence());
 assert.match(f.section(),/创意审查/);assert.match(f.guard('avd_probe_render'),/ready review/);
 await f.invoke('director_review',{method:'independent'});
 assert.match(f.reviewPrompt(),/Creative review/);assert.match(f.reviewPrompt(),/auxiliary geometry/);
 assert.equal(f.guard('avd_probe_render'),undefined);
 assert.equal(createDirector(f.config).status().state.accepted,null);
});
test('study is optional, bounded, segment scoped and does not erase old state; no mandatory technique choice',async t=>{
 const f=fixture(t,'off');assert.equal(f.tools.has('director_creative'),false);
 await f.invoke('director_begin',plan);
 const d=createDirector(f.config);
 assert.equal(d.status().state.plan.creativeStudy,undefined);
 assert.throws(()=>d.begin({...plan,creativeStudy:[{...study,segment:'missing'}]}),/unknown segment/);
 assert.throws(()=>d.begin({...plan,creativeStudy:[{...study,basis:'x'.repeat(401)}]}),/max 400/);
 assert.throws(()=>d.begin({...plan,creativeStudy:[study,study]}),/Duplicate creative study/);
 writeFileSync(join(f.projectRoot,'probe.png'),fixturePng);await f.invoke('director_submit_previs',evidence());
 await f.invoke('director_review',{method:'self',review:ready});assert.equal(f.guard('avd_probe_render'),undefined);
 // Upgrading with assistance enabled must not mutate a completed evidence binding.
 apply({tools:{register(){},guard(){}},systemPrompt:{section(){}},userQuestions:{ask(){}},subagents:{rootOf:()=>f.agent}},{...f.config,creativeAssist:'adaptive'});
 assert.equal(d.gate('avd_probe_render'),undefined);
});

const productCards=new Set(['light-reveal','occlusion','object-action','macro-focus','stage-architecture','material-response','match-cut','parallax','stillness','practical-reveal']);
test('generic publicity, brand narrative, fiction, culture and news do not silently become product advertising',()=>{
 const examples=[
  ['电影预告片','general','open'],['机构宣传片','brand','persuade'],['人物纪录片','documentary','document'],
  ['历史文化预告片','history','narrative'],['音乐会预告片','arts','narrative'],
  ['AI产品新闻报道','news','inform'],['品牌故事片','fiction','narrative'],['主机产品广告','product','product'],
  ['自然风光','nature','document'],['食品制作教学','education','explain'],['A dance performance teaser','arts','narrative'],
 ];
 for(const [intent,topic,goal] of examples){const p={intent,medium:'3d'};assert.equal(inferTopic(p),topic,intent);assert.equal(inferGoal(p),goal,intent);const r=creativeQuery({engine:'blender'},'adaptive',p);assert.equal(r.topic,topic);assert.equal(r.goal,goal);if(topic!=='product')assert.ok(r.cards.every(c=>!productCards.has(c.id)),intent);}
 const incidental={medium:'mg',intent:'资讯预告',scriptBasis:'某主机产品的发布信息'};assert.equal(inferTopic(incidental),'news');
 const ambiguous={medium:'live',intent:'制作预告片',scriptBasis:'有人把产品作为背景道具'};assert.equal(inferTopic(ambiguous),'general');assert.equal(inferGoal(ambiguous),'open');
});
test('topic and goal routing provides concrete domain relevant techniques independent of medium',()=>{
 const examples=[
  ['documentary','document','observational-detail'],['history','narrative','memory-objects'],
  ['fiction','narrative','character-choice'],['culture','narrative','memory-objects'],
  ['nature','document','seasonal-observation'],['science','explain','scale-explanation'],
  ['education','explain','scale-explanation'],['news','inform','observational-detail'],
  ['brand','persuade','values-in-action'],['sports','energy','gesture-craft'],
  ['arts','mood','memory-objects'],['society','inform','scale-explanation'],
 ];
 for(const [topic,goal,expected] of examples)for(const medium of media){const r=creativeQuery({medium,goal,topic});assert.ok(r.cards.some(c=>c.id===expected),JSON.stringify({medium,topic,goal,cards:r.cards.map(c=>c.id)}));assert.ok(r.cards.every(c=>!productCards.has(c.id)));}
 const unknown=creativeQuery({medium:'mg',goal:'open',topic:'experimental land art collage'});assert.equal(unknown.topic,'general');assert.equal(unknown.topicFallback,true);
 const open=creativeQuery({medium:'mg',goal:'open',topic:'general'});assert.ok(open.cards.every(c=>!productCards.has(c.id)));assert.ok(open.cards.some(c=>c.id==='visual-metaphor'));
 const cross=creativeQuery({medium:'live',goal:'document',topic:'history',ids:['light-reveal','character-choice']});assert.deepEqual(cross.cards.map(c=>c.id),['light-reveal','character-choice']);
});
test('all topic hints and creative goals fit bounded retrieval for every tool and medium without imposing quotas',()=>{
 assert.equal(cards.length,38);assert.equal(topics.length,16);assert.equal(goals.length,12);
 for(const medium of media)for(const topic of topics)for(const goal of goals)for(const engine of engines){
  const v=creativeQuery({medium,goal,topic,engine,depth:'guided'});
  assert.ok(v.cards.length>=1&&v.cards.length<=4);
  assert.ok(Array.from(JSON.stringify(v)).length<=4200);
  assert.ok(v.cards.every(c=>cards.find(k=>k.id===c.id).media.includes(medium)));
  if(topic!=='product')assert.ok(v.cards.every(c=>!productCards.has(c.id)));
 }
});
test('native creative tool accepts optional topic and defaults to task-appropriate alternatives; no extra gate',async t=>{
 const f=fixture(t);
 const r=await f.invoke('director_creative',{medium:'live',goal:'document',topic:'documentary',engine:'live'});
 assert.ok(r.cards.some(c=>c.id==='observational-detail'));
 const historic={...plan,medium:'3d',complexity:'complex',intent:'历史文化预告片',paths:[...plan.paths,{id:'history',expression:'Archive and reconstruction',tradeoff:'Needs sources'}]};
 const begun=await f.invoke('director_begin',historic);
 assert.equal(begun.creativeCue.topic,'history');assert.ok(begun.creativeCue.candidates.some(c=>c.id==='memory-objects'));
 assert.match(f.guard('avd_probe_render'),/No representative/);
 const v=await f.invoke('director_creative',{});
 assert.equal(v.topic,'history');assert.equal(v.goal,'narrative');
});
