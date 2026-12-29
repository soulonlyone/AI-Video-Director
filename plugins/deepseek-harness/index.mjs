import { fileURLToPath } from 'node:url';
import { makeCore } from './core.mjs';
export const name = 'ai-video-director';
export const inject = ['tools','systemPrompt'];
const output = { schema: {type:'object'}, render: (_args,value)=>[{type:'text',text:JSON.stringify(value,null,2)}] };
const params = (properties,required)=>({type:'object',properties,required,additionalProperties:false});
const str = description=>({type:'string',description});
export function apply(ctx, config) {
  if (typeof ctx.tools?.guard!=='function' || typeof ctx.tools?.register!=='function' || typeof ctx.systemPrompt?.section!=='function') throw new Error('AI Video Director requires DSH tools.guard, tools.register and systemPrompt.section. Check the installed version.');
  if (config?.probe === true && !config.renderTools?.includes('avd_probe_render')) throw new Error('Probe mode requires avd_probe_render in renderTools');
  const defaultKnowledge=fileURLToPath(new URL('../../ai-video-director/',import.meta.url));
  const core=makeCore({projectRoot:config?.projectRoot,knowledgeRoot:config?.knowledgeRoot ?? defaultKnowledge,renderTools:config?.renderTools});
  ctx.tools.register({name:'director_status',description:'Get persisted director stage, selected knowledge modules and gate status.',parameters:params({},[]),output,async execute(){return core.status();}});
  ctx.tools.register({name:'director_begin',description:'Initialize or revise actual creative intent and locked constraints for this project. Material changes invalidate previs.',parameters:params({medium:{type:'string',enum:['mg','generated','3d','live']},mode:{type:'string',enum:['autonomous','collaborative','execution']},intent:str('Concrete narrative/aesthetic intent guiding actual production'),constraints:str('Locked facts, script, assets, user constraints and authorization')},['medium','mode','intent','constraints']),output,async execute(args){return core.begin(args);}});
  ctx.tools.register({name:'director_submit_previs',description:'Record an existing project-relative PNG/JPEG and your honest observed review. Checks file integrity only; human final acceptance is still required.',parameters:params({path:str('Project-relative path to actual representative keyframe'),review:str('What you actually verified, limitations, unresolved risks')},['path','review']),output,async execute(args){return core.submitPrevis(args);}});
  if (config?.probe === true) ctx.tools.register({name:'avd_probe_render',description:'Safe integration test of the actual DSH gate. Does not render or modify files.',parameters:params({},[]),output,async execute(){return {probe:true,executed:true,message:'Probe executed; no media was rendered.'};}});
  ctx.tools.guard(exec=>core.gate(exec.name));
  ctx.systemPrompt.section({name:'director:execution-alpha',order:900,interpolate:false,text:()=>core.section()});
}
