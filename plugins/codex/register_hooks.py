#!/usr/bin/env python3
"""Register the local Codex user-hook compatibility adapter. Does not trust hooks."""
import argparse,json,os,shlex,sys,time
from pathlib import Path
p=argparse.ArgumentParser()
p.add_argument('--codex-home',default=os.environ.get('CODEX_HOME',str(Path.home()/'.codex')))
p.add_argument('--installed-root')
p.add_argument('--remove',action='store_true')
a=p.parse_args()
home=Path(a.codex_home).expanduser().resolve();file=home/'hooks.json';data=home/'avd-director-data'
if file.is_symlink():raise SystemExit('Refuse symlink hooks.json')
doc=json.loads(file.read_text()) if file.exists() else {'hooks':{}}
if not isinstance(doc,dict) or not isinstance(doc.get('hooks'),dict):raise SystemExit('Unsupported existing hooks.json; no changes')
# Preserve all non-AVD groups; remove only this specific compatibility registration.
def own(group):
 return isinstance(group,dict) and group.get('hooks') and all('AVD_FALLBACK=1' in h.get('command','') and 'director_hook.py' in h.get('command','') for h in group['hooks'])
for event,groups in list(doc['hooks'].items()):
 if not isinstance(groups,list):raise SystemExit('Unexpected hook groups; no changes')
 doc['hooks'][event]=[g for g in groups if not own(g)]
 if not doc['hooks'][event]:del doc['hooks'][event]
if not a.remove:
 if not a.installed_root:raise SystemExit('Provide --installed-root from codex plugin add --json')
 root=Path(a.installed_root).resolve()
 manifest=json.loads((root/'plugin.json').read_text())
 if manifest.get('name')!='ai-video-director':raise SystemExit('Not the installed AVD plugin')
 hook=root/'hooks/director_hook.py'
 if not hook.is_file():raise SystemExit('Missing installed script')
 h=json.loads((root/'hooks/hooks.json').read_text())
 cmd='AVD_FALLBACK=1 AVD_DATA_DIR='+shlex.quote(str(data))+' python3 -B '+shlex.quote(str(hook))
 for event,groups in h['hooks'].items():
  for group in groups:
   for handler in group['hooks']:handler['command']=cmd
  doc['hooks'].setdefault(event,[]).extend(groups)
 if 'description' not in doc:doc['description']='User lifecycle hooks (including opt-in AI Video Director)'
home.mkdir(parents=True,exist_ok=True)
if file.exists():
 backup=file.with_name('hooks.json.avd-backup-'+str(time.time_ns()))
 backup.write_bytes(file.read_bytes());os.chmod(backup,0o600)
tmp=file.with_name('.hooks.json.avd-tmp-'+str(os.getpid()));tmp.write_text(json.dumps(doc,indent=2)+'\n');os.chmod(tmp,0o600);os.replace(tmp,file)
if a.remove:
 (data/'fallback-enabled').unlink(missing_ok=True)
else:
 data.mkdir(exist_ok=True);os.chmod(data,0o700);(data/'fallback-enabled').write_text('AVD user hook registration; bundled hook abstains to avoid duplicate execution.\n')
print(json.dumps({'hooks':str(file),'added':not a.remove,'requiresUserTrust':not a.remove,'trustChanged':False}))
