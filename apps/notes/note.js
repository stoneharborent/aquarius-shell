// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// note.js: what a note is, as a plain text file
// =============================================================================
// A note is Markdown, the same as in Writer and in Obsidian, so it can be read without
// us. Only what somebody changes here is written, and everything else in the file stays
// as it was, letter for letter. That goes for things we have never heard of, too.
//
// Plain JavaScript, so tests/notes-tests.mjs can run it. The window uses it, and so does
// worker.js. `kindOf(path)` says "image", "audio" or "video", as in miracle/places.js.
// =============================================================================
.pragma library

// --- links -------------------------------------------------------------------------------

// What lies beside a note is written in one of two ways: ![](Media/Tower.jpg), and in
// Obsidian and Writer also ![[Tower.jpg]]. Code comes first, because a link in it is none.
// (Asked for its source, Qt writes "\/" with one stroke too many, so there is none of those.)
var LINKS = new RegExp([
    /`[^`\n]*`/,
    /(!?)\[\[([^\]\n|#]*)(?:#[^\]\n|]*)?(?:\|([^\]\n]*))?\]\]/,
    /(!?)\[((?:[^\[\]\n\\]|\\.)*)\]\([ \t]*(<[^<>\n]*>|(?:[^()<> \t\r\n]|[ \t]+(?=[^ \t\r\n"')])|\([^()\n]*\))*)[ \t]*(?:"[^"\n]*"|'[^'\n]*')?[ \t]*\)/,
    /<?(https?:[/]{2}[^\s<>]+)>?/
].map(function (one) { return one.source; }).join("|"), "g");
var SCHEME = /^[a-z][a-z0-9+.-]+:/i;

// Every link in a text: { at, long, shown (it is a picture, not a word), words, target,
// wiki, far (not a file), from, to }. `from` and `to` are where the target stands.
function linksIn(text) {
    var all = String(text), out = [], found;
    LINKS.lastIndex = 0;
    while ((found = LINKS.exec(all))) {
        var one = { at: found.index, long: found[0].length, shown: found[1] === "!" || found[4] === "!", words: "", target: "", wiki: false, far: false };
        if (found[2] !== undefined) {
            one.wiki = true;
            one.target = found[2].trim();
            one.words = found[3] !== undefined ? found[3] : one.shown ? "" : one.target;
            one.from = found.index + found[1].length + 2;
            one.to = one.from + found[2].length;
        } else if (found[6] !== undefined) {
            one.words = found[5];
            one.from = found.index + found[0].indexOf(found[6], found[4].length + found[5].length + 3);
            one.to = one.from + found[6].length;
            one.target = found[6].replace(/^<(.*)>$/, "$1");
            // An address stays as it is, everything else is a path.
            one.far = SCHEME.test(one.target);
            if (!one.far)
                one.target = unsign(one.target);
        } else if (found[7] !== undefined) {
            // What ends a sentence doesn't belong to it: "see https://frame.io."
            var url = found[7].replace(/[.,;:!?'"*]+$/, "");
            while (/\)$/.test(url) && url.split(")").length > url.split("(").length)
                url = url.slice(0, -1).replace(/[.,;:!?'"*]+$/, "");
            if (found[0].charAt(0) !== "<")
                one.long = url.length;
            one.from = found.index + found[0].indexOf(url);
            one.to = one.from + url.length;
            one.target = url;
            one.far = true;
        } else {
            continue;
        }
        out.push(one);
    }
    return out;
}
// "The%20tower.jpg" and back. What isn't written that way is left alone.
function unsign(path) {
    try {
        return decodeURIComponent(path);
    } catch (error) {
        return path;
    }
}
function sign(path) {
    return String(path).replace(/[%\s()<>#?\\"'\[\]]/g, function (letter) {
        return /[()']/.test(letter) ? "%" + letter.charCodeAt(0).toString(16) : encodeURIComponent(letter);
    });
}
function isWeb(target) {
    return /^https?:\/\//i.test(target);
}
// Lets every link to a file point somewhere else: `how(path)` gives the new path, or
// nothing if it stays.
function relink(text, how) {
    var all = String(text), out = "", last = 0;
    pieces(all).reduce(function (start, piece) {
        if (piece.kind !== "code" && piece.kind !== "top")
            linksIn(piece.raw).forEach(function (link) {
                var next = link.far || link.target === "" ? undefined : how(link.target, link.wiki);
                if (next === undefined || next === link.target)
                    return;
                out += all.slice(last, start + link.from) + (link.wiki ? next : sign(next));
                last = start + link.to;
            });
        return start + piece.raw.length;
    }, 0);
    return out + all.slice(last);
}
// A row for a picture, a sound or a clip.
function show(path, words) {
    return "![" + String(words || "").replace(/[\[\]\\\n]/g, " ") + "](" + sign(path) + ")";
}

// --- pieces ---------------------------------------------------------------------------------

// What other apps write down above a note, between two lines "---". Gives how many lines
// that is. It is a list like "title: The tower", and words between two lines that somebody
// drew across are none.
function topOf(lines) {
    if (lines.length < 2 || lines[0].trim() !== "---")
        return 0;
    for (var at = 1, isList = false; at < lines.length; at++) {
        if (lines[at].trim() === "---")
            return isList ? at + 1 : 0;
        if (/^[^\s#:-][^:]*:(?:\s|$)/.test(lines[at]))
            isList = true;
        else if (!/^(?:\s|[#\]}-]|$)/.test(lines[at]))
            return 0;
    }
    return 0;
}
// { title: "The tower at night", created: "2026-12-28T18:31" }, for the simple ones. Lists
// and everything deeper are for the app that wrote them.
function factsOf(top) {
    var out = {};
    String(top).split(/\r?\n/).forEach(function (line) {
        var found = /^([A-Za-z0-9_-]+)[ \t]*:[ \t]*(.*?)[ \t]*$/.exec(line), key = found ? found[1].toLowerCase() : "";
        if (found && out[key] === undefined)
            out[key] = found[2].replace(/^(["'])(.*)\1$/, "$2");
    });
    return out;
}

// The text in pieces. One behind the other they are the whole text again, and so
// somebody can change one of them without touching the others. Each is { kind, raw }, and:
//
//   "top"      what stands above the note, see factsOf()
//   "heading"  { head, words, tail }
//   "todo"     { head, words, tail, done }
//   "words"    { head, words, tail }           a paragraph, or the rows of a list
//   "image" "audio" "video" "other"  { path, words }    a file that is shown there
//   "page"     { url, words }                  a website on a line of its own
//   "space" "code"
//
// `head`, `words` and `tail` are together what `raw` is.
function pieces(text, kindOf) {
    var lines = String(text).match(/[^\n]*\n|[^\n]+$/g) || [], out = [], at = topOf(lines), found, until, open = {};
    // Where code that begins here ends. If it doesn't, it is none, or everything below would turn
    // into code while somebody types the first three signs.
    var endOf = function (from, fence) {
        var sign = fence.charAt(0), closed = new RegExp("^ {0,3}" + sign + "{" + fence.length + ",}[ \\t]*\\r?\\n?$");
        if (fence.length >= open[sign])
            return -1;
        for (var until = from + 1; until < lines.length; until++)
            if (closed.test(lines[until]))
                return until;
        open[sign] = fence.length;
        return -1;
    };
    if (at > 0)
        out.push({ kind: "top", raw: lines.slice(0, at).join("") });
    for (; at < lines.length; at++) {
        var line = lines[at], end = /\r?\n$/.exec(line), tail = end ? end[0] : "", bare = line.slice(0, line.length - tail.length);
        var before = out[out.length - 1] || { kind: "" };
        if ((found = /^ {0,3}(`{3,}(?!.*`)|~{3,})/.exec(bare)) && (until = endOf(at, found[1])) > 0) {
            out.push({ kind: "code", raw: lines.slice(at, until + 1).join("") });
            at = until;
        } else if (/^\s*$/.test(bare)) {
            if (before.kind === "space")
                before.raw += line;
            else
                out.push({ kind: "space", raw: line });
        } else if ((found = /^( {0,3}#{1,6}[ \t]+)(.*?)([ \t]+#+[ \t]*|[ \t]*)$/.exec(bare))) {
            out.push({ kind: "heading", raw: line, head: found[1], words: found[2], tail: found[3] + tail });
        } else if ((found = /^([ \t]*(?:>[ \t]*)*(?:[-*+]|\d{1,9}[.)])[ \t]+\[([ xX])\](?:[ \t]+|$))(.*)$/.exec(bare))) {
            out.push({ kind: "todo", raw: line, head: found[1], words: found[3], tail: tail, done: found[2] !== " " });
        } else if ((found = alone(bare, kindOf))) {
            found.raw = line;
            out.push(found);
        } else if (before.kind === "words") {
            before.words += before.tail + bare;
            before.tail = tail;
            before.raw += line;
        } else {
            out.push({ kind: "words", raw: line, head: "", words: bare, tail: tail });
        }
    }
    return out;
}
// A line with nothing but one file or one website in it.
function alone(line, kindOf) {
    var text = line.trim(), links = /^[!\[<h]/i.test(text) ? linksIn(text) : [];
    if (links.length !== 1 || links[0].at !== 0 || links[0].long !== text.length)
        return null;
    if (isWeb(links[0].target))
        return { kind: "page", url: links[0].target, words: plain(links[0].words) };
    return links[0].shown ? { kind: kindOf ? kindOf(links[0].target) : "other", path: links[0].target, words: plain(links[0].words) } : null;
}
function join(all) {
    return all.map(function (piece) { return piece.raw; }).join("");
}
// Ticks a to-do, or not. `which` counts from the first one in the note.
function tick(text, which, done) {
    var at = 0;
    return pieces(text).map(function (piece) {
        if (piece.kind !== "todo" || at++ !== which)
            return piece.raw;
        return piece.head.replace(/\[[ xX]\]/, done ? "[x]" : "[ ]") + piece.words + piece.tail;
    }).join("");
}

// --- what is in it, in a few words ------------------------------------------------------------

// Without the signs that only say how something looks.
function plain(text) {
    var all = String(text), out = "", last = 0;
    linksIn(all).forEach(function (link) {
        out += all.slice(last, link.at) + (link.words || (link.shown ? "" : link.target));
        last = link.at + link.long;
    });
    // "\\*" is a star and no sign. Until the signs are gone, it is a letter that nobody uses.
    return (out + all.slice(last)).replace(/\\([\\`*_{}\[\]()#+.!~=|>-])/g, function (both, letter) {
        return String.fromCharCode(0xe000 + letter.charCodeAt(0));
    }).split(/\r?\n/).map(function (line) {
        return line.replace(/^[ \t]*(?:>[ \t]?)+/, "").replace(/^[ \t]*(?:#{1,6}|[-*+]|\d{1,9}[.)])[ \t]+(?:\[.\][ \t]+)?/, "")
            .replace(/`([^`]*)`/g, "$1")
            .replace(/(\*{1,3}|~~|==)(?=\S)(.*?\S)\1/g, "$2").replace(/(\*{1,3}|~~|==)(?=\S)(.*?\S)\1/g, "$2")
            .replace(/(^|[^A-Za-z0-9_])(_{1,3})(?=\S)(.*?\S)\2(?![A-Za-z0-9_])/g, "$1$3")
            .replace(/[ \t]+/g, " ").trim();
    }).join("\n").replace(/[\ue000-\ue07f]/g, function (letter) { return String.fromCharCode(letter.charCodeAt(0) - 0xe000); }).trim();
}
// { title, first, todo: [done, all], images, audios, videos, pages, made }. A thought that
// was just typed has no title, and then `first` is how it begins. `made` is a moment in
// milliseconds if the note says so itself, else 0.
function about(text, name, kindOf) {
    var out = { title: "", first: "", todo: [0, 0], images: [], audios: [], videos: [], pages: [], made: 0 };
    var facts = {}, begun = false;
    pieces(text, kindOf).forEach(function (piece) {
        if (piece.kind === "top") {
            facts = factsOf(piece.raw);
            out.title = facts.title || "";
            out.made = momentOf(facts.created || facts.date || "");
            return;
        }
        if (piece.kind === "space" || piece.kind === "code" || piece.kind === "heading" && plain(piece.words) === "")
            return;
        if (piece.kind === "heading" && !begun)
            out.title = out.title || plain(piece.words);
        else if (out.first === "" && (piece.kind === "words" || piece.kind === "todo" || piece.kind === "heading"))
            out.first = plain(piece.words).split("\n").filter(function (line) { return line !== ""; })[0] || "";
        else if (out.first === "" && piece.kind === "page")
            out.first = piece.words || siteOf(piece.url);
        begun = true;
        if (piece.kind === "todo") {
            out.todo[1]++;
            out.todo[0] += piece.done ? 1 : 0;
        }
        linksIn(piece.raw).forEach(function (link) {
            var list = isWeb(link.target) ? out.pages : link.shown && kindOf ? out[kindOf(link.target) + "s"] : null;
            if (list && list.indexOf(link.target) < 0)
                list.push(link.target);
        });
    });
    var stem = stemOf(name || "");
    if (out.title === "" && stem !== "" && !isMade(stem, out.first))
        out.title = stem;
    return out;
}
function siteOf(url) {
    return String(url).replace(/^https?:\/\/(?:www\.)?/i, "").replace(/[\/?#].*$/, "");
}
function momentOf(text) {
    var day = /^(\d{4})-(\d\d?)-(\d\d?)$/.exec(String(text).trim());
    var found = day ? new Date(+day[1], day[2] - 1, +day[3]).getTime() : Date.parse(String(text).trim().replace(/^(\S+) (?=\d)/, "$1T"));
    return found > 0 ? found : 0;
}

// Is all of this in it? Capitals and accents don't matter. `wanted` is what somebody typed,
// `title` and `words` are plain. Gives null, or the first line that has the most of it, as far as
// somebody wants to read there: { line, marks: [[from, to]], inTitle }. `line` is "" if the title
// has all.
function seek(wanted, title, words) {
    var parts = bare(wanted).split(/\s+/).filter(function (part) { return part !== ""; }), inTitle = bare(title), inWords = bare(words);
    if (parts.length === 0 || !parts.every(isIn(inTitle + "\n" + inWords)))
        return null;
    if (parts.every(isIn(inTitle)))
        return { line: "", marks: [], inTitle: true };
    var best = 0, most = 0;
    inWords.split("\n").forEach(function (line, at) {
        var some = parts.filter(isIn(line)).length;
        if (some > most) {
            most = some;
            best = at;
        }
    });
    var line = String(words).split("\n")[best], marks = marksIn(line, parts), from = 0, to = line.length;
    if (line.length > LONG) {
        // It begins and ends with a whole word, a little before the first mark.
        from = marks[0][0] > EARLY ? line.lastIndexOf(" ", marks[0][0] - EARLY) + 1 || marks[0][0] : 0;
        to = from + LONG >= line.length ? line.length : Math.max(line.lastIndexOf(" ", from + LONG), marks[0][1]);
    }
    var head = from > 0 ? "\u2026" : "";
    return { line: head + line.slice(from, to) + (to < line.length ? "\u2026" : ""), inTitle: false,
        marks: marks.filter(function (mark) { return mark[0] < to; }).map(function (mark) { return [mark[0] - from + head.length, Math.min(mark[1], to) - from + head.length]; }) };
}
var LONG = 160, EARLY = 40;
function isIn(text) {
    return function (part) { return text.indexOf(part) >= 0; };
}
function bare(text) {
    return String(text).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}
// Where the parts are in a line. Without its accents a line can be shorter, so every letter
// has to say where it was. The simple ones stay as long as they are.
function marksIn(line, parts) {
    var text = bare(line), from = [], marks = [], last = 0;
    String(line).replace(/[\ud800-\udbff][\udc00-\udfff]|[^\u0000-\u007f]/g, function (letter, at) {
        for (; last < at; last++)
            from.push(last);
        for (var n = bare(letter).length; n > 0; n--)
            from.push(at);
        last = at + letter.length;
        return letter;
    });
    for (; last <= String(line).length; last++)
        from.push(last);
    parts.forEach(function (part) {
        for (var at = text.indexOf(part); at >= 0; at = text.indexOf(part, at + part.length))
            marks.push([from[at], from[at + part.length]]);
    });
    marks.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    // Two that touch are one.
    return marks.reduce(function (out, mark) {
        var last = out[out.length - 1];
        if (last && mark[0] <= last[1])
            last[1] = Math.max(last[1], mark[1]);
        else
            out.push(mark);
        return out;
    }, []);
}

// --- its name -----------------------------------------------------------------------------------

function isNote(name) {
    return /^[^.].*\.md$/i.test(String(name).split("/").pop());
}
function stemOf(name) {
    return String(name).split("/").pop().replace(/\.md$/i, "");
}
// What the file of a note is called: its title, or how it begins. Every drive has to be
// able to keep that name, and links in other notes have to find it.
function nameFor(words) {
    // A picture letter is two in a row, and may not be cut in half.
    var line = plain(words).split("\n")[0], letters = line.match(/[\ud800-\udbff][\udc00-\udfff]|[^]/g) || [];
    if (letters.length > 60) {
        // The first sentence, if it isn't too short, or else as many words as fit.
        var short = letters.slice(0, 60).join(""), sentence = /^.{14,}?[.!?](?= )/.exec(short), space = short.lastIndexOf(" ");
        line = sentence ? sentence[0] : space > 20 ? short.slice(0, space) : short;
    }
    return line.normalize("NFC").replace(/(\d) ?: ?(?=\d)/g, "$1.").replace(/\s*:(?=\s|$)/g, ",").replace(/[:\/\\|]/g, "-")
        .replace(/[?"<>*#^\[\]\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").replace(/^[. ]+|[. ,!;-]+$/g, "") || "Note";
}
// Was this name made from these words? Then it goes along when they change. A name that
// somebody gave to the file stays. "Tower 2" is the second one that begins like that, and
// one without any words is called like its moment: "2026-12-28 18.31".
function isMade(stem, words) {
    if (/^\d{4}-\d\d-\d\d \d\d\.\d\d( \d+)?$/.test(stem))
        return true;
    var made = nameFor(words).toLowerCase(), name = String(stem).normalize("NFC").toLowerCase();
    return words !== "" && (name === made || name.indexOf(made) === 0 && /^ \d+$/.test(name.slice(made.length)));
}
