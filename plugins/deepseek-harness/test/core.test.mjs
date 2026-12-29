import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { makeCore } from '../core.mjs';
import { apply } from '../index.mjs';
const knowledgeRoot=fileURLToPath(new URL('../../../ai-video-director/',import.meta.url));
// 1x1 actual PNG fixture; tests are mechanical, not art tests.
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1XkAAAAASUVORK5CYII=','base64');
const plan={mode:'autonomous',medium:'mg',intent:'Three paper sheets become an ordered stack',constraints:'Locked text and silence'};
function fixture(t) {
 const projectRoot=mkdtempSync(join(tmpdir(),'director-alpha-'));
 t.after(()=>rmSync(projectRoot,{recursive:true,force:true}));
 const cfg={projectRoot,knowledgeRoot,renderTools:['formal_render']};
 return {cfg,projectRoot,core:makeCore(cfg)};
}
test('setup blocks configured render, leaves preview/unrelated tools unchanged',t=>{
 const {core}=fixture(t);
 assert.match(core.gate('formal_render'),/gate/); assert.equal(core.gate('preview_render'),undefined); assert.equal(core.gate('read_file'),undefined);
 assert.equal(core.status().state.phase,'setup'); assert.match(core.section(),/references\/11-production-workflow.md/);
});
test('project begins with stage-specific knowledge and cannot submit a nonexistent keyframe',t=>{
 const {core}=fixture(t); core.begin(plan);
 assert.match(core.section(),/references\/02-visual-storytelling.md/); assert.match(core.section(),/media-mg-animation.md/);
 assert.throws(()=>core.submitPrevis({path:'missing.png',review:'looked'})); assert.ok(core.gate('formal_render'));
});
test('valid evidence unlocks only configured render; reload retains state',t=>{
 const {core,cfg,projectRoot}=fixture(t); core.begin(plan); writeFileSync(join(projectRoot,'previs.png'),png);
 core.submitPrevis({path:'previs.png',review:'File markers checked; visual quality not evaluated.'});
 assert.equal(core.gate('formal_render'),undefined);
 const reloaded=makeCore(cfg); assert.equal(reloaded.gate('formal_render'),undefined); assert.match(reloaded.section(),/references\/10-quality-control.md/);
 assert.match(reloaded.status().state.evidence.reviewKind,/not human/);
});
test('material changes invalidate earlier evidence, unchanged plan preserves it',t=>{
 const {core,projectRoot}=fixture(t); core.begin(plan);writeFileSync(join(projectRoot,'previs.png'),png);
 core.submitPrevis({path:'previs.png',review:'Unverified art.'});core.begin(plan);assert.equal(core.gate('formal_render'),undefined);
 core.begin({...plan,intent:'Different idea'});assert.ok(core.gate('formal_render'));
});
test('changed or deleted evidence closes gate',t=>{
 const {core,projectRoot}=fixture(t);core.begin(plan);writeFileSync(join(projectRoot,'previs.png'),png);
 core.submitPrevis({path:'previs.png',review:'Unverified art.'});
 const mutated=Buffer.from(png);mutated[30]^=1;writeFileSync(join(projectRoot,'previs.png'),mutated);
 assert.ok(core.gate('formal_render'));rmSync(join(projectRoot,'previs.png'));assert.ok(core.gate('formal_render'));
});
test('path traversal and invalid media are rejected',t=>{
 const {core,projectRoot}=fixture(t);core.begin(plan);
 writeFileSync(join(projectRoot,'bad.png'),'not image'.repeat(8));
 assert.throws(()=>core.submitPrevis({path:'bad.png',review:'No'}));
 assert.throws(()=>core.submitPrevis({path:'../outside.png',review:'No'}));
 assert.throws(()=>core.begin({...plan,medium:'__proto__'}));
});
test('invalid saved state denies render after startup',t=>{
 const {core,projectRoot}=fixture(t);core.begin(plan);writeFileSync(join(projectRoot,'.director/state.json'),'{');
 assert.ok(core.gate('formal_render'));assert.throws(()=>core.status());
});
test('plugin registers documented interfaces; simulated invocation follows gate',async t=>{
 const {cfg,projectRoot}=fixture(t);const tools=new Map();let guard,section;
 const ctx={tools:{register(x){tools.set(x.name,x)},guard(x){guard=x}},systemPrompt:{section(x){section=x}}};
 apply(ctx,cfg);assert.equal(tools.size,3);assert.equal(typeof section.text,'function');assert.ok(guard({name:'formal_render'}));
 await tools.get('director_begin').execute(plan);writeFileSync(join(projectRoot,'previs.png'),png);
 await tools.get('director_submit_previs').execute({path:'previs.png',review:'Mechanics only'});
 assert.equal(guard({name:'formal_render'}),undefined);
 assert.throws(()=>apply({tools:{register(){}},systemPrompt:ctx.systemPrompt},cfg),/requires DSH/);
});
test('opt-in harmless probe is guarded, never renders and returns a marker',async t=>{
 const {cfg,projectRoot}=fixture(t);const tools=new Map();let guard;
 const ctx={tools:{register(x){tools.set(x.name,x)},guard(x){guard=x}},systemPrompt:{section(){}}};
 assert.throws(()=>apply(ctx,{...cfg,probe:true}),/requires avd_probe_render/);
 apply(ctx,{...cfg,probe:true,renderTools:['avd_probe_render']});
 assert.ok(guard({name:'avd_probe_render'}));
 await tools.get('director_begin').execute(plan);
 assert.ok(guard({name:'avd_probe_render'}));
 writeFileSync(join(projectRoot,'probe.png'),png);
 await tools.get('director_submit_previs').execute({path:'probe.png',review:'Mechanical smoke test only.'});
 assert.equal(guard({name:'avd_probe_render'}),undefined);
 assert.deepEqual(await tools.get('avd_probe_render').execute({}),{probe:true,executed:true,message:'Probe executed; no media was rendered.'});
});
