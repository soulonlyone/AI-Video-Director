#!/usr/bin/env python3
"""Bounded local production entry point, invoked only through the hook-admitted prefix.
Linux bubblewrap file isolation; no automatic fallback to unrestricted execution.
"""
import argparse, json, os, shutil, signal, subprocess, sys, time
from pathlib import Path
from runtime import *

ENGINES={'blender','ffmpeg','ffprobe','python3','node','manim','npx','remotion','hyperframes'}
# npx can fetch and install a package, so do not expose it through this first local adapter.
ENGINES-={'npx'}
MAX_BYTES=2*1024**3
MAX_FILES=5000
def tree_scan(src):
 count=total=0
 if src.is_file():files=[src]
 else:
  files=[]
  for root,dirs,names in os.walk(src,followlinks=False):
   for d in dirs:
    p=Path(root)/d
    if p.is_symlink() or p.name in ('.git','.codex','.avd-work','node_modules'):raise ValueError('Unsafe source tree or dependency directory; copy individually')
   for n in names:
    p=Path(root)/n
    if p.is_symlink() or not p.is_file() or p.stat().st_nlink>1 or n.startswith('.env'):raise ValueError('Unsafe or linked source file')
    files.append(p)
    if len(files)>MAX_FILES:raise ValueError('Copy file-count limit')
 for p in files:
  if not p.is_file() or p.is_symlink() or p.stat().st_nlink>1:raise ValueError('Invalid file')
  count+=1;total+=p.stat().st_size
  if total>MAX_BYTES:raise ValueError('Copy/snapshot exceeds 2 GiB; choose a smaller source subset.')
 return count,total
def copy_asset(s,rel):
 p=Path(rel)
 if str(p)=='.' or p.is_absolute() or any(x in ('..','.git','.codex','.avd-work','node_modules') or x.startswith('.env') for x in p.parts):raise ValueError('Copy only a named project-relative asset')
 src=safe_path(s['root'],rel,True);dest=safe_path(s['work'],rel)
 if dest.exists():raise ValueError('Refuse to overwrite a working copy; choose a new version.')
 count,size=tree_scan(src);dest.parent.mkdir(parents=True,exist_ok=True)
 if src.is_dir():shutil.copytree(src,dest,symlinks=False)
 else:
  with src.open('rb') as f,dest.open('xb') as d:shutil.copyfileobj(f,d)
  shutil.copystat(src,dest)
 return {'copied':str(dest),'files':count,'bytes':size}
def snapshot(s):
 work=Path(s['work']);base=work.parent/'snapshots'
 safe_path(s['root'],str(base));base.mkdir(exist_ok=True)
 tree_scan(work)
 # Keep version copies instead of destructive overwrites; hard fail after 8 GiB of snapshots.
 if sum(p.stat().st_size for p in base.rglob('*') if p.is_file() and not p.is_symlink())>8*1024**3:raise ValueError('Snapshot storage budget exceeded.')
 dest=base/(str(int(time.time()*1000))+'-run'+str(s['runs']))
 shutil.copytree(work,dest,symlinks=False)
 return str(dest)
def looks_media(p):
 if not p.is_file() or p.stat().st_size<16:return False
 with p.open('rb') as f:b=f.read(32)
 ext=p.suffix.lower()
 return (ext=='.png' and b.startswith(b'\x89PNG\r\n\x1a\n') or ext in ('.jpg','.jpeg') and b.startswith(b'\xff\xd8') or ext=='.webp' and b.startswith(b'RIFF') and b[8:12]==b'WEBP' or ext in ('.mp4','.mov','.m4a') and b[4:8] in (b'ftyp',b'moov',b'wide',b'mdat') or ext=='.webm' and b.startswith(b'\x1aE\xdf\xa3') or ext=='.wav' and b.startswith(b'RIFF') and b[8:12]==b'WAVE' or ext=='.mp3' and (b.startswith(b'ID3') or b[0]==0xff) or ext=='.gif' and b.startswith(b'GIF8'))
