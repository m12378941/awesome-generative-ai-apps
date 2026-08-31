"""Synthesize a trap/rap beat (90 BPM) for the Cafe Shenas reel + mix the voice-over."""
import numpy as np, subprocess, sys, os, json

SR = 44100
BPM = 90.0
BEAT = 60.0 / BPM
BAR = BEAT * 4
STEP = BEAT / 4  # 1/16

rng = np.random.default_rng(7)


def env(n, attack=0.002, decay=0.2, power=2.0):
    a = int(SR * attack) or 1
    e = np.zeros(n)
    e[:a] = np.linspace(0, 1, a)
    d = n - a
    e[a:] = np.exp(-np.linspace(0, 6, d)) ** (power / 2)
    return e


def kick(dur=0.45, f0=140, f1=45):
    n = int(SR * dur)
    t = np.arange(n) / SR
    f = f1 + (f0 - f1) * np.exp(-t * 22)
    ph = 2 * np.pi * np.cumsum(f) / SR
    s = np.sin(ph) * env(n, 0.001, dur, 2.6)
    s += rng.normal(0, 1, n) * np.exp(-t * 180) * 0.25  # click
    return np.tanh(s * 1.6) * 0.95


def snare(dur=0.28):
    n = int(SR * dur)
    t = np.arange(n) / SR
    noise = rng.normal(0, 1, n)
    # crude band emphasis
    b = np.convolve(noise, np.array([1, -0.55]), 'same')
    tone = 0.4 * (np.sin(2 * np.pi * 190 * t) + np.sin(2 * np.pi * 330 * t))
    s = (b * 0.9 + tone) * env(n, 0.001, dur, 3.0)
    return np.tanh(s) * 0.6


def clap(dur=0.3):
    n = int(SR * dur)
    out = np.zeros(n)
    for i, d in enumerate([0.0, 0.011, 0.022, 0.034]):
        o = int(d * SR)
        seg = snare(dur - d) * (0.55 if i < 3 else 1.0)
        out[o:o + len(seg)] += seg[:n - o]
    return out * 0.55


def hat(dur=0.06, open_=False):
    d = 0.22 if open_ else dur
    n = int(SR * d)
    t = np.arange(n) / SR
    noise = rng.normal(0, 1, n)
    hp = np.convolve(noise, np.array([1, -0.92, 0.4]), 'same')
    return hp * np.exp(-t * (18 if open_ else 90)) * 0.28


def sub808(freq, dur):
    n = int(SR * dur)
    t = np.arange(n) / SR
    gl = freq * (1 + 0.6 * np.exp(-t * 30))  # pitch glide
    ph = 2 * np.pi * np.cumsum(gl) / SR
    s = np.sin(ph)
    e = np.exp(-t * 2.2) * (1 - np.exp(-t * 300))
    return np.tanh(s * 1.8) * e * 0.75


def pluck(freq, dur=0.35, amp=0.22):
    n = int(SR * dur)
    t = np.arange(n) / SR
    s = (np.sin(2 * np.pi * freq * t)
         + 0.5 * np.sin(2 * np.pi * 2 * freq * t)
         + 0.25 * np.sin(2 * np.pi * 3 * freq * t))
    e = np.exp(-t * 9) * (1 - np.exp(-t * 400))
    return s * e * amp


def add(buf, sig, t0, gain=1.0):
    i = int(t0 * SR)
    if i < 0 or i >= len(buf):
        return
    n = min(len(sig), len(buf) - i)
    buf[i:i + n] += sig[:n] * gain


def note(name):
    names = {'C': 0, 'C#': 1, 'D': 2, 'D#': 3, 'E': 4, 'F': 5,
             'F#': 6, 'G': 7, 'G#': 8, 'A': 9, 'A#': 10, 'B': 11}
    n, octv = name[:-1], int(name[-1])
    return 440.0 * 2 ** ((names[n] + 12 * (octv - 4) - 9) / 12)


