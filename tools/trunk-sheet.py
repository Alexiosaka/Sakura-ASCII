# Planche des variantes du tronc : une colonne par variante (avant, brun-gris, gris acier),
# une ligne par vue (jour, couchant, pied du tronc).  python -I tools/trunk-sheet.py [dossier]
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

d = Path(sys.argv[1] if len(sys.argv) > 1 else 'shots/session4/tronc-variantes')
cols = ['avant', 'brun-gris', 'gris-acier']
rows = [('jour', (400, 120, 1200, 720)), ('couchant', (400, 120, 1200, 720)), ('pied', None)]
W, H = 640, 480
try:
    font = ImageFont.truetype('consola.ttf', 22)
except OSError:
    font = ImageFont.load_default()
sheet = Image.new('RGB', (W * len(cols), 40 + H * len(rows)), (20, 21, 24))
g = ImageDraw.Draw(sheet)
for i, c in enumerate(cols):
    g.text((i * W + 12, 8), c, fill=(255, 230, 239), font=font)
    for j, (v, crop) in enumerate(rows):
        im = Image.open(d / f'{c}-{v}.png').convert('RGB')
        if crop:
            im = im.crop(crop)
        im = im.resize((W, H), Image.LANCZOS)
        sheet.paste(im, (i * W, 40 + j * H))
out = d.parent / 'tronc-variantes.png'
sheet.save(out)
print(out)
