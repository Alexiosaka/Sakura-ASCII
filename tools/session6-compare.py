# Comparaison avant (début de session 6 = shots/session5/apres) | après, vue par vue (tests/compare.mjs),
# et une planche de vignettes de toutes les vues après.   python -I tools/session6-compare.py [dossier-apres]
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
ROOT = Path(__file__).resolve().parent.parent
A = ROOT / 'shots' / 'session5' / 'apres'
B = ROOT / 'shots' / 'session6' / (sys.argv[1] if len(sys.argv) > 1 else 'apres')
OUT = ROOT / 'shots' / 'session6' / 'comparaison'
OUT.mkdir(parents=True, exist_ok=True)
try:
    F = ImageFont.truetype('C:/Windows/Fonts/segoeui.ttf', 18)
except OSError:
    F = ImageFont.load_default()
thumbs = []
for f in sorted(B.glob('*.png')):
    b = Image.open(f).convert('RGB')
    a = Image.open(A / f.name).convert('RGB') if (A / f.name).exists() else Image.new('RGB', b.size, (30, 30, 30))
    w = 800
    a2 = a.resize((w, round(a.height * w / a.width)), Image.LANCZOS); b2 = b.resize((w, round(b.height * w / b.width)), Image.LANCZOS)
    sh = Image.new('RGB', (2 * w + 10, max(a2.height, b2.height) + 30), (24, 24, 28))
    d = ImageDraw.Draw(sh)
    d.text((6, 4), f'avant (session 5) — {f.stem}', fill=(220, 220, 220), font=F); d.text((w + 16, 4), 'après (session 6)', fill=(220, 220, 220), font=F)
    sh.paste(a2, (0, 30)); sh.paste(b2, (w + 10, 30))
    sh.save(OUT / f.name)
    thumbs.append((f.stem, b.resize((320, round(b.height * 320 / b.width)), Image.LANCZOS)))
cols = 6
th = thumbs[0][1].height + 20
sheet = Image.new('RGB', (cols * 330 + 10, ((len(thumbs) + cols - 1) // cols) * (th + 6) + 10), (24, 24, 28))
d = ImageDraw.Draw(sheet)
for i, (n, t) in enumerate(thumbs):
    x, y = 10 + (i % cols) * 330, 10 + (i // cols) * (th + 6)
    d.text((x, y), n, fill=(200, 200, 200), font=ImageFont.truetype('C:/Windows/Fonts/segoeui.ttf', 12) if F else None)
    sheet.paste(t, (x, y + 18))
sheet.save(OUT / '00-vignettes-apres.png')
print(len(thumbs), 'vues')
