#!/usr/bin/env python3
"""say.py "text" <model> <voice>   reads it aloud (speak.py; ids from voices.json), until it ends
say.py --stop                   stops whatever is being read

One voice at a time, across every panel: starting one stops the one before.
Plays through PipeWire on Linux and play.py on macOS. GRILL_PLAYER replaces both: a
shell command that takes raw mono f32 sound on stdin, with {rate} for its sample rate.
Exit 7: the voice isn't installed (install-voices.sh)."""
import json, os, signal, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.expanduser("~/.local/share/herdr-grill")
STATE = os.path.expanduser("~/.local/state/herdr-grill")
PIDFILE = os.path.join(STATE, "say.pid")
PYTHON = os.path.join(DATA, "venv/bin/python")


def running():
    try:
        with open(PIDFILE) as f:
            return int(f.read())
    except (OSError, ValueError):
        return None


def forget():
    try:
        os.remove(PIDFILE)
    except OSError:
        pass


def stop():
    pid = running()
    if not pid:
        return
    # Only ever our own player: the id may have been reused since.
    command = subprocess.run(["ps", "-o", "command=", "-p", str(pid)], stdout=subprocess.PIPE, universal_newlines=True).stdout
    if "say.py --play" in command:
        try:
            os.killpg(pid, signal.SIGTERM)
        except OSError:
            pass
    forget()


def player(rate):
    custom = os.environ.get("GRILL_PLAYER")
    if custom:
        return ["sh", "-c", custom.replace("{rate}", str(rate))]
    if sys.platform == "darwin":
        return [PYTHON, os.path.join(HERE, "play.py"), str(rate)]
    return ["pw-cat", "-p", "--raw", "--format", "f32", "--rate", str(rate), "--channels", "1", "-"]


def play(text, model, voice):
    with open(os.path.join(HERE, "../voices.json"), encoding="utf-8") as f:
        rate = next((m["rate"] for m in json.load(f) if m["id"] == model), None)
    if not rate or not os.access(PYTHON, os.X_OK) or not os.path.isdir(os.path.join(DATA, "models", model)):
        return 7
    with open(PIDFILE, "w") as f:
        f.write(str(os.getpid()))
    speak = subprocess.Popen([PYTHON, os.path.join(HERE, "speak.py"), model, voice], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    out = subprocess.Popen(player(rate), stdin=speak.stdout)
    speak.stdout.close()  # so speak.py notices when the player goes away
    try:
        speak.stdin.write(text.encode())
        speak.stdin.close()
    except BrokenPipeError:
        pass
    played, spoke = out.wait(), speak.wait()
    if running() == os.getpid():
        forget()
    return played or spoke


def main(args):
    os.makedirs(STATE, exist_ok=True)
    os.chmod(STATE, 0o700)
    if args == ["--stop"]:
        stop()
        return 0
    if len(args) == 4 and args[0] == "--play":
        return play(*args[1:])
    if len(args) != 3:
        sys.exit(__doc__)
    stop()
    # A session of its own, so that stopping it stops speak.py and the player too.
    return subprocess.call([sys.executable, os.path.abspath(__file__), "--play"] + args, start_new_session=True)


if __name__ == "__main__":
    code = main(sys.argv[1:])
    sys.exit(128 - code if code < 0 else code)  # as a shell reports a signal
