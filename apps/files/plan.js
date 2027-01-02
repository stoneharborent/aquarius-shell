// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// plan.js: everything Files has to work out before it shows or moves something
// =============================================================================
// The order of files, what is chosen, names that are still free, what a clip says
// about itself. Plain JavaScript, so tests/files-tests.mjs can run it. The window
// uses it, and so does worker.js.
// =============================================================================
.pragma library

// --- what something is ---------------------------------------------------------

// The folders of a project get a drawing after what they are called.
var SIGNS = [
    ["film", /foot|clip|film|video|movie|rushes|dailies|\bcam(era)?\b|b-?roll|a-?roll/i],
    ["video", /channel|youtube|vlog|\breels?\b|\bshorts\b/i],
    ["sound", /sound|audio|music|\bsfx\b|\bvo\b|voice|score/i],
    ["download", /export|render|deliver|master|output|final/i],
    ["photo", /photo|still|image|picture|thumb|poster|art/i],
    ["book", /\b(worlds?|books?|novels?|lore|manuscripts?)\b/i],
    ["page", /script|doc|note|story|writing|draft|paper|text|screenplay/i]
];
function signOf(name) {
    for (var at = 0; at < SIGNS.length; at++)
        if (SIGNS[at][1].test(String(name)))
            return SIGNS[at][0];
    return "folder";
}
function glyphOf(file) {
    if (file.folder)
        return isClip(file) ? "film" : "folder";
    return { video: "video", image: "photo", audio: "sound", zip: "box" }[file.kind] || "page";
}
// A RED camera writes one clip as a folder with several pieces in it.
function isClip(file) {
    return file.folder ? /\.rdc$/i.test(file.name) : file.kind === "video";
}
var RAW = /\.(r3d|nev|braw|crm|mov|mxf)$/i;
// Next to a clip in the camera's own format lies a small one that every computer
// can play. These are the names it can have, without its folder.
function smallOnes(name) {
    if (!RAW.test(name))
        return [];
    var first = name.replace(/\.[^.]+$/, ""), out = [];
    ["", "Proxy/", "proxy/", "Proxies/"].forEach(function (folder) {
        ["MP4", "mp4", "MOV", "mov"].forEach(function (end) {
            if (folder + first + "." + end !== name)
                out.push(folder + first + "." + end);
        });
    });
    return out;
}

// What they are together: "clips", "photos", "sounds", "folders", "files", or
// "things" if there are folders among them.
function wordFor(files) {
    var words = files.map(function (file) {
        return isClip(file) ? "clips" : file.folder ? "folders" : { image: "photos", audio: "sounds" }[file.kind] || "files";
    });
    if (words.every(function (word) { return word === words[0]; }))
        return words[0] || "files";
    return words.indexOf("folders") >= 0 ? "things" : "files";
}
// Whether one app can take all of these at once: a .mov and an .mp4 can go to Editor
// together, a script and a PDF can't.
function alike(files) {
    function end(file) { return String(file.name).replace(/^.*\./, "").toLowerCase(); }
    return /^(clips|photos|sounds)$/.test(wordFor(files)) || files.every(function (file) { return end(file) === end(files[0]); });
}

// --- how it is written ------------------------------------------------------------

