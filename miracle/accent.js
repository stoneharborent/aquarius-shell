// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// accent.js: every shade of the one accent colour, worked out from that colour
// =============================================================================
// A person picks one colour. It has to be readable on dark glass at night and
// on light glass by day, whatever they pick. So before it is used anywhere,
// readable() makes it lighter or darker if it doesn't stand out enough.
//
// The sums are done in OKLCH, where lighter and darker don't change what colour
// it seems to be. Plain JavaScript, so tests/accent-js-tests.mjs can run it.
// =============================================================================
.pragma library

var TEAL = "#19B5A5";

// "#19B5A5" stays, anything that isn't a colour written like that becomes teal.
function chosen(value) {
    return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : TEAL;
}

// The colours to choose from, as [name, colour]. The names are English here and
// translated where they are shown.
var HUES = [["Sky", 232], ["Violet", 296], ["Pink", 350], ["Coral", 38], ["Gold", 82], ["Green", 148]];
function ofHue(degrees) {
    return fromOklch(0.70, 0.115, degrees * Math.PI / 180);
}
function hueOf(hex) {
    return (toOklch(hex)[2] * 180 / Math.PI + 360) % 360;
}
function swatches() {
    return [["Teal", TEAL]].concat(HUES.map(function (one) { return [one[0], ofHue(one[1])]; }));
}

function linear(hex) {
    return [1, 3, 5].map(function (i) {
        var c = parseInt(hex.slice(i, i + 2), 16) / 255;
        return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
}

// Lightness 0 to 1, how colourful, and the hue as an angle.
function toOklch(hex) {
    var c = linear(hex);
    var l = Math.cbrt(0.4122214708 * c[0] + 0.5363325363 * c[1] + 0.0514459929 * c[2]);
    var m = Math.cbrt(0.2119034982 * c[0] + 0.6806995451 * c[1] + 0.1073969566 * c[2]);
    var s = Math.cbrt(0.0883024619 * c[0] + 0.2817188376 * c[1] + 0.6299787005 * c[2]);
    var a = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
    var b = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
    return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, Math.sqrt(a * a + b * b), Math.atan2(b, a)];
}

// Back again. A shade no screen can show gives up a little colour until it fits.
function fromOklch(light, colourful, hue) {
    for (var c = colourful; ; c = Math.max(0, c - 0.002)) {
        var a = c * Math.cos(hue), b = c * Math.sin(hue);
        var l = Math.pow(light + 0.3963377774 * a + 0.2158037573 * b, 3);
        var m = Math.pow(light - 0.1055613458 * a - 0.0638541728 * b, 3);
        var s = Math.pow(light - 0.0894841775 * a - 1.2914855480 * b, 3);
        var rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
            -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
            -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s];
        if (c === 0 || rgb.every(function (v) { return v > -0.0005 && v < 1.0005; }))
            return "#" + rgb.map(function (v) {
                v = Math.min(1, Math.max(0, v));
                v = v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
                return ("0" + Math.round(v * 255).toString(16)).slice(-2).toUpperCase();
            }).join("");
    }
}

// How far two colours stand apart, from 1 (the same) to 21 (black on white).
function contrast(one, other) {
    var y = [one, other].map(function (hex) {
        var c = linear(hex);
        return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] + 0.05;
    });
    return Math.max(y[0], y[1]) / Math.min(y[0], y[1]);
}

// The colour itself if it stands out by 4.5 on `ground`, which is what small
// text needs. Otherwise the nearest lighter or darker shade that does.
function readable(hex, ground) {
    var lch = toOklch(hex), step = toOklch(ground)[0] > 0.6 ? -0.01 : 0.01;
    for (var light = lch[0], shade = hex; contrast(shade, ground) < 4.5; ) {
        light += step;
        if (light <= 0 || light >= 1)
            break;
        shade = fromOklch(light, lch[1], lch[2]);
    }
    return shade;
}

// The colour of anything that is switched on or chosen: a clear, light shade with
// dark letters on it, day and night. Grey and black stay grey.
function filled(hex) {
    var lch = toOklch(hex);
    return fromOklch(0.80, Math.min(lch[1], 0.13), lch[2]);
}

// Apps made for GNOME know nine accent colours by name. This is the nearest.
function gnomeName(hex) {
    var lch = toOklch(hex);
    if (lch[1] < 0.045)
        return "slate";
    var names = { blue: "#3584E4", teal: "#2190A4", green: "#3A944A", yellow: "#C88800", orange: "#ED5B00",
        red: "#E62D42", pink: "#D56199", purple: "#9141AC" };
    var best = "", least = 9;
    Object.keys(names).forEach(function (name) {
        var turn = Math.abs(toOklch(names[name])[2] - lch[2]);
        turn = Math.min(turn, 2 * Math.PI - turn);
        if (turn < least) {
            least = turn;
            best = name;
        }
    });
    return best;
}
