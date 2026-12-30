"""Native Codex hook state. No model calls; no raw prompts or commands persisted."""
import contextlib, fcntl, hashlib, json, os, re, shlex, time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
LIMITS = {'plan': (20, 80_000, 8, 300, 0), 'preview': (28, 120_000, 12, 600, 2), 'production': (45, 180_000, 20, 1200, 4)}
MEDIA = {'.png','.jpg','.jpeg','.webp','.mp4','.mov','.webm','.wav','.mp3','.m4a','.gif'}
ACTIVATE = re.compile(r'^(?:请\s*)?(?:启用|使用|调用|用)\s*(?:AI[ -]Video[ -]Director|ai-video-director|导演插件)(?:[，,。！!\s：:]|$)|^\$ai-video-director(?:\s|$)', re.I)
PREVIEW = {'开始样片','先做一张样片','做一张样片','先做一张','做样片','开始预演','继续样片','修改样片'}
PRODUCTION = {'开始制作','正式制作','继续制作','修改成片'}
PAUSE = {'先暂停','暂停','停止','停止制作','别做了','暂停制作'}
PASSIVE = {'update_plan','request_user_input','view_image','open_image','list_mcp_resources','list_mcp_resource_templates'}
# Only these exact simple read commands; no general shell/parser/interpreter during planning.
READ_FLAGS = {'ls':{'-l','-a','-h','-la','-al','-lah','-alh','-lh','-d','-1'},'pwd':set(),'cat':set(),'file':{'-b'},'stat':set(),'wc':{'-l','-c','-w'},'head':{'-n'},'tail':{'-n'},'rg':{'-n','-i','-l','-c','-F','--files','--no-heading','--line-number','-S','--smart-case','--fixed-strings','-g','--glob','-m','--max-count','-A','-B','-C'},'which':set()}
def hash_file(p):
 h=hashlib.sha256()
 with open(p,'rb') as f:
  for b in iter(lambda:f.read(1024*1024),b''):h.update(b)
 return h.hexdigest()
def inside(path,base):
 try: return Path(path).resolve().is_relative_to(Path(base).resolve())
 except (OSError,ValueError):return False
def safe_path(base,value,exist=False):
 if not isinstance(value,str) or not value or '\x00' in value: raise ValueError('Invalid path')
 p=Path(value)
 if not p.is_absolute():p=Path(base)/p
 p=p.absolute()
 # No symlink traversal in writable paths, no alternate roots.
 if not p.is_relative_to(Path(base).absolute()) or '..' in p.parts:raise ValueError('Path escapes allowed tree')
 for part in [p,*p.parents]:
  if part==Path(base).absolute().parent:break
  if part.is_symlink():raise ValueError('Symlink path refused')
 if exist and not p.exists():raise ValueError('Missing path')
 if p.exists() and p.is_file() and p.stat().st_nlink>1:raise ValueError('Hard-linked file refused')
 return p
def key(event):return hashlib.sha256(str(event['session_id']).encode()).hexdigest()[:24]
def data_dir():
 path=os.environ.get('AVD_DATA_DIR')
 if path:return Path(path).resolve()
 return (Path(os.environ.get('CODEX_HOME',str(Path.home()/'.codex')))/'avd-director-data').resolve()
@contextlib.contextmanager
def locked(data,ident):
 if not re.fullmatch(r'[a-f0-9]{24}',ident):raise ValueError('Invalid session handle')
 data=Path(data);data.mkdir(parents=True,exist_ok=True)
 lock=data/(ident+'.lock');path=data/(ident+'.json')
 with open(lock,'a',encoding='utf8') as f:
  fcntl.flock(f,fcntl.LOCK_EX)
  state=json.loads(path.read_text()) if path.exists() else None
  box=[state]
  try:yield box
  finally:
   if box[0] is not None:
    tmp=path.with_suffix('.tmp')
    tmp.write_text(json.dumps(box[0],ensure_ascii=False,separators=(',',':')),encoding='utf8')
    os.chmod(tmp,0o600);os.replace(tmp,path)
def phase(s):return s['mode']
def issue(s,mode,turn):
 calls,tokens,requests,seconds,runs=LIMITS[mode]
 s.update(mode=mode,turn=turn,started=time.time(),calls=0,tokens=0,requests=0,runs=0,limits={'calls':calls,'tokens':tokens,'requests':requests,'seconds':seconds,'runs':runs},reason='',running=False,usage_missing=0)
