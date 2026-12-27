// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// first.js: the part of the first start that changes the computer itself
// =============================================================================
// First.qml runs it only while the first start is on the screen.
//
//   says  {"languages": [{id, name, about, find}]}, and "keyboards" and "zones" the same way
//         {"now": {language, keyboard, zone}}       what is set
//         {"you": {name, user, others: [user], make}}
//                                    `make`: there is no account yet, so make one
//         {"done": what} or {"wrong": what, "why"}
//   hears {"language": id} {"keyboard": id} {"zone": id} {"name": name}
//         {"make": {name, user, password, language}}
//
// Nothing here runs as the administrator. The computer's own services do the
// work, and ask for a password themselves if they want one.
// Closing stdin ends it.
// =============================================================================
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import AccountsService from "gi://AccountsService?version=1.0";
import GnomeDesktop from "gi://GnomeDesktop?version=4.0";

const loop = new GLib.MainLoop(null, false);
const out = Gio.File.new_for_path("/dev/stdout").append_to(Gio.FileCreateFlags.NONE, null);
function say(what) {
    try {
        out.write_all(`${JSON.stringify(what)}\n`, null);
    } catch {
        loop.quit();                    // nobody listens any more
    }
}
const later = (object, method, ...args) => new Promise((done, failed) =>
    object[method](...args, (_source, result) => {
        try {
            done(object[`${method.replace(/_async$/, "")}_finish`](result));
        } catch (error) {
            failed(error);
        }
    }));
const read = file => new TextDecoder().decode(Gio.File.new_for_path(file).load_contents(null)[1]);
// The plain one before its varieties: "German (Austria)", then "German (Austria, Macintosh)".
const bare = name => name.replace(/[()]/g, "");
const byName = (a, b) => bare(a.name).localeCompare(bare(b.name));
// The system's own services: org.freedesktop.timedate1 and .locale1.
const ask = (what, method, kinds, ...values) => later(Gio.DBus.system, "call", `org.freedesktop.${what}`, `/org/freedesktop/${what}`,
    `org.freedesktop.${what}`, method, new GLib.Variant(kinds, values), null, Gio.DBusCallFlags.ALLOW_INTERACTIVE_AUTHORIZATION, 120000, null);
async function told(what, property) {
    try {
        const answer = await later(Gio.DBus.system, "call", `org.freedesktop.${what}`, `/org/freedesktop/${what}`,
            "org.freedesktop.DBus.Properties", "Get", new GLib.Variant("(ss)", [`org.freedesktop.${what}`, property]), null, 0, 5000, null);
        return answer.recursiveUnpack()[0];
    } catch {
        return "";
    }
}

// --- languages --------------------------------------------------------------------
const english = kind => new Intl.DisplayNames(["en"], { type: kind, languageDisplay: "standard" });
const proper = id => /^([a-z]{2,3}_[A-Z]{2})\.utf-?8$/i.exec(id)?.[1] ?? "";
function languages() {
    const [, found] = GLib.spawn_command_line_sync("locale -a");
    const ids = new Set(new TextDecoder().decode(found).split("\n").map(proper).filter(id => id !== ""));
    const names = english("language");
    return [...ids].map(id => {
        const tag = id.replace("_", "-"), about = names.of(tag);
        const own = new Intl.DisplayNames([tag], { type: "language", languageDisplay: "standard" }).of(tag);
        const name = own.charAt(0).toLocaleUpperCase(tag) + own.slice(1);
        // The same name twice tells nobody anything.
        return { id: `${id}.UTF-8`, name, about: about === name ? "" : about, find: about };
    }).sort(byName);
}

// --- keyboards --------------------------------------------------------------------
const xkb = new GnomeDesktop.XkbInfo();
const sources = new Gio.Settings({ schema_id: "org.gnome.desktop.input-sources" });
const keyboards = () => xkb.get_all_layouts().map(id => ({ id, name: xkb.get_layout_info(id)[1], about: "", find: id.replace("+", " ") })).sort(byName);
// GNOME's own list knows about eighty languages, but not German in Austria, say.
// Then it is the keyboard with the country's name if that is one for this language,
// and otherwise the one that the language has at home (de_DE, fr_FR).
function keyboardOf(language) {
    const [, spoken, country] = /^([a-z]+)_([A-Z]+)/.exec(language) ?? [];
    if (!spoken)
        return "";
    const listed = id => {
        const [known, kind, keyboard] = GnomeDesktop.get_input_source_from_locale(id);
        return known && kind === "xkb" ? keyboard : "";
    };
    // Two lists of languages: "Bokmål, Norwegian" in one is "Norwegian Bokmål" in the other.
    const name = id => GnomeDesktop.get_language_from_code(id, null)?.replace(/ \(.*\)/, "").split(/[ ,]+/).sort().join(" ");
    const national = country.toLowerCase();
    const speaks = xkb.get_languages_for_layout(national).some(id => name(id) && name(id) === name(spoken));
    return listed(language) || (speaks ? national : "") || listed(`${spoken}_${spoken.toUpperCase()}.UTF-8`);
}
function setKeyboard(id) {
    const rest = sources.get_value("sources").deepUnpack().filter(([kind, other]) => kind !== "xkb" || other !== id);
    sources.set_value("sources", new GLib.Variant("a(ss)", [["xkb", id], ...rest]));
    Gio.Settings.sync();
}

