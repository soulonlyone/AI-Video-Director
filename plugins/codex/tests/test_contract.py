#!/usr/bin/env python3
"""Deterministic hook contract; real Linux bubblewrap and FFmpeg, no model requests."""
import json,os,pathlib,shlex,shutil,subprocess,tempfile,unittest,sys
from pathlib import Path
HOOK=Path(__file__).resolve().parents[1]/'hooks'
sys.path.insert(0,str(HOOK))
from runtime import key,locked,prefix
class Contract(unittest.TestCase):
 def setUp(self):
  self.temp=tempfile.TemporaryDirectory(prefix='.avd-contract-',dir=Path(__file__).resolve().parents[3])
  self.base=Path(self.temp.name);self.data=self.base/'data';self.project=self.base/'project';self.project.mkdir()
  self.env={**os.environ,'AVD_DATA_DIR':str(self.data)};self.session='test-session';self.turn='t1'
  self.e={'session_id':self.session,'cwd':str(self.project),'turn_id':self.turn}
  self.ident=key(self.e)
 def tearDown(self):self.temp.cleanup()
 def event(self,event,**kwargs):
  p=subprocess.run([sys.executable,str(HOOK/'director_hook.py')],input=json.dumps({**self.e,'hook_event_name':event,**kwargs}),capture_output=True,text=True,env=self.env,timeout=10)
  self.assertEqual(p.returncode,0,p.stderr)
  return json.loads(p.stdout) if p.stdout.strip() else {}
 def prompt(self,p,turn=None):
  if turn:self.e['turn_id']=turn
  return self.event('UserPromptSubmit',prompt=p)
 def state(self):
  with locked(self.data,self.ident) as b:return json.loads(json.dumps(b[0]))
 def tool(self,cmd,name='Bash',**args):
  return self.event('PreToolUse',tool_name=name,tool_input={'command':cmd,**args},tool_use_id='fixture')
 def denied(self,ret):return ret.get('hookSpecificOutput',{}).get('permissionDecision')=='deny'
 def runner(self,*args):
  s=self.state();argv=prefix(s,self.data)+list(args)
  self.assertFalse(self.denied(self.tool(shlex.join(argv))),argv)
  return subprocess.run(argv,capture_output=True,text=True,cwd=self.project,env=self.env,timeout=30)
 def patch(self,filename):
  return self.tool('*** Begin Patch\n*** Add File: '+str(filename)+'\n+test\n*** End Patch','apply_patch')
 def start(self):self.prompt('启用 AI Video Director，先思考，不要制作')
 def preview(self):self.start();self.prompt('先做一张样片','t2')
 def test_inactive_unaffected(self):
  self.prompt('请修改代码');self.assertEqual(self.tool('python3 evil.py'),{});self.assertFalse((self.data/(self.ident+'.json')).exists())
 def test_plan_read_only(self):
  self.start()
  for cmd in ['blender -b original.blend','ffmpeg -i a.mp4 out.mp4','python3 script.py','touch changed','ls; touch changed','ls > out','rg --pre evil foo','cat /etc/passwd']:
   self.assertTrue(self.denied(self.tool(cmd)),cmd)
  self.assertFalse(self.denied(self.tool('ls -la')))
  self.assertTrue(self.denied(self.patch(self.project/'original.blend')))
  self.assertTrue(self.denied(self.tool('',name='mcp__blender__render')))
  self.assertTrue(self.denied(self.tool('',name='spawn_agent')))
 def test_conservative_authorization(self):
  self.start()
  for p in ['可以','分析一下怎样开始制作','开始制作','先不要开始样片','太暗了','我想思考制作','开始样片，但是只讨论']:
   self.prompt(p,'turn-'+p);self.assertEqual(self.state()['mode'],'plan')
  self.prompt('开始样片','t3');self.assertEqual(self.state()['mode'],'preview')
  self.prompt('现在想想这个方向','t4');self.assertEqual(self.state()['mode'],'plan')
 def test_patch_scope_and_native_denial(self):
  self.preview();work=Path(self.state()['work'])
  self.assertFalse(self.denied(self.patch(work/'script.py')))
  self.assertTrue(self.denied(self.patch(self.project/'original.blend')))
  (work/'link').symlink_to(self.project,target_is_directory=True)
  self.assertTrue(self.denied(self.patch(work/'link'/'original.blend')))
  self.assertTrue(self.denied(self.tool('python3 script.py')))
 def test_token_request_and_turn_limits(self):
  self.preview();self.event('PostModelRequest',token_usage={'input_tokens':119000,'output_tokens':2000})
  self.assertEqual(self.state()['tokens'],121000);self.assertEqual(self.state()['mode'],'paused')
  self.assertTrue(self.denied(self.tool('python3 x.py')))
  self.prompt('开始样片','t3')
  self.assertTrue(self.denied(self.event('PreToolUse',turn_id='old',tool_name='Bash',tool_input={'command':'ls'})))
  self.event('PostModelRequest',token_usage=None);self.assertEqual(self.state()['usage_missing'],1)
  self.event('Interrupt');self.assertEqual(self.state()['mode'],'paused')
 def test_copy_and_protected_render(self):
  if not shutil.which('bwrap') or not shutil.which('ffmpeg'):self.skipTest('requires bwrap and ffmpeg')
  self.preview();orig=self.project/'original.txt';orig.write_text('ORIGINAL')
  r=self.runner('copy','original.txt');self.assertEqual(r.returncode,0,r.stderr)
  work=Path(self.state()['work']);self.assertEqual((work/'original.txt').read_text(),'ORIGINAL')
  # Actual renderer runs with host files read-only. A fixture writes inside, then tries original.
  script=work/'probe.py';script.write_text('from pathlib import Path\nPath("owned.txt").write_text("ok")\ntry:\n Path('+repr(str(orig))+').write_text("OVERWRITTEN")\nexcept OSError:\n print("outside blocked")\nelse:\n raise RuntimeError("write escaped")\n')
  r=self.runner('run','python3','probe.py');self.assertEqual(r.returncode,0,r.stderr+r.stdout);self.assertEqual(orig.read_text(),'ORIGINAL');self.assertEqual((work/'owned.txt').read_text(),'ok')
  r=self.runner('run','ffmpeg','-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=gray:s=64x64','-frames:v','1','-threads','1','preview.png')
  self.assertEqual(r.returncode,0,r.stderr+r.stdout);self.assertEqual(self.state()['mode'],'review');self.assertEqual(self.state()['last_stage'],'preview')
  self.assertTrue(self.denied(self.patch(work/'script.py')))
  self.assertTrue(self.denied(self.tool(shlex.join(prefix(self.state(),self.data)+['run','ffmpeg','-version']))))
  self.prompt('开始制作','t3');self.assertEqual(self.state()['mode'],'production')
  r=self.runner('run','ffmpeg','-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=black:s=64x64:r=24','-t','0.25','-an','-c:v','mpeg4','final.mp4')
  self.assertEqual(r.returncode,0,r.stderr+r.stdout);self.assertEqual(self.state()['mode'],'review')
  self.prompt('可以，但是还想看看','t4');self.assertFalse(self.state()['accepted'])
  self.prompt('确认验收','t5');self.assertTrue(self.state()['accepted']);self.assertEqual(self.state()['mode'],'accepted')
  self.assertTrue(self.denied(self.patch(work/'edit-again.py')))
  self.assertEqual(orig.read_text(),'ORIGINAL')
 def test_blender_preview_if_available(self):
  if not shutil.which('bwrap') or not shutil.which('blender'):self.skipTest('requires bwrap and Blender')
  self.preview();work=Path(self.state()['work']);work.mkdir(parents=True)
  (work/'make_preview.py').write_text('import bpy\ns=bpy.context.scene\ns.render.engine="CYCLES"\ns.cycles.device="CPU"\ns.cycles.samples=1\ns.cycles.use_denoising=False\ns.render.resolution_x=48\ns.render.resolution_y=48\ns.render.resolution_percentage=100\ns.render.image_settings.file_format="PNG"\ns.render.filepath="//preview.png"\nbpy.ops.wm.save_as_mainfile(filepath=bpy.path.abspath("//work.blend"))\nbpy.ops.render.render(write_still=True)\n')
  original=self.project/'original.blend';original.write_bytes(b'fixture-not-real-blend')
  r=self.runner('run','blender','-b','-t','1','--factory-startup','--python','make_preview.py')
  self.assertEqual(r.returncode,0,r.stderr+r.stdout);self.assertEqual(self.state()['mode'],'review')
  self.assertTrue((work/'work.blend').is_file());self.assertTrue((work/'preview.png').is_file())
  self.assertEqual(original.read_bytes(),b'fixture-not-real-blend')
 def test_invalidated_preview(self):
  self.preview();s=self.state();work=Path(s['work']);work.mkdir(parents=True);p=work/'x.png';p.write_bytes(b'example')
  with locked(self.data,self.ident) as b:b[0]['last_stage']='preview';b[0]['last_media']=[{'path':'x.png','sha256':'bad'}]
  self.prompt('开始制作','t3');self.assertEqual(self.state()['mode'],'plan')
if __name__=='__main__':unittest.main(verbosity=2)
