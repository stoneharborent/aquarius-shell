// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// notch.js: where the notch of a MacBook is, and how wide it may grow
// =============================================================================
// Aurora's kernel describes the built-in screen in one file, panel_geometry:
//
//   panel_width 2560 panel_height 1664 ... notch_rows 64 ...
//   cutout 1125 0 310 58 0 20 9 9 ... scanout_offset_y 0
//
// `cutout` begins with x, y, width and height, in the screen's own dots. When the
// strip beside the notch isn't used, the picture begins below it, and
// `scanout_offset_y` says how far down.
//
// Plain JavaScript, so tests/notch-tests.mjs can run it.
// =============================================================================
.pragma library

// The notch as { x, width, height } in points, or null if there is none.
function read(text, screenWidth) {
    var numbers = function (name, many) {
        var found = new RegExp("(?:^|\\s)" + name + "((?:\\s+-?\\d+){" + many + "})").exec(String(text));
        return found ? found[1].trim().split(/\s+/).map(Number) : null;
    };
    var panel = numbers("panel_width", 1), cut = numbers("cutout", 4), down = numbers("scanout_offset_y", 1);
    if (!panel || !cut || !(panel[0] > 0) || !(screenWidth > 0))
        return null;
    var points = screenWidth / panel[0], height = cut[1] + cut[3] - (down ? down[0] : 0);
    return cut[2] > 0 && height > 0 ? { x: cut[0] * points, width: cut[2] * points, height: Math.ceil(height * points) } : null;
}

// How wide it can grow with the same room on both sides, between what stands
// on the left of the bar and what stands on the right. 0 if that isn't worth it.
function room(notch, from, to, gap, least) {
    var middle = notch.x + notch.width / 2;
    var wide = 2 * (Math.min(middle - from, to - middle) - gap);
    return wide >= notch.width + 2 * least ? Math.floor(wide) : 0;
}

// Icons stand in a row, `step` apart, the first one at `first`. Those that would
// be under the notch go on behind it: from icon `at` on, all stand `by` further.
function skip(notch, first, step, size, gap) {
    if (!notch || first > notch.x)
        return { at: 0, by: 0 };
    var at = Math.max(0, Math.floor((notch.x - gap - first - size) / step) + 1);
    return { at: at, by: Math.ceil(notch.x + notch.width + gap - first - at * step) };
}

// Where icon `slot` begins, and in front of which icon a hand at `x` is.
function placeOf(slot, first, step, skip) {
    return first + slot * step + (slot >= skip.at ? skip.by : 0);
}
function slotAt(x, count, first, step, skip) {
    var best = 0;
    for (var slot = 1; slot <= count; slot++)
        if (Math.abs(placeOf(slot, first, step, skip) - x) < Math.abs(placeOf(best, first, step, skip) - x))
            best = slot;
    return best;
}
