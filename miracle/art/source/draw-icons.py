#!/usr/bin/env python3
# SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
# SPDX-License-Identifier: Apache-2.0
# =============================================================================
# draw-icons.py: the app icons, "Layered glass"
# =============================================================================
# Each icon is a coloured sheet with one or two sheets of glass on it and a
# single orange part. This writes them as .svg, which is the drawing to edit.
# draw-icons.js turns those into the .png files the desktop shows.
#
#   python3 miracle/art/source/draw-icons.py && node miracle/art/source/draw-icons.js
# =============================================================================
import math
from pathlib import Path

OUT = Path(__file__).resolve().parent / 'icons'
ORANGE = '#FF8650'
SHEETS = {      # the colour of the sheet at the back, top and bottom
    'editor': ('#F28A55', '#A8421C'), 'writer': ('#F3F6F6', '#B9C8CF'),
    'files': ('#8FC3DA', '#2E6783'), 'web': ('#4F9CBF', '#173F58'),
    'preview': ('#F3D3AE', '#D07B47'), 'drive': ('#5D727F', '#22303A'),
    'music': ('#2F6E89', '#0F2A3A'), 'settings': ('#C3CFD5', '#6B7F8B'),
    'calendar': ('#F4F7F7', '#B7C7CF'), 'photos': ('#7FA9BC', '#1D3D50'),
    'calculator': ('#8A9CA6', '#3F515C'), 'terminal': ('#2C3E4A', '#0E181F'),
    'clock': ('#E9F0F3', '#9DB3BE'),
}


def fade(name, *stops):
    return (f'<linearGradient id="{name}" x1="0" y1="0" x2="0" y2="1">'
            + ''.join(f'<stop offset="{at}" stop-color="{colour}" stop-opacity="{seen}"/>'
                      for at, colour, seen in stops)
            + '</linearGradient>')


def marks(cx, cy, inner, outer, start, end, count):
    out = ''
    for i in range(count + 1):
        a = math.radians(start + (end - start) * i / count - 90)
        out += (f'M{cx + inner * math.cos(a):.2f} {cy + inner * math.sin(a):.2f}'
                f'L{cx + outer * math.cos(a):.2f} {cy + outer * math.sin(a):.2f}')
    return out


