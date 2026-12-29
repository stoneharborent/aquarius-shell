// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// both.js: one note that was changed in two places
// =============================================================================
// On the phone and at the desk, in Writer and here, or here on the couch while the
// project's drive was at the desk. Nothing that somebody wrote may get lost then. These
// are only the rules, and worker.js goes by them. The window does, too: a note in its file
// and in the field where somebody types are two places as well.
//
// Plain JavaScript, so tests/notes-both-tests.mjs can run it.
// =============================================================================
.pragma library

// Which line of `a` is which line of `b`: a list as long as `a`, with -1 for those that
// aren't there any more. The way through both on which the most letters are the same, so
// an empty line doesn't count much.
function pairs(a, b) {
    var out = a.map(function () { return -1; }), from = 0, until = 0;
    while (from < a.length && from < b.length && a[from] === b[from]) {
        out[from] = from;
        from++;
    }
    while (until < a.length - from && until < b.length - from && a[a.length - 1 - until] === b[b.length - 1 - until]) {
        out[a.length - 1 - until] = b.length - 1 - until;
        until++;
    }
    var high = a.length - from - until, wide = b.length - from - until, table = [];
    if (high * wide > 1000000)
        return out;                     // a whole novel, turned round
    for (var y = high; y >= 0; y--) {
        table[y] = [];
        for (var x = wide; x >= 0; x--)
            table[y][x] = y === high || x === wide ? 0 : a[from + y] === b[from + x] ? table[y + 1][x + 1] + a[from + y].length + 1 : Math.max(table[y + 1][x], table[y][x + 1]);
    }
    for (var i = 0, j = 0; i < high && j < wide;) {
        if (a[from + i] === b[from + j])
            out[from + i++] = from + j++;
        else if (table[i + 1][j] >= table[i][j + 1])
            i++;
        else
            j++;
    }
    return out;
}
// Puts both into one text, from what it was `before`. Gives null if both changed the same
// line, because then only a person can say what is right.
function merge(before, mine, theirs) {
    if (mine === theirs || theirs === before)
        return mine;
    if (mine === before)
        return theirs;
    var old = before.split("\n"), a = mine.split("\n"), b = theirs.split("\n"), inA = pairs(old, a), inB = pairs(old, b);
    var out = [], o = 0, x = 0, y = 0, add = function (lines) { lines.forEach(function (line) { out.push(line); }); };
    for (;;) {
        var next = o;
        while (next < old.length && (inA[next] < 0 || inB[next] < 0))
            next++;
        var last = next === old.length, was = old.slice(o, next).join("\n"), here = a.slice(x, last ? a.length : inA[next]), there = b.slice(y, last ? b.length : inB[next]);
        if (here.join("\n") === there.join("\n") && here.length === there.length)
            add(here);
        else if (here.join("\n") === was && here.length === next - o)
            add(there);
        else if (there.join("\n") === was && there.length === next - o)
            add(here);
        else if (next === o)
            add(there.concat(here));        // each wrote something new in the same place
        else
            return null;
        if (last)
            return out.join("\n");
        out.push(old[next]);
        o = next + 1;
        x = inA[next] + 1;
        y = inB[next] + 1;
    }
}
// Is every line of `short` still in `long`?
function covers(long, short) {
    var lines = short.split("\n");
    return pairs(lines, long.split("\n")).every(function (at, n) { return at >= 0 || lines[n].trim() === ""; });
}
// One text for both. `before` is undefined if nobody knows it any more, and then one of
// them is enough if all of the other is in it. Else it is null, and both have to stay.
function together(before, mine, theirs) {
    var one = before === undefined ? null : merge(before, mine, theirs);
    return one !== null ? one : covers(theirs, mine) ? theirs : covers(mine, theirs) ? mine : null;
}

// --- a note and the field that somebody types it in -------------------------------------------

