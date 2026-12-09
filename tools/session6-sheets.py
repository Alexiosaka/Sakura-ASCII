# Planches du prototype de la session 6 : zooms ×2 au plus proche voisin (pas de case 5 px → 10 px, celui de
# koi-zoom-points.png), côte à côte avec la référence, et planches de variantes.
#   python -I tools/session6-sheets.py zoom <dossier> <nom-variante> [moments]   → <nom>-<moment>-zoom-<k>.png
#   python -I tools/session6-sheets.py sheet <dossier> <sortie.png> <img1> <img2> … [--labels a,b,…] [--cols n] [--width w]
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
KOI = ROOT / 'Référence' / 'images-videos-2' / 'koi-zoom-points.png'
# régions de la vue de départ (1600 × 900), 210 × 150 px → 420 × 300 après ×2
REGIONS = {
    '1-bord-couronne': (960, 330),
    '2-haut-couronne': (700, 160),
    '3-herbe-proche': (1100, 740),
    '4-tronc': (660, 470),
    '5-crete': (1060, 120),
}
W, H = 210, 150


def font(size=16):
    for f in ('C:/Windows/Fonts/segoeui.ttf', 'C:/Windows/Fonts/arial.ttf'):
        try:
            return ImageFont.truetype(f, size)
        except OSError:
            pass
    return ImageFont.load_default()


def zoom(folder, name, moments):
    folder = Path(folder)
    out = []
    for m in moments:
        src = folder / f'{name}-{m}.png'
        if not src.exists():
            continue
        im = Image.open(src).convert('RGB')
        for key, (x, y) in REGIONS.items():
            z = im.crop((x, y, x + W, y + H)).resize((W * 2, H * 2), Image.NEAREST)
            f = folder / f'{name}-{m}-zoom-{key}.png'
            z.save(f)
            out.append(f)
    return out


def sheet(folder, outname, imgs, labels=None, cols=None, width=None):
    folder = Path(folder)
    ims = [Image.open(p if Path(p).is_absolute() else folder / p).convert('RGB') for p in imgs]
    if width:
        ims = [im.resize((width, round(im.height * width / im.width)), Image.LANCZOS) if im.width != width else im for im in ims]
    cols = cols or len(ims)
    rows = (len(ims) + cols - 1) // cols
    cw = max(im.width for im in ims)
    ch = max(im.height for im in ims)
    pad, lab = 10, 26
    sh = Image.new('RGB', (cols * (cw + pad) + pad, rows * (ch + lab + pad) + pad), (24, 24, 28))
    d = ImageDraw.Draw(sh)
    f = font(16)
    for i, im in enumerate(ims):
        c, r = i % cols, i // cols
        x, y = pad + c * (cw + pad), pad + r * (ch + lab + pad)
        if labels and i < len(labels):
            d.text((x, y + 2), labels[i], fill=(220, 220, 225), font=f)
        sh.paste(im, (x, y + lab))
    sh.save(folder / outname)
    return folder / outname


if __name__ == '__main__':
    cmd = sys.argv[1]
    if cmd == 'zoom':
        moments = sys.argv[4].split(',') if len(sys.argv) > 4 else ['jour', 'couchant', 'nuit']
        for p in zoom(sys.argv[2], sys.argv[3], moments):
            print(p)
    elif cmd == 'sheet':
        a = sys.argv[2:]
        opts = {}
        for k in ('--labels', '--cols', '--width'):
            if k in a:
                i = a.index(k)
                opts[k] = a[i + 1]
                del a[i:i + 2]
        folder, outname, imgs = a[0], a[1], a[2:]
        imgs = [str(KOI) if p == 'KOI' else p for p in imgs]
        print(sheet(folder, outname, imgs, opts.get('--labels', '').split(',') if '--labels' in opts else None,
                    int(opts['--cols']) if '--cols' in opts else None, int(opts['--width']) if '--width' in opts else None))
