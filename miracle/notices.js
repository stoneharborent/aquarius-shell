// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// notices.js: what the list of notifications works out
// =============================================================================
// Only arithmetic on plain values, so tests/notices-js-tests.mjs can run it.
// =============================================================================
.pragma library

// Apps may send simple HTML. It is shown as plain words: no pictures from the
// internet, no links that look like something else.
function plain(text) {
    var signs = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " " };
    return String(text || "")
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/?[a-z][^>]*>/gi, "")
        .replace(/&(?:#(\d{1,7})|([a-z]+));/gi, function (all, number, name) {
            if (number)
                return Number(number) > 0 && Number(number) < 0x110000 ? String.fromCodePoint(Number(number)) : "";
            return signs[name.toLowerCase()] || all;
        })
        .replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
}

// Which project a message belongs to: the one where its app has a window, or
// else the one that has the app in its bar. If that fits several, the open one,
// or else the one used last. "" if it is about the computer itself.
//   projects: [{ key, open, last, windows, has }]
function projectFor(projects) {
    var best = function (list) {
        return list.slice().sort(function (a, b) { return (b.open - a.open) || (b.last - a.last); })[0];
    };
    var found = best(projects.filter(function (p) { return p.windows; }))
        || best(projects.filter(function (p) { return p.has; }));
    return found ? found.key : "";
}

// The open project first, then the others by their newest message, and the
// computer itself last. In each, the newest comes first. `at` only counts minutes, so
// `items` has to be in the order they came, the oldest first.
//   items: [{ project, at }]    projects: [{ key, name, open }]
function byProject(items, projects) {
    var groups = [];
    items.slice().reverse().sort(function (a, b) { return b.at - a.at; }).forEach(function (item) {
        var project = projects.find(function (p) { return p.key === item.project; });
        var key = project ? project.key : "";
        var group = groups.find(function (g) { return g.key === key; });
        if (!group) {
            group = { key: key, name: project ? project.name : "", open: !!project && project.open, items: [] };
            groups.push(group);
        }
        group.items.push(item);
    });
    var rank = function (g) { return g.open ? 0 : g.key !== "" ? 1 : 2; };
    return groups.map(function (g, i) { return [g, i]; })
        .sort(function (a, b) { return rank(a[0]) - rank(b[0]) || a[1] - b[1]; })
        .map(function (pair) { return pair[0]; });
}
