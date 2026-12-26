// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// sun.js: how high the sun stands, worked out without asking anybody
// =============================================================================
// The desktop is light by day and dark after sunset. For that it has to know
// where the sun is. It never asks the internet or for your location: every
// Linux machine already has a list of time zones with the place each one is
// named after, and that is close enough. In a wide time zone the switch can be
// a good half hour early or late, which is why desktop.json can name an exact
// place instead (see Desk.qml).
//
// Plain JavaScript, so tests/miracle-js-tests.mjs can run it.
// =============================================================================
.pragma library

var RAD = Math.PI / 180;

// The upper rim of the sun touches the horizon at this height: half the sun's
// width, plus how far the air bends its light.
var HORIZON = -0.833;

// How many degrees the sun stands above the horizon. `ms` is the time as
// JavaScript counts it, north and east are positive. The short form of the
// United States Naval Observatory's approximation, good to about a minute.
function altitude(ms, latitude, longitude) {
    var days = ms / 86400000 + 2440587.5 - 2451545.0;
    var g = (357.529 + 0.98560028 * days) * RAD;
    var q = 280.459 + 0.98564736 * days;
    var l = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * RAD;
    var tilt = (23.439 - 0.00000036 * days) * RAD;
    var ascension = Math.atan2(Math.cos(tilt) * Math.sin(l), Math.cos(l));
    var declination = Math.asin(Math.sin(tilt) * Math.sin(l));
    var sidereal = (280.46061837 + 360.98564737 * days + longitude) * RAD;
    var hour = sidereal - ascension;
    var phi = latitude * RAD;
    return Math.asin(Math.sin(phi) * Math.sin(declination)
        + Math.cos(phi) * Math.cos(declination) * Math.cos(hour)) / RAD;
}

function isUp(degrees) {
    return degrees > HORIZON;
}

// 0 is the night wallpaper, 1 the day wallpaper. In between only while the sun
// is near the horizon, so dusk is a slow fade and not a switch.
function daylight(degrees) {
    var t = Math.max(0, Math.min(1, (degrees + 6) / 9));
    return t * t * (3 - 2 * t);
}

// "+340308-1181434" -> [34.05, -118.24]
function readPlace(text) {
    var m = /^([+-])(\d{4}|\d{6})([+-])(\d{5}|\d{7})$/.exec(text);
    if (!m)
        return null;
    function degrees(sign, digits, whole) {
        var value = Number(digits.slice(0, whole))
            + Number(digits.slice(whole, whole + 2)) / 60
            + Number(digits.slice(whole + 2) || 0) / 3600;
        return sign === "-" ? -value : value;
    }
    return [degrees(m[1], m[2], 2), degrees(m[3], m[4], 3)];
}

// The place a time zone is named after, out of /usr/share/zoneinfo/zone.tab.
function placeOf(zone, table) {
    var lines = String(table).split("\n");
    for (var i = 0; i < lines.length; i++) {
        var parts = lines[i].split("\t");
        if (parts.length >= 3 && parts[2] === zone)
            return readPlace(parts[1]);
    }
    return null;
}

// "/usr/share/zoneinfo/America/Los_Angeles" -> "America/Los_Angeles"
function zoneOf(path) {
    var m = /zoneinfo\/(?:posix\/|right\/)?(.+?)\s*$/.exec(String(path));
    return m ? m[1] : "";
}

// With no place to go by: the middle of the clock's own zone, at a latitude
// most people live near. `offset` is Date.getTimezoneOffset(), in minutes.
function guess(offset) {
    return [40, -offset / 4];
}