// --- time zones -------------------------------------------------------------------
function zones() {
    const lands = english("region");
    return read("/usr/share/zoneinfo/zone.tab").split("\n").filter(line => line !== "" && !line.startsWith("#")).map(line => {
        const [land, , id] = line.split("\t");
        return { id, name: id.split("/").pop().replace(/_/g, " "), about: lands.of(land), find: `${lands.of(land)} ${id.replace(/[/_]/g, " ")}` };
    }).sort(byName);
}
function zoneNow() {
    try {
        return /zoneinfo\/(?:posix\/|right\/)?(.+)$/.exec(GLib.file_read_link("/etc/localtime"))?.[1] ?? "";
    } catch {
        return "";                      // nobody has ever set one
    }
}

// --- accounts ---------------------------------------------------------------------
const people = AccountsService.UserManager.get_default();
const until = (object, ready) => new Promise((done, failed) => {
    if (object[ready])
        return done();
    const late = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 20, () => failed(new Error("the accounts don't answer")));
    const heard = object.connect(`notify::${ready.replace("_", "-")}`, () => {
        if (!object[ready])
            return;
        GLib.source_remove(late);
        object.disconnect(heard);
        done();
    });
});
// The login screen starts us as somebody who isn't a person, when there are none.
const me = GLib.get_user_name();
const ID = new Gio.Credentials().get_unix_user();
const isPerson = ID >= 1000 && ID < 60000;
let myself = null;
async function you() {
    await until(people, "is_loaded");
    const others = people.list_users().map(user => user.get_user_name());
    if (isPerson) {
        myself = people.get_user(me);
        await until(myself, "is_loaded");
    }
    const real = myself?.get_real_name() ?? "";
    say({ you: { name: real === me ? "" : real, user: myself ? me : "", others, make: !isPerson } });
}

const orders = {
    async language(id) {
        // For the account. It counts from the next time somebody signs in.
        if (myself)
            myself.set_language(id);
        else
            await ask("locale1", "SetLocale", "(asb)", [`LANG=${id}`], true);
        const keyboard = keyboardOf(id);
        if (keyboard) {
            setKeyboard(keyboard);
            say({ now: { keyboard } });
        }
    },
    async keyboard(id) {
        setKeyboard(id);
    },
    async zone(id) {
        await ask("timedate1", "SetTimezone", "(sb)", id, true);
    },
    async name(name) {
        myself?.set_real_name(name);
    },
    async make({ name, user, password, language }) {
        const made = await later(people, "create_user_async", user, name, AccountsService.UserAccountType.ADMINISTRATOR, null);
        await until(made, "is_loaded");
        // It is scrambled in here, before it goes anywhere.
        made.set_password(password, "");
        if (language)
            made.set_language(language);
    },
};

const input = new Gio.DataInputStream({ base_stream: Gio.File.new_for_path("/dev/stdin").read(null) });
async function hear() {
    for (;;) {
        const [line] = await later(input, "read_line_async", GLib.PRIORITY_DEFAULT, null);
        if (line === null)
            break;
        const [what, value] = Object.entries(JSON.parse(new TextDecoder().decode(line)))[0];
        try {
            await orders[what](value);
            say({ done: what });
        } catch (error) {
            // Never the order itself: there can be a password in it.
            say({ wrong: what, why: error.message });
        }
    }
    loop.quit();
}

async function begin() {
    const language = proper(GLib.getenv("LANG") ?? "") || "en_US";
    const chosen = sources.get_value("sources").deepUnpack().find(([kind]) => kind === "xkb")?.[1];
    say({ now: { language: `${language}.UTF-8`, zone: zoneNow(), keyboard: chosen || (await told("locale1", "X11Layout")).split(",")[0] || "us" } });
    for (const [what, list] of Object.entries({ languages, keyboards, zones })) {
        try {
            say({ [what]: list() });
        } catch (error) {
            say({ wrong: what, why: error.message });
        }
    }
    await you();
}
begin().catch(error => say({ wrong: "you", why: error.message }));
hear().catch(error => {
    printerr(error.message);
    loop.quit();
});
await loop.runAsync();