// Counted in thousands, the way the makers of drives and cards do.
function sizeText(bytes) {
    var units = ["bytes", "KB", "MB", "GB", "TB", "PB"], n = Math.max(0, Number(bytes) || 0), at = 0;
    while (n >= 999.5 && at < units.length - 1) {
        n /= 1000;
        at++;
    }
    if (at === 0)
        return n === 1 ? "1 byte" : n + " bytes";
    return (n < 9.95 ? n.toFixed(1).replace(/\.0$/, "") : String(Math.round(n))) + " " + units[at];
}
function two(n) {
    return (n < 10 ? "0" : "") + n;
}
// 0:18, 12:04 or 1:02:10
function lengthText(seconds) {
    var all = Math.max(0, Math.round(Number(seconds) || 0)), hours = Math.floor(all / 3600), minutes = Math.floor(all / 60) % 60;
    return (hours > 0 ? hours + ":" + two(minutes) : minutes) + ":" + two(all % 60);
}
// "24000/1001" is 23.98.
function rateOf(text) {
    var parts = String(text).split("/"), rate = Number(parts[0]) / Number(parts[1] || 1);
    return rate > 0 && rate < 2000 ? rate : 0;
}
function rateText(rate) {
    return rate > 0 ? String(Math.round(rate * 100) / 100) : "";
}
// The way people who film say it: "4K, 23.98". A photo keeps its numbers.
function pictureText(width, height, rate) {
    var long = Math.max(width, height), short = Math.min(width, height);
    if (!(short > 0))
        return "";
    var name = rate > 0 ? { 1920: "1080p", 1280: "720p", 2048: "2K" }[long] : "";
    if (rate > 0 && long >= 2560)
        name = long < 3000 ? String(Math.round(long / 100) / 10) + "K" : Math.round(long / 1000) + "K";
    if (name === "1080p" && short !== 1080 || name === "720p" && short !== 720)
        name = "";
    return (name || width + " x " + height) + (rate > 0 ? ", " + rateText(rate) : "");
}
// "NIKON ZR" is a ZR and "KOMODO-X" is a Komodo-X.
function cameraText(model) {
    var name = String(model || "").replace(/\u0000/g, "").trim()
        .replace(/^(nikon|canon|sony|fujifilm|panasonic|red|blackmagic|olympus|leica|apple|gopro|dji)( corporation| design)?[\s_]+/i, "");
    return name.replace(/[A-Z]{4,}/g, function (word) { return word[0] + word.slice(1).toLowerCase(); });
}
// Only if its name says so: "Scene 4, take 3" and "S04_T03", but not "S01E02".
function sceneOf(name) {
    var text = String(name).replace(/\.[^.\s]{1,5}$/, "");
    var scene = /(?:^|[^a-z])(?:scene|sc)[\s_.-]*0*(\d{1,3}[a-z]?)(?![a-z0-9])/i.exec(text);
    var take = /(?:^|[^a-z])(?:take|tk)[\s_.-]*0*(\d{1,3})(?!\d)/i.exec(text);
    if (!scene || !take) {
        var both = /(?:^|[^a-z0-9])s(?:c|cene)?[\s_.-]?0*(\d{1,3}[a-z]?)[\s_.-]*t(?:k|ake)?[\s_.-]?0*(\d{1,3})(?![a-z0-9])/i.exec(text);
        return both ? { scene: both[1].toUpperCase(), take: both[2] } : { scene: scene ? scene[1].toUpperCase() : "", take: "" };
    }
    return { scene: scene[1].toUpperCase(), take: take[1] };
}
// Without its ending, when the picture and the length say that already.
function shortName(file) {
    return file.folder || !file.kind || file.kind === "other" || file.kind === "zip" ? file.name : file.name.replace(/(.)\.[A-Za-z0-9]{1,5}$/, "$1");
}
// Where a file of Miracle Drive stands, as a small sign: an arrow down for what is only there,
// up for what isn't there yet, and a ring that fills while it is on its way. `part` is how
// far that is, or -1 for no ring. What is in step has none, and neither has a folder of which
// only some isn't here.
function signFor(mark) {
    var state = mark ? mark.state : "", part = mark && mark.totalBytes > 0 && mark.doneBytes >= 0 ? Math.min(1, mark.doneBytes / mark.totalBytes) : -1;
    var glyph = { away: "get", coming: "get", noRoom: "get", sending: "send", edited: "send", waiting: "lock", never: "alert" }[state];
    return glyph ? { glyph: glyph, part: state === "coming" || state === "sending" ? part : -1, warns: state === "noRoom" || state === "never" } : null;
}
// How clear its picture is: what isn't here can be seen through.
function seenOf(file, mark) {
    return !file.away ? 1 : mark && mark.state === "coming" ? 0.72 : 0.4;
}
// What Miracle Drive could do with these: bring them here, let them go, or both.
function choicesFor(marks) {
    var states = marks.map(function (mark) { return mark ? mark.state : ""; });
    return {
        bring: states.some(function (state) { return state === "away" || state === "partly"; }),
        let: states.some(function (state) { return ["away", "leaving", "never"].indexOf(state) < 0; })
    };
}
// How long it still takes, from what is done after so many seconds.
function timeLeft(done, all, seconds) {
    return done > 0 && seconds >= 3 && all > done ? (all - done) * seconds / done : 0;
}

