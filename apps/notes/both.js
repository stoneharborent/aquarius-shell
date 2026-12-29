// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// both.js: one note that was changed in two places
// =============================================================================
// On the phone and at the desk, in Writer and here, or here on the couch while the
// project's drive was at the desk. Nothing that somebody wrote may get lost then. These
// are only the rules, and worker.js goes by them.
//
// Plain JavaScript, so tests/notes-both-tests.mjs can run it.
// =============================================================================
.pragma library

// Which line of `a` is which line of `b`: a list as long as `a`, with -1 for those that
// aren't there any more. The longest way through both.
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
            table[y][x] = y === high || x === wide ? 0 : a[from + y] === b[from + x] ? table[y + 1][x + 1] + 1 : Math.max(table[y + 1][x], table[y][x + 1]);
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
    var out = [], o = 0, x = 0, y = 0;
    for (;;) {
        var next = o;
        while (next < old.length && (inA[next] < 0 || inB[next] < 0))
            next++;
        var last = next === old.length, was = old.slice(o, next).join("\n"), here = a.slice(x, last ? a.length : inA[next]), there = b.slice(y, last ? b.length : inB[next]);
        if (here.join("\n") === there.join("\n") && here.length === there.length)
            out = out.concat(here);
        else if (here.join("\n") === was && here.length === next - o)
            out = out.concat(there);
        else if (there.join("\n") === was && there.length === next - o)
            out = out.concat(here);
        else if (next === o)
            out = out.concat(there, here);  // each wrote something new in the same place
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
