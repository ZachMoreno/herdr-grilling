"""Run by install-voices.sh, once: fills the gaps in each Kokoro dictionary from
the other, because Kokoro silently skips a word its dictionary lacks ("or" in 0.19,
"makes" in 1.0). The two spell sounds differently, so entries are converted.
Writes lexicon-grill*.txt beside the originals, which stay as downloaded."""
import os, re

M = os.path.expanduser("~/.local/share/herdr-grill/models/")
OLD, NEW = M + "kokoro-en-v0_19/", M + "kokoro-multi-lang-v1_0/"
WORD = re.compile(r"[a-z]+(?:'[a-z]+)?")
EXTRA = {"dev": "dˈɛv", "json": "dʒˈeɪsən", "async": "ˈeɪsɪŋk", "config": "kˈɑːnfɪɡ"}  # in 0.19's spelling


def read(path):
    out = {}
    for line in open(path, encoding="utf-8"):
        word, _, sounds = line.partition(" ")
        sounds = re.sub(r"\s|\|", "", sounds)
        if WORD.fullmatch(word.lower()) and sounds:
            out.setdefault(word.lower(), sounds)
    return out


def to_new(s, british=False):
    pairs = [("eɪ", "A"), ("aɪ", "I"), ("oʊ", "Q" if british else "O"), ("aʊ", "W"), ("ɔɪ", "Y"), ("dʒ", "ʤ"), ("tʃ", "ʧ"),
             ("ɚ", "əɹ"), ("ɝ", "ɜɹ"), ("oːɹ", "ɔːɹ"), ("ɐ", "ə"), ("ɾ", "t" if british else "T")]
    for a, b in pairs + [("ɹɹ", "ɹ")] + ([] if british else [("ː", "")]):
        s = s.replace(a, b)
    return s


def to_old(s):
    for a, b in [("A", "eɪ"), ("I", "aɪ"), ("O", "oʊ"), ("W", "aʊ"), ("Y", "ɔɪ"), ("ʤ", "dʒ"), ("ʧ", "tʃ"), ("T", "ɾ"), ("ᵊ", "ə"), ("ᵻ", "ɪ")]:
        s = s.replace(a, b)
    return re.sub(r"([ˈˌ][iuɑɔɜ])(?!ː)", r"\1ː", s)


def fill(folder, name, out, donor, convert, sep):
    tokens = {line.rsplit(" ", 1)[0] for line in open(folder + "tokens.txt", encoding="utf-8")}
    have, text, added = read(folder + name), open(folder + name, encoding="utf-8").read().rstrip("\n"), []
    for word, sounds in donor.items():
        sounds = convert(sounds)
        if word not in have and all(c in tokens for c in sounds):
            added.append(f"{word}{sep}{' '.join(sounds)}")
    with open(folder + out, "w", encoding="utf-8") as f:
        f.write("\n".join([text, *added]) + "\n")
    print(out, "added", len(added))


old, new = {**read(OLD + "lexicon-en-us.txt"), **EXTRA}, read(NEW + "lexicon-us-en.txt")
fill(OLD, "lexicon-en-us.txt", "lexicon-grill.txt", {**{w: to_new(s) for w, s in EXTRA.items()}, **new}, to_old, " || ")
fill(NEW, "lexicon-us-en.txt", "lexicon-grill.txt", old, to_new, " ")
fill(NEW, "lexicon-gb-en.txt", "lexicon-grill-gb.txt", old, lambda s: to_new(s, True), " ")
