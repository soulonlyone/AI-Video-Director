import json,os,subprocess,uuid,tempfile,shlex
from pathlib import Path
roots=list((Path.home()/'.codex/plugins/cache/ai-video-director-local/ai-video-director').glob('*/hooks/windows_wsl.py'))
assert len(roots)==1, roots
root=roots[0].parents[1]
for f in ('windows_wsl.py','runtime.py','director_hook.py','director_runner.py','hooks.json'):
 assert (root/'hooks'/f).read_bytes()==(Path(__file__).resolve().parents[1]/'hooks'/f).read_bytes()
cmd=json.loads((root/'hooks/hooks.json').read_text())['hooks']['PreToolUse'][0]['hooks'][0]['command'].replace('${PLUGIN_ROOT}',str(root))
with tempfile.TemporaryDirectory(dir=os.getcwd()) as tmp:
 e=dict(cwd=tmp,session_id='avd-test-'+uuid.uuid4().hex,turn_id='test1')
 def call(name,**kw):
  r=subprocess.run(cmd,input=json.dumps(dict(e,hook_event_name=name,**kw)).encode(),capture_output=True,timeout=60,check=True)
  return json.loads(r.stdout or b'{}').get('hookSpecificOutput',{})
 def check(command,block):
  ret=call('PreToolUse',tool_name='Bash',tool_input={'command':command})
  print(command.split()[0],ret.get('permissionDecision','pass'))
  assert (ret.get('permissionDecision')=='deny')==block,ret
 check('Set-Content probe.txt x',False)
 assert 'mode=plan' in call('UserPromptSubmit',prompt='启用 AI Video Director，先思考，不制作')['additionalContext']
 check('Set-Content probe.txt x',True)
 e['turn_id']='test2'
 ctx=call('UserPromptSubmit',prompt='开始样片')['additionalContext']
 prefix=ctx.split('受管命令前缀：')[1].split('；')[0]
 check('Set-Content probe.txt x',True)
 run=prefix+' run ffmpeg -hide_banner -loglevel error -f lavfi -i color=c=gray:s=64x64 -frames:v 1 -threads 1 preview.png'
 check(run,False)
 r=subprocess.run(shlex.split(run),cwd=tmp,capture_output=True,timeout=60)
 print(r.returncode,r.stdout[-240:],r.stderr[-150:])
 assert r.returncode==0 and next(Path(tmp).rglob('preview.png')).stat().st_size>0
 check(run,True)
 call('Interrupt')
 check('Set-Content probe.txt x',True)
 call('SessionEnd')
 print('Windows bridge OK')
