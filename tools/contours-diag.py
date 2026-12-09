# Diagnostic des contours sombres : entoure les cases plus sombres que le fond (verify.mjs contours --dump) et
# montre F (avec l'arbre) au-dessus de B (sans), agrandis ×3.   python -I tools/contours-diag.py <moment> <sortie.png>
import json, sys
from PIL import Image, ImageDraw
m, outp = sys.argv[1], sys.argv[2]
j = json.load(open(f'shots/verify/contours-{m}.json')); G = j['G']; bad = j['bad']
F = Image.open(f'shots/verify/contours-{m}-F.png').convert('RGB'); B = Image.open(f'shots/verify/contours-{m}-B.png').convert('RGB')
H = F.height
print(len(bad), sorted(bad, key=lambda b: -b[2])[:8])
xs = [G['ox'] + c * G['cw'] for c, r, d, t in bad] or [700]; ys = [H - 1 - (G['oy'] + r * G['ch']) for c, r, d, t in bad] or [300]
x0 = max(0, min(xs) - 40); x1 = min(F.width, max(xs) + 40); y0 = max(0, min(ys) - 50); y1 = min(H, max(ys) + 40)
dr = ImageDraw.Draw(F)
for c, r, d, t in bad:
    x = G['ox'] + c * G['cw']; y = H - (G['oy'] + (r + 1) * G['ch'])
    dr.rectangle([x, y, x + G['cw'] - 1, y + G['ch'] - 1], outline=(0, 255, 255))
w, h = x1 - x0, y1 - y0; k = max(1, min(3, 1200 // max(w, 1)))
out = Image.new('RGB', (w * k, h * k * 2 + 10))
out.paste(F.crop((x0, y0, x1, y1)).resize((w * k, h * k), Image.NEAREST), (0, 0))
out.paste(B.crop((x0, y0, x1, y1)).resize((w * k, h * k), Image.NEAREST), (0, h * k + 10))
out.save(outp)
