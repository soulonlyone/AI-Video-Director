import { mkdtempSync, mkdirSync, cpSync, readFileSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const packageRoot = fileURLToPath(new URL('../', import.meta.url));
export const repoRoot = resolve(packageRoot, '../..');
export const knowledgeRoot = join(repoRoot, 'ai-video-director');
export const manifest = JSON.parse(readFileSync(join(packageRoot,'package.json'),'utf8'));
// No lifecycle scripts, registry, remote download, or shell interpolation needed.
export function npm(args, options={}) {
  const candidates = [process.env.npm_execpath,join(dirname(process.execPath),'node_modules/npm/bin/npm-cli.js')].filter(Boolean);
  let cli;
  for (const p of candidates) { try { if (p.endsWith('.js') && readFileSync(p).length) {cli=p;break;} } catch {} }
  if (!cli && process.platform==='win32') throw new Error('Run via npm run pack:bundle (or set npm_execpath to your npm-cli.js).');
  const res=spawnSync(cli?process.execPath:'npm',cli?[cli,...args]:args,{encoding:'utf8',timeout:120000,maxBuffer:8*1024*1024,...options});
  if (res.error || res.status!==0) throw new Error('npm failed: '+(res.error?.message??res.stderr??res.status));
  return res.stdout;
}
export function packBundle(dest) {
  const out=resolve(dest); mkdirSync(out,{recursive:true});
  const stage=mkdtempSync(join(tmpdir(),'avd-pack-'));
  try {
    for (const f of ['package.json','bundle-entry.mjs','alpha3-entry.mjs','alpha3-production.mjs','alpha4-creative.mjs','alpha4-catalog.mjs','alpha42-dialogue.mjs','alpha21-context.mjs','alpha2-core.mjs','cordis.patch.yml','README.md','creative-benchmark.md']) cpSync(join(packageRoot,f),join(stage,f));
    // Copy the authoritative reference tree exactly, including its original line endings.
    const refs=join(knowledgeRoot,'references'), bundled=join(stage,'knowledge','references');
    mkdirSync(bundled,{recursive:true});
    cpSync(join(knowledgeRoot,'SKILL.md'),join(stage,'knowledge','SKILL.md'));
    for(const f of readdirSync(refs,{withFileTypes:true})) {
      if(!f.isFile() || !f.name.endsWith('.md')) throw new Error('Unexpected reference entry: '+f.name);
      cpSync(join(refs,f.name),join(bundled,f.name));
    }
    const raw=npm(['pack','--ignore-scripts','--offline','--json','--pack-destination',out],{cwd:stage});
    const [result]=JSON.parse(raw);
    if(result.name!==manifest.name || result.version!==manifest.version) throw new Error('Unexpected package result');
    return {file:join(out,result.filename),integrity:result.integrity,files:result.files.map(x=>x.path)};
  } finally {rmSync(stage,{recursive:true,force:true});}
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  console.log(JSON.stringify(packBundle(process.argv[2]??join(repoRoot,'dist')),null,2));
}