// --- the order ------------------------------------------------------------------------

// Capitals and accents make no difference.
function plainKey(name) {
    return String(name).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}
// "Clip 9" comes before "Clip 10". The part of Qt that runs this can't do that
// by itself.
function sortKey(name) {
    return plainKey(name).replace(/\d+/g, function (number) {
        var plain = number.replace(/^0+(?=\d)/, "");
        return ("000000000000000000" + plain).slice(-Math.max(18, plain.length));
    });
}
// `by` is "name", "new", "size", "kind" or "length". Folders always come first.
// `turned` turns it round, and `lengthOf(file)` is only asked for the last one.
function order(files, by, turned, lengthOf) {
    var way = turned ? -1 : 1;
    return files.map(function (file) {
        var value = by === "new" ? -file.changed : by === "size" ? -(file.size || 0) : by === "length" ? -(lengthOf(file) || 0)
            : by === "kind" ? (/\.([a-z0-9]{1,8})$/i.exec(file.name) || ["", ""])[1].toLowerCase() : 0;
        return { file: file, value: file.folder && by !== "new" ? 0 : value, key: sortKey(file.name) };
    }).sort(function (a, b) {
        if (a.file.folder !== b.file.folder)
            return a.file.folder ? -1 : 1;
        if (a.value !== b.value)
            return a.value < b.value ? -way : way;
        var same = by === "name" ? way : 1;
        return a.key < b.key ? -same : a.key > b.key ? same : a.file.name < b.file.name ? -1 : a.file.name > b.file.name ? 1 : 0;
    }).map(function (one) { return one.file; });
}

// --- choosing ---------------------------------------------------------------------------

// `paths` is what is shown, in that order. `how` is "only", "also" (Control) or
// "until" (Shift): everything from `from` up to here.
function pick(paths, chosen, from, path, how) {
    if (how === "also")
        return { chosen: chosen.indexOf(path) >= 0 ? chosen.filter(function (one) { return one !== path; }) : chosen.concat([path]), from: path };
    var start = paths.indexOf(from), end = paths.indexOf(path);
    if (how === "until" && start >= 0 && end >= 0)
        return { chosen: paths.slice(Math.min(start, end), Math.max(start, end) + 1), from: from };
    return { chosen: [path], from: path };
}
// Where an arrow key goes in rows of `across`. `page` is how many rows are seen.
function step(at, way, across, count, page) {
    if (count === 0)
        return -1;
    if (way === "first" || at < 0 && way !== "last")
        return 0;
    if (way === "last")
        return count - 1;
    var by = { left: -1, right: 1, up: -across, down: across, above: -across * page, below: across * page }[way];
    var to = at + by;
    if (way === "left" || way === "right")
        return Math.max(0, Math.min(count - 1, to));
    if (to < 0)
        return way === "above" ? at % across : at;
    if (to < count)
        return to;
    // Nothing straight below, but there is a last row that isn't full.
    return Math.floor(at / across) < Math.floor((count - 1) / across) ? count - 1 : at;
}
// Typing goes to a name that begins like that, and the same letter again to the
// next one.
function jump(names, typed, at) {
    var keys = names.map(plainKey), text = plainKey(typed);
    var search = function (wish, from) {
        for (var n = 0; n < keys.length; n++)
            if (keys[(from + n) % keys.length].indexOf(wish) === 0)
                return (from + n) % keys.length;
        return -1;
    };
    if (text === "")
        return -1;
    var found = search(text, text.length > 1 ? Math.max(0, at) : at + 1);
    return found < 0 && /^(.)\1+$/.test(text) ? search(text[0], at + 1) : found;
}
// The tiles that a frame drawn with the mouse touches. All in points, measured
// from the first tile.
function framed(x1, y1, x2, y2, across, cellWidth, cellHeight, tileWidth, tileHeight, count) {
    var left = Math.min(x1, x2), right = Math.max(x1, x2), top = Math.min(y1, y2), bottom = Math.max(y1, y2), out = [];
    var first = Math.max(0, Math.floor(top / cellHeight)), last = Math.floor(bottom / cellHeight);
    for (var row = first; row <= last; row++) {
        if (row * cellHeight + tileHeight < top)
            continue;
        for (var column = 0; column < across; column++) {
            var x = column * cellWidth, at = row * across + column;
            if (at < count && x <= right && x + tileWidth >= left)
                out.push(at);
        }
    }
    return out;
}

