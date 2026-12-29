// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// keys.js: what the keys do in a note
// =============================================================================
// The window shows a note in rows: words in a field, a to-do beside its circle, a picture. A
// field only knows its own words. So here is what happens between them: where Return puts a
// new row, what Backspace takes away, and what Cmd Z brings back. As in the Notes of a Mac.
//
// `now` is always { text, from, at }: the whole note as fields show it (see shown() in both.js),
// and two places in it. The cursor is at `at`, and what lies between both is selected. Every
// key gives the next `now`, or null if the field can do it alone.
//
// Plain JavaScript, so tests/notes-keys-tests.mjs can run it.
// =============================================================================
.pragma library

// How a line can begin: quoted, how deep in a list, and with a sign that makes it something.
var HEAD = /^((?:[ \t]*>[ \t]?)*)([ \t]*)(#{1,6}[ \t]+|(?:[-*+]|\d{1,9}[.)])[ \t]+(?:\[[ xX]\](?:[ \t]+|$))?)?/;
var LIST = /^(?:[-*+]|\d)/, BOX = /\[[ xX]\]/;
var SIGNS = { words: "", title: "# ", heading: "## ", list: "- ", todo: "- [ ] " };

function headOf(line) {
    var found = HEAD.exec(line), sign = found[3] || "", isList = LIST.test(sign);
    return { quote: found[1], deep: found[2], sign: sign, long: found[0].length, words: line.slice(found[0].length), isList: isList,
        kind: BOX.test(sign) ? "todo" : isList ? "list" : sign === "" ? "words" : /^#[ \t]/.test(sign) ? "title" : "heading" };
}
// The line that a place is in. Its first word is at `begin`.
function lineAt(text, at) {
    var from = at > 0 ? text.lastIndexOf("\n", at - 1) + 1 : 0, end = text.indexOf("\n", at), until = end < 0 ? text.length : end;
    var head = headOf(text.slice(from, until));
    return { from: from, begin: from + head.long, until: until, head: head };
}
// How the row begins that comes after one like this. Numbers count, and a new to-do isn't done.
function nextOf(head, by) {
    return head.quote + head.deep + head.sign.replace(BOX, "[ ]").replace(/^\d+/, function (count) { return String(+count + by); });
}
// One step less: out of a list that is in another one, or else it is plain words.
function lift(head) {
    return head.isList && head.deep !== "" ? head.quote + less(head.deep) + head.sign + head.words : head.quote + head.deep + head.words;
}
function less(deep) {
    return deep.replace(/(?:\t| {1,4})$/, "");
}
function low(now) { return Math.min(now.from, now.at); }
function high(now) { return Math.max(now.from, now.at); }
// Other words for what is between two places, and the cursor after them.
function put(text, from, until, words) {
    return { text: text.slice(0, from) + words + text.slice(until), from: from + words.length, at: from + words.length };
}
// Where a place is after somebody else's change, one of steps() in both.js. Whole lines that come
// in where a line begins come in above it.
function moved(place, one) {
    if (place < one.at || place === one.at && (one.cut > 0 || !/\n$/.test(one.put)))
        return place;
    return place >= one.at + one.cut ? place + one.put.length - one.cut : one.at + Math.min(place - one.at, one.put.length);
}

// `piecesOf(text)` is pieces() of note.js.
function keys(piecesOf) {
    var last = { text: null, open: -1, rows: [] };

    // The rows of a note are its pieces, but plain paragraphs that follow each other are one row
    // "text", together with the empty lines between them. `from` is where a row begins in the note,
    // and the words in its field go from `start` to `until`. A picture, a sound, a clip or a page
    // `isWhole`: it can only be selected as a whole. But as long as somebody types in its line, it
    // is words, or an address would turn into a page after its first letter.
    function rows(now) {
        var line = lineAt(now.text, low(now)), isIn = high(now) <= line.until && (low(now) > line.from || high(now) < line.until);
        var open = isIn && piecesOf(now.text.slice(line.from, line.until)).some(isWhole) ? line.from : -1;
        if (last.text === now.text && last.open === open)
            return last.rows;
        var out = [], at = 0;
        piecesOf(now.text).forEach(function (piece) {
            var whole = isWhole(piece) && at !== open, kind = piece.kind === "words" || piece.kind === "space" || isWhole(piece) && !whole ? "text" : piece.kind, before = out[out.length - 1];
            if (kind === "text" && before && before.kind === "text")
                before.raw += piece.raw;
            else
                out.push(Object.assign({}, piece, { kind: kind, from: at, isWhole: whole }));
            at += piece.raw.length;
        });
        // Below the last one there is always room to type, even if its line has no end yet.
        var end = out[out.length - 1], isEnded = /(?:^|\n)$/.test(now.text);
        if (!end || end.kind !== "text" && (isEnded || end.isWhole || end.kind === "code" || end.kind === "top"))
            out.push({ kind: "text", raw: "", from: isEnded ? at : at + 1, isWhole: false });
        out.forEach(function (row, n) {
            row.start = row.from + (row.kind === "text" ? 0 : (row.head || "").length);
            row.until = n < out.length - 1 ? out[n + 1].from - 1 : row.from + row.raw.length;
        });
        last = { text: now.text, open: open, rows: out };
        return out;
    }
    function isWhole(piece) {
        return piece.path !== undefined || piece.url !== undefined;
    }
    // Which row a place is in.
    function rowAt(all, at) {
        var n = all.length - 1;
        while (n > 0 && all[n].from > at)
            n--;
        return n;
    }
    // The nearest place where the cursor can be: not in what stands above the note, not in the sign of
    // a row, and not in the middle of a picture.
    function settle(now) {
        var all = rows(now), first = all[0].kind === "top" ? 1 : 0, n = Math.max(first, rowAt(all, low(now))), m = Math.max(first, rowAt(all, high(now)));
        var into = function (row, at) { return Math.min(Math.max(at, row.start), row.until); };
        if (now.from === now.at)
            return { text: now.text, from: into(all[n], now.at), at: into(all[n], now.at) };
        // Right behind a picture or right in front of it, the next one or the one before is meant.
        if (n < m && all[n].isWhole && low(now) === all[n].until)
            n++;
        if (n < m && all[m].isWhole && high(now) === all[m].from)
            m--;
        var from = all[n].isWhole ? all[n].from : into(all[n], low(now)), until = Math.max(from, all[m].isWhole ? all[m].until : into(all[m], high(now)));
        return now.from > now.at ? { text: now.text, from: until, at: from } : { text: now.text, from: from, at: until };
    }
    // Every key begins and ends with the cursor in a good place.
    function key(how) {
        return function (now, one, other) {
            var was = settle(now), is = how === step ? was : ready(was), next = how(is, one, other);
            return next === null ? null : next === is ? was : settle(next);
        };
    }
    // Before something is written: the room below a picture gets its line, and "- [ ]" a space, or
    // the first word behind it makes it something else.
    function ready(now) {
        var text = now.text, line;
        if (high(now) > text.length)
            text += "\n";
        line = lineAt(text, low(now));
        if (line.head.kind !== "todo" || !/\]$/.test(line.head.sign))
            return { text: text, from: now.from, at: now.at };
        var after = function (at) { return at >= line.until ? at + 1 : at; };
        return { text: text.slice(0, line.until) + " " + text.slice(line.until), from: after(now.from), at: after(now.at) };
    }
    // Is it one picture that is selected?
    function isPicked(now) {
        var all = rows(now), row = all[rowAt(all, low(now))];
        return row.isWhole && low(now) === row.from && high(now) === row.until;
    }
    // Every line that something is selected of becomes `how(head, line)`, and the cursor stays in its
    // words. Pictures and code are left alone.
    function change(now, how) {
        var all = rows(now), at = lineAt(now.text, low(now)).from, until = lineAt(now.text, high(now)).until, ends = [now.from, now.at], more = 0;
        var before = now.text.slice(0, at), lines = now.text.slice(at, until).split("\n").map(function (line) {
            var kind = all[rowAt(all, at)].kind, next = kind === "text" || kind === "heading" || kind === "todo" ? how(headOf(line), line) : line;
            // What is different is at its beginning. So a place in it stays as far from its end.
            [now.from, now.at].forEach(function (one, n) {
                if (one >= at && one <= at + line.length)
                    ends[n] = more + Math.max(at, one + next.length - line.length);
            });
            more += next.length - line.length;
            at += line.length + 1;
            return next;
        });
        return { text: before + lines.join("\n") + now.text.slice(until), from: ends[0], at: ends[1] };
    }

    // --- Return, Backspace, Tab -------------------------------------------------------------------
    // Without what is selected. A picture takes one of the empty lines around it along.
    function cut(now) {
        var from = low(now), until = high(now), isAlone = isPicked(now) && /(?:^|\n)\n$/.test(now.text.slice(0, from)) && /^\n(?:\n|$)/.test(now.text.slice(until));
        return settle(isAlone ? put(now.text, from - 1, until + 1, "") : put(now.text, from, until, ""));
    }
    // With Shift there are plain words below a to-do, and not one more.
    function enter(now, isShift) {
        // Below a picture. Only Backspace takes that away.
        if (isPicked(now))
            return put(now.text, high(now), high(now), "\n");
        now = cut(now);
        var all = rows(now), row = all[rowAt(all, now.at)], line = lineAt(now.text, now.at), head = line.head, isFirst = now.at <= line.begin;
        if (isShift || row.kind === "code" || head.sign === "" && head.quote === "" || now.at === line.from && row.kind === "text")
            return put(now.text, now.at, now.at, "\n");
        // An empty one ends the list.
        if (head.words === "" && (head.isList || head.sign === ""))
            return change(now, function (head) { return head.isList ? lift(head) : ""; });
        // In front of the first word an empty one comes above it.
        var next = head.isList || head.sign === "" ? nextOf(head, 1) : "", above = head.isList || head.sign === "" ? nextOf(head, 0) : "";
        if (isFirst)
            return { text: now.text.slice(0, line.from) + above + "\n" + now.text.slice(line.from), from: line.begin + above.length + 1, at: line.begin + above.length + 1 };
        // A space where the line was parted would push the sign away from its words.
        var spaces = next === "" ? 0 : /^[ \t]*/.exec(now.text.slice(now.at))[0].length;
        return put(now.text, now.at, now.at + spaces, "\n" + next);
    }
    function back(now) {
        if (now.from !== now.at)
            return cut(now);
        var all = rows(now), n = rowAt(all, now.at), row = all[n], line = lineAt(now.text, now.at);
        if (row.kind !== "code" && line.head.sign !== "" && now.at === line.begin)
            return change(now, lift);
        if (now.at > row.start)
            return null;
        return n === 0 || all[n - 1].kind === "top" ? now : meet(now, all[n - 1], row, line);
    }
    // The key that takes away what comes after the cursor, and with a line's end also the next sign.
    function ahead(now) {
        if (now.from !== now.at)
            return cut(now);
        var all = rows(now), n = rowAt(all, now.at), row = all[n], line = lineAt(now.text, now.at);
        if (now.at === row.until)
            return n === all.length - 1 ? now : meet(now, all[n + 1], row, line);
        return row.kind === "code" || now.at < line.until ? null : put(now.text, now.at, lineAt(now.text, now.at + 1).begin, "");
    }
    // The cursor is where two rows meet. Two with words become one, but an empty line between them only
    // goes away. A picture is selected first, so nobody throws it away by accident. Code stays as it is.
    function meet(now, other, row, line) {
        var isAfter = other.from > row.from, isEmpty = row.kind === "text" && line.from === line.until, isSolid = other.isWhole || other.kind === "code";
        if (!isSolid && !(isAfter && isEmpty))
            return isAfter ? put(now.text, now.at, other.start, "") : put(now.text, now.at - 1, now.at, "");
        // The end of the line above goes with it, if there is none below.
        var from = line.until === now.text.length ? line.from - 1 : line.from, text = isEmpty ? now.text.slice(0, from) + now.text.slice(from + 1) : now.text;
        var moved = isEmpty && isAfter ? 1 : 0, at = (isAfter ? other.start : other.until) - moved;
        return other.isWhole ? { text: text, from: other.from - moved, at: other.until - moved } : { text: text, from: at, at: at };
    }
    // Deeper into a list, or out of it. A row can only be one step deeper than the one above it.
    function tab(now, isBack) {
        var first = lineAt(now.text, low(now)), above = first.from > 0 ? lineAt(now.text, first.from - 1).head : null, isList = false;
        var wide = function (head) { return head.deep.replace(/\t/g, "    ").length; }, spaces = /^( {2,4})(?:[-*+]|\d{1,9}[.)])[ \t]/m.exec(now.text);
        var canGo = isBack || above !== null && above.isList && wide(above) >= wide(first.head);
        var out = change(now, function (head, line) {
            isList = isList || head.isList;
            return !head.isList || !canGo ? line : head.quote + (isBack ? less(head.deep) : head.deep + (spaces ? spaces[1] : "\t")) + head.sign + head.words;
        });
        return isList ? out : null;
    }
    // The arrow keys from one row into the next, `by` -1 or 1. A picture on the way is selected. With
    // Shift, what is selected grows or shrinks.
    function step(now, by, isShift) {
        var all = rows(now), n = rowAt(all, now.at), row = all[n], next = all[n + by], isOne = now.from === now.at || isPicked(now);
        var to = function (at) { return { text: now.text, from: isShift ? now.from : at, at: at }; };
        if (!isOne && !isShift)
            return rowAt(all, now.from) === n ? null : to(by < 0 ? low(now) : high(now));
        if (!row.isWhole && now.at !== (by < 0 ? row.start : row.until))
            return null;
        if (!next || next.kind === "top")
            return now;
        if (next.isWhole)
            return isShift ? to(by < 0 ? next.from : next.until) : { text: now.text, from: next.from, at: next.until };
        return to(by < 0 ? next.until : next.start);
    }

    // --- words, lists and pictures --------------------------------------------------------------------
    // Somebody typed in the field of row `n`, and it says `words` now.
    function fill(now, n, words, from, at) {
        var row = rows(now)[n], text = row.from > now.text.length ? now.text + "\n" : now.text, start = row.start, head = row.head || "";
        // Spaces in front of the first word would only make its sign longer.
        var none = row.kind === "text" || head === "" ? 0 : /^[ \t]*/.exec(words)[0].length;
        if (row.kind === "todo" && /\]$/.test(head) && words.length > none)
            text = text.slice(0, start) + " " + text.slice(start++);
        var place = function (at) { return start + Math.max(0, at - none); };
        return settle({ text: text.slice(0, start) + words.slice(none) + text.slice(start + row.until - row.start), from: place(from), at: place(at) });
    }
    // "[] " at the beginning of a line makes it a to-do, too.
    function expand(now) {
        var all = rows(now), line = lineAt(now.text, now.at), found = /^((?:[ \t]*>[ \t]?)*[ \t]*)(?:[-*+][ \t]+\[|\[ ?)\][ \t]$/.exec(now.text.slice(line.from, now.at));
        return found && now.from === now.at && all[rowAt(all, now.at)].kind === "text" ? put(now.text, line.from, now.at, found[1] + SIGNS.todo) : null;
    }
    // Words that come in from elsewhere, or that are typed while more than one row is selected. In a
    // list each line is one more of it.
    function write(now, words) {
        now = isPicked(now) ? now : cut(now);
        now = isPicked(now) ? settle(enter(now)) : now;
        var all = rows(now), line = lineAt(now.text, now.at), head = line.head, lines = words.split("\n"), isCode = all[rowAt(all, now.at)].kind === "code";
        // An empty one makes room for a list that somebody copied elsewhere, ticks and all.
        if (!isCode && head.sign !== "" && head.words === "" && lines.some(function (line) { return headOf(line).sign !== ""; }))
            return put(now.text, line.begin - head.sign.length, line.until, words);
        if (!isCode && head.sign !== "" && lines.length > 1 && headOf(lines[0]).sign !== "")
            lines[0] = headOf(lines[0]).words;
        if (!isCode && head.isList && lines.length > 1)
            lines = lines.filter(function (line, n) { return n === 0 || line.trim() !== ""; }).map(function (line, n) {
                return n === 0 ? line : headOf(line).isList ? head.quote + head.deep + line : nextOf(head, n) + line;
            });
        return put(now.text, now.at, now.at, lines.join("\n"));
    }
    // A row for a picture, a sound or a clip, with an empty line above and below it. It comes below
    // the line with the cursor, or above it if the cursor is in front of the first word.
    function insert(now, words) {
        var all = rows(now), row = all[rowAt(all, high(now))], line = lineAt(now.text, high(now)), isSolid = row.isWhole || row.kind === "code";
        var at = isSolid ? row.until : now.from === now.at && now.at <= line.begin && line.head.words !== "" ? line.from : line.until, before = now.text.slice(0, at), after = now.text.slice(at);
        before += before === "" || /(?:^|\n)\n$/.test(before) ? "" : /\n$/.test(before) ? "\n" : "\n\n";
        after = /^\n*$/.test(after) ? "" : /^\n\n/.test(after) ? after.slice(1) : /^\n/.test(after) ? after : "\n" + after;
        return put(before + after, before.length, before.length, words + "\n");
    }
    // Makes the selected lines "todo", "list", "title", "heading" or "words". If they are that already,
    // they are words again.
    function turn(now, kind) {
        var kinds = [], isMany = lineAt(now.text, low(now)).until < high(now), isNone = function (line) { return isMany && line.trim() === ""; };
        change(now, function (head, line) {
            if (!isNone(line))
                kinds.push(head.kind);
            return line;
        });
        var isAll = kinds.every(function (one) { return one === kind; }), sign = isAll ? "" : SIGNS[kind], isList = LIST.test(sign);
        return change(now, function (head, line) {
            return isNone(line) || !isAll && head.kind === kind ? line : (isList || sign === "" ? head.quote : "") + (isList ? head.deep : "") + sign + head.words;
        });
    }
    // Ticks the to-dos that are selected, or none of them if all are.
    function tick(now) {
        var boxes = [];
        change(now, function (head, line) {
            if (head.kind === "todo")
                boxes.push(/\[ \]/.test(head.sign));
            return line;
        });
        var box = boxes.indexOf(true) >= 0 ? "[x]" : "[ ]";
        return boxes.length === 0 ? null : change(now, function (head, line) { return head.kind === "todo" ? line.replace(BOX, box) : line; });
    }
    // What goes on the clipboard: more than the words of one row take their first sign along.
    function copy(now) {
        now = settle(now);
        var line = lineAt(now.text, low(now));
        return now.text.slice(low(now) === line.begin && high(now) > line.until ? line.from : low(now), high(now));
    }
    // Somebody else's words come in, as steps() in both.js says it. The cursor stays in its words.
    function follow(now, steps) {
        return settle(steps.reduce(function (now, one) {
            return { text: now.text.slice(0, one.at) + one.put + now.text.slice(one.at + one.cut), from: moved(now.from, one), at: moved(now.at, one) };
        }, now));
    }
    return { rows: rows, rowAt: function (now, at) { return rowAt(rows(now), at); }, settle: settle, fill: fill, copy: copy, follow: follow, enter: key(enter), back: key(back), ahead: key(ahead), cut: key(cut), tab: key(tab),
        step: key(step), expand: key(expand), write: key(write), insert: key(insert), turn: key(turn), tick: key(tick) };
}

