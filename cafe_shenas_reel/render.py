"""Render the Cafe Shenas motion-graphics reel (1080x1920 @ 30fps) frame by frame."""
import json, math, os, subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageChops
import arabic_reshaper
from bidi.algorithm import get_display

HERE = os.path.dirname(os.path.abspath(__file__))
BUILD = os.path.join(HERE, 'build')
ASSETS = os.path.join(HERE, 'assets')
W, H, FPS = 1080, 1920, 30

TL = json.load(open(os.path.join(BUILD, 'timeline.json')))
BEAT, BAR = TL['beat'], TL['bar']
PAL = [tuple(map(tuple, p)) for p in TL['palettes']]

F_BLACK = os.path.join(ASSETS, 'Vazirmatn-Black.ttf')
F_BOLD = os.path.join(ASSETS, 'Vazirmatn-Bold.ttf')
F_MED = os.path.join(ASSETS, 'Vazirmatn-Medium.ttf')
_fc = {}


def font(path, size):
    k = (path, size)
    if k not in _fc:
        _fc[k] = ImageFont.truetype(path, size)
    return _fc[k]


def fa(txt):
    return get_display(arabic_reshaper.reshape(txt))


def ease_out(x, p=3):
    x = min(max(x, 0.0), 1.0)
    return 1 - (1 - x) ** p


def ease_in_out(x):
    x = min(max(x, 0.0), 1.0)
    return x * x * (3 - 2 * x)


# ---------------------------------------------------------------- backgrounds
SRC = {}
for n in os.listdir(ASSETS):
    if n.endswith('.jpg'):
        im = Image.open(os.path.join(ASSETS, n)).convert('RGB')
        s = max(W * 1.35 / im.width, H * 1.35 / im.height)
        SRC[n] = im.resize((int(im.width * s), int(im.height * s)), Image.LANCZOS)