def build_beat(total, sections):
    """sections: list of dicts with t0,t1,intensity(0..3)"""
    buf = np.zeros(int(SR * total) + SR)

    def intensity_at(t):
        for s in sections:
            if s['t0'] <= t < s['t1']:
                return s['i']
        return 1

    bars = int(np.ceil(total / BAR)) + 1
    bass_prog = ['A1', 'A1', 'F1', 'G1', 'A1', 'C2', 'F1', 'E1']
    riff = ['A4', 'C5', 'E5', 'D5', 'C5', 'A4', 'B4', 'E5']
    for b in range(bars):
        t_bar = b * BAR
        inten = intensity_at(t_bar)
        # --- kicks
        ksteps = [0, 6, 10] if b % 2 == 0 else [0, 3, 6, 11]
        if inten == 0:
            ksteps = [0, 8]
        for s in ksteps:
            add(buf, kick(), t_bar + s * STEP, 1.0)
        # --- claps on 2 and 4
        if inten >= 1:
            for s in (4, 12):
                add(buf, clap(), t_bar + s * STEP, 1.0)
        # --- hats
        if inten >= 1:
            for s in range(16):
                acc = 1.0 if s % 4 == 0 else 0.62
                add(buf, hat(open_=(s == 14 and b % 4 == 3)), t_bar + s * STEP, acc)
                if inten >= 2 and s in (7, 15) and b % 2 == 1:  # 1/32 roll
                    add(buf, hat(), t_bar + (s + 0.5) * STEP, 0.7)
                if inten >= 3 and s == 11:  # triplet roll
                    for k in range(1, 3):
                        add(buf, hat(), t_bar + (s + k / 3) * STEP, 0.65)
        # --- 808
        nname = bass_prog[b % len(bass_prog)]
        add(buf, sub808(note(nname), BAR * 0.62), t_bar, 1.0)
        add(buf, sub808(note(nname), BAR * 0.35), t_bar + 10 * STEP, 0.85)
        # --- melody riff
        if inten >= 1:
            for j, s in enumerate([0, 3, 6, 8, 11, 14]):
                nn = riff[(b * 3 + j) % len(riff)]
                f = note(nn) * (0.5 if inten == 1 else 1.0)
                add(buf, pluck(f, 0.34, 0.18 if inten < 3 else 0.24), t_bar + s * STEP)
    # riser before drops
    for s in sections:
        if s.get('riser'):
            n = int(SR * BAR * 0.9)
            t = np.arange(n) / SR
            sw = rng.normal(0, 1, n) * np.linspace(0, 1, n) ** 2
            f = 300 + 2500 * (t / t[-1]) ** 2
            sw += 0.6 * np.sin(2 * np.pi * np.cumsum(f) / SR) * np.linspace(0, 1, n) ** 3
            add(buf, sw * 0.18, s['t0'] - BAR * 0.9)
    return buf[:int(SR * total)]


def load_mp3(path, ff):
    out = subprocess.run([ff, '-v', 'quiet', '-i', path, '-f', 'f32le', '-ac', '1',
                          '-ar', str(SR), '-'], capture_output=True).stdout
    return np.frombuffer(out, dtype=np.float32).astype(np.float64)


def main():
    ff = __import__('imageio_ffmpeg').get_ffmpeg_exe()
    timeline = json.load(open(os.path.join(os.path.dirname(__file__), 'build', 'timeline.json')))
    total = timeline['total']
    beat = build_beat(total, timeline['sections'])

    vo = np.zeros(len(beat))
    for c in timeline['clips']:
        s = load_mp3(os.path.join(os.path.dirname(__file__), 'build', c['file']), ff)
        # light compression / presence
        s = np.tanh(s * 2.4) * 0.85
        i = int(c['t'] * SR)
        n = min(len(s), len(vo) - i)
        vo[i:i + n] += s[:n]

    # sidechain-ish ducking of the beat while voice plays
    envd = np.abs(vo)
    win = int(SR * 0.12)
    envd = np.convolve(envd, np.ones(win) / win, 'same')
    envd = envd / (envd.max() + 1e-9)
    duck = 1.0 - 0.42 * np.clip(envd * 3, 0, 1)
    mix = beat * duck * 0.85 + vo * 1.15

    # gentle limiter + fade out
    mix = np.tanh(mix * 0.9) * 0.97
    f = int(SR * 1.2)
    mix[-f:] *= np.linspace(1, 0, f)
    mix[:int(SR * 0.05)] *= np.linspace(0, 1, int(SR * 0.05))
    st = np.stack([mix, mix], 1).astype(np.float32)

    outp = os.path.join(os.path.dirname(__file__), 'build', 'audio.wav')
    p = subprocess.Popen([ff, '-y', '-v', 'quiet', '-f', 'f32le', '-ar', str(SR),
                          '-ac', '2', '-i', '-', outp], stdin=subprocess.PIPE)
    p.communicate(st.tobytes())
    print('audio ->', outp, round(len(mix) / SR, 2), 's')


if __name__ == '__main__':
    main()
