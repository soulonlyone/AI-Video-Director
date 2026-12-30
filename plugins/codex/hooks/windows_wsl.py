"""Translate Windows Codex hook input before Linux policy checks. Never execute tool input."""
import json
import re
import subprocess
import sys

from director_hook import dispatch, emit, deny

def linux_path(value):
    if not re.match(r"^[A-Za-z]:[\\/]", value):
        raise ValueError("Expected a local Windows drive path")
    return subprocess.check_output(["/usr/bin/wslpath", "-u", value], text=True).rstrip("\n")

def powershell_read(cmd):
    """Produce a policy-only equivalent for split_cmd/read_cmd, never shell code."""
    name = cmd.split(maxsplit=1)[0].lower() if cmd.strip() else ""
    if name not in {"get-location", "get-item", "get-content", "get-childitem"}:
        return None
    # Accept whole quoted literals only. No interpolation, operators or providers.
    if len(cmd) > 20000 or re.search(r"""[^\w .:/\\'"()-]""", cmd):
        raise ValueError("Unsupported PowerShell syntax")
    literal = r"""'[^']*'|"[^"]*"|[^ '"()]+"""
    if not re.fullmatch(rf" *(?:{literal})(?: +(?:{literal}))* *", cmd):
        raise ValueError("Invalid quoting")
    tokens = re.findall(literal, cmd)
    if name == "get-location":
        if len(tokens) != 1:
            raise ValueError("Unexpected arguments")
        return "pwd"
    flags = {"-force"}
    if name == "get-content":
        flags.update({"-raw", "-asbytestream"})
    if name == "get-childitem":
        flags.update({"-file", "-directory", "-name"})
    path = None
    args = iter(tokens[1:])
    for token in args:
        option = token.lower()
        if option in flags:
            continue
        if name == "get-content" and option in {"-encoding", "-totalcount", "-first", "-tail"}:
            value = next(args, "").lower()
            if option == "-encoding":
                if value not in {"utf8", "utf8bom", "utf8nobom", "unicode", "ascii", "default"}:
                    raise ValueError("Invalid encoding")
            elif not re.fullmatch("[0-9]{1,9}", value):
                raise ValueError("Invalid count")
            continue
        if option in {"-path", "-literalpath"}:
            token = next(args, "")
        token = token.strip("'\"").replace("\\", "/")
        if path is not None or not token or token.startswith(("-", "/", " ")):
            raise ValueError("Expected one local path")
        absolute = re.match(r"^[A-Za-z]:/", token)
        if ":" in token[2 if absolute else 0:] or any(
            part.endswith((" ", ".")) and part != "." for part in token.split("/")
        ):
            raise ValueError("Unsafe path")
        path = linux_path(token) if absolute else token
    if path is None:
        if name == "get-childitem":
            return "ls"
        raise ValueError("Missing path")
    return "cat '" + path + "'"

def translate(event):
    event["_windows_wsl"] = True
    if event.get("cwd"):
        event["cwd"] = linux_path(event["cwd"])
    args = event.get("tool_input")
    if event.get("hook_event_name") != "PreToolUse" or not isinstance(args, dict):
        return
    for field in ("cwd", "workdir"):
        if args.get(field):
            args[field] = linux_path(args[field])
    if event.get("tool_name") in ("Bash", "exec_command"):
        cmd = args.get("command", args.get("cmd", ""))
        equivalent = powershell_read(cmd)
        if equivalent:
            if "command" in args and "cmd" in args:
                raise ValueError("Ambiguous command")
            args["command" if "command" in args else "cmd"] = equivalent
            return
        # Avoid PowerShell expression evaluation before the Linux argv check.
        if any(c in cmd for c in "()@#%") or "--%" in cmd:
            raise ValueError("Unsupported PowerShell expression")
    if event.get("tool_name") == "apply_patch":
        for field in ("command", "patch"):
            if isinstance(args.get(field), str):
                def normalize(match):
                    path = match[2]
                    if re.match(r"^[A-Za-z]:[\\/]", path):
                        path = linux_path(path)
                    elif "\\" in path or ":" in path or path.startswith("/"):
                        raise ValueError("Use project-relative forward slash paths")
                    return match[1] + path
                args[field] = re.sub(r"^(\*\*\* (?:Update File|Add File|Move to): )(.+)$",
                                     normalize, args[field].replace("\r\n", "\n"), flags=re.M)

event = {}
try:
    event = json.load(sys.stdin)
    from runtime import data_dir, key, ACTIVATE
    if (data_dir() / (key(event) + ".json")).exists() or (
        event.get("hook_event_name") == "UserPromptSubmit" and ACTIVATE.search(str(event.get("prompt", "")))
    ):
        translate(event)
    emit(dispatch(event))
except Exception:
    if event.get("hook_event_name") == "UserPromptSubmit":
        emit({"continue": False, "stopReason": "AVD: Ubuntu path or state error"})
    elif event.get("hook_event_name") == "PreToolUse" or not event:
        emit(deny("Windows/Ubuntu path or state error"))
    else:
        raise

