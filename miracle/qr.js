// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// qr.js: a code that the camera of a phone understands
// =============================================================================
// The usual QR code (ISO/IEC 18004), but only as much of it as a web address needs: up to
// 213 letters, one byte each, and always the level "M". With that a camera still reads it
// when something covers a seventh of it, like a lamp that shines on the screen.
// Plain JavaScript, so tests/qr-tests.mjs can run it. QrCode.qml draws it.
// =============================================================================
.pragma library

// For each size from 1 to 10: how many bytes are added to each part, so that mistakes can be
// mended, and how many bytes of the text are in each. The size after that is 4 squares wider.
var PARTS = [[10, [16]], [16, [28]], [26, [44]], [18, [32, 32]], [24, [43, 43]], [16, [27, 27, 27, 27]], [18, [31, 31, 31, 31]],
    [22, [38, 38, 39, 39]], [22, [36, 36, 36, 37, 37]], [26, [43, 43, 43, 43, 44]]];
// Where the small squares stand that help against a slanted view: each of these across, with each down.
var HELPERS = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
// Eight patterns to lay over it. The one that looks least like a mistake is taken.
var MASKS = [
    function (x, y) { return (x + y) % 2 === 0; },
    function (x, y) { return y % 2 === 0; },
    function (x, y) { return x % 3 === 0; },
    function (x, y) { return (x + y) % 3 === 0; },
    function (x, y) { return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; },
    function (x, y) { return x * y % 2 + x * y % 3 === 0; },
    function (x, y) { return (x * y % 2 + x * y % 3) % 2 === 0; },
    function (x, y) { return ((x + y) % 2 + x * y % 3) % 2 === 0; }
];

function sum(list) {
    return list.reduce(function (all, one) { return all + one; }, 0);
}

// --- the bytes ----------------------------------------------------------------------------
// What is said in it, as whole bytes: "bytes follow", how many, the text, and what fills it up.
function saying(text, size) {
    var bytes = unescape(encodeURIComponent(text)).split("").map(function (letter) { return letter.charCodeAt(0); });
    var room = sum(PARTS[size - 1][1]), many = size < 10 ? 8 : 16;
    if (4 + many + 8 * bytes.length > 8 * room)
        return null;
    var bits = [];
    var put = function (value, length) {
        while (length-- > 0)
            bits.push(value >> length & 1);
    };
    put(4, 4);
    put(bytes.length, many);
    bytes.forEach(function (one) { put(one, 8); });
    put(0, Math.min(4, 8 * room - bits.length));
    put(0, -bits.length & 7);
    var out = [];
    for (var at = 0; at < bits.length; at += 8)
        out.push(parseInt(bits.slice(at, at + 8).join(""), 2));
    for (var n = 0; out.length < room; n++)
        out.push(n % 2 === 0 ? 0xec : 0x11);
    return out;
}

// Multiplying as these codes do it: 256 numbers, and what gets larger comes round again.
function times(a, b) {
    var out = 0;
    for (; b > 0; b >>= 1) {
        if (b & 1)
            out ^= a;
        a = a << 1 ^ (a & 0x80 ? 0x11d : 0);
    }
    return out;
}
// The bytes that are added, after Reed and Solomon: the rest of a long division.
function spare(bytes, many) {
    var by = [1];
    for (var n = 0, root = 1; n < many; n++, root = times(root, 2)) {
        by.push(0);
        for (var i = by.length - 1; i > 0; i--)
            by[i] ^= times(by[i - 1], root);
    }
    var rest = bytes.concat(by.slice(1).map(function () { return 0; }));
    for (var at = 0; at < bytes.length; at++) {
        var first = rest[at];
        for (var j = 0; j <= many; j++)
            rest[at + j] ^= times(by[j], first);
    }
    return rest.slice(bytes.length);
}
// All of them in the order in which they are drawn: the first of each part, then the second of each.
// So a spot on the code costs every part only a little.
function mixed(bytes, size) {
    var many = PARTS[size - 1][0], at = 0;
    var parts = PARTS[size - 1][1].map(function (length) { return bytes.slice(at, at += length); });
    var turns = function (all) {
        var out = [];
        for (var n = 0; n < all[all.length - 1].length; n++)
            all.forEach(function (part) { if (n < part.length) out.push(part[n]); });
        return out;
    };
    return turns(parts).concat(turns(parts.map(function (part) { return spare(part, many); })));
}

// --- the squares ---------------------------------------------------------------------------
// A number with a check behind it, for what a camera has to know first.
function checked(value, length, by) {
    var rest = value << length;
    for (var bit = 31; bit >= length; bit--)
        if (rest >>> bit & 1)
            rest ^= by << bit - length;
    return value << length | rest;
}

// How much a camera could trip over it: long lines in one color, blocks in one color, what looks
// like one of the three corners, and much more of one color than of the other.
function trouble(rows) {
    var wide = rows.length, out = 0, dark = 0;
    var turned = rows.map(function (_, x) { return rows.map(function (row) { return row[x]; }); });
    rows.concat(turned).forEach(function (row) {
        var line = row.join("");
        (line.match(/0{5,}|1{5,}/g) || []).forEach(function (run) { out += run.length - 2; });
        for (var at = 0; at < wide - 10; at++)
            if (line.substr(at, 11) === "10111010000" || line.substr(at, 11) === "00001011101")
                out += 40;
    });
    for (var y = 0; y < wide; y++) {
        dark += sum(rows[y]);
        for (var x = 0; x < wide - 1 && y < wide - 1; x++)
            if (rows[y][x] === rows[y][x + 1] && rows[y][x] === rows[y + 1][x] && rows[y][x] === rows[y + 1][x + 1])
                out += 3;
    }
    return out + 10 * Math.floor(Math.abs(dark * 20 - wide * wide * 10) / (wide * wide));
}

