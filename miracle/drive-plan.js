// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// drive-plan.js: what fills the disk while somebody chooses what stays here
// =============================================================================
// The sums behind the bar on Miracle Drive's page. It shows the disk as it will be once
// everything has come and gone, so it fills up while somebody tries what fits. Plain
// JavaScript, so tests/drive-plan-tests.mjs can run it. drive.js and DriveRoom.qml use it.
//
//   choice    what the service answers to GET /choice
//   wishes    { id: on }, what somebody has switched and the service doesn't know yet
//   items     [{ id, name, bytes, here, stays, on, kept, would, disk }]: `bytes` is all of a folder,
//             `here` what of it has come, `stays` how much is to be here in the end. It is `on` if
//             anything of it stays. `kept` is how much did so far, and `would` how much does if
//             somebody switches it on. `disk` is null, or the name of another disk that it lies on,
//             and then it takes no room on this one.
// =============================================================================
.pragma library

function sum(items, what) {
    return items.reduce(function (all, one) { return all + one[what]; }, 0);
}

// Off means that nothing of a folder stays, and on all of it. Only if a part of it did, switching
// it off and on again brings back that part: who only tries something finds everything as it was.
//
// Before the first choice nothing has come yet. Then it is all of it, if that leaves a
// quarter of the disk empty, or else nothing: what matters most only a person knows.
function wanted(choice, wishes) {
    var room = choice.room, near = choice.items.filter(function (one) { return one.disk === null; });
    var first = choice.mustChoose && (!room || room.freeBytes + sum(near, "bytesHere") - sum(near, "bytes") >= Math.max(room.reserveBytes, room.totalBytes / 4));
    return choice.items.map(function (one) {
        var was = !choice.mustChoose && (one.isKept || one.bytesKept > 0), on = one.id in wishes ? wishes[one.id] : was || first;
        return { id: one.id, name: one.name, bytes: one.bytes, here: one.bytesHere, stays: !on ? 0 : one.id in wishes || !was ? one.bytes : one.bytesKept, on: on,
            kept: one.bytesKept, would: was ? one.bytesKept : one.bytes, disk: one.disk };
    });
}

// The bar: { parts: [{ id, bytes, here, tone }], total, free, drive, coming, fits: { id: false },
// more: { id: bool } }. `here` is how much of a part there is already, from 0 to 1. A folder that
// doesn't stay is in there too, with nothing, so that it can shrink where it was. `more` has those
// of which only a part stays, and whether the rest would fit too. `room` is { total, free, keep },
// and `keep` is what the service always leaves empty. `own` is how much somebody's other files
// take, or -1 if nobody knows. Then they count to the rest.
function filled(items, room, own) {
    var near = items.filter(function (one) { return one.disk === null; }), stays = sum(near, "stays");
    var rest = Math.max(0, room.total - room.free - sum(near, "here")), others = Math.min(Math.max(0, own), rest);
    var free = room.total - rest - stays, before = room.total - rest - sum(near, "kept"), fits = {}, more = {};
    var parts = [{ id: "rest", bytes: rest - others, here: 1, tone: -1 }, { id: "own", bytes: others, here: 1, tone: -1 }], at = 0;
    near.forEach(function (one) {
        parts.push({ id: one.id, bytes: one.stays, here: one.stays > 0 ? Math.min(1, one.here / one.stays) : 1, tone: tone(at) });
        if (one.stays > 0)
            at++;
        // As it was before is always possible again, also on a disk that is too full already.
        if (!one.on && free - one.would < Math.min(room.keep, before))
            fits[one.id] = false;
        if (one.on && one.stays < one.bytes)
            more[one.id] = free - (one.bytes - one.stays) >= room.keep;
    });
    return { parts: parts, total: room.total, free: Math.max(0, free), drive: stays, coming: items.reduce(function (all, one) { return all + Math.max(0, one.stays - one.here); }, 0), fits: fits, more: more };
}
// There are four, from strong to pale and back, so two that touch never look the same.
function tone(at) {
    var step = at % 6;
    return step < 4 ? step : 6 - step;
}

// Where the parts lie on a bar of this width: { id: { x, width } }. What is there can be seen, however
// little it is, so it gets `least`, and the others give that up together.
function shares(parts, total, width, gap, least) {
    var left = Math.max(total, sum(parts, "bytes")), room = width, small = {}, out = {}, at = 0;
    for (var more = true; more;) {
        more = false;
        parts.forEach(function (one) {
            if (one.bytes > 0 && !small[one.id] && one.bytes / left * room < least + gap) {
                more = small[one.id] = true;
                room -= least + gap;
                left -= one.bytes;
            }
        });
    }
    parts.forEach(function (one) {
        var share = one.bytes === 0 ? 0 : small[one.id] ? least + gap : one.bytes / left * room, x = Math.round(at);
        at += share;
        out[one.id] = { x: x, width: share === 0 ? 0 : Math.max(1, Math.round(at) - x - gap) };
    });
    return out;
}

// Where the words under the bar begin, for [{ at, width, spare }]. Each stands where its part
// begins, or behind the one before if that one needs the room, and none of them goes over the
// end. If that is too much, those that can be spared are left out: -1. The highest goes first.
function places(words, width, gap) {
    var set = function (some) {
        var out = [], end = width;
        some.forEach(function (one, n) { out.push(n === 0 ? one.at : Math.max(one.at, out[n - 1] + some[n - 1].width + gap)); });
        for (var n = some.length - 1; n >= 0; n--) {
            out[n] = Math.min(out[n], end - some[n].width);
            end = out[n] - gap;
        }
        return out;
    };
    var some = words, out = set(some);
    for (var most = Math.max.apply(null, words.map(function (one) { return one.spare; }).concat(0)); out[0] < 0 && most > 0; most--) {
        some = words.filter(function (one) { return one.spare < most; });
        out = set(some);
    }
    return words.map(function (one) {
        var n = some.indexOf(one);
        return n < 0 ? -1 : Math.max(0, out[n]);
    });
}

// "19 GB" of "100 GB" is "19 GB" of "100".
function ofSame(part, whole) {
    var unit = part.slice(part.lastIndexOf(" "));
    return whole.slice(-unit.length) === unit ? whole.slice(0, -unit.length) : whole;
}
