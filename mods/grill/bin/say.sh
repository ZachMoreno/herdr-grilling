#!/usr/bin/env bash
# say.sh "text" <model> <voice>   reads it aloud (speak.py; ids from voices.json), until it ends
# say.sh --stop                   stops whatever is being read
# One voice at a time, across every panel: starting one stops the one before.
# Exit 7: the voice isn't installed (install-voices.sh).
set -o pipefail
STATE="$HOME/.local/state/herdr-grill"; PIDFILE="$STATE/say.pid"
PYTHON="$HOME/.local/share/herdr-grill/venv/bin/python"
mkdir -p "$STATE"; chmod 700 "$STATE"

stop() {
  local pid; pid=$(cat "$PIDFILE" 2>/dev/null) || return 0
  # Only ever our own player: the id may have been reused since.
  if [[ "$pid" =~ ^[0-9]+$ ]] && tr '\0' ' ' < "/proc/$pid/cmdline" 2>/dev/null | grep -q 'say\.sh --play'; then kill -- "-$pid" 2>/dev/null; fi
  rm -f "$PIDFILE"
}

case "${1:-}" in
  --stop) stop ;;
  --play)
    here=$(dirname "$0")
    [[ -x "$PYTHON" && -d "$HOME/.local/share/herdr-grill/models/$3" ]] || exit 7
    rate=$(jq -er --arg m "$3" '.[] | select(.id == $m).rate' "$here/../voices.json") || exit 7
    echo $$ > "$PIDFILE"
    printf '%s' "$2" | "$PYTHON" "$here/speak.py" "$3" "$4" | pw-cat -p --raw --format f32 --rate "$rate" --channels 1 -
    code=("${PIPESTATUS[@]}")
    [[ "$(cat "$PIDFILE" 2>/dev/null)" == "$$" ]] && rm -f "$PIDFILE"
    [[ ${code[1]} -ne 0 ]] && exit "${code[1]}"
    exit "${code[2]}" ;;
  *) stop; exec setsid --wait "$0" --play "$1" "$2" "$3" ;;
esac
