#!/usr/bin/env python3
"""
Harmonize aquarium PNG sprites with the 3D underwater scene:
- Strips harsh black cartoon outlines (outer silhouette AND interior dark strokes)
- Lowers hyper-saturated cartoon colors (~26% desaturation) and blends subtle
  oceanic teal-blue ambient bounce so creatures feel submerged in water
- Adds soft 3D top-down spherical shading + gentle edge anti-aliasing
"""
import os
import colorsys
from PIL import Image, ImageFilter

SRC_DIR = os.path.join(os.path.dirname(__file__), '../docs/assets/sprites')
OUT_DIR = os.path.join(os.path.dirname(__file__), '../docs/assets/sprites-soft')
os.makedirs(OUT_DIR, exist_ok=True)

ACTIVE_SPRITES = [
    'orange_seahorse.png', 'pink_seahorse.png',
    'red_crab.png', 'blue_crab.png', 'shore_crab.png',
    'cleaner_shrimp.png', 'peppermint_shrimp.png',
    'blue_tang.png', 'yellow_tang_v2.png', 'clownfish_v2.png',
    'manta_ray.png', 'blue_shark.png', 'green_turtle_v2.png'
]


def process_sprite(src_path, out_path):
    im = Image.open(src_path).convert('RGBA')
    w, h = im.size
    px = im.load()

    alpha = [[px[x, y][3] for x in range(w)] for y in range(h)]
    near_edge = [[False] * w for _ in range(h)]
    rim_1px = [[False] * w for _ in range(h)]
    min_x, max_x, min_y, max_y = w, 0, h, 0

    for y in range(h):
        for x in range(w):
            if alpha[y][x] < 20:
                continue
            if x < min_x: min_x = x
            if x > max_x: max_x = x
            if y < min_y: min_y = y
            if y > max_y: max_y = y

            for dy in range(-3, 4):
                ny = y + dy
                for dx in range(-3, 4):
                    nx = x + dx
                    if nx < 0 or nx >= w or ny < 0 or ny >= h or alpha[ny][nx] < 40:
                        near_edge[y][x] = True
                        if abs(dx) <= 1 and abs(dy) <= 1:
                            rim_1px[y][x] = True
                        break
                if near_edge[y][x] and rim_1px[y][x]:
                    break

    span_x = max(1, max_x - min_x)
    span_y = max(1, max_y - min_y)

    out = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    opx = out.load()

    # Underwater ambient light color (deep ocean cyan-teal)
    water_r, water_g, water_b = 26.0, 96.0, 124.0

    for y in range(h):
        v = (y - min_y) / span_y  # 0 top -> 1 bottom
        for x in range(w):
            r, g, b, a = px[x, y]
            if a < 10:
                continue

            u = (x - min_x) / span_x  # 0 left -> 1 right
            luma = 0.299 * r + 0.587 * g + 0.114 * b

            # Soften both outer cartoon outlines AND harsh interior black strokes
            # (leave tiny bright-white-surrounded eye pupils gently softened, not harsh #000)
            if (near_edge[y][x] and luma < 86) or (luma < 42):
                sr = sg = sb = cnt = 0
                rad = 4 if near_edge[y][x] else 2
                for dy in range(-rad, rad + 1):
                    ny = y + dy
                    if ny < 0 or ny >= h:
                        continue
                    for dx in range(-rad, rad + 1):
                        nx = x + dx
                        if nx < 0 or nx >= w:
                            continue
                        nr, ng, nb, na = px[nx, ny]
                        if na > 150:
                            nl = 0.299 * nr + 0.587 * ng + 0.114 * nb
                            if nl >= 82:
                                sr += nr
                                sg += ng
                                sb += nb
                                cnt += 1
                if cnt > 0:
                    # Replace hard black stroke with soft, shaded body tone
                    k = 0.72 if near_edge[y][x] else 0.56
                    r = (sr / cnt) * k
                    g = (sg / cnt) * (k + 0.04)
                    b = (sb / cnt) * (k + 0.08)
                    if rim_1px[y][x]:
                        a = int(a * 0.42)
                elif near_edge[y][x]:
                    a = int(a * 0.15)
                else:
                    # Deep dark pupil -> lift pure black to soft deep navy so it isn't harsh
                    r, g, b = 18.0, 36.0, 50.0

            # 1. Lower cartoon saturation & contrast slightly so it matches soft 3D world
            hue, sat, val = colorsys.rgb_to_hsv(r / 255.0, g / 255.0, b / 255.0)
            sat = sat * 0.72  # -28% saturation
            val = 0.10 + val * 0.84  # compress extreme harsh contrast
            rr, gg, bb = colorsys.hsv_to_rgb(hue, sat, min(1.0, val))
            rr, gg, bb = rr * 255.0, gg * 255.0, bb * 255.0

            # 2. Soft 3D directional + spherical volume shading (overhead sunlit water)
            cx = (u - 0.45) * 2.0
            cy = (v - 0.35) * 2.0
            sphere = max(0.0, 1.0 - 0.28 * (cx * cx + cy * cy))
            top_light = 1.08 - 0.26 * v
            vol = top_light * (0.86 + 0.20 * sphere)
            rr *= vol
            gg *= vol
            bb *= vol

            # 3. Blend subtle underwater teal-cyan ambient scatter (stronger on lower/back edges)
            water_mix = 0.14 + 0.12 * v
            rr = rr * (1.0 - water_mix) + water_r * water_mix
            gg = gg * (1.0 - water_mix) + water_g * water_mix
            bb = bb * (1.0 - water_mix) + water_b * water_mix

            # Subtle sunlit cyan rim highlight along the top edge
            rim_glow = max(0.0, 1.0 - v * 2.6) * 16.0
            rr = min(255, max(0, int(rr + rim_glow * 0.45)))
            gg = min(255, max(0, int(gg + rim_glow * 0.90)))
            bb = min(255, max(0, int(bb + rim_glow * 1.0)))
            opx[x, y] = (rr, gg, bb, a)

    # Gentle alpha feathering (0.5px) so silhouettes melt softly into water
    r_ch, g_ch, b_ch, a_ch = out.split()
    a_soft = a_ch.filter(ImageFilter.GaussianBlur(radius=0.55))
    out = Image.merge('RGBA', (r_ch, g_ch, b_ch, a_soft))
    out.save(out_path, 'PNG', optimize=True)


def main():
    count = 0
    for name in ACTIVE_SPRITES:
        src = os.path.join(SRC_DIR, name)
        if os.path.exists(src):
            process_sprite(src, os.path.join(OUT_DIR, name))
            count += 1
    print(f'Harmonized {count} soft underwater sprites -> {OUT_DIR}')


if __name__ == '__main__':
    main()
