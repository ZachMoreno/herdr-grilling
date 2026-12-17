"""play.py <rate>   plays raw mono f32 sound from stdin as it arrives (macOS, for say.py)"""
import sys
import sounddevice

# Generous latency: the next sentence may take a moment, and a gap is better than a crackle.
with sounddevice.RawOutputStream(samplerate=int(sys.argv[1]), channels=1, dtype="float32", latency="high") as out:
    left = b""
    while True:
        data = sys.stdin.buffer.read1(16384)
        if not data:
            break
        data = left + data
        whole = len(data) - len(data) % 4
        left = data[whole:]
        out.write(data[:whole])