// What a field shows when it gets these words. Qt's can't hold every sign: a space that doesn't
// break becomes an ordinary one, and whatever ends a line becomes "\n".
function shown(words) {
    return words.replace(/\r\n?|[\u00a0\u2028\u2029\ufdd0\ufdd1]/g, function (sign) { return sign === "\u00a0" ? " " : "\n"; });
}
// The words after somebody has typed in a field that showed them, and it says `now`. Whatever
// they didn't touch stays as it was, also what the field can't show.
function typed(words, now) {
    var was = shown(words), from = 0, out = "", end = words.indexOf("\r\n"), many = 0;
    // Where a place in the field is in the words: only "\r\n" is longer in there.
    var placeOf = function (at) {
        for (; end >= 0 && end < at + many; end = words.indexOf("\r\n", end + 2))
            many++;
        return at + many;
    };
    // At this place the field said `old`, and it says `put` now.
    var change = function (at, old, put) {
        var rim = rimOf(old, put), left = words.slice(from, placeOf(at + rim.from)), fresh = put.slice(rim.from, put.length - rim.until);
        from = placeOf(at + old.length - rim.until);
        // "\r" and "\n" side by side would be the end of one line, not of two.
        out += ((fresh || words.charAt(from))[0] === "\n" ? left.replace(/\r+$/, shown) : left) + fresh;
    };
    // As many lines as before, as when somebody ticks three to-dos at once? Then each is looked at by
    // itself, or the ones in between would be written anew.
    var isEven = function (at, old, put) {
        var a = old.split("\n"), b = put.split("\n");
        return a.length === b.length && a.every(function (line, n) {
            if (line !== b[n])
                change(at, line, b[n]);
            at += line.length + 1;
            return true;
        });
    };
    if (!isEven(0, was, now))
        steps(was, now).reverse().forEach(function (one) {
            var at = one.lines.at, old = was.slice(at, at + one.lines.cut);
            if (!isEven(at, old, one.lines.put))
                change(at, old, one.lines.put);
        });
    return out + words.slice(from);
}
// How to make `to` out of `from` in a field: [{ at, cut, put, lines }], and `cut` is a number of signs.
// The last one comes first, so none moves the place of another. Whoever is typing in a line that
// stays keeps the cursor where it was. `lines` is the same change once more, in whole lines.
function steps(from, to) {
    var a = from.split("\n"), b = to.split("\n"), same = pairs(a, b).concat(b.length), out = [];
    // Where each line begins, and where one more would.
    var startsOf = function (lines) {
        var at = 0;
        return [0].concat(lines.map(function (line) { return at += line.length + 1; }));
    };
    // Always from the end of a line that both have to the beginning of the next one.
    for (var inA = startsOf(a), inB = startsOf(b), n = 0, x = 0, y = 0; n < same.length; n++) {
        if (same[n] < 0)
            continue;
        var old = from.slice(x, inA[n]), now = to.slice(y, inB[same[n]]), rim = rimOf(old, now);
        if (old !== now)
            out.push({ at: x + rim.from, cut: old.length - rim.from - rim.until, put: now.slice(rim.from, now.length - rim.until), lines: { at: x, cut: old.length, put: now } });
        x = inA[n + 1] - 1;
        y = inB[same[n] + 1] - 1;
    }
    return out.reverse();
}
// How many signs two texts share at their beginning, and how many at their end. A sign that is
// made of two halves, like most emoji, stays in one piece.
function rimOf(a, b) {
    // The highest number up to `most` for which it is true. One by one takes too long in a long note.
    var search = function (most, isSame) {
        for (var least = 0; least < most;) {
            var half = Math.ceil((least + most) / 2);
            if (isSame(half))
                least = half;
            else
                most = half - 1;
        }
        return most;
    };
    var least = Math.min(a.length, b.length), from = search(least, function (n) { return a.slice(0, n) === b.slice(0, n); });
    if (from > 0 && /[\ud800-\udbff]/.test(a[from - 1]))
        from--;
    var until = search(least - from, function (n) { return a.slice(a.length - n) === b.slice(b.length - n); });
    if (until > 0 && /[\udc00-\udfff]/.test(a[a.length - until]))
        until--;
    return { from: from, until: until };
}

// --- two folders ------------------------------------------------------------------------------

// Notes that only have another name in `a` than in `b`: [[from, to]]. `had` is what both had
// the last time. They needn't be thrown away and made again.
function renamed(had, a, b) {
    var out = Object.keys(had).filter(function (name) { return a[name] === undefined && b[name] === had[name]; }).map(function (name) {
        var now = Object.keys(a).filter(function (one) { return a[one] === had[name] && had[one] === undefined && b[one] === undefined; });
        return [name, now.length === 1 ? now[0] : ""];
    });
    return out.filter(function (one) { return one[1] !== "" && out.filter(function (other) { return other[1] === one[1]; }).length === 1; });
}

// Two folders that have to hold the same notes, and what has to be done for that. Each is
// { name: print }, and a print is another one as soon as a letter is. `had` is what both
// had the last time, and `gone` are the names that somebody threw away here since then.
// Gives [{ name, way }], and those that make room come first:
//
//   "bin"     it was thrown away here, so it goes there as well
//   "drop"    it was thrown away there, so it goes here as well
//   "give"    from here to there
//   "take"    from there to here
//   "both"    it was changed here and there
//   "same"    both have it, and only that has to be remembered
//   "forget"  nobody has it any more
//
// Something that is only missing here wasn't thrown away: it comes back. And one that was
// thrown away in one place and changed in the other stays.
function between(had, here, there, gone) {
    // Without any of its notes the folder there was emptied or is another one. Nobody threw
    // them away one by one, so all of them come back.
    var known = Object.keys(there).length === 0 ? {} : had, first = [], rest = [];
    Object.keys(Object.assign({}, had, here, there)).sort().forEach(function (name) {
        var b = known[name], h = here[name], t = there[name], way;
        if (h !== undefined && t !== undefined)
            way = h === t ? "same" : b === h ? "take" : b === t ? "give" : "both";
        else if (h !== undefined)
            way = b === h ? "drop" : "give";
        else if (t !== undefined)
            way = b === t && gone.indexOf(name) >= 0 ? "bin" : "take";
        else
            way = "forget";
        (way === "bin" || way === "drop" ? first : rest).push({ name: name, way: way });
    });
    return first.concat(rest);
}
