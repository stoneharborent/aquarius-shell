// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// places.js: where a file probably is, and which files an app can use
// =============================================================================
// For the panel that opens and saves files (files.js). Plain JavaScript, so
// tests/places-tests.mjs can run it.
//
// What an app can use comes to us as [name, [[0, "*.pdf"], [1, "video/*"]]]:
// 0 is the end of a file's name, 1 is a type.
// =============================================================================
.pragma library

var ENDINGS = {
    video: "mp4 mov mkv webm m4v avi mxf mts r3d nev braw crm",
    image: "png jpg jpeg webp gif tif tiff heic heif avif exr dng nef cr3 arw svg psd",
    audio: "wav mp3 aac flac m4a ogg opus aif aiff"
};
var HOME_OF = { video: "videos", image: "pictures", audio: "music", other: "documents" };

function ending(name) {
    var found = /[^.\/]\.([A-Za-z0-9]{1,8})$/.exec(String(name));
    return found ? found[1].toLowerCase() : "";
}
function kindOfEnding(end) {
    return Object.keys(ENDINGS).filter(function (kind) {
        return ENDINGS[kind].split(" ").indexOf(String(end).toLowerCase()) >= 0;
    })[0] || "other";
}
function kindOfType(type) {
    var first = String(type).split("/")[0];
    return HOME_OF[first] ? first : "other";
}

// "*.[pP][dD][fF]" is how some apps write "*.pdf" in capitals or not.
function plain(glob) {
    return String(glob).replace(/\[(.)(.)\]/g, function (all, one, other) {
        return one.toLowerCase() === other.toLowerCase() ? one.toLowerCase() : all;
    });
}
function matches(glob, name) {
    var pattern = plain(glob).replace(/[.+^${}()|\\\[\]]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".");
    return new RegExp("^" + pattern + "$", "i").test(name);
}
// `isA(type, wanted)` knows that an MP4 is a video.
function fits(filter, name, type, isA) {
    return !filter || filter[1].some(function (rule) {
        return rule[0] === 0 ? matches(rule[1], name) : isA(type, rule[1]);
    });
}

// The kind of file that is asked for. "" when anything will do.
function kindOf(filter) {
    var kinds = (filter ? filter[1] : []).filter(function (rule) { return !/^\*(\.\*|\/\*)?$/.test(rule[1]); }).map(function (rule) {
        return rule[0] === 0 ? kindOfEnding(ending("a" + plain(rule[1]).replace(/^\*/, ""))) : kindOfType(rule[1]);
    });
    if (kinds.length === 0)
        return "";
    return kinds.every(function (kind) { return kind === kinds[0]; }) ? kinds[0] : "other";
}

// What a file saved this way ends in, or "" if that isn't clear.
// `endsOf(type)` gives the ending of a type.
function endingOf(filter, endsOf) {
    var ends = (filter ? filter[1] : []).map(function (rule) {
        return rule[0] === 0 ? ending("a" + plain(rule[1]).replace(/^\*/, "")) : endsOf(rule[1]);
    }).filter(function (end) { return end !== ""; });
    return ends[0] || "";
}
// "Draft 3.pdf" is "Draft 3" and "pdf". "Scene 4.2" has no ending.
function split(name, known) {
    var end = ending(name);
    var real = end !== "" && (known.indexOf(end) >= 0 || kindOfEnding(end) !== "other" || /[a-z]/.test(end) && !/ /.test(end) && end.length <= 5);
    return real ? { name: name.slice(0, -end.length - 1), end: name.slice(-end.length) } : { name: name, end: "" };
}
// A name a person typed can hold what a file's name can't.
function fileName(name, end) {
    var clean = String(name).replace(/\//g, "-").replace(/[\u0000-\u001f]/g, "").trim();
    if (clean === "" || clean === "." || clean === "..")
        return "";
    return end !== "" && ending(clean) !== end.toLowerCase() ? clean + "." + end : clean;
}

// The three places it probably is: where the app says, where you last went for
// this in this project, the folder made for it, and then what is left.
// `used` is [{ folder, kind }], the last one first. `own` is { videos: path, ... }.
function likely(asked, used, kind, own, isThere) {
    return wishes(asked, used, kind, own).filter(function (folder) { return isThere(folder); }).slice(0, 3);
}
// All of them, also those that may be gone by now.
function wishes(asked, used, kind, own) {
    var all = [asked].concat(
        used.filter(function (one) { return one.kind === kind; }).map(function (one) { return one.folder; }),
        [own[HOME_OF[kind]] || ""],
        used.map(function (one) { return one.folder; }),
        [own.documents, own.downloads, own.videos, own.pictures]);
    return all.filter(function (folder, at) { return folder && all.indexOf(folder) === at; });
}
// Remembered for each project, and not for ever.
function remember(all, project, folder, kind) {
    var out = {};
    Object.keys(all && typeof all === "object" && !Array.isArray(all) ? all : {}).forEach(function (key) {
        if (Array.isArray(all[key]))
            out[key] = all[key].filter(function (one) { return one && typeof one.folder === "string"; });
    });
    out[project] = [{ folder: folder, kind: kind }].concat((out[project] || []).filter(function (one) {
        return one.folder !== folder || one.kind !== kind;
    })).slice(0, 12);
    return out;
}

// Folders first, and then the newest file first: that is the one you just made.
function order(files) {
    return files.slice().sort(function (a, b) {
        if (a.folder !== b.folder)
            return a.folder ? -1 : 1;
        return a.folder ? a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })
            : b.changed - a.changed || a.name.localeCompare(b.name, undefined, { numeric: true });
    });
}
