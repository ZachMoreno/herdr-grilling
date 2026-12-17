# herdr-grilling

A [Herdr](https://herdr.dev) desktop mod: when an agent grills you about a plan, its questions open in a readable panel beside it, one at a time. Answer with a click, a key or a note, and have each question read aloud.

![Grill](preview.png)

It's made for [Matt Pocock's `grilling` and `wayfinder` skills](https://github.com/mattpocock/skills), which ask in rounds: `❓ **Q1** - **Title**: …` with a `➡️` recommendation under each question. Any agent message in that format works.

- **Opens by itself** beside the agent that asked, without taking your keyboard (Claude Code, through a hook).
- **One question at a time**, with its options as cards and the recommended one marked. Agree with the recommendation, pick an option, or write your own answer.
- **Agree to all** (or to the rest) when the recommendations are good.
- **Sends one reply:** it types your answers into the agent's terminal, and names any question you left open.
- **Read aloud**, offline: 49 voices across three models (Kokoro 0.19, Kokoro 1.0 and Supertonic 3), picked from the header. It says numbers, acronyms and words like `globals.css` properly, and skips code blocks and tables.
- **Text size** buttons, and a proportional font.

## Keys

`ctrl-shift-a` toggles the panel. While it has the keyboard:

| Key | Does |
| --- | --- |
| `Enter` | Agree with the recommendation |
| `a` `b` `c` … | Pick that option |
| `←` `→` or `k` `j` | Previous, next question |
| `n`, `Esc` | Write a note, leave the note |
| `Space` | Read this question aloud, or stop |
| `Ctrl Enter`, or `⌘ Enter` on a Mac | Send |

## Install

It needs the Herdr desktop app and `python3`, on Linux or macOS (on a Mac, `xcode-select --install` brings `python3`). On Linux the panel uses the Noto Sans font.

```sh
git clone https://github.com/ZachMoreno/herdr-grilling
cp -r herdr-grilling/mods/* ~/.config/herdr-app/mods/
herdr-app check ~/.config/herdr-app/mods/grill
```

Add the key to `~/.config/herdr-app/keys.json`, in `global`:

```json
"ctrl-shift-a": "mod.open:grill-toggle"
```

Or ask your agent to add it from this repo: Herdr's `AGENTS.md` tells it how to merge a mod's `keys.json`.

### Open by itself (Claude Code)

The hook is also what saves each round for the panel, so without it the panel stays empty. Add this to the `Stop` hooks in `~/.claude/settings.json`. If you already have a `Stop` array, add the object to it:

```json
"Stop": [
  { "hooks": [ { "type": "command", "command": "python3 ~/.config/herdr-app/mods/grill/bin/hook.py", "timeout": 10 } ] }
]
```

Outside a Herdr terminal it does nothing.

### Read aloud (optional)

```sh
~/.config/herdr-app/mods/grill/bin/install-voices.sh
```

This downloads about 780 MB, checks it against pinned checksums and puts it in `~/.local/share/herdr-grill` (about 1 GB). It needs [`uv`](https://docs.astral.sh/uv/), and on Linux also `curl`, `bzip2` and PipeWire (`pw-cat`). To uninstall, delete that folder.

Nothing runs in the background: each read loads the model first, so expect a few seconds before the sound starts.

## Privacy

Everything stays on your computer. The latest round from each terminal is saved in `~/.local/state/herdr-grill`, readable only by you. Only `install-voices.sh` uses the network.

## Develop

`node mods/grill/test.mjs` tests the parser. `herdr-app check <mod folder>` loads a mod once and reports what's wrong.

| File | Does |
| --- | --- |
| `mods/grill/main.js` | The panel |
| `mods/grill/parse.js` | A message into questions, questions into speech, answers into a reply |
| `mods/grill/voices.json` | The models and voices in the picker |
| `mods/grill/bin/hook.py` | The Claude Code hook |
| `mods/grill/bin/say.py`, `speak.py`, `play.py` | Read aloud: one player at a time, text into sound, sound out on macOS |
| `mods/grill/bin/lexicon.py` | Fills gaps in Kokoro's dictionaries, whose missing words it would otherwise skip |
| `mods/grill-open`, `mods/grill-toggle` | Open the panel beside an agent, toggle it |

[RECIPE.md](RECIPE.md) is the brief for building it yourself: hand it to an agent with an empty folder.

## License

[MIT](LICENSE). The voices are downloaded, not included, and keep their own licenses: Kokoro is Apache 2.0, and each model's folder has its license file. They run on [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx).
