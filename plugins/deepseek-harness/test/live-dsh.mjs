// Opt-in real-host contract. Never loads the user's desktop profile.
// Usage: node test/live-dsh.mjs -- <dsh executable> [fixed CLI prefix args...]
// Desktop: set AVD_DSH_ELECTRON=1; pass Electron executable and .../lib/bin.js.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { npm, manifest as currentManifest, knowledgeRoot, repoRoot } from '../scripts/pack-bundle.mjs';
import { scenarios, fixturePng, scriptFor, verifyScenario, extractScript } from './contract.mjs';
import { localModel } from './local-model.mjs';

const manifest={...currentManifest,version:'1.1.0-alpha.1.1'};
const separator=process.argv.indexOf('--',2);
if(separator<0||!process.argv[separator+1]){
 console.error('Usage: node test/live-dsh.mjs -- <actual DSH executable> [fixed CLI prefix arguments]');process.exit(2);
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
 child.stdout.on('data',b=>stdout+=b);child.stderr.on('data',b=>stderr+=b);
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
const statePath=join(project,'.director','state.json');
const readState=()=>existsSync(statePath)?JSON.parse(readFileSync(statePath,'utf8')):null;
let server;
try{
 const version=await run('version',['--version']);
 // Do not treat a similar prerelease or later stable version as validated.
 const output=version.stdout.trim();
 assert.match(output,/(?:^|\s|v)0\.4\.0-rc\.1(?:\s|$)/,'Unsupported real DSH version: '+output);
 const bundle={file:join(repoRoot,'dist','ai-video-director-dsh-1.1.0-alpha.1.1.tgz')};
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
 writeFileSync(join(profileRoot,'cordis.patch.yml'),'- id: ai-video-director-alpha\n  disabled: false\n  config:\n    projectRoot: '+JSON.stringify(project.replaceAll('\\','/'))+'\n    probe: true\n    renderTools:\n      - avd_probe_render\n');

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

 server=await localModel();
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
 const pids=new Set(),results=[];
 let session;
 for(const s of scenarios){
  const image=join(project,'probe.png');
  if(s.action==='write')writeFileSync(image,fixturePng);
  if(s.action==='tamper'){const b=Buffer.from(fixturePng);b[30]^=1;writeFileSync(image,b);}
  if(s.action==='remove')rmSync(image);
  const task='Deterministic mechanical test. Follow AVD_TEST_SCRIPT exactly. AVD_TEST_SCRIPT '+JSON.stringify(scriptFor(s));
  const r=await run(s.id,[...base,'--json',...(session?['--session-id',session]:[]),task]);
  const events=r.stdout.trim().split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line));
  const requests=server.requests.filter(body=>extractScript(body.messages)?.script.id===s.id);
  const result=verifyScenario(s,events,requests,knowledgeRoot,readState());
  if(session)assert.equal(result.session,session);else session=result.session;
  pids.add(r.pid);results.push(result);
  writeFileSync(join(logs,s.id+'.state.json'),JSON.stringify(readState(),null,2));
  console.log('PASS '+s.id);
 }
 assert.equal(pids.size,8);
 const totals=Object.fromEntries(['calls','errors','denied','executed','requests'].map(k=>[k,results.reduce((n,r)=>n+r[k],0)]));
 assert.deepEqual(totals,{calls:26,errors:9,denied:7,executed:3,requests:34});
 const summary={status:'passed',dsh:manifest.engines.dsh,bundle:manifest.version,managedInstall:true,installedDisabled:true,incompatibleBundleRefused:true,scenarios:8,pids:pids.size,...totals,limits:'Deterministic local test model; no media rendering, no human QA.'};
 writeFileSync(join(root,'summary.json'),JSON.stringify(summary,null,2));console.log(JSON.stringify(summary,null,2));
}catch(e){
 writeFileSync(join(root,'summary.json'),JSON.stringify({status:'failed',error:String(e)},null,2));console.error(e);process.exitCode=1;
}finally{
 if(server){
  // Private ephemeral test data, not necessary for package distribution.
  writeFileSync(join(logs,'model-requests.json'),JSON.stringify(server.requests));
  await server.close();
 }
 console.log('Evidence directory remains on your machine: '+root);
}
