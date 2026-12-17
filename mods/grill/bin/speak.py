"""Turns the text on stdin into raw mono f32 sound on stdout, sentence by sentence
so it can play while the rest is made. sherpa-onnx, offline; run by say.py with the
panel's own Python in ~/.local/share/herdr-grill.
speak.py <model> <voice>   both ids from ../voices.json, which also has each model's rate"""
import os, re, sys
import numpy as np
from num2words import num2words
import sherpa_onnx as so

model, speaker = sys.argv[1], int(sys.argv[2])
M = os.path.expanduser(f"~/.local/share/herdr-grill/models/{model}")
LEXICON = None
if model == "supertonic-3":
    engine = {"supertonic": so.OfflineTtsSupertonicModelConfig(
        duration_predictor=f"{M}/duration_predictor.int8.onnx", text_encoder=f"{M}/text_encoder.int8.onnx",
        vector_estimator=f"{M}/vector_estimator.int8.onnx", vocoder=f"{M}/vocoder.int8.onnx",
        tts_json=f"{M}/tts.json", unicode_indexer=f"{M}/unicode_indexer.bin", voice_style=f"{M}/voice.bin")}
else:
    # Kokoro 1.0 has a British dictionary for its British voices (20-27). lexicon.py writes these.
    LEXICON = f"{M}/" + ("lexicon-grill-gb.txt" if model != "kokoro-en-v0_19" and speaker >= 20 else "lexicon-grill.txt")
    engine = {"kokoro": so.OfflineTtsKokoroModelConfig(
        model=f"{M}/model.onnx", voices=f"{M}/voices.bin", tokens=f"{M}/tokens.txt",
        data_dir=f"{M}/espeak-ng-data", lexicon=LEXICON)}
tts = so.OfflineTts(so.OfflineTtsConfig(model=so.OfflineTtsModelConfig(num_threads=min(8, os.cpu_count() or 4), **engine)))
# Kokoro silently skips what its lexicon lacks, digits included: say those another way.
KNOWN = {line.split(" ", 1)[0].lower() for line in open(LEXICON, encoding="utf-8")} if LEXICON else set()


def split(word):
    """firestore -> fire store; None when it isn't two known words. The most even split wins."""
    cuts = [i for i in range(3, len(word) - 2) if word[:i] in KNOWN and word[i:] in KNOWN]
    best = max(cuts, key=lambda i: min(i, len(word) - i), default=None)
    return best and f"{word[:best]} {word[best:]}"


def say_word(m):
    word = m[0].replace("\u2019", "'")
    low = word.lower()
    if low in KNOWN:
        return word
    if low.endswith("'s") and len(low) > 2:
        return say_word(re.match(r".+", word[:-2])) + "'s" if low[:-2] in KNOWN else say_word(re.match(r".+", word[:-2]))
    return split(low) or " ".join(low.replace("'", "").upper())


def sayable(text):
    text = re.sub(r"(?<=\d),(?=\d{3})", "", text)
    text = re.sub(r"\$(\d+)", r"\1 dollars", text).replace("%", " percent").replace("&", " and ")
    text = re.sub(r"(\d+)(st|nd|rd|th)\b", lambda m: num2words(int(m[1]), to="ordinal"), text)
    text = re.sub(r"\d+", lambda m: f" {num2words(int(m[0]))} " if len(m[0]) < 10 else " ".join(m[0]), text)
    text = re.sub(r"[-_/]+", " ", text)
    if not LEXICON:  # Supertonic reads letters itself, so it skips no words
        return text
    return re.sub(r"[^\W\d_]+(?:['\u2019][^\W\d_]+)*", say_word, text)


made = 0
for sentence in re.split(r"(?<=[.!?:;])\s+|\n+", sys.stdin.read()):
    if not re.search(r"\w", sentence):
        continue
    audio = tts.generate(sayable(sentence), sid=speaker)
    if not len(audio.samples):
        continue
    made += 1
    try:
        sys.stdout.buffer.write(np.asarray(audio.samples, dtype="<f4").tobytes())
        sys.stdout.buffer.flush()
    except BrokenPipeError:
        sys.exit(0)
if not made:
    sys.exit("no speech came out")