def freeze(s,mode,reason):s.update(mode=mode,reason=reason)
def current(s,turn):return bool(turn and s.get('turn')==turn)
def exhausted(s):
 l=s.get('limits',{})
 return s.get('calls',0)>l.get('calls',0) or s.get('tokens',0)>=l.get('tokens',0) or s.get('requests',0)>l.get('requests',0) or time.time()-s.get('started',0)>l.get('seconds',0)
def token_count(usage):
 if not isinstance(usage,dict):return None
 n=usage.get('total_tokens')
 if type(n) is int and n>=0:return n
 vals=[usage.get(k) for k in ('input_tokens','output_tokens')]
 if not any(type(v) is int for v in vals):return None
 return sum(v for v in vals if type(v) is int and v>=0)
def normalize(prompt):return re.sub(r'[。！!；;\s]+$','',prompt.strip())
def create_state(e,ident):
 root=Path(e['cwd']).resolve();work=root/'.avd-work'/ident/'work'
 return {'version':1,'windows_wsl':bool(e.get('_windows_wsl')),'root':str(root),'work':str(work),'session':ident,'assets':[],'last_media':[],'last_stage':None,'accepted':False,'running':False}
def media_ok(s,stage,require_video=True):
 files=s.get('last_media',[])
 if not files or s.get('last_stage')!=stage:return False
 if require_video and stage=='production' and not any(Path(f['path']).suffix.lower() in {'.mp4','.mov','.webm'} for f in files):return False
 try:return all(safe_path(s['work'],f['path'],True).is_file() and hash_file(safe_path(s['work'],f['path'],True))==f['sha256'] for f in files)
 except (OSError,ValueError):return False
def prefix(s,data):
 bridge=['wsl.exe','-d','Ubuntu','--exec','/usr/bin/python3'] if s.get('windows_wsl') else ['python3']
 return bridge+['-B',str(ROOT/'director_runner.py'),'--data',str(data),'--session',s['session'],'--turn',str(s.get('turn',''))]
def prompt_context(s,data):
 m=s['mode'];b=s.get('limits',{})
 line=f'AVD mode={m}; 当前批次：调用{b.get("calls",0)}，累计token限额{b.get("tokens",0)}，模型请求{b.get("requests",0)}。'
 if m in ('preview','production'):
  display=Path(s['work']).relative_to(s['root']).as_posix() if s.get('windows_wsl') else s['work']
  line+=' 仅在工作副本 '+display+' 内 apply_patch；受管命令前缀：'+shlex.join(prefix(s,data))+'；子命令 copy <项目相对源路径>、run <已装引擎> <参数>、status。先用一句话告诉用户准备验证什么；新媒体生成即停，展示实际文件。'
 elif m=='review':line+=' 只读；先展示实际媒体或可访问路径，问一个必要决定。样片认可后用户可回复“开始制作”；成片用户回复“确认验收”。'
 elif m=='accepted':line+=' 人类已验收当前记录；不要改动。'
 else:line+=' 只读分析，不建模/渲染/改文件。用户明确回复“开始样片”或“先做一张”才开始；已有样片才可“开始制作”。不要要求用户审批参数。'
 if s.get('reason'):line+=' '+s['reason']
 return line
def on_prompt(e,s,data,ident):
 text=str(e.get('prompt',''));turn=str(e.get('turn_id') or '')
 if s is None:
  if not ACTIVATE.search(text):return None,None
  s=create_state(e,ident)
 if not turn:
  freeze(s,'paused','当前宿主未提供 turn_id；不授权执行。');return s,prompt_context(s,data)
 if Path(e['cwd']).resolve()!=Path(s['root']):
  freeze(s,'paused','项目目录已改变；另开明确启用的会话。');return s,prompt_context(s,data)
 if current(s,turn):return s,prompt_context(s,data)
 if s.get('running'):
  freeze(s,'paused','前一受管任务可能未结束，先人工检查。');return s,prompt_context(s,data)
 v=normalize(text)
 if v in PAUSE:freeze(s,'paused','用户要求暂停。');s['turn']=turn
 elif v=='确认验收':
  if media_ok(s,'production'):
   freeze(s,'accepted','人类确认当前实际成片文件。');s['accepted']=True
  else:freeze(s,'review','没有完整且未变化的正式成片记录，不得验收。')
  s['turn']=turn
 elif v in PREVIEW:
  if s.get('accepted'):freeze(s,'accepted','已验收；明确修改成片才可重开。');s['turn']=turn
  else:issue(s,'preview',turn)
 elif v in PRODUCTION:
  if media_ok(s,'preview') or media_ok(s,'production') or (v=='继续制作' and media_ok(s,'production',require_video=False)):
   issue(s,'production',turn);s['accepted']=False
  else:
   issue(s,'plan',turn);s['reason']='先展示有效代表样片，正式制作尚未授权。'
 elif s.get('accepted'):
  freeze(s,'accepted','已有验收；仅明确修改成片才可变更。');s['turn']=turn
 else: issue(s,'plan',turn)
 return s,prompt_context(s,data)