def run(s,argv,data,ident):
 if not argv or argv[0] not in ENGINES:raise ValueError('Choose an installed allowlisted engine: '+', '.join(sorted(ENGINES)))
 tool=shutil.which(argv[0]);bwrap=shutil.which('bwrap')
 if not tool or not bwrap:raise ValueError('Engine or Linux bubblewrap missing. No unrestricted fallback.')
 work=Path(s['work']);snapshot_path=snapshot(s);before=artifact_scan(work)
 logs=work.parent/'logs';logs.mkdir(exist_ok=True);safe_path(s['root'],str(logs))
 log=logs/(str(int(time.time()*1000))+'-run'+str(s['runs'])+'.log')
 # Read-only host mount; only work copy + temporary memory filesystem writable. No new
 # network privileges, although this adapter does not guarantee an additional network sandbox.
 cmd=[bwrap,'--ro-bind','/','/','--dev','/dev','--proc','/proc','--tmpfs','/tmp',
      '--bind',str(work),str(work),'--unshare-pid','--die-with-parent','--new-session','--chdir',str(work),'--',tool,*argv[1:]]
 env={k:v for k,v in os.environ.items() if not any(x in k.upper() for x in ('KEY','TOKEN','SECRET','PASSWORD','AUTH','COOKIE'))}
 env.update(HOME='/tmp',TMPDIR='/tmp',XDG_CACHE_HOME='/tmp/avd-cache',XDG_CONFIG_HOME='/tmp/avd-config')
 limit=max(1,min(int(s['limits']['seconds']-(time.time()-s['started'])),300 if s['mode']=='preview' else 900))
 print('AVD: 独立副本运行 '+argv[0]+'，最长 '+str(limit)+' 秒。',flush=True)
 with log.open('xb') as f:
  proc=subprocess.Popen(cmd,cwd=work,env=env,stdin=subprocess.DEVNULL,stdout=f,stderr=subprocess.STDOUT,start_new_session=True)
  try:
   start=Path('/proc/'+str(proc.pid)+'/stat').read_text().rsplit(')',1)[1].split()[19]
   with locked(data,ident) as box:box[0]['child']={'pid':proc.pid,'start':start}
  except (OSError,IndexError):pass
  try:code=proc.wait(timeout=limit)
  except subprocess.TimeoutExpired:
   os.killpg(proc.pid,signal.SIGTERM)
   try:proc.wait(timeout=3)
   except subprocess.TimeoutExpired:os.killpg(proc.pid,signal.SIGKILL);proc.wait()
   code=124
 after=artifact_scan(work);changed=[]
 for name,val in after.items():
  if val==before.get(name):continue
  p=safe_path(work,name,True)
  if looks_media(p):changed.append({'path':name,'bytes':p.stat().st_size,'sha256':hash_file(p)})
 # Only a bounded set enters the lightweight review context; refuse silently truncating evidence.
 if len(changed)>24:raise ValueError('Too many changed media outputs; stop and inspect actual files.')
 with log.open('rb') as f:
  f.seek(max(0,log.stat().st_size-3000));tail=f.read().decode('utf8','replace')
 return {'exit':code,'snapshot':snapshot_path,'log':str(log),'tail':tail,'media':changed}
def main():
 p=argparse.ArgumentParser()
 p.add_argument('--data',required=True);p.add_argument('--session',required=True);p.add_argument('--turn',required=True)
 p.add_argument('action',choices=['status','copy','run']);p.add_argument('args',nargs=argparse.REMAINDER)
 a=p.parse_args()
 data=Path(a.data).resolve();ident=a.session
 with locked(data,ident) as box:
  s=box[0]
  if not s:raise ValueError('No native authorized session')
  if a.action=='status':
   print(json.dumps({k:s.get(k) for k in ('mode','reason','work','calls','tokens','requests','runs','limits','usage_missing','last_media','last_stage','accepted','running')},ensure_ascii=False));return
  if not current(s,a.turn) or s['mode'] not in ('preview','production') or s.get('running') or exhausted(s):
   raise ValueError('Current user grant missing, expired, running or exhausted')
  safe_path(s['root'],s['work']);Path(s['work']).mkdir(parents=True,exist_ok=True)
  if a.action=='run':
   if s['runs']>=s['limits']['runs']:raise ValueError('Run budget exhausted')
   s['runs']+=1
  s['running']=True;stage=s['mode'];saved=json.loads(json.dumps(s))
 result=None;err=None
 try:
  if a.action=='copy':
   if len(a.args)!=1:raise ValueError('copy requires one relative asset path')
   result=copy_asset(saved,a.args[0])
  else:result=run(saved,a.args,data,ident)
 except Exception as e:err=str(e)
 finally:
  with locked(data,ident) as box:
   s=box[0];s['running']=False;s.pop('child',None)
   if err:
    freeze(s,'paused','受管任务失败；请停止并向用户说明，不自动换路径重试。')
   elif a.action=='copy':s['assets'].append({'path':result['copied'],'bytes':result['bytes']})
   elif result['media']:
    s['last_media']=result['media'];s['last_stage']=stage
    if s['mode']!='paused':freeze(s,'review','新的真实媒体文件已生成；请先展示给用户，不再继续执行。')
   elif result['exit']!=0 or s['runs']>=s['limits']['runs']:
    freeze(s,'paused','受管命令失败或次数用完；停止并展示现有文件。')
 if err:raise ValueError(err)
 if a.action=='run':
  result['media']=[{**m,'absolutePath':str(Path(saved['work'])/m['path'])} for m in result['media']]
 print(json.dumps(result,ensure_ascii=False))
 if a.action=='run' and result['exit']!=0:sys.exit(1)
if __name__=='__main__':
 try:main()
 except Exception as e:print('AVD: '+str(e),file=sys.stderr);sys.exit(2)
