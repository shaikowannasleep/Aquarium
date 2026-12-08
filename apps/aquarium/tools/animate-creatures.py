#!/usr/bin/env python3
"""
Generate vibrant, 3D-shaded sprites & 6-frame articulated swim animations
using the exact lighting & caustics model from render-palace-4k.html:
  - sunDir  = normalize(0.16, 0.92, 0.36)
  - sunCol  = (0.56, 0.94, 1.0)
  - ambBot  = (0.03, 0.12, 0.20)
Outputs:
  - apps/aquarium/docs/assets/sprites-soft/*.png   (vibrant 3D-shaded static sprites)
  - apps/aquarium/docs/assets/sprites-anim/*_f{0..5}.webp (6-frame articulated strips)
"""
import math
import os
import numpy as np
from PIL import Image, ImageFilter

TOOLS_DIR = os.path.dirname(os.path.abspath(__file__))
SRC_DIR = os.path.join(TOOLS_DIR, '../docs/assets/sprites')
SOFT_DIR = os.path.join(TOOLS_DIR, '../docs/assets/sprites-soft')
ANIM_DIR = os.path.join(TOOLS_DIR, '../docs/assets/sprites-anim')
os.makedirs(SOFT_DIR, exist_ok=True)
os.makedirs(ANIM_DIR, exist_ok=True)

SUN = np.array([0.16, -0.92, 0.36], dtype=np.float32)
SUN /= np.linalg.norm(SUN)
SUN_COL = np.array([0.56, 0.94, 1.0], dtype=np.float32)
AMB_BOT = np.array([0.03, 0.12, 0.20], dtype=np.float32)

STATIC_SPRITES = [
    'orange_seahorse.png', 'pink_seahorse.png',
    'red_crab.png', 'blue_crab.png', 'shore_crab.png',
    'cleaner_shrimp.png', 'peppermint_shrimp.png',
    'blue_tang.png', 'yellow_tang_v2.png', 'clownfish_v2.png',
    'manta_ray.png', 'blue_shark.png', 'green_turtle_v2.png'
]


