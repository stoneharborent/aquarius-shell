// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// desk.js: changing what is saved about the desktop
// =============================================================================
// Every function takes what desktop.json holds and gives back a changed copy.
// Whatever else is in the file, now or in a later version, has to survive.
//
// Plain JavaScript, so tests/desk-js-tests.mjs can run it.
// =============================================================================
.pragma library

var FIRST_APPS = ["org.gnome.Nautilus", "org.mozilla.firefox"];

function isObject(thing) {
    return !!thing && typeof thing === "object" && !Array.isArray(thing);
}

// "org.gnome.Nautilus.desktop" and "org.gnome.nautilus" are the same app.
function same(one, other) {
    return [one, other].map(function (id) {
        return String(id).toLowerCase().replace(/\.desktop$/, "");
    }).every(function (id, _, both) { return id === both[0]; });
}

function openProject(saved) {
    var all = isObject(saved) && isObject(saved.projects) ? saved.projects : {};
    return Object.keys(all).indexOf(String(saved.project)) >= 0 && isObject(all[saved.project]) ? all[saved.project] : null;
}

function appsOf(project) {
    return project && Array.isArray(project.apps)
        ? project.apps.filter(function (id) { return typeof id === "string"; }) : FIRST_APPS.slice();
}

// Puts an app in the open project, in front of the app `before`, or at the end.
// An app that is already there moves.
function keepApp(saved, id, before) {
    var out = isObject(saved) ? JSON.parse(JSON.stringify(saved)) : {};
    var project = openProject(out);
    if (!project) {
        // Nobody made a project yet. This is the one they have been working in.
        if (!isObject(out.projects))
            out.projects = {};
        var name = "my-project";
        while (out.projects[name] !== undefined)
            name += "-2";
        project = out.projects[name] = {};
        out.project = name;
    }
    if (before && same(id, before))
        return out;
    var apps = appsOf(project).filter(function (app) { return !same(app, id); });
    var at = before ? apps.findIndex(function (app) { return same(app, before); }) : -1;
    apps.splice(at < 0 ? apps.length : at, 0, id);
    project.apps = apps;
    return out;
}

// The apps used lately, the last one first. More than are shown, because the
// ones in the open project are left out there.
function usedNow(list, id) {
    var rest = (Array.isArray(list) ? list : []).filter(function (app) {
        return typeof app === "string" && !same(app, id);
    });
    return [id].concat(rest).slice(0, 24);
}
