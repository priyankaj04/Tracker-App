# Makes the app's sound effects from scratch (pure maths, no samples), so they're
# fully ours. Run once: python3 scripts/make-sounds.py  → assets/sounds/*.wav
# Soft "marimba" notes: a sine plus a quieter octave, with a quick attack and gentle fade.
import math, struct, wave, os

RATE = 44100
OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'sounds')
os.makedirs(OUT, exist_ok=True)

def note(freq, start, length, vol=0.5, decay=7.0):
    return (freq, start, length, vol, decay)

def render(notes, total, path, sweep=None):
    n = int(RATE * total)
    buf = [0.0] * n
    for freq, start, length, vol, decay in notes:
        s0 = int(start * RATE)
        for i in range(int(length * RATE)):
            t = i / RATE
            if s0 + i >= n: break
            env = min(1.0, t / 0.004) * math.exp(-decay * t)   # 4 ms attack, exponential fade
            v = math.sin(2 * math.pi * freq * t) + 0.35 * math.sin(2 * math.pi * freq * 2 * t) + 0.12 * math.sin(2 * math.pi * freq * 3 * t)
            buf[s0 + i] += vol * env * v / 1.47
    if sweep:  # a soft rising "whoosh" of filtered noise-free sine glide (for streak fire)
        f0, f1, length, vol = sweep
        phase = 0.0
        for i in range(int(length * RATE)):
            t = i / RATE
            f = f0 + (f1 - f0) * (t / length) ** 2
            phase += 2 * math.pi * f / RATE
            env = math.sin(math.pi * t / length) ** 2
            buf[i] += vol * env * math.sin(phase)
    peak = max(1e-9, max(abs(x) for x in buf))
    scale = 0.7 / peak
    with wave.open(path, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE)
        w.writeframes(b''.join(struct.pack('<h', int(max(-1, min(1, x * scale)) * 32767)) for x in buf))

C6, E6, G6, C7, B5, A5, D6 = 1046.5, 1318.5, 1568.0, 2093.0, 987.8, 880.0, 1174.7
render([note(C6, 0, 0.5), note(G6, 0.09, 0.6)], 0.75, os.path.join(OUT, 'done.wav'))                       # a habit logged
render([note(C6, 0, 0.5, 0.45), note(E6, 0.08, 0.5, 0.45), note(G6, 0.16, 0.5, 0.45), note(C7, 0.26, 0.9, 0.5, 4.5)], 1.2, os.path.join(OUT, 'cheer.wav'))  # all done / badge / goal
render([note(B5, 0, 0.12, 0.5, 18), note(E6, 0.07, 0.6, 0.55, 6)], 0.7, os.path.join(OUT, 'coin.wav'))     # café purchase, money saved
render([note(A5, 0, 0.12, 0.4, 30)], 0.15, os.path.join(OUT, 'pop.wav'))                                    # small taps: undo, toggles
render([note(E6, 0.30, 0.6, 0.4), note(G6, 0.38, 0.6, 0.4), note(D6 * 2, 0.46, 0.9, 0.35, 4)], 1.3, os.path.join(OUT, 'streak.wav'), sweep=(180, 900, 0.45, 0.35))  # streak milestone
print('made', sorted(os.listdir(OUT)))
