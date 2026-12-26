// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// desk.js: changing what is saved about the desktop
// =============================================================================
// Every function that changes something takes what desktop.json holds and gives
// back a changed copy.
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
    var out = settled(saved), project = out.projects[out.project];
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

// --- projects ---------------------------------------------------------------

var WALLS = ["edge", "clouds", "silk"];

function copyOf(saved) {
    return isObject(saved) ? JSON.parse(JSON.stringify(saved)) : {};
}

// A copy in which the open project is really written down, even if nobody ever
// made one, and `projects` can be relied on.
function settled(saved) {
    var out = copyOf(saved);
    if (openProject(out))
        return out;
    if (!isObject(out.projects))
        out.projects = {};
    // One of the others, if there is one that isn't put away.
    var others = Object.keys(out.projects).filter(function (key) {
        return isObject(out.projects[key]) && !out.projects[key].away;
    });
    if (others.length > 0) {
        out.project = others[0];
        return out;
    }
    out.project = freeKey(out, "my-project");
    out.projects[out.project] = { apps: FIRST_APPS.slice() };
    return out;
}

function freeKey(saved, wish) {
    var key = String(wish).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "project";
    var out = key;
    for (var n = 2; saved.projects[out] !== undefined; n++)
        out = key + "-" + n;
    return out;
}

// In the order they were made, so each keeps its place on the wall.
function projectList(saved) {
    var from = settled(saved);
    return Object.keys(from.projects).filter(function (key) { return isObject(from.projects[key]); }).map(function (key) {
        var p = from.projects[key];
        return {
            key: key,
            name: typeof p.name === "string" ? p.name : "",
            apps: appsOf(p),
            wall: WALLS.indexOf(p.wall) >= 0 ? p.wall : WALLS[0],
            away: p.away === true && key !== from.project,
            last: typeof p.last === "number" ? p.last : 0,
            open: key === from.project
        };
    });
}

// Nobody has used this desktop yet.
function isFresh(saved) {
    return Object.keys(isObject(saved.projects) ? saved.projects : {}).length === 0;
}
// The one somebody begins with. Until then there is none, so "My project" must
// not appear beside it.
function firstProject(saved, name, apps, wall, now) {
    var out = copyOf(saved);
    out.projects = {};
    out.project = freeKey(out, name);
    out.projects[out.project] = { name: name, apps: apps, wall: wall, last: now };
    return out;
}

function addProject(saved, name, apps, wall, now) {
    var out = settled(saved);
    var key = freeKey(out, name);
    out.projects[key] = { name: name, apps: apps, wall: wall, last: now };
    out.project = key;
    return out;
}

// Changes one project with `how`, a function that is given it.
function changeProject(saved, key, how) {
    var out = settled(saved);
    if (isObject(out.projects[key]))
        how(out.projects[key]);
    return out;
}

function goTo(saved, key, now) {
    var out = settled(saved);
    if (!isObject(out.projects[key]))
        return out;
    out.projects[out.project].last = now;
    out.project = key;
    out.projects[key].last = now;
    delete out.projects[key].away;
    return out;
}

function copyProject(saved, key, name, now) {
    var out = settled(saved);
    if (!isObject(out.projects[key]))
        return out;
    var twin = copyOf(out.projects[key]);
    twin.name = name;
    twin.last = now;
    delete twin.away;
    out.projects[freeKey(out, name)] = twin;
    return out;
}

// The open one can't be put away or deleted without another one to go to.
function leave(out, key) {
    if (out.project === key)
        delete out.project;
    return settled(out);
}
function putAway(saved, key) {
    return leave(changeProject(saved, key, function (p) { p.away = true; }), key);
}
function removeProject(saved, key) {
    var out = settled(saved);
    delete out.projects[key];
    return leave(out, key);
}
