// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// first-plan.js: the thinking behind the first start
// =============================================================================
// Plain JavaScript, so tests/first-plan-tests.mjs can run it.
// =============================================================================
.pragma library

// The questions, in their order. The Drive is only for somebody who has an account here already,
// on a computer that can have it.
function steps(hasDrive) {
    return ["language", "wifi", "you", "color"].concat(hasDrive ? "drive" : [], "project", "ready");
}
// Names the computer uses itself.
var TAKEN = ["root", "bin", "daemon", "adm", "lp", "sync", "mail", "games", "ftp", "nobody", "admin", "users", "wheel", "gdm", "user"];
var SHORTEST = 8;           // letters in a password

// Without accents and capitals, so "José" is found with "jose".
function plain(text) {
    return String(text).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss").replace(/ø/gi, "o").toLowerCase();
}

// What the account is called: the first name in plain letters. The home folder
// gets this name as well. `others` are the ones that exist.
function accountName(name, others) {
    var words = plain(name).split(/[^a-z0-9]+/).filter(function (word) { return word !== ""; });
    var base = (words[0] || "").replace(/^[0-9]+/, "").slice(0, 24) || "me";
    var used = TAKEN.concat(others || []), out = base;
    for (var n = 2; used.indexOf(out) >= 0; n++)
        out = base + n;
    return out;
}

// What stands in the way of an account, or "".
function missing(name, password, again) {
    return String(name).trim() === "" ? "name"
        : String(password).length < SHORTEST ? "short"
        : password !== again ? "different" : "";
}

// The ones that fit what is typed. Those that begin with it come first, and
// the one that is chosen comes first of all when nothing is typed.
// Every one is { id, name, about, find }.
function fitting(all, typed, chosen) {
    var words = plain(typed).split(/\s+/).filter(function (word) { return word !== ""; });
    if (words.length === 0) {
        var first = all.filter(function (one) { return one.id === chosen; });
        return first.concat(all.filter(function (one) { return one.id !== chosen; }));
    }
    var worth = function (one) {
        var begins = plain(one.name + " " + one.find).split(/[^a-z0-9\u0080-\uffff]+/);
        return words.every(function (word) { return begins.some(function (part) { return part.indexOf(word) === 0; }); })
            ? plain(one.name).indexOf(words[0]) === 0 ? 0 : 1 : 2;
    };
    return [0, 1].reduce(function (out, step) {
        return out.concat(all.filter(function (one) { return worth(one) === step; }));
    }, []);
}

// "America/Argentina/Buenos_Aires" is Buenos Aires.
function cityOf(zone) {
    return String(zone).split("/").pop().replace(/_/g, " ");
}