// --- what Cmd Z brings back -----------------------------------------------------------------------
// One of these for every note that is open. A step is { at, was, is }: where words stood, and which
// ones came for them, with the places `before` and `after` it. `rimOf` is the one of both.js.
var PAUSE = 1500, LONG = 60, MANY = 500;
function memory(rimOf) {
    var past = [], coming = [];

    // What is different is at the cursor, or somewhere else, as when a to-do gets its tick.
    function stepOf(old, now) {
        var more = now.text.length - old.text.length, from = Math.min(low(old), low(now)), until = Math.max(high(old), high(now) - more);
        if (old.text.slice(0, from) !== now.text.slice(0, from) || old.text.slice(until) !== now.text.slice(until + more)) {
            var rim = rimOf(old.text, now.text);
            from = rim.from;
            until = old.text.length - rim.until;
        }
        return { at: from, was: old.text.slice(from, until), is: now.text.slice(from, until + more), before: [old.from, old.at], after: [now.from, now.at] };
    }
    // Whoever goes on typing goes on with the same step, up to about a line. What they correct in the
    // words they just typed belongs to it, and so does everything that Backspace takes in one go.
    function joins(step, next) {
        var end = step.at + step.is.length, isEnd = next.at + next.was.length === end;
        if (next.is === "" && isEnd && next.at >= step.at && step.is !== "")
            step.is = step.is.slice(0, next.at - step.at);
        else if (next.was === "" && next.at === end && step.is !== "" && next.is.indexOf("\n") < 0 && !(step.is.length > LONG && /\s$/.test(step.is)))
            step.is += next.is;
        else if (next.is === "" && step.is === "" && isEnd)
            step.was = next.was + step.was;
        else if (next.is === "" && step.is === "" && next.at === step.at)
            step.was += next.was;
        else
            return false;
        step.at = Math.min(step.at, next.at);
        step.after = next.after;
        return true;
    }
    // From `list` to the other one: the words `has` go, and the words `gets` come.
    function go(now, list, other, has, gets, places) {
        var step = list.pop();
        if (!step)
            return null;
        if (now.text.substr(step.at, step[has].length) !== step[has]) {
            // That can't be. But then nobody knows where anything is.
            past = [];
            coming = [];
            return null;
        }
        step.isOpen = false;
        other.push(step);
        return { text: now.text.slice(0, step.at) + step[gets] + now.text.slice(step.at + step[has].length), from: step[places][0], at: step[places][1] };
    }
    return {
        // After everything that somebody did. `isOwn` is for what is never one with the letters around
        // it: something pasted, a tick, a picture.
        did: function (old, now, time, isOwn) {
            if (old.text === now.text)
                return;
            var step = stepOf(old, now), before = past[past.length - 1];
            coming = [];
            if (!(before && before.isOpen && !isOwn && time - before.time < PAUSE && joins(before, step))) {
                past.push(before = step);
                past.splice(0, past.length - MANY);
            }
            before.isOpen = !isOwn;
            before.time = time;
            if (before.was === before.is)
                past.pop();
        },
        undo: function (now) { return go(now, past, coming, "is", "was", "before"); },
        redo: function (now) { return go(now, coming, past, "was", "is", "after"); },
        // Somebody else's words came in, as steps() in both.js says it. What was done here can still
        // be taken back, except in a line that they changed after it: that stays as they left it.
        theirs: function (steps) {
            var pass = function (list, has, gets, here, there, one) {
                var both = function (places) { return places.map(function (place) { return moved(place, one); }); };
                for (var n = list.length - 1; n >= 0; n--) {
                    var step = list[n], words = step[has], more = step[gets].length - words.length, end = step.at + words.length, until = one.at + one.cut;
                    if (one.at < end && until > step.at) {
                        // For the older ones both are one change now.
                        list.splice(n, 1);
                        one = { at: Math.min(one.at, step.at), cut: Math.max(until, end) - Math.min(one.at, step.at) + more,
                            put: words.slice(0, Math.max(0, one.at - step.at)) + one.put + (until < end ? words.slice(until - step.at) : "") };
                        continue;
                    }
                    step[here] = both(step[here]);
                    if (until <= step.at)
                        step.at += one.put.length - one.cut;
                    else
                        one = { at: one.at + more, cut: one.cut, put: one.put };
                    step[there] = both(step[there]);
                }
            };
            steps.forEach(function (one) {
                pass(past, "is", "was", "after", "before", one.lines);
                pass(coming, "was", "is", "before", "after", one.lines);
            });
        }
    };
}
