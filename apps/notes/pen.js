// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// pen.js: what somebody is typing, until it is in its note
// =============================================================================
// The helper (worker.js) writes the files, and that can take a while: a drive has to wake
// up, or somebody else has changed the same note. Nobody has to wait for that, and no word
// may get lost on the way. The window goes by these rules:
//
//   - What was typed is sent after a short rest, and at the latest after three seconds.
//   - Only one version of a note is on its way. What was typed after it goes next.
//   - If somebody else has changed the note as well, both become one, also in the window.
//   - If no answer comes, everything is written down beside the notes, and the next time
//     Notes starts it goes to its note. See the end of the head of worker.js.
//
// There is one pen for all windows. It has no clock: rest(now) has to be called four times
// a second while isBusy(). `now` is always in milliseconds.
//
// Plain JavaScript, so tests/notes-pen-tests.mjs can run it.
// =============================================================================
.pragma library

var REST = 500, MOST = 3000, LATE = 2000, AGAIN = 5000;

// `how` is what the window lends us:
//   tell(order)                    to the helper
//   park(list)                     into our file in .unsaved, [] if nothing waits any more. It has
//                                  to be on the disk when this returns
//   merge(before, mine, theirs)    from both.js
//   say(what, page, old)           "text": it shows another one now. "name": it is another note
//                                  now, `old` is what it was called. "gone": it was thrown away.
//                                  "wrong": see page.wrong, "" if all is well again. "twin": the
//                                  same line was changed twice, and `old` is the note with theirs
//
// A page is a note that somebody has open: { note, key, text, wrong }. `note` is "" until a
// new one has a file, and `text` is null until it was read. The rest is only for us:
//   had                 { print, text } as the helper and we both know it
//   sent                { order, text, since } if one is on its way
//   since, last         when the first letter was typed that wasn't sent yet, and the last one
//   retry               not before that, because it went wrong a moment ago
//   asked               the tag of the last time we asked for its words
//   isLeft, isTouched   nobody looks at it any more; somebody has changed it
//   isHurried, isHeld   it is going into the Trash or to another project; it is on its way there
//   isNews              this helper has never seen what we had
function pen(how) {
    var pages = [], orders = [], tags = 0, parked = "[]", parkedAt = 0;

    var isNew = function (page) { return page.note === ""; };
    // Has something that isn't even on its way. A new note without a word is none.
    var isUnsent = function (page) {
        return page.text !== null && page.text !== (page.sent ? page.sent.text : page.had.text) && !(isNew(page) && !page.sent && page.text.trim() === "");
    };
    var isKept = function (page) { return !page.sent && !isUnsent(page); };
    // Has waited for too long: for the answer, or for the note to arrive in another project.
    var isLate = function (page, now) { return page.wrong !== "" || page.sent !== null && now - page.sent.since >= LATE || page.since > 0 && now - page.since >= MOST; };

    function add(note, key, text) {
        var page = { note: note, key: key, text: text, wrong: "", had: { print: "", text: text }, sent: null, since: 0, last: 0, retry: 0, asked: "",
            isLeft: false, isTouched: false, isHurried: false, isHeld: false, isNews: false };
        pages.push(page);
        return page;
    }
    function find(note) {
        return pages.filter(function (page) { return page.note === note; })[0];
    }
    function ask(page) {
        page.asked = "pen " + ++tags;
        how.tell({ read: page.note, tag: page.asked });
    }
    function drop(page) {
        pages = pages.filter(function (one) { return one !== page; });
        how.say("gone", page);
    }
    // It is in the Trash. If somebody has gone on typing, in another window, it is a new note.
    function binned(page) {
        if (!isUnsent(page))
            return drop(page);
        var old = page.note;
        page.note = "";
        page.had = { print: "", text: "" };
        how.say("name", page, old);
    }
    function name(page, note) {
        var old = page.note;
        if (old === note)
            return;
        page.note = note;
        page.key = keyOf(note);
        if (page.sent && page.sent.order.keep !== undefined)
            page.sent.order.keep = note;
        orders.filter(function (one) { return one.pages.indexOf(page) >= 0; }).forEach(function (one) {
            one.notes[one.notes.indexOf(old)] = note;
        });
        how.say("name", page, old);
    }
    function wrong(page, why) {
        var is = page.wrong !== why;
        page.wrong = why;
        if (is)
            how.say("wrong", page);
    }
    // After an answer: what was typed in the meantime goes next.
    function count(page, now) {
        page.since = isUnsent(page) ? page.since || now : 0;
    }

    function send(page, now) {
        var order = isNew(page) ? { make: page.key, text: page.text } : { keep: page.note, text: page.text, was: page.had.print };
        order.tag = "pen " + ++tags;
        if (page.isNews && !isNew(page))
            order.old = page.had.text;
        page.isNews = false;
        page.sent = { order: order, text: page.text, since: now };
        page.since = 0;
        tell(order, now);
    }
    // Into the Trash, or to another project. The answer calls each note what it was called now,
    // even if somebody has given it another name until then.
    function carry(one, now) {
        var isMove = one.order.move !== undefined;
        one.asked = one.pages.map(function (page) { return page.note; });
        tell(isMove ? { move: one.notes.slice(), to: one.order.to, tag: one.order.tag } : { bin: one.notes.slice(), tag: one.order.tag }, now);
    }
    function kept(page, line, now) {
        var mine = page.sent.text, theirs = line.text === undefined ? mine : line.text, both = page.text;
        page.sent = null;
        wrong(page, "");
        if (line.print === "") {
            page.had.text = mine;       // this was from a moment before
            return binned(page);
        }
        name(page, line.kept);
        if (line.twin)
            how.say("twin", page, line.twin);
        if (theirs !== mine)
            both = page.text === mine ? theirs : how.merge(mine, page.text, theirs);
        // If nobody can say what is right, the helper has to see that it was changed twice. It does
        // if we tell it what we had before all that, and then theirs gets a note of its own.
        if (both !== null) {
            page.had = { print: line.print, text: theirs };
            if (page.text !== both) {
                page.text = both;
                how.say("text", page);
            }
        }
        count(page, now);
    }
    function made(page, line, now) {
        page.had = { print: line.print, text: page.sent.text };
        page.sent = null;
        wrong(page, "");
        name(page, line.made);
        count(page, now);
    }
    // Somebody else has changed it, or we wanted to see it for the first time.
    function read(page, line) {
        if (!isKept(page))
            return;                     // both become one with the next answer
        if (line.words === null)
            return drop(page);
        var isOther = page.text !== line.words;
        page.had = { print: line.print, text: line.words };
        page.text = line.words;
        if (isOther)
            how.say("text", page);
    }
    // These are the notes of a project now, or some of them. What we have sent ourselves comes
    // back here as well, before its answer does.
    function look(notes, isGone) {
        pages.filter(function (page) { return !isNew(page) && page.text !== null && isKept(page) && !page.isHeld; }).forEach(function (page) {
            var one = notes.filter(function (other) { return other.note === page.note; })[0];
            if (one ? one.print !== page.had.print : isGone(page))
                ask(page);
        });
    }

    // Everything that the helper hasn't confirmed, as it goes into our file.
    function waiting() {
        return pages.filter(function (page) { return !isKept(page); }).map(function (page) {
            var one = { to: isNew(page) ? page.key : page.note, text: page.text };
            if (!isNew(page)) {
                one.was = page.had.print;
                one.old = page.had.text;
            }
            // It may still arrive, long after we are gone.
            if (page.sent)
                one.sent = page.sent.text;
            return one;
        });
    }
    // Once something is written down, it stays there until nothing waits any more. While somebody
    // types, once a second is enough.
    function park(now, isNow) {
        var list = isNow || parked !== "[]" || pages.some(function (page) { return isLate(page, now); }) ? waiting() : [], text = JSON.stringify(list);
        if (text === parked || !isNow && list.length > 0 && parkedAt > 0 && now - parkedAt < 1000)
            return;
        parked = text;
        parkedAt = list.length > 0 ? now : 0;
        how.park(list);
    }
    // What is written down must not be older than what the helper hears. If the computer goes
    // off after that, nobody could say which of them came last.
    function tell(order, now) {
        if (parked !== "[]")
            park(now, true);
        how.tell(order);
    }

    function rest(now) {
        pages.forEach(function (page) {
            var isTime = page.isLeft || page.isHurried || now - page.last >= REST || now - page.since >= MOST;
            if (!page.sent && !page.isHeld && isUnsent(page) && isTime && now >= page.retry)
                send(page, now);
        });
        // What goes with all its words: into the Trash, or to another project.
        orders.filter(function (one) { return !one.asked; }).forEach(function (one) {
            if (!one.pages.every(function (page) { return !page.isHeld && (isKept(page) || page.wrong !== ""); }))
                return;
            one.pages.forEach(function (page) {
                page.isHeld = true;
                page.isHurried = false;
            });
            carry(one, now);
        });
        pages.filter(function (page) { return page.isLeft && isKept(page) && !page.isHeld; }).forEach(function (page) {
            pages = pages.filter(function (one) { return one !== page; });
            // Now its file may get another name.
            if (page.isTouched && !isNew(page))
                how.tell({ done: page.note });
        });
        park(now, false);
    }

    return {
        // Somebody wants to see this one. It may still be on its way from the last time.
        open: function (note) {
            var page = find(note);
            if (!page) {
                page = add(note, keyOf(note), null);
                ask(page);
            }
            page.isLeft = false;
            return page;
        },
        begin: function (key) { return add("", key, ""); },
        type: function (page, text, now) {
            if (page.text === text)
                return;
            page.text = text;
            page.isTouched = true;
            page.last = now;
            count(page, now);
        },
        leave: function (page, now) {
            page.isLeft = true;
            rest(now);
        },
        // Sends {"bin": [NOTE]} or {"move": [NOTE], "to": KEY}, but the last words first. Gives its tag.
        order: function (order, now) {
            var notes = order.bin || order.move, mine = pages.filter(function (page) { return notes.indexOf(page.note) >= 0; });
            order.tag = "pen " + ++tags;
            mine.forEach(function (page) { page.isHurried = true; });
            orders.push({ order: order, pages: mine, notes: notes.slice(), asked: null });
            rest(now);
            return order.tag;
        },
        rest: rest,
        // Every line that the helper says.
        hear: function (line, now) {
            var isOurs = function (tag) { return tag !== undefined && tag === line.tag; };
            var page = pages.filter(function (one) { return one.sent && isOurs(one.sent.order.tag); })[0], asked = pages.filter(function (one) { return isOurs(one.asked); })[0];
            if (line.named && find(line.named[0]))
                name(find(line.named[0]), line.named[1]);
            orders.filter(function (one) { return isOurs(one.order.tag); }).forEach(function (one) {
                orders = orders.filter(function (other) { return other !== one; });
                one.pages.forEach(function (page, n) {
                    var moved = (line.moved || []).filter(function (each) { return each[0] === one.asked[n]; })[0];
                    page.isHeld = false;
                    if (moved)
                        name(page, moved[1]);
                    if (line.binned && line.binned.indexOf(one.asked[n]) >= 0)
                        binned(page);
                    else if (isKept(page))
                        ask(page);      // it wasn't told about in the meantime
                });
            });
            if (page && line.wrong !== undefined) {
                page.sent = null;
                page.retry = now + AGAIN;
                wrong(page, line.why);
                count(page, now);
            } else if (page && line.made !== undefined) {
                made(page, line, now);
            } else if (page && line.kept !== undefined) {
                kept(page, line, now);
            } else if (asked && line.wrong !== undefined) {
                wrong(asked, line.why);
            } else if (asked && line.words !== undefined) {
                read(asked, line);
            } else if (line.all) {
                look(line.all, function (one) { return one.key === line.notes; });
            } else if (line.changed !== undefined && line.gone) {
                look(line.notes, function (one) { return line.gone.indexOf(one.note) >= 0; });
            }
            rest(now);
        },
        // The helper fell over, and a new one listens. It gets to hear once more what the old one didn't
        // answer. If that had arrived, it is the same then, and nothing happens.
        again: function (now) {
            pages.forEach(function (page) {
                page.isNews = !page.sent;
                if (page.text === null)
                    ask(page);
                if (!page.sent)
                    return;
                if (page.sent.order.make !== undefined)
                    page.sent.order.again = true;
                else
                    page.sent.order.old = page.had.text;
                page.sent.since = now;
                tell(page.sent.order, now);
            });
            orders.filter(function (one) { return one.asked; }).forEach(function (one) { carry(one, now); });
            rest(now);
        },
        // The window closes. Everything goes now, and the last of it is there once isDone(). If that
        // takes too long, giveUp() writes down what is left.
        finish: function (now) {
            pages.forEach(function (page) {
                page.isLeft = true;
                page.retry = 0;
            });
            rest(now);
        },
        isDone: function () { return pages.length === 0 && orders.length === 0; },
        giveUp: function (now) { park(now, true); },
        isBusy: function () { return orders.length > 0 || parked !== "[]" || pages.some(function (page) { return page.isLeft || !isKept(page); }); },
        // For whoever wants to know if something still waits, and why.
        waiting: waiting
    };
}
// The project's key in "KEY/name.md".
function keyOf(note) {
    return decodeURIComponent(note.slice(0, note.indexOf("/")));
}