// The rows of a list that such a frame touches, measured from the first one.
function rowsIn(y1, y2, high, count) {
    var out = [], last = Math.min(count - 1, Math.floor(Math.max(y1, y2) / high));
    for (var at = Math.max(0, Math.floor(Math.min(y1, y2) / high)); at <= last; at++)
        out.push(at);
    return out;
}
// How far up and how far down a list can go, with the air around it.
function ends(list) {
    var first = list.originY - list.topMargin;
    return [first, Math.max(first, list.originY + list.contentHeight + list.bottomMargin - list.height)];
}
// Brings one of them into view and moves no further than it has to. Behind the first and
// the last row nothing comes any more, and there that can be seen.
function bring(list, at, across, contain) {
    var last = list.count - 1;
    list.positionViewAtIndex(at, contain);
    if (at < across)
        list.contentY = ends(list)[0];
    else if (Math.floor(at / across) === Math.floor(last / across))
        list.contentY = ends(list)[1];
}
// Where a strip as long as `all` has to stand behind a window as wide as `room`, so that
// everything from `left` to `right` can be seen. It moves no further than it has to, and
// when there isn't room for all of that, the left side counts.
function slid(now, room, all, left, right) {
    return Math.max(0, Math.min(Math.min(Math.max(now, right - room), left), all - room));
}

// --- where things are -----------------------------------------------------------------------

function nameOf(path) {
    return String(path).replace(/\/+$/, "").split("/").pop();
}
// Above the top there is nothing. The Trash writes its own with three lines: "trash:///".
function parentOf(path) {
    var top = /^trash:/.test(path) ? 9 : 1, text = String(path).replace(/\/+$/, "");
    return text.length < top ? String(path) : text.slice(0, Math.max(top, text.lastIndexOf("/")));
}
function isInside(path, folder) {
    return path === folder || String(path).indexOf(String(folder).replace(/\/+$/, "") + "/") === 0;
}
// The drive that a folder is on, by where the system puts them: "T7 Shield".
function driveIn(path) {
    return (/^\/run\/media\/[^/]+\/([^/]+)/.exec(String(path)) || ["", ""])[1];
}
// The way from a place down to a folder: [{ name, folder }], the place first.
// `known` is [{ name, folder }], and the place that lies nearest counts.
function trail(folder, known) {
    var root = known.filter(function (one) { return one.folder && isInside(folder, one.folder); })
        .sort(function (a, b) { return b.folder.length - a.folder.length; })[0];
    var out = [root ? { name: root.name, folder: root.folder } : { name: "", folder: "/" }];
    var at = out[0].folder;
    String(folder).slice(at.length).split("/").filter(function (part) { return part !== ""; }).forEach(function (part) {
        at += (/\/$/.test(at) ? "" : "/") + part;
        out.push({ name: part, folder: at });
    });
    return out;
}
// The folders that stand beside each other in columns: from the first one down to
// `folder`, and then the one that is open from there, "" for none.
function columns(first, folder, into) {
    return trail(folder, [{ name: "", folder: first }]).map(function (one) { return one.folder; }).concat(into ? [into] : []);
}
// What can go to a folder. Nothing goes into itself, and moving something to
// where it already is does nothing.
function goingTo(files, folder, copying) {
    return files.filter(function (path) {
        return !isInside(folder, path) && (copying || parentOf(path) !== folder);
    });
}

