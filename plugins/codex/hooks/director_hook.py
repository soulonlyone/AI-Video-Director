#!/usr/bin/env python3
import json,sys,time,os,signal
from pathlib import Path
from runtime import *

def emit(obj=None):
 if obj is not None:print(json.dumps(obj,ensure_ascii=False))
def context(e,text,system=False):
 return {'hookSpecificOutput':{'hookEventName':e,'additionalContext':text},**({'systemMessage':text.split('；')[0][:220]} if system else {})}
def deny(reason):
 return {'hookSpecificOutput':{'hookEventName':'PreToolUse','permissionDecision':'deny','permissionDecisionReason':'AVD: '+reason}}
def dispatch(e):
 event=e['hook_event_name'];ident=key(e)
 try:data=data_dir()
 except RuntimeError:
  if event=='UserPromptSubmit' and ACTIVATE.search(str(e.get('prompt',''))):return {'continue':False,'stopReason':'AVD data storage unavailable'}
  if event=='PreToolUse':return deny('Hook 缺失可用状态目录；不能安全判断视频制作授权。')
  return None
 # Inactive sessions perform no project changes, even when plugin is installed globally.
 if (data/'fallback-enabled').exists() and os.environ.get('AVD_FALLBACK')!='1':return None
 path=data/(ident+'.json')
 if event!='UserPromptSubmit' and not path.exists():return None
 if event=='UserPromptSubmit' and not path.exists() and not ACTIVATE.search(str(e.get('prompt',''))):return None
 with locked(data,ident) as box:
  s=box[0];turn=str(e.get('turn_id') or '')
  if event=='UserPromptSubmit':
   box[0],msg=on_prompt(e,s,data,ident)
   return context(event,msg) if msg else None
  if s is None:return None
  if event=='SessionStart':
   if e.get('source')!='compact' and s['mode'] in ('preview','production'):
    freeze(s,'paused','会话恢复；需新的明确授权，不沿用旧批次。')
   return context(event,prompt_context(s,data))
  if event=='PreModelRequest':
   if current(s,turn):s['requests']+=1
   return None
  if event=='PostModelRequest':
   if current(s,turn):
    n=token_count(e.get('token_usage'))
    if n is None:s['usage_missing']+=1
    else:s['tokens']+=n
    if s['mode'] in LIMITS and exhausted(s):freeze(s,'paused','达到已观测的请求、耗时或token预算；不再执行工具，等用户。')
   return None
  if event in ('Stop','Interrupt','SessionEnd'):
   if s['mode'] in ('preview','production'):
    freeze(s,'paused','批次结束或中断；下次须新的明确授权。')
   if event=='Interrupt':
    # Terminate only the exact managed child process group when still owned by this run.
    child=s.get('child')
    if child:
     try:
      st=Path('/proc/'+str(child['pid'])+'/stat').read_text().rsplit(')',1)[1].split()[19]
      if st==child['start']:os.killpg(child['pid'],signal.SIGTERM)
     except (OSError,IndexError,KeyError,ValueError):pass
    return {'systemMessage':'AVD 已撤销当前制作授权；已尝试中止属于本批次的受管进程。'}
   if event=='Stop':return {'continue':False} if s['mode']=='paused' else {}
   return None
  name=str(e.get('tool_name',''));a=e.get('tool_input') or {}
  if not isinstance(a,dict):a={}
  if event=='PostToolUse':
   if s.get('mode')=='review' and name=='Bash':
    return context(event,'AVD 新媒体已进入只读审阅；主动展示真实文件，停止再次建模或渲染。',True)
   return None
  if event!='PreToolUse':return None
  if name in PASSIVE or name in ('functions.request_user_input_async','request_user_input_async'):return None
  if name in ('Bash','exec_command'):
   argv=split_cmd(a.get('command',a.get('cmd','')))
   command=runner_cmd(argv,s,data)
   if command=='status':return None
  else:argv=None;command=None
  if not current(s,turn):
   return deny('缺失当前用户授权或turn不匹配；仅展示现有结果，不能继续执行。')
  s['calls']+=1
  if s['mode'] in LIMITS and exhausted(s):freeze(s,'paused','达到批次预算；请停止并等用户。')
  mode=phase(s)
  if mode=='paused':return deny(s.get('reason') or '当前批次已暂停。')
  if argv and read_cmd(argv,s):
   cwd=a.get('workdir',a.get('cwd',s['root']))
   if Path(cwd).resolve()!=Path(s['root']):return deny('只读命令必须在已授权项目目录执行。')
   return None
  if mode not in ('preview','production'):
   return deny('当前只读阶段；请先用一句话与用户确认，不得制作或修改文件。')
  if name=='apply_patch':
   if patch_ok(a.get('command',a.get('patch','')),s) and not s.get('running'):
    work=Path(s['work'])
    safe_path(s['root'],str(work));work.mkdir(parents=True,exist_ok=True)
    return None
   return deny('仅可修改当前工作副本内的文件，不可删除、越界、覆盖原工程或并发运行。')
  if command in ('copy','run'):
   if s.get('running'):return deny('受管任务正在运行；不要启动另一任务。')
   if command=='run' and s['runs']>=s['limits']['runs']:
    freeze(s,'paused','已达到受管运行次数；禁止后台反复修改。');return deny(s['reason'])
   return {'systemMessage':'AVD '+('准备在独立工作副本复制源文件。' if command=='copy' else '开始受管预演/制作；结束后停止并展示实际产物。')}
  return deny('仅允许工作副本 apply_patch、受管 copy/run 和安全只读操作；未知工具/直接shell/子代理制作禁止。')

def main():
 e={}
 try:
  e=json.load(sys.stdin)
  emit(dispatch(e))
 except Exception:
  # Explicit denial is necessary; an errored hook is not fail-closed in Codex.
  if e.get('hook_event_name')=='PreToolUse':
   emit(deny('导演状态或权限校验异常；为避免误改，拒绝执行。'))
  elif e.get('hook_event_name')=='UserPromptSubmit':
   emit({'systemMessage':'AVD 状态初始化失败；不要执行视频制作。','continue':False,'stopReason':'AVD state error'})
  else:emit(None)
if __name__=='__main__':main()