function drawn(bytes, size) {
    var wide = 17 + 4 * size, rows = [], fixed = [];
    for (var n = 0; n < wide; n++) {
        rows.push(new Array(wide).fill(0));
        fixed.push(new Array(wide).fill(false));
    }
    var set = function (x, y, dark) {
        if (x < 0 || y < 0 || x >= wide || y >= wide)
            return;
        rows[y][x] = dark ? 1 : 0;
        fixed[y][x] = true;
    };
    // Rings around a middle: the three corners, and the small helpers.
    var rings = function (left, top, far, light) {
        for (var y = -far; y <= far; y++)
            for (var x = -far; x <= far; x++)
                set(left + x, top + y, light.indexOf(Math.max(Math.abs(x), Math.abs(y))) < 0);
    };
    for (var i = 8; i < wide - 8; i++) {
        set(6, i, i % 2 === 0);
        set(i, 6, i % 2 === 0);
    }
    [[3, 3], [wide - 4, 3], [3, wide - 4]].forEach(function (one) { rings(one[0], one[1], 4, [2, 4]); });
    var helpers = HELPERS[size - 1], last = helpers.length - 1;
    helpers.forEach(function (x, a) {
        helpers.forEach(function (y, b) {
            if (!(a === 0 && b === 0 || a === 0 && b === last || a === last && b === 0))
                rings(x, y, 2, [1]);
        });
    });
    // Which level and which pattern, twice. And the size, for the larger ones.
    var tell = function (mask) {
        var bits = checked(mask, 10, 0x537) ^ 0x5412;
        for (var n = 0; n < 15; n++) {
            var dark = bits >> n & 1;
            set(8, n < 6 ? n : n < 8 ? n + 1 : wide - 15 + n, dark);
            set(n < 8 ? wide - 1 - n : n === 8 ? 7 : 14 - n, 8, dark);
        }
        set(8, wide - 8, true);
    };
    tell(0);
    if (size > 6) {
        var bits = checked(size, 12, 0x1f25);
        for (var k = 0; k < 18; k++) {
            var far = wide - 11 + k % 3, near = Math.floor(k / 3);
            set(far, near, bits >> k & 1);
            set(near, far, bits >> k & 1);
        }
    }
    // The bytes fill what is left, two columns at a time from the right, up and down again.
    for (var at = 0, right = wide - 1, up = true; right > 0; right -= 2, up = !up) {
        if (right === 6)
            right--;
        for (var step = 0; step < wide; step++) {
            for (var side = 0; side < 2; side++) {
                var x = right - side, y = up ? wide - 1 - step : step;
                if (fixed[y][x])
                    continue;
                rows[y][x] = at >> 3 < bytes.length ? bytes[at >> 3] >> 7 - (at & 7) & 1 : 0;
                at++;
            }
        }
    }
    var best = null, least = Infinity, plain = rows;
    MASKS.forEach(function (mask, which) {
        rows = plain.map(function (row, y) { return row.map(function (dark, x) { return fixed[y][x] ? dark : dark ^ (mask(x, y) ? 1 : 0); }); });
        tell(which);
        var worth = trouble(rows);
        if (worth < least) {
            best = rows;
            least = worth;
        }
    });
    return best;
}

// The rows from the top, each a list of 1 (dark) and 0. Nothing at all if the text is too long.
function code(text) {
    for (var size = 1; size <= PARTS.length; size++) {
        var bytes = saying(text, size);
        if (bytes)
            return drawn(mixed(bytes, size), size);
    }
    return [];
}

// The same as an address for an Image, one dot for each square: a small BMP, written out.
// The colors are "#rrggbb".
function picture(text, ink, paper) {
    var rows = code(text), wide = rows.length, line = Math.ceil(wide / 32) * 4, out = [];
    if (wide === 0)
        return "";
    var put = function (value, length) {
        for (; length > 0; length--, value >>= 8)
            out.push(value & 255);
    };
    var color = function (name) { put(parseInt(String(name).slice(-6), 16), 4); };
    out.push(66, 77);                                                       // "BM"
    [[62 + line * wide, 4], [0, 4], [62, 4], [40, 4], [wide, 4], [wide, 4], [1, 2], [1, 2], [0, 4], [line * wide, 4], [0, 4], [0, 4], [2, 4], [2, 4]]
        .forEach(function (one) { put(one[0], one[1]); });
    color(paper);
    color(ink);
    // From the bottom row up, as this kind of picture has it.
    for (var y = wide - 1; y >= 0; y--)
        for (var at = 0; at < line * 8; at += 8)
            out.push(parseInt([0, 1, 2, 3, 4, 5, 6, 7].map(function (n) { return rows[y][at + n] ? 1 : 0; }).join(""), 2));
    return "data:image/bmp," + out.map(function (byte) { return "%" + (byte < 16 ? "0" : "") + byte.toString(16); }).join("");
}