// "Tower.mov" and then "Tower 2.mov". A name that ends in a number counts on, but
// "Scene 4.mov" doesn't turn into "Scene 5.mov": that would say something else.
// What is copied beside itself is a "Tower copy.mov". `twin` is how that is said:
// "%1 copy".
function freeName(name, folder, isTaken, twin) {
    if (!isTaken(name))
        return name;
    var end = folder ? "" : (/(?:.)(\.tar\.[a-z0-9]{1,4}|\.[A-Za-z0-9]{1,8})$/.exec(name) || ["", ""])[1];
    var first = name.slice(0, name.length - end.length);
    if (twin) {
        // A copy of a copy is one more of the first.
        var around = twin.split("%1"), plain = first.replace(/ \d+$/, ""), rest = plain.length - around[1].length;
        first = plain.indexOf(around[0]) === 0 && rest > 0 && plain.lastIndexOf(around[1]) === rest ? plain : around.join(first);
        if (!isTaken(first + end))
            return first + end;
    }
    for (var n = 2; ; n++)
        if (!isTaken(first + " " + n + end))
            return first + " " + n + end;
}
// The part of a name that is chosen when somebody renames it.
function wordsOf(name, folder) {
    var end = folder ? null : /(.)\.[A-Za-z0-9]{1,8}$/.exec(name);
    return end ? end.index + 1 : name.length;
}
// What is wrong with a name, or "". `taken` says that something has it already.
function wrongName(name, taken) {
    var text = String(name).trim();
    if (text === "")
        return "empty";
    if (text === "." || text === ".." || text.indexOf("/") >= 0)
        return "sign";
    if (unescape(encodeURIComponent(text)).length > 255)
        return "long";
    return taken ? "taken" : "";
}

