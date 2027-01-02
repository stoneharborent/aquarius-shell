#!/usr/bin/env python3
# SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
# SPDX-License-Identifier: Apache-2.0
# =============================================================================
# draw-wallpaper.py: the wallpaper "Edge of the world", drawn from nothing
# =============================================================================
# A dark world seen from above, with the sun moving along its edge through the
# day. Every pixel is worked out here. There is no photograph in it.
#
#   python3 miracle/art/source/draw-wallpaper.py        (needs numpy and Pillow)
#
# It makes:
#   wallpaper/night-00.jpg ... night-23.jpg   the world after sunset, one an hour
#   wallpaper/day-00.jpg   ... day-23.jpg     the same world by day
#   wallpaper/sun.png                         the sun itself, on its own
#
# WHY THE SUN IS A SEPARATE PICTURE
#   Backdrop.qml fades slowly from one hour to the next. The wide glow can do
#   that, because it hardly changes in an hour. The sun can't: halfway between
#   two pictures there would be two suns. So it is laid on top and moved a tiny
#   step every minute.
#
# The numbers here are repeated in Backdrop.qml. Change both.
# =============================================================================
import os
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parent.parent / 'wallpaper'
W, H = 2400, 1500
CX, CY, R = .80, 2.62, 2.0      # the world's centre and size; 1 = the height
DEGREES_PER_HOUR = 1.95         # how far along the edge the sun moves
BRIGHTNESS = 1.35
SUN_BOX = 1400                  # the size of sun.png, in pixels

y, x = np.mgrid[0:H, 0:W].astype(np.float32)
u, v = x / H, y / H
d = np.hypot(u - CX, v - CY) - R                    # how far above the edge
angle = np.degrees(np.arctan2(u - CX, CY - v))      # how far along it
above, below = np.clip(d, 0, None), np.clip(-d, 0, None)
edge = np.clip(d * H / 1.5 + .5, 0, 1)[..., None]


def rgb(*c):
    return np.array(c, np.float32)


def noise(across, down, seed):
    """Smooth, seamless randomness between -1 and 1 (Perlin's gradient noise)."""
    turn = np.random.default_rng(seed).random((256, 256)).astype(np.float32) * 2 * np.pi
    i, j = np.floor(across).astype(np.int32), np.floor(down).astype(np.int32)
    fx, fy = across - i, down - j

    def corner(di, dj):
        t = turn[(j + dj) & 255, (i + di) & 255]
        return np.cos(t) * (fx - di) + np.sin(t) * (fy - dj)

    sx, sy = (f * f * f * (f * (f * 6 - 15) + 10) for f in (fx, fy))
    top = corner(0, 0) * (1 - sx) + corner(1, 0) * sx
    low = corner(0, 1) * (1 - sx) + corner(1, 1) * sx
    return (top * (1 - sy) + low * sy) * 1.5


def layers(across, down, seed, count):
    return sum(noise(across * 2 ** n, down * 2 ** n, seed + n) * .53 ** n for n in range(count))


def draw_clouds():
    """Clouds lie on a ball: towards the edge they are seen from the side."""
    across = angle / 7.5 + 40
    down = np.sqrt(below) * 7.0
    # Pushing the pattern around with itself turns blobs into weather.
    push = layers(across * .8, down * .8, 20, 3)
    pull = layers(across * .8 + 9, down * .8 + 5, 30, 3)
    shape = layers(across + push * .9, down + pull * .7, 40, 8)
    thick = np.clip((shape + .02) / .62, 0, 1)
    wisps = np.clip(.62 + .75 * layers(across * 3 + pull * 2, down * 3 + push, 60, 6), 0, 1)
    return (thick * thick * (3 - 2 * thick) * wisps)[..., None]


clouds = draw_clouds()


def stars(light):
    rng = np.random.default_rng(4)
    out = np.zeros((H, W, 1), np.float32)
    for _ in range(420):
        i, j = rng.integers(0, W - 1), rng.integers(0, H - 1)
        if d[j, i] > .10:
            hidden = min(1, light[j, i] * np.exp(-d[j, i] / .2) * 2)
            out[j:j + 2, i:i + 2] += rng.random() ** 3 * .8 * (1 - hidden)
    return out


