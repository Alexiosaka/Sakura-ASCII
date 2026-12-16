# Planche avant (session 6) / session 7 / corps opaque : recadrage sur l'arbre de chaque vue de tools/occlusion-zoom.mjs.
#   python -I tools/session7-compare3.py <dossier> <sortie.png> [--zoom]
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

folder, out = Path(sys.argv[1]), Path(sys.argv[2])
zoom = '--zoom' in sys.argv
cols = [('s6', 'session 6 (début)'), ('s7', 'session 7 (z-buffer, voile)'), ('corps', 'corps opaque (nouveau)')]
views = [('depart-jour', 'jour'), ('depart-couchant', 'couchant'), ('contrejour', 'contre-jour'),
         ('ciel-couchant', 'couchant, vue rasante'), ('depart-nuit', 'nuit'), ('depart-aube', 'aube')]
box = (640, 170, 1000, 370) if zoom else (420, 120, 1180, 560)
scale = 1.5 if zoom else 0.7
try:
    f = ImageFont.truetype('C:/Windows/Fonts/segoeui.ttf', 16)
except OSError:
    f = ImageFont.load_default()
w, h = round((box[2] - box[0]) * scale), round((box[3] - box[1]) * scale)
pad, lab = 8, 24
sh = Image.new('RGB', (pad + len(cols) * (w + pad), lab + len(views) * (h + lab + pad)), (24, 24, 28))
d = ImageDraw.Draw(sh)
for j, (_, t) in enumerate(cols):
    d.text((pad + j * (w + pad), 3), t, fill=(235, 235, 235), font=f)
for i, (v, t) in enumerate(views):
    y = lab + i * (h + lab + pad)
    d.text((pad, y + 2), t, fill=(190, 190, 190), font=f)
    for j, (c, _) in enumerate(cols):
        p = folder / f'{c}-{v}.png'
        if p.exists():
            im = Image.open(p).convert('RGB').crop(box).resize((w, h), Image.NEAREST if zoom else Image.LANCZOS)
            sh.paste(im, (pad + j * (w + pad), y + lab))
sh.save(out)
print(out)