WHITE, CLEAR, DARK, ORANGE_GLASS = 'url(#white)', 'url(#clear)', 'url(#dark)', 'url(#orange)'
DRAWINGS = {
    'editor': f'<rect x="16" y="26" width="64" height="20" rx="6" fill="{CLEAR}"/><rect x="16" y="50" width="40" height="20" rx="6" fill="{WHITE}"/><rect x="60" y="50" width="20" height="20" rx="6" fill="{CLEAR}"/><path d="M50 18v60" stroke="#1C2A33" stroke-width="4.4"/><path d="M43 15h14v6l-7 7-7-7z" fill="#1C2A33"/>',
    'writer': f'<path d="M20 74L62 24c5-6 15-7 17-5s1 12-5 17L26 79c-3 2-8-2-6-5z" fill="{DARK}"/><path d="M20 74l9-11 9 8-12 8c-3 2-8-2-6-5z" fill="{ORANGE_GLASS}"/><path d="M46 78h30" stroke="#5E7684" stroke-width="5"/>',
    'files': f'<path d="M17 32a7 7 0 0 1 7-7h14l8 8h26a7 7 0 0 1 7 7v26H17z" fill="{CLEAR}"/><rect x="25" y="34" width="46" height="26" rx="4" fill="#FFFFFF" fill-opacity=".72"/><path d="M15 46a6 6 0 0 1 6-6h54a6 6 0 0 1 6 6l-3 22a7 7 0 0 1-7 6H25a7 7 0 0 1-7-6z" fill="{WHITE}"/>',
    'web': f'<circle cx="48" cy="48" r="26" fill="{WHITE}"/><path d="M25 60c-9 8-13 14-11 17 4 5 25-6 43-24s29-34 25-39c-3-3-9-1-17 4 5 1 3 8-6 19-5 6-10 11-16 16-8 6-14 9-18 7z" fill="{ORANGE_GLASS}"/>',
    'preview': f'<rect x="16" y="22" width="64" height="52" rx="9" fill="{CLEAR}"/><circle cx="63" cy="37" r="7" fill="#FFFFFF"/><path d="M16 65l19-22c3-3 6-3 9 0l31 31H25a9 9 0 0 1-9-9z" fill="{DARK}"/><path d="M46 74l13-15c3-3 6-3 8 0l12 11c-2 3-5 4-8 4z" fill="#5E93AB"/>',
    'drive': f'<rect x="20" y="20" width="56" height="17" rx="7" fill="{CLEAR}"/><rect x="20" y="40" width="56" height="17" rx="7" fill="{CLEAR}"/><rect x="20" y="60" width="56" height="17" rx="7" fill="{WHITE}"/><circle cx="66" cy="68.5" r="3.6" fill="{ORANGE}"/><path d="M28 68.5h16" stroke="#5D727F" stroke-width="3.4"/>',
    'music': ''.join(f'<rect x="{15 + i * 14}" y="{48 - h / 2}" width="10" height="{h}" rx="5" fill="{ORANGE_GLASS if i == 2 else WHITE if i % 2 else CLEAR}"/>' for i, h in enumerate((22, 40, 60, 46, 18))),
    'settings': f'<path d="{marks(48, 48, 27, 32, -140, 140, 12)}" stroke="#22313B" stroke-width="3.2"/><circle cx="48" cy="48" r="20" fill="{WHITE}"/><path d="M48 48l9-11" stroke="{ORANGE}" stroke-width="5"/>',
    'calendar': f'<rect x="18" y="20" width="60" height="58" rx="10" fill="{DARK}"/><rect x="18" y="20" width="60" height="17" rx="8" fill="{ORANGE_GLASS}"/>' + ''.join(f'<rect x="{27 + i % 3 * 15}" y="{45 + i // 3 * 14}" width="11" height="9" rx="3" fill="{ORANGE_GLASS if i == 4 else "#FFFFFF"}"/>' for i in range(6)),
    'photos': f'<rect x="26" y="18" width="54" height="42" rx="8" fill="{CLEAR}"/><rect x="16" y="32" width="54" height="46" rx="8" fill="{WHITE}"/><path d="M20 72l14-17c3-3 6-3 9 0l7 8 5-5c3-2 5-2 7 0l6 6v4a6 6 0 0 1-6 6H24z" fill="{DARK}"/><circle cx="56" cy="44" r="5.5" fill="{ORANGE_GLASS}"/>',
    'calculator': f'<rect x="24" y="16" width="48" height="64" rx="9" fill="{CLEAR}"/><rect x="31" y="23" width="34" height="15" rx="4" fill="{DARK}"/>' + ''.join(f'<rect x="{31 + i % 3 * 12.5}" y="{45 + i // 3 * 11.5}" width="9" height="8" rx="2.6" fill="{ORANGE_GLASS if i == 8 else "#FFFFFF"}"/>' for i in range(9)),
    'terminal': f'<rect x="15" y="24" width="66" height="48" rx="9" fill="{CLEAR}"/><path d="M28 40l10 8-10 8" stroke="#FFFFFF" stroke-width="5"/><path d="M46 58h16" stroke="{ORANGE}" stroke-width="5"/>',
    'clock': f'<circle cx="48" cy="48" r="31" fill="{DARK}"/><path d="{marks(48, 48, 23, 27, 0, 330, 11)}" stroke="#C6E2EE" stroke-width="2.6"/><path d="M48 48V31" stroke="#FFFFFF" stroke-width="4.6"/><path d="M48 48l12 7" stroke="{ORANGE}" stroke-width="4.6"/>',
}


def icon(name):
    top, bottom = SHEETS[name]
    glass = (fade('sheet', (0, top, 1), (1, bottom, 1))
             + fade('white', (0, '#FFFFFF', .98), (1, '#DCE9EF', .86))
             + fade('clear', (0, '#FFFFFF', .62), (1, '#FFFFFF', .18))
             + fade('dark', (0, '#2A4757', 1), (1, '#142530', 1))
             + fade('orange', (0, '#FF9A66', 1), (1, '#E0602C', 1))
             + fade('rim', (0, '#FFFFFF', .75), (.5, '#FFFFFF', .08), (1, '#FFFFFF', .28)))
    return ('<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"'
            ' fill="none" stroke-linecap="round" stroke-linejoin="round">'
            f'<defs>{glass}</defs><rect x="1" y="1" width="94" height="94" rx="23" fill="url(#sheet)"/>'
            f'{DRAWINGS[name]}<rect x="1.8" y="1.8" width="92.4" height="92.4" rx="22.2"'
            ' stroke="url(#rim)" stroke-width="1.6"/></svg>\n')


if __name__ == '__main__':
    OUT.mkdir(exist_ok=True)
    for name in DRAWINGS:
        (OUT / f'{name}.svg').write_text(icon(name), encoding='utf-8')
