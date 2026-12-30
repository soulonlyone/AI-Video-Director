"""WSL integration test. Send hook events only, never execute tool commands."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

root = Path(sys.argv[1]).resolve() if len(sys.argv)>1 else Path(__file__).resolve().parents[1]
bridge = root / "hooks/windows_wsl.py"
def windows(path):
    return subprocess.check_output(["wslpath", "-w", str(path)], text=True).strip()

with tempfile.TemporaryDirectory() as data:
    cwd = windows(Path.cwd())
    skill = windows(root / "skills/ai-video-director/SKILL.md")
    def event(name, turn="test", **kwargs):
        payload = dict(session_id=session, turn_id=turn, cwd=cwd, hook_event_name=name, **kwargs)
        result = subprocess.run([sys.executable, "-B", str(bridge)], input=json.dumps(payload),
            env=dict(os.environ, AVD_DATA_DIR=data), capture_output=True, text=True, check=True)
        return json.loads(result.stdout or "{}").get("hookSpecificOutput", {})
    session = 'isolated'
    def plan():
        global session
        session += 'x'
        assert "mode=plan" in event("UserPromptSubmit", prompt="启用 AI Video Director，只讨论")["additionalContext"]
    def check(cmd, allow, turn="test", **options):
        for tool, field in [("Bash","command"), ("exec_command","cmd")]:
            out = event("PreToolUse", turn, tool_name=tool, tool_input={field:cmd, **options})
            assert (out.get("permissionDecision")=="deny") != allow, (cmd, tool, out)
    plan()
    for cmd in ["Get-Location", f"Get-Content -Raw -LiteralPath '{skill}' -Encoding UTF8",
                r'Get-Item ".\产品 PPT (1).pptx"', f"Get-Item -Path '{cwd}\\模型.blend'",
                "get-content -First 10 README.md", "Get-ChildItem -File", "pwd"]:
        check(cmd, True)
    plan()
    for cmd in [r"Get-Item ..\outside", r"Get-Content C:\Windows\win.ini", "Get-Item Env:Path",
                "Get-Content x -OutFile y", "Get-Location; Set-Content x y", "Get-Item x > y",
                "Get-Content x | Out-File y", 'Get-Item "$(Remove-Item x)"']:
        check(cmd, False)
    plan()
    for cmd in ["blender -b model.blend -f 1", "blender --python build.py", "Set-Content x y",
                "ffmpeg -i x y", "Get-Item x\nNew-Item y", "Get-Item 'x'foo", "Get-Item x -Force;"]:
        check(cmd, False)
    plan()
    check("Get-Location", False, turn="wrong")
    check("Get-Location", False, workdir=cwd+"\\other")
    assert event("PreToolUse", tool_name="apply_patch", tool_input={"patch":"x"})["permissionDecision"]=="deny"
    check("Get-Location", True)
    print("plan OK", bridge)
