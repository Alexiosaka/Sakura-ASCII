# Planches de la session 7 : zooms ×2 au plus proche voisin de la couronne (devant les montagnes, devant le ciel, en
# contre-jour), avant / après côte à côte. Captures de tools/occlusion-zoom.mjs (1600 × 900).
#   python -I tools/session7-sheets.py <dossier> <nom-avant> <nom-après> [sortie.png]
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

# régions (x, y, largeur, hauteur) de 1600 × 900, choisies sur la couronne de la graine « sakura »
REGIONS = {
    'depart-jour': [('couronne devant les montagnes, de jour', (640, 170, 360, 200))],
    'depart-couchant': [('couronne devant les montagnes, au couchant', (640, 170, 360, 200))],
    'ciel-jour': [('couronne devant le ciel, de jour', (600, 160, 360, 200))],
    'ciel-couchant': [('couronne devant le ciel, au couchant', (600, 160, 360, 200))],
    'contrejour': [('contre-jour (devant le ciel et les montagnes)', (500, 170, 360, 200))],
}


def font(size=16):
    for f in ('C:/Windows/Fonts/segoeui.ttf', 'C:/Windows/Fonts/arial.ttf'):
        try:
            return ImageFont.truetype(f, size)
        except OSError:
            pass
    return ImageFont.load_default()


def main():
    folder, a, b = Path(sys.argv[1]), sys.argv[2], sys.argv[3]
    out = Path(sys.argv[4]) if len(sys.argv) > 4 else folder / 'planche-occlusion.png'
    rows = []
    for view, regs in REGIONS.items():
        for label, (x, y, w, h) in regs:
            pa, pb = folder / f'{a}-{view}.png', folder / f'{b}-{view}.png'
            if not (pa.exists() and pb.exists()):
                continue
            za = Image.open(pa).convert('RGB').crop((x, y, x + w, y + h)).resize((w * 2, h * 2), Image.NEAREST)
            zb = Image.open(pb).convert('RGB').crop((x, y, x + w, y + h)).resize((w * 2, h * 2), Image.NEAREST)
            za.save(folder / f'zoom-{a}-{view}.png')
            zb.save(folder / f'zoom-{b}-{view}.png')
            rows.append((label, za, zb))
    pad, lab = 10, 26
    W = 2 * (rows[0][1].width + pad) + pad
    H = sum(r[1].height + lab + pad for r in rows) + pad + lab
    sh = Image.new('RGB', (W, H), (24, 24, 28))
    d = ImageDraw.Draw(sh)
    f = font(16)
    d.text((pad, 4), f'avant (début de session 7)', fill=(230, 230, 230), font=f)
    d.text((rows[0][1].width + 2 * pad, 4), 'après (z-buffer de la couronne)', fill=(230, 230, 230), font=f)
    y = lab
    for label, za, zb in rows:
        d.text((pad, y + 3), label, fill=(200, 200, 200), font=f)
        sh.paste(za, (pad, y + lab))
        sh.paste(zb, (za.width + 2 * pad, y + lab))
        y += za.height + lab + pad
    sh.save(out)
    print(out)


main()
