"""Draws the feather skirt along the top of the menu pages: the 3D shuttle's own feather, dyed and hung in an overlapping row.
Usage: pip install pillow numpy; python scripts/feather-skirt.py   (writes public/img/skirt-*.webp)
Each picture is four feathers that repeat sideways without a seam, tips along the bottom edge.
"""
import io, json, struct
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

S, PITCH, HIGH, DROP = 2.5, 61.5, 210, 8     # pixels per css px; css px between feathers, tall, and left under the tips for shadow
WIDE, LONG, STEM = 96, 268, 20               # one feather, css px (its narrow foot is off the top)
DYES = {'mint': '#a5dcc4', 'lavender': '#cbbcf5', 'cream': '#fff6ea', 'peach': '#ffb9ae'}
HANG = [(-1.6, 0), (1.1, 2), (-.6, .5), (1.9, 1.5)]   # each feather's tilt in degrees and lift in css px

def feather_map():
    b = open('src/render/shuttle.glb', 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n])
    v = j['bufferViews'][next(i['bufferView'] for i in j['images'] if i['name'] == 'feather')]; at = 28 + n + v.get('byteOffset', 0)
    return Image.open(io.BytesIO(b[at:at + v['byteLength']])).convert('RGBA')

def hung(m, dye):
    """One feather, tip down, dyed, with its shaft."""
    w, h = round(WIDE * S), round(LONG * S)
    a = np.asarray(m.resize((w, h), Image.LANCZOS)).astype(np.float32) / 255
    light = a[..., :3].mean(2); light = np.clip(1 + (light / np.median(light[a[..., 3] > .9]) - 1) * 1.7, .55, 1.14)
    c = np.array([int(dye[i:i + 2], 16) for i in (1, 3, 5)]) / 255
    f = Image.fromarray((np.dstack([np.clip(light[..., None] * c, 0, 1), a[..., 3]]) * 255).astype(np.uint8), 'RGBA')
    q = Image.new('RGBA', (w, h * 2)); x = w / 2
    ImageDraw.Draw(q).polygon([(x - .5, STEM * S * 2), (x + .5, STEM * S * 2), (x + 2.6, h * 2), (x - 2.6, h * 2)], fill=(230, 201, 176, 255))
    f.alpha_composite(q.resize((w, h), Image.LANCZOS)); return f.transpose(Image.ROTATE_180)

m = feather_map(); half = m.width // 2
kinds = [m.crop((0, 0, half, m.height)), m.crop((half, 0, m.width, m.height))]
for name, dye in DYES.items():
    W, H, pad = round(PITCH * 4 * S), round(HIGH * S), 200
    out = Image.new('RGBA', (W + pad * 2, H + pad * 2))
    pair = [hung(k, dye) for k in kinds]
    for i in range(-2, 7):
        tilt, lift = HANG[i % 4]; f = pair[i % 2]
        layer = Image.new('RGBA', out.size)
        layer.paste(f, (round(pad + (i + .5) * PITCH * S - f.width / 2), round(pad + H - (DROP + lift) * S - f.height)))
        layer = layer.rotate(tilt, Image.BICUBIC, center=(pad + (i + .5) * PITCH * S, pad + H - DROP * S - f.width / 2))
        shade = Image.new('RGBA', out.size, (59, 47, 74, 0)); shade.putalpha(layer.getchannel('A').filter(ImageFilter.GaussianBlur(3.2 * S)).point(lambda v: v * .2))
        out.alpha_composite(shade, (0, 0)) if i == -2 else out.alpha_composite(Image.fromarray(np.roll(np.asarray(shade), round(2 * S), 0)))
        out.alpha_composite(layer)
    out.crop((pad, pad, pad + W, pad + H)).save(f'public/img/skirt-{name}.webp', quality=72, method=6)
