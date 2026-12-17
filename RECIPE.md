# Grill

A pane that shows an agent's round of questions one at a time, in large readable type, beside the agent that asked. The person answers with a click, a key or a note, and the panel types one reply into the agent's terminal. It can read each question aloud, offline.

![Grill](preview.png)

## The round

A message with one or more lines like these, as the `grilling` skill prints:

```
❓ **Q1** - **Title**: body, perhaps several paragraphs
- **(a)** One option.
- **(b)** Another.

➡️ **(b).** The recommended answer.
```

Split it into an intro (before the first ❓), the questions (key, title, body, options, text after the options, recommendation, and the option it picks, if any) and an outro (after the last `---`).

## How it gets there

- A Claude Code `Stop` hook reads `last_assistant_message`. When `HC_TERMINAL_ID` is set and the message has a ❓ line, it writes `{message, terminal, at}` to `~/.local/state/herdr-grill/<terminal>.json` and `{terminal, at}` to `request.json`, then runs `herdr-app do mod.open --name grill-open`. It prints nothing and never blocks.
- `grill-open` is a 1px popup that finds the agent's pane, records the round in `shared("grill.focus")` under the agent's tab, splits that pane to the right with `mod: "grill"` and `props: { tab }` (a pane mod isn't told its own tab), gives the keyboard back to whoever had it, and closes.
- `grill-toggle` opens or closes the pane in the focused tab.

## What you see

- **Header:** a 28px circle per question (its number, or ✓ once answered), smaller and larger text, the voice's name (opens the picker), and play or stop.
- **Picker:** the models as pills, then that model's voices in groups. Picking one plays a sample. The choice is kept per model in `shared`.
- **Question**, in a 700px column: the intro folded when it's long, "Question 1 of 3", the title at 1.45 times the text size, the body as Markdown, an option card each with its letter and "Recommended", the recommendation with an Agree button, and a note box.
- **Footer:** back, next, "Agree to all" or "Agree to the rest", and Send ("Send 2 of 3", then "Send answers").
- Choosing an option or agreeing moves on to the next open question after 350ms.
- Use Noto Sans, or Helvetica Neue on macOS: variable fonts get no bold in mods.

## How it behaves

- **Reply:** `hc send <terminal> <text>`, one line per answered question: `Q1 (Title): Option (a). note`, or `Agreed, go with your recommendation.` The last line lists the questions not answered.
- **Over:** a round that was sent stays sent after a reload. If the agent starts working again without it, the round was answered in the terminal: say so and turn off Send.
- **Read aloud:** `say.py "text" <model> <voice>` pipes `speak.py` (sherpa-onnx) into `pw-cat` on Linux, or into `play.py` (sounddevice) on macOS, sentence by sentence. It keeps one player across all panels, in a process group of its own so that stop ends it.
- **Speech text:** Markdown becomes words. Code blocks and tables become "Code is on screen." and "A table is on screen."
- **Kokoro silently skips any word missing from its dictionary**, digits included. Fill each Kokoro version's dictionary from the other (they spell phonemes differently, so convert), say numbers as words, split compounds into two known words, and spell out the rest.
