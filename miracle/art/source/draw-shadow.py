#!/usr/bin/env python3
# SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
# SPDX-License-Identifier: Apache-2.0
# =============================================================================
# draw-shadow.py: the soft shadow under every panel (art/shadow.png)
# =============================================================================
# A picture instead of an effect, so it costs nothing to show. Sheet.qml
# stretches its middle and keeps its corners. The part under the panel itself is
# cut out, because panels are see-through. Needs Pillow.
# =============================================================================
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

PAD, CORNER, RADIUS = 110, 90, 22       # the same numbers as in Sheet.qml
DOWN, SOFT, DARK = 30, 40, 140
size = 2 * (PAD + CORNER) + 20
sheet = (PAD, PAD, size - PAD - 1, size - PAD - 1)

shadow = Image.new('L', (size, size), 0)
ImageDraw.Draw(shadow).rounded_rectangle((sheet[0], sheet[1] + DOWN, sheet[2], sheet[3] + DOWN), RADIUS, fill=DARK)
shadow = shadow.filter(ImageFilter.GaussianBlur(SOFT))
hole = Image.new('L', (size * 4, size * 4), 255)
ImageDraw.Draw(hole).rounded_rectangle([v * 4 for v in sheet[:2]] + [v * 4 + 3 for v in sheet[2:]], RADIUS * 4, fill=0)
alpha = ImageChops.multiply(shadow, hole.resize((size, size), Image.Resampling.LANCZOS))
Image.merge('LA', (Image.new('L', (size, size), 0), alpha)).save(Path(__file__).resolve().parents[1] / 'shadow.png')