def glow(hour, width):
    """How much of the sun's light reaches each point along the edge."""
    at = (hour - 12) * DEGREES_PER_HOUR
    light = np.exp(-((angle - at) / width) ** 2)
    if hour == 0:       # midnight is both ends of the scale at once
        light = (light + np.exp(-((angle + at) / width) ** 2)) / 2
    return light


def picture(job):
    day, hour = job
    if day:
        light = .55 + .45 * glow(hour, 20)
        sky = rgb(.045, .115, .185) + rgb(.13, .22, .27) * (np.clip(v / .62, 0, 1) ** 1.6)[..., None]
        band = (np.exp(-below / .16) * .5 + .35)[..., None]
        ground = rgb(.05, .13, .20) + band * (rgb(.06, .20, .30) + clouds * rgb(.85, .92, .95))
    else:
        light = glow(hour, 15)
        sky = rgb(.020, .032, .046) + rgb(.030, .050, .066) * (np.clip(v / .62, 0, 1) ** 2)[..., None]
        band = (np.exp(-below / .16) * (.05 + .55 * light))[..., None]
        ground = rgb(.014, .024, .034) + band * (rgb(.05, .13, .18) + clouds * rgb(.24, .34, .38))
    # The air, thin and bright at the edge and fading upwards.
    sky = sky + (np.exp(-above / .014) * (.10 + light))[..., None] * rgb(.42, .66, .78)
    sky += (np.exp(-above / .060) * (.05 + .42 * light))[..., None] * rgb(.20, .42, .56)
    sky += (np.exp(-above / .20) * (.02 + .15 * light))[..., None] * rgb(.16, .32, .44)
    ground = ground + (np.exp(-below / .0065) * (.10 + 1.15 * light))[..., None] * rgb(.62, .84, .92)
    image = ground * (1 - edge) + sky * edge
    if not day:
        image += stars(light)
    image = 1 - np.exp(-image * BRIGHTNESS)
    # A trace of grain, or smooth dark skies show stripes.
    image += np.random.default_rng(hour).normal(0, .0045, (H, W, 1))
    name = f'{"day" if day else "night"}-{hour:02d}.jpg'
    Image.fromarray((np.clip(image, 0, 1) * 255 + .5).astype(np.uint8)).save(OUT / name, quality=88)
    return name


def sun():
    """The sun at noon, straight up. Backdrop.qml turns it around the world."""
    n = SUN_BOX
    j, i = np.mgrid[0:n, 0:n].astype(np.float32)
    dx, dy = (i + .5 - n / 2) / H, (j + .5 - n / 2) / H
    q = np.hypot(dx, dy)
    height = np.hypot(dx, dy - R) - R
    along = np.degrees(np.arctan2(dx, R - dy))
    light = (np.exp(-q / .020) * 1.5 + np.exp(-q / .10) * .30)[..., None] * rgb(1, .80, .62)
    light += (np.exp(-np.abs(height) / .005) * np.exp(-(along / 4.5) ** 2) * .9)[..., None] * rgb(1, .86, .72)
    light *= np.clip((n / 2 / H - q) / .12, 0, 1)[..., None]    # nothing left at the rim
    # Laying light over a picture that is already finished is the same as
    # covering it with this much white, colour by colour. A picture has only one
    # amount of cover, so take red's, the largest, and tint the rest to match.
    cover = 1 - np.exp(-light * BRIGHTNESS)
    alpha = cover[..., :1]
    # Close to the edge there already is light underneath. Without this the sun
    # would take some of its blue away and look yellow.
    under = (.62 * np.exp(-np.abs(height) / .02))[..., None]
    cover = cover + under * (alpha - cover)
    colour = np.where(alpha > 1e-4, cover / np.maximum(alpha, 1e-4), rgb(1, .8, .62))
    grain = np.random.default_rng(1).random((n, n, 1)) - .5
    out = np.concatenate([colour * 255, np.where(alpha > 0, alpha * 255 + grain, 0)], axis=2)
    Image.fromarray(np.clip(out + .5, 0, 255).astype(np.uint8), 'RGBA').save(OUT / 'sun.png', optimize=True)


if __name__ == '__main__':
    OUT.mkdir(exist_ok=True)
    sun()
    jobs = [(day, hour) for day in (False, True) for hour in range(24)]
    with ProcessPoolExecutor(max_workers=min(4, os.cpu_count() or 1)) as pool:
        for name in pool.map(picture, jobs):
            print(name)
