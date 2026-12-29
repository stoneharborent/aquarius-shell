// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// door-plan.js: what somebody types who wants to get into Miracle Drive
// =============================================================================
// Plain JavaScript, so tests/door-plan-tests.mjs can run it.
// =============================================================================
.pragma library

var SHORTEST = 8;           // letters, as the Drive wants it
// What people take when they are in a hurry, and so what others try first.
var COMMON = ["password", "passwort", "passw0rd", "p@ssw0rd", "letmein", "welcome", "iloveyou", "loveyou", "sunshine", "princess", "football", "baseball", "basketball", "soccer", "hockey", "monkey", "dragon",
    "master", "shadow", "superman", "batman", "spiderman", "starwars", "pokemon", "trustno1", "freedom", "whatever", "charlie", "jordan", "michael", "jessica", "ashley", "daniel", "thomas", "summer", "winter",
    "spring", "autumn", "computer", "internet", "login", "admin", "secret", "changeme", "default", "guest", "hello", "mustang", "harley", "killer", "flower", "cookie", "chocolate", "cheese", "pepper",
    "jesus", "angel", "family", "forever", "miracle", "aquarius", "drive", "love", "test"];
// Next to each other in the alphabet, or on a keyboard.
var ROWS = ["abcdefghijklmnopqrstuvwxyz", "01234567890", "qwertyuiop", "asdfghjkl", "zxcvbnm", "qwertzuiop", "yxcvbnm", "1qaz2wsx3edc4rfv"];

function isEmail(text) {
    return /^[^\s@]+@[^\s@]+\.[^\s@.]+$/.test(String(text).trim());
}

// The address of a Drive, as short as somebody could type it.
function shortAddress(server) {
    return String(server).replace(/^https?:|[/]+/g, "").replace(/:8787$/, "");
}

// How hard a password is to guess: "short", "easy", "good" or "strong". It counts how often
// somebody would have to double their tries who knows the usual tricks. For them a whole word
// from the list, a part of the email, a year, or letters in a row are hardly more than one letter.
function strength(password, email) {
    if (password.length < SHORTEST)
        return "short";
    var text = password.toLowerCase(), all = 0;
    var known = COMMON.concat(String(email || "").toLowerCase().split(/[^a-z0-9]+/).filter(function (word) { return word.length > 2; }));
    var kinds = [[/[a-z]/, 26], [/[A-Z]/, 26], [/[0-9]/, 10], [/[^a-zA-Z0-9]/, 33]];
    var letter = Math.log2(kinds.reduce(function (sum, kind) { return sum + (kind[0].test(password) ? kind[1] : 0); }, 0));
    for (var at = 0; at < text.length;) {
        var rest = text.slice(at), long = /^(?:19|20)\d\d(?!\d)/.test(rest) ? 4 : 0;
        known.forEach(function (word) { if (rest.indexOf(word) === 0) long = Math.max(long, word.length); });
        long = Math.max(long, inRow(rest));
        all += long > 0 ? 8 : letter;
        at += long || 1;
    }
    return all < 45 ? "easy" : all < 65 ? "good" : "strong";
}
// How many letters at the beginning are the same, or stand in a row. 0 if it is less than three.
function inRow(text) {
    var long = /^(.)\1*/.exec(text)[0].length;
    ROWS.concat(ROWS.map(function (row) { return row.split("").reverse().join(""); })).forEach(function (row) {
        for (var n = 3; n <= text.length && row.indexOf(text.slice(0, n)) >= 0; n++)
            long = Math.max(long, n);
    });
    return long > 2 ? long : 0;
}
