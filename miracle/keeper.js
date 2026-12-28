// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// keeper.js: reads and changes what the engine and the other apps keep
// =============================================================================
// Settings.qml runs it only while the window is open.
//
//   says  {"values": {name: value}}       the names are in settings-plan.js
//         {"screen": {sizes: [names], size, rates: [n], rate, name, dots}}
//         {"opens": {kind: {now, all: [{id, name}]}}}
//         {"computer": {name, model, chip, memory, disk, free, system, engine}}
//         {"done": what} or {"wrong": what, "why"}
//   hears {"set": [name, value]} {"size": "bigger"} {"rate": 120}
//         {"opens": [kind, id]} {"computerName": name} {"password": [old, new]}
//
// A password that isn't changed is told as "password-old", "password-new" or
// "password", after what was wrong with it.
//
// Closing stdin ends it.
// =============================================================================
import Gio from "gi://Gio";
import GLib from "gi://GLib";

const loop = new GLib.MainLoop(null, false);
const out = Gio.File.new_for_path("/dev/stdout").append_to(Gio.FileCreateFlags.NONE, null);
function say(what) {
    try {
        out.write_all(`${JSON.stringify(what)}\n`, null);
    } catch {
        loop.quit();                    // nobody listens any more
    }
}
const read = path => new TextDecoder().decode(Gio.File.new_for_path(path).load_contents(null)[1]).replaceAll("\0", " ").trim();
const tryTo = (what, otherwise = "") => {
    try {
        return what();
    } catch {
        return otherwise;
    }
};
const plan = (() => {
    const text = read(Gio.File.new_for_uri(import.meta.url).get_parent().get_child("settings-plan.js").get_path()).replace(/^\.pragma library$/m, "");
    return new Function(`${text}; return { KEYS, sizes, sizeNow, arranged };`)();
})();
const run = (...words) => new Promise(done => {
    const child = Gio.Subprocess.new(words, Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
    child.communicate_utf8_async(null, null, (_child, result) => {
        const [, text] = child.communicate_utf8_finish(result);
        done(child.get_successful() ? text : "");
    });
});

// --- the values --------------------------------------------------------------------
const source = Gio.SettingsSchemaSource.get_default();
const kept = new Map();
for (const [name, [place, key, kind]] of Object.entries(plan.KEYS)) {
    // One that this version of the engine doesn't have is left out.
    const schema = source.lookup(place, true);
    if (!schema?.has_key(key))
        continue;
    const settings = new Gio.Settings({ settings_schema: schema });
    kept.set(name, { settings, key, kind });
    settings.connect(`changed::${key}`, () => say({ values: { [name]: settings.get_value(key).unpack() } }));
}
function values() {
    const now = {};
    for (const [name, { settings, key }] of kept)
        now[name] = settings.get_value(key).unpack();
    say({ values: now });
}
// The sound of both ears together is kept by the sound service.
const MONO = "node.features.audio.mono";
async function sound() {
    const found = /Value: (true|false)/.exec(await run("wpctl", "settings", MONO));
    if (found)
        say({ values: { mono: found[1] === "true" } });
}

// --- the screen --------------------------------------------------------------------
const DISPLAYS = "org.gnome.Mutter.DisplayConfig";
const bus = Gio.DBus.session;
const displays = (method, args = null) => bus.call_sync(DISPLAYS, "/org/gnome/Mutter/DisplayConfig", DISPLAYS, method, args, null, Gio.DBusCallFlags.NONE, 10000, null);
// Only on the MacBook Neo may a screen use other numbers of dots than its own.
// On Macs with a separate layer for the pointer the engine freezes (Aurora 7358).
// The checks have no MacBook, and say so.
const more = GLib.getenv("MIRACLE_SIZES") === "all" || /apple,j700/.test(tryTo(() => read("/proc/device-tree/compatible")));
function covers({ width, height }, scale, turn, dots) {
    const [wide, high] = (turn % 2 === 1 ? [height, width] : [width, height]).map(side => dots ? side : Math.round(side / scale));
    return { width: wide, height: high };
}
function screens() {
    const [serial, monitors, logical, how] = displays("GetCurrentState").recursiveUnpack();
    // The engine can count in the screen's own dots instead (2), whatever the scale.
    const dots = how["layout-mode"] === 2;
    const parts = monitors.map(([[name], modes, about]) => ({
        name, about,
        modes: modes.map(([id, width, height, rate, best, scales, how]) => ({ id, width, height, rate, best, scales, own: !!how["is-preferred"], now: !!how["is-current"] }))
    }));
    const now = part => part.modes.find(mode => mode.now);
    const all = logical.map(([x, y, scale, turn, first, names]) => {
        const mine = names.map(([name]) => parts.find(part => part.name === name));
        const mode = now(mine[0]);
        return {
            x, y, scale, turn, first, mine, parts: mine.map(part => [part.name, now(part).id]),
            ...covers(mode, scale, turn, dots)
        };
    });
    const main = all.find(one => one.mine.some(part => part.about["is-builtin"])) ?? all.find(one => one.first) ?? all[0];
    return { serial, dots, all, main, part: main.mine[0], mode: now(main.mine[0]) };
}
function screen() {
    const { main, part, mode } = screens();
    const three = plan.sizes(part.modes, more);
    const rates = [...new Set(part.modes.filter(one => one.width === mode.width && one.height === mode.height).map(one => Math.round(one.rate)))].sort((a, b) => a - b);
    say({
        screen: {
            sizes: Object.keys(three).filter(name => three[name]), size: plan.sizeNow(three, mode.width / main.scale), rates, rate: Math.round(mode.rate),
            name: part.about["display-name"] ?? part.name, dots: [mode.width, mode.height]
        }
    });
}
function change(mode, scale) {
    const { serial, dots, all, main, part } = screens();
    const { width, height } = covers(part.modes.find(one => one.id === mode), scale, main.turn, dots);
    const next = plan.arranged(all, part.name, mode, scale, width, height);
    // 2: keep it. The engine asks first, and goes back by itself without an answer.
    displays("ApplyMonitorsConfig", new GLib.Variant("(uua(iiduba(ssa{sv}))a{sv})", [serial, 2,
        next.map(one => [one.x, one.y, one.scale, one.turn, one.first, one.parts.map(([name, id]) => [name, id, {}])]), {}]));
}
bus.signal_subscribe(DISPLAYS, DISPLAYS, "MonitorsChanged", null, null, Gio.DBusSignalFlags.NONE, () => tryTo(screen));

// --- which app opens what ------------------------------------------------------------
const KINDS = {
    web: ["x-scheme-handler/https", "x-scheme-handler/http", "text/html"],
    mail: ["x-scheme-handler/mailto"],
    video: ["video/mp4", "video/quicktime", "video/x-matroska", "video/webm"],
    music: ["audio/mpeg", "audio/x-wav", "audio/flac", "audio/mp4"],
    pictures: ["image/jpeg", "image/png", "image/webp", "image/heif"],
    pages: ["application/pdf"]
};
function opens() {
    const told = {};
    for (const [kind, [first]] of Object.entries(KINDS)) {
        const all = Gio.AppInfo.get_all_for_type(first).filter(app => app.should_show()).map(app => ({ id: app.get_id(), name: app.get_name() }));
        if (all.length > 0)
            told[kind] = { now: Gio.AppInfo.get_default_for_type(first, false)?.get_id() ?? "", all };
    }
    say({ opens: told });
}

// --- this computer ---------------------------------------------------------------------
async function computer() {
    const field = (text, name) => new RegExp(`^${name}=(?:"([^"]*)"|(.*))$`, "m").exec(text)?.slice(1).find(part => part) ?? "";
    const system = tryTo(() => read("/etc/os-release"));
    const memory = Number(/MemTotal:\s+(\d+)/.exec(tryTo(() => read("/proc/meminfo")))?.[1] ?? 0) * 1024;
    const disk = tryTo(() => Gio.File.new_for_path(GLib.get_home_dir()).query_filesystem_info("filesystem::size,filesystem::free", null), null);
    const model = tryTo(() => read("/proc/device-tree/model")) || tryTo(() => read("/sys/class/dmi/id/product_name"));
    const chip = /model name\s*:\s*(.+)/.exec(tryTo(() => read("/proc/cpuinfo")))?.[1] ?? "";
    say({
        computer: {
            name: (await run("hostnamectl", "--pretty")).trim() || GLib.get_host_name(), model, chip, cores: GLib.get_num_processors(), memory,
            disk: disk?.get_attribute_uint64("filesystem::size") ?? 0, free: disk?.get_attribute_uint64("filesystem::free") ?? 0,
            system: field(system, "PRETTY_NAME") || field(system, "NAME"), build: field(system, "OSTREE_VERSION") || field(system, "BUILD_ID"),
            engine: (await run("uname", "-r")).trim(), reader: GLib.find_program_in_path("orca") !== null
        }
    });
}

// `passwd` rather than the accounts service, because it also gives the new password
// to the ring of keys, where the apps keep theirs. It would stay locked otherwise.
function password(old, fresh) {
    const start = new Gio.SubprocessLauncher({ flags: Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_MERGE });
    start.setenv("LC_ALL", "C", true);
    const child = start.spawnv(["passwd"]);
    return new Promise((done, failed) => {
        const wrong = kind => failed(Object.assign(new Error("passwd said no"), { kind }));
        const words = child.get_stdin_pipe();
        let heard = "", asked = 0;
        const questions = () => (heard.match(/password: ?/gi) ?? []).length;
        // It asks one thing at a time, and what is said too early gets lost.
        const listen = () => child.get_stdout_pipe().read_bytes_async(4096, GLib.PRIORITY_DEFAULT, null, (pipe, result) => {
            const bytes = pipe.read_bytes_finish(result);
            if (bytes.get_size() === 0) {
                child.wait_async(null, (_child, waited) => {
                    child.wait_finish(waited);
                    if (child.get_successful())
                        done();
                    else
                        wrong(!/new password/i.test(heard) ? "password-old" : questions() > 3 || /BAD PASSWORD/.test(heard) ? "password-new" : "password");
                });
                return;
            }
            heard += new TextDecoder().decode(bytes.get_data());
            // A fourth question means that it wants another new one.
            for (; asked < questions(); asked++) {
                if (asked >= 3) {
                    child.force_exit();
                    break;
                }
                words.write_all(`${asked === 0 ? old : fresh}\n`, null);
            }
            listen();
        });
        listen();
    });
}

const orders = {
    async set([name, value]) {
        if (name === "mono") {
            await run("wpctl", "settings", "--save", MONO, String(value));
            await sound();
            return;
        }
        const { settings, key, kind } = kept.get(name);
        settings.set_value(key, new GLib.Variant(kind, value));
        Gio.Settings.sync();
    },
    async size(name) {
        const one = plan.sizes(screens().part.modes, more)[name];
        change(one.mode, one.scale);
    },
    async rate(rate) {
        const { main, part, mode } = screens();
        change(part.modes.find(one => one.width === mode.width && one.height === mode.height && Math.round(one.rate) === rate).id, main.scale);
    },
    async opens([kind, id]) {
        const app = Gio.AppInfo.get_all_for_type(KINDS[kind][0]).find(one => one.get_id() === id);
        for (const type of KINDS[kind])
            app.set_as_default_for_type(type);
        opens();
    },
    async password([old, fresh]) {
        await password(old, fresh);
    },
    async computerName(name) {
        await run("hostnamectl", "set-hostname", "--pretty", name);
        await computer();
    }
};

const input = new Gio.DataInputStream({ base_stream: Gio.File.new_for_path("/dev/stdin").read(null) });
function hear() {
    input.read_line_async(GLib.PRIORITY_DEFAULT, null, async (_input, result) => {
        const [line] = input.read_line_finish_utf8(result);
        if (line === null) {
            loop.quit();
            return;
        }
        const [what, value] = Object.entries(JSON.parse(line))[0];
        try {
            await orders[what](value);
            say({ done: what });
        } catch (error) {
            say({ wrong: error.kind ?? what, why: error.message });
        }
        hear();
    });
}
for (const [what, tell] of Object.entries({ values, screen, opens })) {
    try {
        tell();
    } catch (error) {
        say({ wrong: what, why: error.message });
    }
}
sound();
computer();
hear();
loop.run();
