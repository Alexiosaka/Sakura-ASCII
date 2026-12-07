# Planches de comparaison du prototype (vignettes, zooms 1:1 face aux références).
# Usage (depuis la racine, Pillow requis) : python -I tools/prototype-sheets.py  — lit shots/session4/prototype/
import sys, json
from PIL import Image, ImageDraw, ImageFont
P = 'shots/session4/prototype/'
try:
    font = ImageFont.truetype('C:/Windows/Fonts/consola.ttf', 15)
except Exception:
    font = ImageFont.load_default()
BG = (12, 13, 16)
def label(im, text):
    d = ImageDraw.Draw(im)
    d.rectangle((0, 0, 8 + 8.5 * len(text), 22), fill=(0, 0, 0))
    d.text((5, 3), text, fill=(235, 220, 228), font=font)
    return im
res = json.load(open(P + 'resume-prototype.json', encoding='utf-8'))['sizes']
old = json.load(open(P + 'resume-avant.json', encoding='utf-8'))['sizes']['orig']
names = [('orig', 'avant 12 px (274×77)', old)] + [(k, f'{k} px ({res[k]["grille1080"]})', res[k]) for k in ['11', '9', '7']]
# 1. vignettes 320 px
tiles = [label(Image.open(P + f'{k}-vignette-320.png').convert('RGB'), t) for k, t, _ in names]
w, h = tiles[0].size
sheet = Image.new('RGB', (w * 4 + 30, h + 10), BG)
for i, t in enumerate(tiles): sheet.paste(t, (5 + i * (w + 7), 5))
sheet.save(P + 'planche-vignettes-320.png')
# 2. zooms 1:1 de la couronne (480×270 px en 1920×1080) face aux références, même taille en pixels
refs = [
    ('Crimson (preview.jpg, 1:1)', Image.open('Référence/extrait/preview.jpg').convert('RGB').crop((480, 330, 960, 600))),
    ('enregistrement 7 s (1:1)', Image.open('Référence/images-videos/enregistrement-7s.png').convert('RGB').crop((340, 1000, 820, 1270))),
    ('enregistrement 16 s (1:1)', Image.open('Référence/images-videos/enregistrement-16s.png').convert('RGB').crop((660, 1150, 1140, 1420))),
    ('TikTok (inspiration, 1:1)', Image.open('Référence/images-videos/tiktok-oeil-bleu-2-5s.png').convert('RGB').crop((150, 80, 630, 350))),
]
ours = [(t, Image.open(P + f'{k}-1080-zoom-couronne.png').convert('RGB')) for k, t, _ in names]
cw, ch = 480, 270
sheet = Image.new('RGB', (cw * 4 + 35, ch * 2 + 20), BG)
for i, (t, im) in enumerate(ours): sheet.paste(label(im.resize((cw, ch)) if im.size != (cw, ch) else im, t), (5 + i * (cw + 8), 5))
for i, (t, im) in enumerate(refs):
    im2 = Image.new('RGB', (cw, ch), BG); im2.paste(im, (0, 0))
    sheet.paste(label(im2, t), (5 + i * (cw + 8), ch + 14))
sheet.save(P + 'planche-zoom-references.png')
# 3. vue de départ 1600×900 réduite de moitié, 2×2
tiles = [label(Image.open(P + f'{k}-vue-depart-jour.png').convert('RGB').resize((800, 450), Image.LANCZOS), t) for k, t, _ in names]
sheet = Image.new('RGB', (1610, 910), BG)
for i, t in enumerate(tiles): sheet.paste(t, (5 + (i % 2) * 802, 5 + (i // 2) * 452))
sheet.save(P + 'planche-vue-depart.png')
print('ok')
