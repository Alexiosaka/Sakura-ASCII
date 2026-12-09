# Planches de la session 5 (Pillow requis), depuis la racine : python -I tools/session5-sheets.py
#  - shots/session5/comparaison/<nom>.png : avant (début de session 5) | après, image par image (noms de apres/) ;
#  - shots/session5/diff-comparaison.png : cartes de différence en rotation (0,1 s d'écart), une ligne par cas,
#    colonnes avant session 5 | après étape 2 | après étape 3 (dossiers diff-avant, diff-apres, diff-etape3).
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

D = Path('shots/session5')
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


out = D / 'comparaison'
out.mkdir(exist_ok=True)
n = 0
for f in sorted((D / 'apres').glob('*.png')):
    a = D / 'avant' / f.name
    if not a.exists():
        continue
    A, B = Image.open(a).convert('RGB'), Image.open(f).convert('RGB')
    w, h = B.size
    sheet = Image.new('RGB', (w * 2 + 8, h), BG)
    sheet.paste(label(A.resize((w, h)), 'avant (début de session 5)'), (0, 0))
    sheet.paste(label(B, 'après (session 5)'), (w + 8, 0))
    sheet.save(out / f.name)
    n += 1
print(f'{n} planches dans {out}')

cols = [('diff-avant', 'avant session 5'), ('diff-apres', 'après étape 2'), ('diff-etape3', 'après étape 3')]
names = sorted(p.name for p in (D / 'diff-etape3').glob('*-diff.png'))
W = 640
rows = []
for nm in names:
    ims = []
    for c, t in cols:
        p = D / c / nm
        if p.exists():
            im = Image.open(p).convert('RGB')
            im = im.resize((W, int(im.height * W / im.width)))
            ims.append(label(im, f'{nm[:-9]} : {t}'))
    if ims:
        rows.append(ims)
if rows:
    h = rows[0][0].height
    sheet = Image.new('RGB', (W * 3 + 16, (h + 8) * len(rows)), BG)
    for r, ims in enumerate(rows):
        for c, im in enumerate(ims):
            sheet.paste(im, (c * (W + 8), r * (h + 8)))
    sheet.save(D / 'diff-comparaison.png')
    print(f'{len(rows)} lignes dans {D / "diff-comparaison.png"}')
