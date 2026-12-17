#!/usr/bin/env python3
"""Claude Code hook: when an agent asks a /grilling round (also /wayfinder's), open
herdr's Grill panel beside that agent with the round in it.

On Stop: the round is the agent's last message (lines starting with ❓).
No-op outside a herdr terminal. Never blocks the agent: prints nothing, exits 0.
"""
import json, os, re, subprocess, sys, time

STATE = os.path.expanduser("~/.local/state/herdr-grill")
QUESTION = re.compile(r"^[\s>#*-]*❓", re.M)


def last_message(hook):
    if hook.get("last_assistant_message"):
        return hook["last_assistant_message"]
    text = []
    try:
        with open(hook["transcript_path"]) as f:
            for line in f:
                try:
                    entry = json.loads(line)
                except ValueError:
                    continue
                content = (entry.get("message") or {}).get("content")
                if entry.get("type") == "user":
                    # A person's prompt starts a new turn; tool results don't.
                    if isinstance(content, str) or any(c.get("type") == "text" for c in content or []):
                        text = []
                elif entry.get("type") == "assistant" and isinstance(content, list):
                    text += [c["text"] for c in content if c.get("type") == "text"]
    except (KeyError, OSError):
        pass
    return "\n\n".join(text)


def write(name, value):
    path = os.path.join(STATE, name)
    with open(path + ".tmp", "w") as f:
        json.dump(value, f)
    os.replace(path + ".tmp", path)


def main():
    terminal = os.environ.get("HC_TERMINAL_ID")
    if not terminal:
        return
    hook = json.load(sys.stdin)
    if hook.get("hook_event_name") != "Stop":
        return
    message = last_message(hook)
    if not QUESTION.search(message or ""):
        return
    os.makedirs(STATE, mode=0o700, exist_ok=True)
    os.chmod(STATE, 0o700)  # say.py may have made it first
    now = int(time.time() * 1000)
    write(re.sub(r"[^\w.-]", "_", terminal) + ".json", {"message": message, "terminal": terminal, "at": now})
    write("request.json", {"terminal": terminal, "at": now})
    subprocess.Popen(["herdr-app", "do", "mod.open", "--name", "grill-open"],
                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        pass