NOISE = [np.random.default_rng(i).integers(-16, 16, (H // 3, W // 3, 1)).astype(np.int16)
         for i in range(8)]

_vig = None


def vignette():
    global _vig
    if _vig is None:
        y, x = np.mgrid[0:H, 0:W]
        cx, cy = W / 2, H / 2
        r = np.sqrt(((x - cx) / (W * 0.78)) ** 2 + ((y - cy) / (H * 0.72)) ** 2)
        v = np.clip(1.18 - 0.95 * r ** 2.1, 0.18, 1.0)
        _vig = v[..., None].astype(np.float32)
    return _vig


def grade(arr, accent, base, strength=0.62, bright=1.0):
    """Duotone-ish cinematic grade towards `base` shadows and `accent` highlights."""
    a = arr.astype(np.float32) / 255.0
    lum = (a[..., 0] * 0.3 + a[..., 1] * 0.59 + a[..., 2] * 0.11)[..., None]
    lum = np.clip((lum - 0.5) * 1.25 + 0.46, 0, 1)
    b = np.array(base, np.float32) / 255.0
    ac = np.array(accent, np.float32) / 255.0
    duo = b + (ac - b) * lum ** 1.1
    out = a * (1 - strength) + duo * strength
    out *= bright
    return out


def kenburns(name, p, zoom0=1.05, zoom1=1.24, pan=(0.0, 0.0), punch=0.0):
    im = SRC[name]
    z = (zoom0 + (zoom1 - zoom0) * p) * (1 + punch)
    cw, ch = W / z, H / z
    cx = im.width / 2 + pan[0] * (im.width - cw) * (p - 0.5)
    cy = im.height / 2 + pan[1] * (im.height - ch) * (p - 0.5)
    x0 = min(max(cx - cw / 2, 0), im.width - cw)
    y0 = min(max(cy - ch / 2, 0), im.height - ch)
    return im.resize((W, H), Image.BILINEAR, box=(x0, y0, x0 + cw, y0 + ch))


# ---------------------------------------------------------------- text helpers
def text_size(d, txt, f):
    x0, y0, x1, y1 = d.textbbox((0, 0), txt, font=f)
    return x1 - x0, y1 - y0, x0, y0


def draw_line(base, txt, cx, cy, f, fill, alpha=255, glow=None, stroke=0,
              stroke_fill=(0, 0, 0), shadow=(0, 0, 0, 150), shadow_off=(6, 8),
              anchor='mm'):
    layer = Image.new('RGBA', base.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    if shadow:
        d.text((cx + shadow_off[0], cy + shadow_off[1]), txt, font=f,
               fill=(shadow[0], shadow[1], shadow[2], int(shadow[3] * alpha / 255)),
               anchor=anchor, stroke_width=stroke, stroke_fill=(0, 0, 0, 120))
    d.text((cx, cy), txt, font=f, fill=fill + (alpha,), anchor=anchor,
           stroke_width=stroke, stroke_fill=stroke_fill)
    if glow:
        g = layer.filter(ImageFilter.GaussianBlur(18))
        ga = np.array(g, np.float32)
        ga[..., :3] = np.array(glow, np.float32)
        ga[..., 3] *= 0.85
        base.alpha_composite(Image.fromarray(ga.astype(np.uint8)))
    base.alpha_composite(layer)


def word_layout(words, f, d, gap):
    ws = []
    for w in words:
        tw, th, ox, oy = text_size(d, w, f)
        ws.append((w, tw))
    total = sum(w[1] for w in ws) + gap * (len(ws) - 1)
    return ws, total


def kinetic_line(base, txt, cy, f, t_rel, accent, size_gap=26, dur=0.42,
                 fill=(255, 255, 255), stroke=0, glow=None):
    """Persian line, words appear right-to-left with a stagger + slide/fade."""
    d = ImageDraw.Draw(base)
    words = [fa(w) for w in txt.split(' ')][::-1]  # visual order: first word rightmost
    ws, total = word_layout(words, f, d, size_gap)
    x = (W - total) / 2
    for i, (w, tw) in enumerate(ws):
        p = ease_out((t_rel - i * 0.075) / dur, 4)
        if p <= 0:
            x += tw + size_gap
            continue
        a = int(255 * min(1.0, p * 1.4))
        dy = (1 - p) * 62
        draw_line(base, w, x + tw / 2, cy + dy, f, fill, a, glow=glow, stroke=stroke,
                  stroke_fill=(0, 0, 0, 210), shadow=(0, 0, 0, 170))
        x += tw + size_gap



def cup_mark(d, cx, cy, size, color, steam=0.0):
    """Vector coffee-cup glyph centred at (cx, cy)."""
    u = size / 100.0
    body = (cx - 46 * u, cy - 18 * u, cx + 30 * u, cy + 46 * u)
    d.rounded_rectangle(body, int(14 * u), fill=color)
    # handle
    d.ellipse((cx + 18 * u, cy - 8 * u, cx + 62 * u, cy + 30 * u), outline=color,
              width=max(2, int(11 * u)))
    # saucer
    d.rounded_rectangle((cx - 60 * u, cy + 50 * u, cx + 46 * u, cy + 64 * u),
                        int(7 * u), fill=color)
    # steam
    for k, sx in enumerate((-26, -2, 22)):
        ph = steam * 3.0 + k * 1.1
        pts = []
        for j in range(7):
            yy = cy - 34 * u - j * 9 * u
            xx = cx + sx * u + math.sin(ph + j * 0.75) * 9 * u
            pts.append((xx, yy))
        d.line(pts, fill=color, width=max(2, int(7 * u)), joint='curve')

def rounded(dr, box, r, fill):
    dr.rounded_rectangle(box, r, fill=fill)


# ---------------------------------------------------------------- HUD overlays
def hud(base, t, accent, progress, kicker):
    ov = Image.new('RGBA', base.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    # top handle bar
    d.rounded_rectangle((54, 70, 586, 182), 56, fill=(0, 0, 0, 150))
    d.ellipse((72, 88, 168, 184 - 20), fill=accent + (255,))
    cup_mark(d, 120, 128, 38, (20, 12, 8, 255), t)
    d.text((190, 108), fa('کافه شناس'), font=font(F_BLACK, 40), fill=(255, 255, 255, 255), anchor='lm')
    d.text((190, 154), '@cafe_shenas', font=font(F_MED, 30), fill=accent + (235,), anchor='lm')
    # live dot
    pulse = 0.5 + 0.5 * math.sin(t * 6.0)
    d.ellipse((W - 190, 96, W - 158, 128), fill=(255, 60, 60, int(160 + 90 * pulse)))
    d.text((W - 146, 112), 'LIVE', font=font(F_BOLD, 26), fill=(255, 255, 255, 220), anchor='lm')
    # kicker strip
    d.rounded_rectangle((54, H - 214, 54 + 30 + 12 * len(kicker), H - 154), 12,
                        fill=accent + (235,))
    d.text((74, H - 184), kicker, font=font(F_BOLD, 26), fill=(12, 8, 6, 255), anchor='lm')
    # progress bar
    d.rounded_rectangle((54, H - 96, W - 54, H - 82), 8, fill=(255, 255, 255, 55))
    d.rounded_rectangle((54, H - 96, 54 + (W - 108) * progress, H - 82), 8, fill=accent + (255,))
    base.alpha_composite(ov)


def corner_marks(base, accent, a=200, inset=30, ln=90, wdt=8):
    ov = Image.new('RGBA', base.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    c = accent + (a,)
    for (x, y, sx, sy) in ((inset, inset, 1, 1), (W - inset, inset, -1, 1),
                           (inset, H - inset, 1, -1), (W - inset, H - inset, -1, -1)):
        d.line((x, y, x + sx * ln, y), fill=c, width=wdt)
        d.line((x, y, x, y + sy * ln), fill=c, width=wdt)
    base.alpha_composite(ov)


def tag_chips(base, tags, t_rel, accent, y=1258):
    ov = Image.new('RGBA', base.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    f = font(F_BOLD, 34)
    x = W - 70
    for i, tg in enumerate(tags):
        p = ease_out((t_rel - 0.35 - i * 0.12) / 0.4)
        if p <= 0:
            continue
        txt = fa(tg)
        tw = d.textbbox((0, 0), txt, font=f)[2]
        w = tw + 56
        bx1 = x
        bx0 = x - w
        yb = y + (1 - p) * 40
        d.rounded_rectangle((bx0, yb, bx1, yb + 68), 34,
                            fill=(255, 255, 255, int(28 * p)), outline=accent + (int(220 * p),), width=3)
        d.text(((bx0 + bx1) / 2, yb + 34), txt, font=f, fill=(255, 255, 255, int(245 * p)), anchor='mm')
        x = bx0 - 20
    base.alpha_composite(ov)


def speed_slashes(base, t, accent, alpha=90):
    ov = Image.new('RGBA', base.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    for i in range(7):
        off = ((t * 260 + i * 340) % (W + 900)) - 450
        d.polygon([(off, H), (off + 150, H), (off + 470, 0), (off + 320, 0)],
                  fill=accent + (int(alpha * (0.35 + 0.65 * ((i % 3) / 2))),))
    ov = ov.filter(ImageFilter.GaussianBlur(2))
    base.alpha_composite(ov)


# ---------------------------------------------------------------- glitch / fx
def rgb_split(arr, amount):
    if amount <= 0.4:
        return arr
    a = int(amount)
    out = arr.copy()
    out[:, :, 0] = np.roll(arr[:, :, 0], a, axis=1)
    out[:, :, 2] = np.roll(arr[:, :, 2], -a, axis=1)
    return out


def slice_glitch(arr, strength, rng):
    n = int(3 + 9 * strength)
    for _ in range(n):
        y0 = rng.integers(0, H - 40)
        h = int(rng.integers(8, 90))
        sh = int(rng.integers(-70, 70) * strength)
        arr[y0:y0 + h] = np.roll(arr[y0:y0 + h], sh, axis=1)
    return arr


def add_grain(arr, idx, amt=1.0):
    n = NOISE[idx % len(NOISE)]
    nb = np.array(Image.fromarray(np.repeat(np.clip(n + 128, 0, 255).astype(np.uint8), 3, axis=2)
                                  ).resize((W, H), Image.BILINEAR), np.int16) - 128
    return np.clip(arr.astype(np.int16) + (nb * amt).astype(np.int16), 0, 255).astype(np.uint8)


# ---------------------------------------------------------------- scene render
def scene_at(t):
    for s in TL['scenes']:
        if s['t0'] <= t < s['t1']:
            return s
    return None


def frame(i):
    t = i / FPS
    rng = np.random.default_rng(i * 977)
    beat_phase = (t % BEAT) / BEAT
    punch = 0.030 * math.exp(-beat_phase * 6.5)
    bar_phase = (t % BAR) / BAR

    sc = scene_at(t)
    if t < TL['intro']:
        img, accent, base_c, kicker, progress = None, PAL[0][0], PAL[0][1], '', 0.0
    elif sc is None:
        accent, base_c = PAL[0]
        img = None
        progress = 1.0
        kicker = ''
    else:
        accent, base_c = PAL[sc['pal']]
        img = sc['img']
        progress = (t - TL['intro']) / (TL['outro_t0'] - TL['intro'])
        kicker = sc['kicker']

    # ---------- background
    if img:
        p = (t - sc['t0']) / sc['dur']
        pan = ((-1) ** TL['scenes'].index(sc) * 0.7, 0.35)
        bg = kenburns(img, p, 1.06, 1.26, pan, punch)
        arr = np.array(bg)
        bright = 1.0 + 0.10 * math.exp(-beat_phase * 7)
        g = grade(arr, accent, base_c, 0.55, bright)
        g *= (0.55 + 0.45 * vignette())
        arr = np.clip(g * 255, 0, 255).astype(np.uint8)
    else:
        # animated gradient + radial pulse background for intro / outro
        y, x = np.mgrid[0:H:2, 0:W:2].astype(np.float32)
        cx, cy = W / 2, H * (0.42 + 0.02 * math.sin(t * 1.4))
        r = np.sqrt(((x - cx) / W) ** 2 + ((y - cy) / H) ** 2)
        wave = 0.5 + 0.5 * np.sin(r * 26 - t * 5.2)
        k = np.clip(1.15 - r * 1.9, 0, 1) ** 1.6
        acc = np.array(accent, np.float32)
        b = np.array(base_c, np.float32)
        small = b + (acc - b) * (k * (0.55 + 0.45 * wave))[..., None]
        small += 26 * np.exp(-((r - (t % BEAT) / BEAT * 0.8) ** 2) / 0.004)[..., None]
        arr = np.array(Image.fromarray(np.clip(small, 0, 255).astype(np.uint8)
                                       ).resize((W, H), Image.BILINEAR))
        arr = np.clip(arr.astype(np.float32) * (0.5 + 0.5 * vignette()), 0, 255).astype(np.uint8)

    canvas = Image.fromarray(arr).convert('RGBA')

    # ---------- scene content
    if img:
        tr = t - sc['t0']
        speed_slashes(canvas, t, accent, 55)
        # dark scrim behind copy
        scrim = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        ds = ImageDraw.Draw(scrim)
        ds.rectangle((0, 760, W, 1300), fill=(0, 0, 0, 105))
        canvas.alpha_composite(scrim.filter(ImageFilter.GaussianBlur(40)))
        corner_marks(canvas, accent, 180)

        f1 = font(F_BLACK, 108 if len(sc['lines'][0]) < 16 else 74)
        f2 = font(F_BLACK, 92 if len(sc['lines'][1]) < 16 else 68)
        kinetic_line(canvas, sc['lines'][0], 930, f1, tr, accent, glow=accent)
        kinetic_line(canvas, sc['lines'][1], 1080, f2, tr - 0.30, accent,
                     fill=accent)
        # beat bar under the copy + equaliser, on a blended layer
        ov = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(ov)
        bw = 360 * ease_out(tr / 0.5)
        d.rounded_rectangle(((W - bw) / 2, 1186, (W + bw) / 2, 1198), 6, fill=accent + (235,))
        for k in range(18):
            ph = (t * 3.1 + k * 0.37)
            hgt = 24 + 86 * abs(math.sin(ph)) * (0.45 + 0.55 * math.exp(-beat_phase * 5))
            xx = 70 + k * 55
            d.rounded_rectangle((xx, 1600 - hgt, xx + 26, 1600), 8,
                                fill=accent + (int(90 + 110 * abs(math.sin(ph))),))
        canvas.alpha_composite(ov)
        tag_chips(canvas, sc['tags'], tr, accent)
        hud(canvas, t, accent, progress, kicker)

    elif t < TL['intro']:
        tr = t
        ov = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(ov)
        # expanding rings on the beat
        for k in range(3):
            pr = ((t + k * BEAT / 3) % BEAT) / BEAT
            rr = 180 + pr * 700
            aa = int(150 * (1 - pr))
            d.ellipse((W / 2 - rr, 820 - rr, W / 2 + rr, 820 + rr), outline=accent + (aa,), width=8)
        canvas.alpha_composite(ov)
        # cup mark
        cup = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        dc = ImageDraw.Draw(cup)
        s = ease_out(tr / 0.55, 4)
        rad = int(200 * s)
        dc.ellipse((W / 2 - rad, 820 - rad, W / 2 + rad, 820 + rad),
                   fill=accent + (255,))
        cup_mark(dc, W / 2, 836, 170 * s, (18, 12, 8, 255), t)
        canvas.alpha_composite(cup)

        a1 = ease_out((tr - 0.5) / 0.5)
        draw_line(canvas, fa('کافه شناس'), W / 2, 1180, font(F_BLACK, 150),
                  (255, 255, 255), int(255 * a1), glow=accent)
        a2 = ease_out((tr - 0.9) / 0.5)
        draw_line(canvas, '@cafe_shenas', W / 2, 1320, font(F_BOLD, 62),
                  accent, int(255 * a2))
        a3 = ease_out((tr - 1.25) / 0.5)
        draw_line(canvas, fa('راهنمای کافه و رستوران‌های شهرکرد'), W / 2, 1440,
                  font(F_MED, 44), (255, 255, 255), int(220 * a3))
        corner_marks(canvas, accent, int(200 * a1))

    else:  # outro card
        tr = t - TL['outro_t0']
        ov = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        dov = ImageDraw.Draw(ov)
        for k in range(4):
            pr = ((t + k * BEAT / 4) % (BEAT * 1.2)) / (BEAT * 1.2)
            rr = 140 + pr * 820
            dov.ellipse((W / 2 - rr, 760 - rr, W / 2 + rr, 760 + rr),
                        outline=accent + (int(130 * (1 - pr)),), width=10)
        canvas.alpha_composite(ov)
        d = ImageDraw.Draw(canvas)
        s = ease_out(tr / 0.4, 4)
        rad = int(190 * s * (1 + 0.04 * math.exp(-beat_phase * 6)))
        d.ellipse((W / 2 - rad, 760 - rad, W / 2 + rad, 760 + rad), fill=accent + (255,))
        cup_mark(d, W / 2, 776, 160 * s, (18, 12, 8, 255), t)
        draw_line(canvas, fa('کافه شناس'), W / 2, 1100, font(F_BLACK, 156),
                  (255, 255, 255), int(255 * ease_out(tr / 0.4)), glow=accent)
        draw_line(canvas, fa('هر روز یه جای جدید تو شهرکرد'), W / 2, 1240,
                  font(F_MED, 46), (255, 255, 255), int(230 * ease_out((tr - 0.2) / 0.4)))
        # follow pill
        pa = ease_out((tr - 0.35) / 0.45)
        if pa > 0:
            pw = 620 * pa
            pulse = 1 + 0.03 * math.exp(-beat_phase * 6)
            d.rounded_rectangle((W / 2 - pw / 2 * pulse, 1360, W / 2 + pw / 2 * pulse, 1500),
                                70, fill=accent + (int(255 * pa),))
            d.text((W / 2, 1430), fa('دنبال کن'), font=font(F_BLACK, 64),
                   fill=(16, 10, 6, int(255 * pa)), anchor='mm')
        draw_line(canvas, '@cafe_shenas', W / 2, 1610, font(F_BLACK, 74),
                  (255, 255, 255), int(255 * ease_out((tr - 0.55) / 0.45)), glow=accent)
        corner_marks(canvas, accent, 220)

    arr = np.array(canvas.convert('RGB'))

    # ---------- transition fx on every scene start + hard beat accents
    cuts = [TL['intro']] + [s['t1'] for s in TL['scenes']]
    for c in cuts:
        dt = t - c
        if 0 <= dt < 0.30:
            k = 1 - dt / 0.30
            arr = slice_glitch(arr, k, rng)
            arr = rgb_split(arr, 26 * k)
            arr = np.clip(arr.astype(np.float32) + 150 * k ** 2, 0, 255).astype(np.uint8)
    if bar_phase < 0.05:
        arr = rgb_split(arr, 4 * (1 - bar_phase / 0.05))

    arr = add_grain(arr, i, 0.75)
    return arr


def main():
    ff = __import__('imageio_ffmpeg').get_ffmpeg_exe()
    total = TL['total']
    n = int(total * FPS)
    out = os.path.join(HERE, 'cafe_shenas_reel.mp4')
    cmd = [ff, '-y', '-v', 'error',
           '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
           '-i', os.path.join(BUILD, 'audio.wav'),
           '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p',
           '-profile:v', 'high', '-level', '4.2', '-movflags', '+faststart',
           '-c:a', 'aac', '-b:a', '192k', '-shortest', out]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for i in range(n):
        p.stdin.write(frame(i).tobytes())
        if i % 60 == 0:
            print(f'{i}/{n}', flush=True)
    p.stdin.close()
    p.wait()
    print('done ->', out)


if __name__ == '__main__':
    main()
