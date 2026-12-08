# Planches avant / prototype / après de la session 4, image par image (même nom que dans apres/).
# Usage (depuis la racine, Pillow requis) : python -I tools/compare-sheets.py [dossier session4]
#   lit <dossier>/avant, <dossier>/prototype-compare, <dossier>/apres ; écrit <dossier>/comparaison
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

D = Path(sys.argv[1] if len(sys.argv) > 1 else 'shots/session4')
COLS = [('avant', 'avant (session 3)'), ('prototype-compare', 'prototype (46a8150)'), ('apres', 'après')]
OUT = D / 'comparaison'
OUT.mkdir(exist_ok=True)
try:
    font = ImageFont.truetype('C:/Windows/Fonts/consola.ttf', 16)
except Exception:
    font = ImageFont.load_default()
BG = (12, 13, 16)

def label(im, text):
    d = ImageDraw.Draw(im)
    d.rectangle((0, 0, 10 + 9 * len(text), 24), fill=(0, 0, 0))
    d.text((5, 3), text, fill=(255, 230, 239), font=font)
    return im

n = 0
for f in sorted((D / 'apres').glob('*.png')):
    tiles = []
    for sub, title in COLS:
        p = D / sub / f.name
        if p.exists():
            tiles.append((title, Image.open(p).convert('RGB')))
    if len(tiles) < 2:
        continue
    w, h = tiles[-1][1].size
    scale = 800 / w if w > 800 else 1
    tw, th = int(w * scale), int(h * scale)
    sheet = Image.new('RGB', (tw * len(tiles) + 6 * (len(tiles) + 1), th + 12), BG)
    for i, (title, im) in enumerate(tiles):
        im = im.resize((tw, th), Image.LANCZOS) if im.size != (tw, th) else im
        sheet.paste(label(im, title), (6 + i * (tw + 6), 6))
    sheet.save(OUT / f.name)
    n += 1
print(f'{n} planches dans {OUT}')