def split_cmd(cmd):
 if not isinstance(cmd,str) or len(cmd)>20000 or any(c in cmd for c in ('\n','\r',';','&','|','>','<','`','$','\\','*','?','[',']','{','}','~')):return None
 try:return shlex.split(cmd)
 except ValueError:return None
def read_cmd(argv,s):
 if not argv or argv[0] not in READ_FLAGS:return False
 exe=argv[0];flags=READ_FLAGS[exe]
 if exe=='which':return len(argv)==2 and bool(re.fullmatch(r'[a-zA-Z0-9_.-]+',argv[1]))
 if exe=='pwd':return len(argv)==1
 # rg accepts a plain pattern then path arguments; --glob consumes a pattern, not a path.
 if exe=='rg':
  i=1;pattern=False;files=False
  while i<len(argv):
   x=argv[i]
   if x=='--files':files=True
   elif x in flags:
    if x in {'-g','--glob','-m','--max-count','-A','-B','-C'}:
     i+=1
     if i>=len(argv) or argv[i].startswith('-'):return False
   elif x.startswith('-'):return False
   elif not files and not pattern:pattern=True
   elif not allowed_read_path(x,s):return False
   i+=1
  return True
 i=1;paths=0
 while i<len(argv):
  x=argv[i]
  if x=='-n' and exe in ('head','tail'):
   i+=1
   if i>=len(argv) or not argv[i].isdigit() or int(argv[i])>1000:return False
  elif x.startswith('-'):
   if x not in flags:return False
  else:
   if not allowed_read_path(x,s):return False
   paths+=1
  i+=1
 return paths>0 or exe=='ls'
def allowed_read_path(x,s):
 p=Path(x)
 if not p.is_absolute():p=Path(s['root'])/p
 return inside(p,s['root']) or inside(p,ROOT.parent)
def patch_paths(raw):
 if not isinstance(raw,str) or not raw.startswith('*** Begin Patch'):return []
 paths=[]
 for line in raw.splitlines():
  if line.startswith(('*** Update File: ','*** Add File: ','*** Move to: ')):paths.append(line.split(': ',1)[1])
  elif line.startswith('*** Delete File: '):return []
 return paths
def patch_ok(raw,s):
 paths=patch_paths(raw)
 if not paths:return False
 try:
  for x in paths:
   p=Path(x)
   if not p.is_absolute():p=Path(s['root'])/p
   safe_path(s['work'],str(p))
  return True
 except ValueError:return False
def runner_cmd(argv,s,data):
 pre=prefix(s,data)
 if not argv or argv[:len(pre)]!=pre:return None
 rest=argv[len(pre):]
 if not rest:return None
 if rest==['status']:return 'status'
 if rest[0]=='copy' and len(rest)==2:return 'copy'
 if rest[0]=='run' and len(rest)>=2:return 'run'
 return None
def artifact_scan(work):
 out={}
 work=Path(work)
 if not work.exists():return out
 for root,dirs,files in os.walk(work,followlinks=False):
  dirs[:]=[d for d in dirs if not (Path(root)/d).is_symlink() and d not in ('node_modules','.git','.cache')]
  for file in files:
   p=Path(root)/file
   if p.suffix.lower() in MEDIA and not p.is_symlink() and p.is_file():
    stat=p.stat();out[str(p.relative_to(work))]=(stat.st_size,stat.st_mtime_ns)
    if len(out)>512:raise ValueError('Too many media files')
 return out