def shade_3d_palace(im, phase=0.0, caustic_amt=0.18, sat_boost=1.08):
    """Apply palace-shader 3D volume lighting, rim light, and underwater caustics."""
    im = im.convert('RGBA')
    a_img = im.split()[3]
    a = np.asarray(a_img, np.float32) / 255.0
    rgb = np.asarray(im.convert('RGB'), np.float32) / 255.0
    h, w = a.shape

    # Gentle saturation boost so creatures stay vivid underwater
    luma = (0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2])[..., None]
    rgb = np.clip(luma + (rgb - luma) * sat_boost, 0.0, 1.0)

    # Height map from blurred alpha -> surface normals
    hgt = np.asarray(
        a_img.filter(ImageFilter.GaussianBlur(max(2, int(0.08 * max(w, h))))),
        np.float32
    ) / 255.0
    gy, gx = np.gradient(hgt)
    n = np.dstack([-gx * 5.5, -gy * 5.5, np.ones_like(a)])
    n /= np.linalg.norm(n, axis=2, keepdims=True) + 1e-6

    lam = np.clip((n * SUN).sum(axis=2), 0.0, 1.0)
    ys = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    xs = np.linspace(0.0, 1.0, w, dtype=np.float32)[None, :]

    # Top-lit directional shading + subtle underside shadow (keeps midtones bright)
    shade = (0.76 + 0.36 * lam) * (1.07 - 0.24 * ys)
    out = rgb * shade[..., None]

    # Subtle deep-water bounce on underside only
    under = np.clip((ys - 0.55) / 0.45, 0.0, 1.0)[..., None] * 0.14
    out = out * (1.0 - under) + AMB_BOT * under

    # Crisp top rim highlight from sunCol
    rim = np.clip(a - np.roll(a, max(1, h // 36), axis=0), 0.0, 1.0)
    out += SUN_COL * rim[..., None] * 0.24

    # Animated underwater caustics projected onto top-facing surfaces
    if caustic_amt > 0:
        c1 = np.sin(xs * 14.0 + ys * 6.0 + phase) * np.sin(xs * 9.0 - ys * 11.0 + phase * 0.7)
        caust = np.clip(c1, 0.0, 1.0) ** 2
        top_mask = np.clip(-n[..., 1], 0.0, 1.0) * (1.0 - ys * 0.6)
        out += SUN_COL * (caust * top_mask * caustic_amt)[..., None]

    out = np.clip(out, 0.0, 1.0)
    return Image.fromarray((np.dstack([out, a]) * 255).astype(np.uint8), 'RGBA')


def warp_grid(im, map_x, map_y):
    """Bilinear sample RGBA image at floating-point coordinates (map_x, map_y)."""
    arr = np.asarray(im.convert('RGBA'), np.float32)
    h, w, _ = arr.shape
    x0 = np.floor(map_x).astype(np.int32)
    y0 = np.floor(map_y).astype(np.int32)
    x1 = x0 + 1
    y1 = y0 + 1
    fx = (map_x - x0)[..., None]
    fy = (map_y - y0)[..., None]

    def sample(xi, yi):
        valid = (xi >= 0) & (xi < w) & (yi >= 0) & (yi < h)
        xc = np.clip(xi, 0, w - 1)
        yc = np.clip(yi, 0, h - 1)
        val = arr[yc, xc]
        return val * valid[..., None]

    c00 = sample(x0, y0)
    c10 = sample(x1, y0)
    c01 = sample(x0, y1)
    c11 = sample(x1, y1)
    top = c00 * (1.0 - fx) + c10 * fx
    bot = c01 * (1.0 - fx) + c11 * fx
    out = top * (1.0 - fy) + bot * fy
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), 'RGBA')


def make_turtle_frames(im, n_frames=6):
    """Articulate turtle: front flippers flap, rear flipper paddles, head bobs, shell steady."""
    w, h = im.size
    # Pad canvas slightly so flapping flippers never clip
    pad = 10
    base = Image.new('RGBA', (w + pad * 2, h + pad * 2), (0, 0, 0, 0))
    base.paste(im, (pad, pad))
    W, H = base.size
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    u = (xx - pad) / max(1, w)
    v = (yy - pad) / max(1, h)

    # Smooth spatial weights for separated body parts
    def smoothstep(edge0, edge1, x):
        t = np.clip((x - edge0) / (edge1 - edge0), 0.0, 1.0)
        return t * t * (3.0 - 2.0 * t)

    front_flipper = smoothstep(0.42, 0.58, v) * smoothstep(0.32, 0.46, u) * (1.0 - smoothstep(0.84, 0.96, u))
    rear_flipper = smoothstep(0.46, 0.62, v) * (1.0 - smoothstep(0.28, 0.42, u))
    head = smoothstep(0.64, 0.76, u) * (1.0 - smoothstep(0.48, 0.62, v))

    # Shoulder pivot for front flippers, hip pivot for rear flipper
    sh_x, sh_y = pad + w * 0.56, pad + h * 0.48
    hp_x, hp_y = pad + w * 0.28, pad + h * 0.54

    frames = []
    for i in range(n_frames):
        phase = 2.0 * math.pi * i / n_frames
        ang_f = math.radians(17.0 * math.sin(phase))
        ang_r = math.radians(-11.0 * math.sin(phase + 0.9))
        head_dy = 1.8 * math.sin(phase - 0.5)

        # Inverse-rotate coordinates around pivots weighted by part masks
        dx_f, dy_f = xx - sh_x, yy - sh_y
        cf, sf = math.cos(-ang_f), math.sin(-ang_f)
        rx_f = sh_x + dx_f * cf - dy_f * sf
        ry_f = sh_y + dx_f * sf + dy_f * cf

        dx_r, dy_r = xx - hp_x, yy - hp_y
        cr, sr = math.cos(-ang_r), math.sin(-ang_r)
        rx_r = hp_x + dx_r * cr - dy_r * sr
        ry_r = hp_y + dx_r * sr + dy_r * cr

        mx = xx + front_flipper * (rx_f - xx) + rear_flipper * (rx_r - xx)
        my = yy + front_flipper * (ry_f - yy) + rear_flipper * (ry_r - yy) - head * head_dy

        warped = warp_grid(base, mx, my)
        frames.append(shade_3d_palace(warped, phase=phase, caustic_amt=0.22, sat_boost=1.10))
    return frames


def make_manta_frames(im, n_frames=6):
    """Articulate manta ray: traveling sine wave across wingtips + trailing tail."""
    w, h = im.size
    pad = 10
    base = Image.new('RGBA', (w + pad * 2, h + pad * 2), (0, 0, 0, 0))
    base.paste(im, (pad, pad))
    W, H = base.size
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    u = (xx - pad) / max(1, w)
    v = (yy - pad) / max(1, h)

    frames = []
    for i in range(n_frames):
        phase = 2.0 * math.pi * i / n_frames
        # Wingtips (top/bottom edges and rear) undulate in a traveling wave
        wing_amp = np.clip(np.abs(v - 0.55) * 1.9, 0.0, 1.0) * (1.0 - np.clip((u - 0.75) * 3.0, 0.0, 0.7))
        wave_y = np.sin(phase - u * 3.6) * 5.2 * wing_amp
        wave_x = np.cos(phase - u * 3.6) * 1.4 * wing_amp
        warped = warp_grid(base, xx - wave_x, yy - wave_y)
        frames.append(shade_3d_palace(warped, phase=phase, caustic_amt=0.20, sat_boost=1.10))
    return frames


def make_shark_frames(im, n_frames=6):
    """Articulate shark: S-curve swimming wave down the body, head steady, tail sweeps."""
    w, h = im.size
    pad = 8
    base = Image.new('RGBA', (w + pad * 2, h + pad * 2), (0, 0, 0, 0))
    base.paste(im, (pad, pad))
    W, H = base.size
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    u = (xx - pad) / max(1, w)  # 0 = tail, 1 = nose

    # Flexibility increases from nose (u=1) to tail (u=0)
    flex = np.clip((0.72 - u) / 0.72, 0.0, 1.0) ** 1.6

    frames = []
    for i in range(n_frames):
        phase = 2.0 * math.pi * i / n_frames
        # Tail sweeps vertically + slight horizontal foreshortening
        dy = np.sin(phase + (1.0 - u) * 3.8) * 4.8 * flex
        dx = (1.0 - np.cos(phase + (1.0 - u) * 2.0)) * 2.2 * flex
        warped = warp_grid(base, xx + dx, yy - dy)
        frames.append(shade_3d_palace(warped, phase=phase, caustic_amt=0.18, sat_boost=1.08))
    return frames


def main():
    # 1. Refresh all static sprites with vibrant 3D palace shading (no pale washout)
    for fname in STATIC_SPRITES:
        src = os.path.join(SRC_DIR, fname)
        if not os.path.exists(src):
            continue
        im = Image.open(src).convert('RGBA')
        out = shade_3d_palace(im, phase=0.0, caustic_amt=0.12, sat_boost=1.08)
        out.save(os.path.join(SOFT_DIR, fname), optimize=True)
    print(f'Refreshed {len(STATIC_SPRITES)} vibrant 3D-shaded sprites in {SOFT_DIR}')

    # 2. Generate 6-frame articulated WebP strips for large creatures
    generators = [
        ('green_turtle_v2', make_turtle_frames),
        ('manta_ray', make_manta_frames),
        ('blue_shark', make_shark_frames),
    ]
    for key, fn in generators:
        src = os.path.join(SRC_DIR, key + '.png')
        im = Image.open(src).convert('RGBA')
        frames = fn(im, n_frames=6)
        total_bytes = 0
        for idx, frame in enumerate(frames):
            out_path = os.path.join(ANIM_DIR, f'{key}_f{idx}.webp')
            frame.save(out_path, 'WEBP', quality=88, method=6)
            total_bytes += os.path.getsize(out_path)
        print(f'Generated 6 articulated frames for {key}: {total_bytes / 1024:.1f} KB total')


if __name__ == '__main__':
    main()
