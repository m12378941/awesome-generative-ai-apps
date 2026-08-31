"""Timeline definition shared by the beat generator and the frame renderer."""
import json, os, subprocess, math

BPM = 90.0
BEAT = 60.0 / BPM
BAR = BEAT * 4
HERE = os.path.dirname(os.path.abspath(__file__))
BUILD = os.path.join(HERE, 'build')

PALETTES = [
    ((255, 176, 59), (34, 12, 8)),     # amber / espresso
    ((255, 92, 62), (18, 10, 24)),     # fire orange
    ((0, 224, 198), (6, 18, 26)),      # mint teal
    ((255, 60, 120), (20, 6, 20)),     # neon pink
    ((255, 210, 80), (16, 14, 8)),     # gold
]

SCENES = [
    dict(vo='vo1.mp3', img='img_city.jpg', kicker='SHAHREKORD  •  CAFE GUIDE',
         lines=['کافه شناس', 'صدای شهرکرد'],
         tags=['#کافه_شناس', '#شهرکرد'], pal=0),
    dict(vo='vo2.mp3', img='img_espresso.jpg', kicker='COFFEE  •  ESPRESSO BAR',
         lines=['از عطر اسپرسو', 'تا نقش لاته'],
         tags=['#قهوه', '#لاته_آرت'], pal=4),
    dict(vo='vo3.mp3', img='img_burger.jpg', kicker='FAST FOOD  •  STREET BITES',
         lines=['برگر آتیشی', 'پیتزای دودی'],
         tags=['#فست_فود', '#برگر'], pal=1),
    dict(vo='vo4.mp3', img='img_resto.jpg', kicker='RESTAURANTS  •  FINE DINING',
         lines=['رستوران شیک', 'میز رزرو'],
         tags=['#رستوران', '#شام'], pal=3),
    dict(vo='vo5.mp3', img='img_pizza.jpg', kicker='REVIEWS  •  PRICES  •  VIBES',
         lines=['آدرس، قیمت، حال و هوا', 'نقد بی‌تعارف'],
         tags=['#نقد_صادقانه', '#منو'], pal=2),
    dict(vo='vo6.mp3', img='img_cafe.jpg', kicker='FOLLOW  •  @CAFE_SHENAS',
         lines=['دنبال کن', 'شهرکرد رو مزه کن'],
         tags=['#کافه_گردی', '#شهرکرد'], pal=0),
]

INTRO = 4 * BEAT      # 2.67 s logo build
OUTRO = 4 * BEAT      # 2.67 s end card


def dur_of(path):
    ff = __import__('imageio_ffmpeg').get_ffmpeg_exe()
    out = subprocess.run([ff, '-i', path], capture_output=True, text=True).stderr
    for tok in out.split('\n'):
        if 'Duration' in tok:
            h, m, s = tok.split('Duration:')[1].split(',')[0].strip().split(':')
            return int(h) * 3600 + int(m) * 60 + float(s)
    raise RuntimeError(path)


def build():
    t = INTRO
    scenes, clips = [], []
    for sc in SCENES:
        vd = dur_of(os.path.join(BUILD, sc['vo']))
        beats = max(6, math.ceil((vd + 0.55) / BEAT))
        d = beats * BEAT
        s = dict(sc)
        s.update(t0=round(t, 4), t1=round(t + d, 4), dur=round(d, 4),
                 vo_dur=round(vd, 4), vo_t=round(t + 0.28, 4))
        clips.append(dict(file=sc['vo'], t=s['vo_t']))
        scenes.append(s)
        t += d
    outro_t0 = round(t, 4)
    total = round(t + OUTRO, 4)
    sections = [dict(t0=0, t1=INTRO, i=0, riser=False)]
    sections.append(dict(t0=INTRO, t1=scenes[0]['t1'], i=1, riser=True))
    for i, s in enumerate(scenes[1:], 1):
        sections.append(dict(t0=s['t0'], t1=s['t1'], i=2 if i < 4 else 3, riser=(i == 4)))
    sections.append(dict(t0=outro_t0, t1=total, i=3, riser=False))
    tl = dict(bpm=BPM, beat=BEAT, bar=BAR, intro=INTRO, outro=OUTRO,
              outro_t0=outro_t0, total=total, scenes=scenes, clips=clips,
              sections=sections, palettes=PALETTES)
    json.dump(tl, open(os.path.join(BUILD, 'timeline.json'), 'w'), ensure_ascii=False, indent=1)
    print('total', total, 's | scenes', [s['dur'] for s in scenes])
    return tl


if __name__ == '__main__':
    build()
