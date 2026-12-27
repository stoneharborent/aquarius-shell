#!/usr/bin/env python3
# SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
# SPDX-License-Identifier: Apache-2.0
# =============================================================================
# draw-star.py: one star of the first start (art/star.png), needs Pillow
# =============================================================================
# A bright point with a soft light round it. Stars.qml shows it in every size.
# =============================================================================
import math
from pathlib import Path

from PIL import Image

SIZE = 32
star = Image.new('RGBA', (SIZE, SIZE), (234, 241, 244, 0))
for y in range(SIZE):
    for x in range(SIZE):
        d = math.hypot(x + .5 - SIZE / 2, y + .5 - SIZE / 2) / (SIZE / 2)
        light = math.exp(-(d / .2) ** 2) + .28 * max(0, 1 - d) ** 2
        star.putpixel((x, y), (234, 241, 244, round(255 * min(1, light))))
star.save(Path(__file__).resolve().parents[1] / 'star.png')