// Most drives and cards can't have all the signs in a name that we can.
function nameOnDrive(name) {
    return String(name).replace(/[:?"<>|*\\\/]/g, "-").replace(/[. ]+$/, "") || "-";
}
// The folders of a project in the order the work goes, and then all the others.
function projectOrder(rows) {
    var line = ["film", "video", "sound", "page", "book", "photo", "folder", "download"];
    return rows.map(function (row) { return { row: row, at: line.indexOf(signOf(row.name)), key: sortKey(row.name) }; })
        .sort(function (a, b) { return a.at - b.at || (a.key < b.key ? -1 : 1); }).map(function (one) { return one.row; });
}
// Is it a card from a camera? By the folders that lie on top of it: "RED",
// "Nikon", "Camera" or "". Offload in aquarius-os (aq_ingest) knows them by the
// same names, and has to be able to copy whatever is called a card here.
function cardIn(folders) {
    var all = folders.map(function (name) { return String(name).toUpperCase(); });
    if (all.some(function (name) { return /\.RDM$/.test(name); }))
        return "RED";
    if (all.some(function (name) { return name.indexOf("NIKON") === 0; }))
        return "Nikon";
    return all.indexOf("DCIM") >= 0 || all.indexOf("PRIVATE") >= 0 ? "Camera" : "";
}
// A drive without a name of its own is called "64 GB Volume". "" lets the window
// find a better word for it.
function driveName(name, card) {
    var text = String(name || "").trim();
    return /^[\d.,]+ ?[kKMGTP]?i?B (Volume|Drive|Medium|Media|Partition|Filesystem|Encrypted)$/i.test(text) || card && /^(NO NAME|UNTITLED)$/i.test(text) ? "" : text;
}

// --- undoing -------------------------------------------------------------------------------------
// Whatever Files does is written down in steps: ["made", path], ["moved", from, to]
// and ["binned", path, where it was]. This gives what has to be done to go back:
// ["bin", path], ["move", from, to] and ["restore", path], the last one first.
function opposite(steps) {
    return steps.slice().reverse().map(function (step) {
        return step[0] === "moved" ? ["move", step[2], step[1]] : step[0] === "made" ? ["bin", step[1]] : ["restore", step[1], step[2]];
    });
}

// --- what a camera writes into a clip -------------------------------------------------------------
// `read(from, count)` gives bytes of the file, fewer at its end.

function number(bytes, at, count) {
    var out = 0;
    for (var n = 0; n < count; n++)
        out = out * 256 + (bytes[at + n] || 0);
    return out;
}
function letters(bytes, at, count) {
    var out = "";
    for (var n = 0; n < count && bytes[at + n]; n++)
        out += String.fromCharCode(bytes[at + n]);
    return out;
}
// A MOV or MP4 is boxes in boxes: a length, four letters, and what is inside.
// The way is a list like ["moov", "udta"]. Gives [from, until] or null.
function box(read, from, until, way) {
    for (var count = 0; from + 8 <= until && count < 4000; count++) {
        var head = read(from, 16), size = number(head, 0, 4), skip = 8;
        if (head.length < 8)
            return null;
        if (size === 1) {
            size = number(head, 8, 8);
            skip = 16;
        } else if (size === 0) {
            size = until - from;
        }
        if (size < skip)
            return null;
        if (letters(head, 4, 4) === way[0])
            return way.length === 1 ? [from + skip, Math.min(until, from + size)] : box(read, from + skip, Math.min(until, from + size), way.slice(1));
        from += size;
    }
    return null;
}
// Nikon notes the camera and the moment in a box of its own.
function nikonFacts(read, length) {
    var found = box(read, 0, length, ["moov", "udta", "NCDT", "NCTG"]);
    if (!found || found[1] - found[0] > 1000000)
        return {};
    var bytes = read(found[0], found[1] - found[0]), out = {}, each = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];
    for (var at = 0; at + 8 < bytes.length;) {
        var tag = number(bytes, at, 4), size = number(bytes, at + 6, 2) * (each[number(bytes, at + 4, 2)] || 0);
        at += 8;
        if (size === 0 || at + size > bytes.length)
            break;
        if (tag === 2)
            out.camera = letters(bytes, at, size).trim();
        else if (tag === 0x12)
            out.shot = letters(bytes, at, size);
        at += size;
    }
    return out;
}
// The first block of an R3D says how large the picture is and what filmed it.
function redFacts(read) {
    var start = read(0, 8), size = number(start, 0, 4);
    if (letters(start, 4, 4) !== "RED2" || size < 0x60 || size > 1000000)
        return {};
    var bytes = read(0, size), at = 0x44 + bytes[0x40] * 0x18;
    var out = { width: number(bytes, 0x4c, 4), height: number(bytes, 0x50, 4) };
    if (number(bytes, 0x56, 2) > 0)
        out.rate = number(bytes, 0x58, 4) / number(bytes, 0x56, 2);
    var end = Math.min(bytes.length, at + 2 + number(bytes, at, 2));
    for (at += 2; at + 4 <= end;) {
        var long = number(bytes, at, 2), tag = number(bytes, at + 2, 2);
        if (long < 4)
            break;
        if (tag === 0x1071)
            out.camera = letters(bytes, at + 4, long - 4).trim();
        else if (tag === 0x1005)
            out.shot = letters(bytes, at + 4, long - 4).replace(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d).*/, "$1:$2:$3 $4:$5:$6");
        at += long;
    }
    return out;
}
// "2026:12:23 06:12:40" is a moment where the camera was, in milliseconds.
function moment(text) {
    var part = /^(\d{4})[:-](\d\d)[:-](\d\d)(?:[ T](\d\d):(\d\d)(?::(\d\d))?)?/.exec(String(text));
    if (!part || part[1] < "1990")
        return 0;
    return new Date(+part[1], part[2] - 1, +part[3], +(part[4] || 0), +(part[5] || 0), +(part[6] || 0)).getTime();
}
