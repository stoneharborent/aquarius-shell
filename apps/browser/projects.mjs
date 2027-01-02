// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// projects.mjs: the projects of the desktop, and their groups
// =============================================================================
// On MiracleOS a window belongs to the project it was opened in, and the browser goes
// along with that: in "Short film" somebody sees the pages of Short film. On the phone
// they are in a group with the same name.
//
//   - A project has a group from the first moment, but the others only hear of it once
//     there is a page in it. Whoever deletes it on the phone doesn't get it back empty.
//   - Two groups with the name of one project become one. That happens when somebody used
//     it here before the box brought the pages from the phone.
//   - A project without a name has the first group, and keeps it. On the phone that one is
//     called Tabs, and everything that belongs nowhere else is in it.
//
// The desktop writes down which project is open (miracle/Desk.qml), and that file is
// never written here. Who wants to go to another one asks the desktop. Other desktops have no
// projects, and then there are only groups.
// =============================================================================
import { complain } from "./complain.mjs";
import { readNow } from "./disk.mjs";
import { PROJECTS } from "./last.mjs";
import { part } from "./parts.mjs";
import { DEFAULT_GROUP, joinGroups, noteGroups, sessionOf } from "./records.mjs";

const { SessionStore } = part("moz-src:///browser/components/sessionstore/SessionStore.sys.mjs");
const { Subprocess } = part("resource://gre/modules/Subprocess.sys.mjs");
const { setTimeout } = part("resource://gre/modules/Timer.sys.mjs");

const { env, dirsvc } = Services;
const isMiracle = env.get("XDG_CURRENT_DESKTOP").split(":").includes("MiracleOS");
const file = PathUtils.join(env.get("XDG_CONFIG_HOME") || PathUtils.join(dirsvc.get("Home", Ci.nsIFile).path, ".config"), "miracleos", "desktop.json");
const plain = name => name.trim().toLowerCase();
const now = () => new Date().toISOString();

// { key, shown, names }: the project that is open now, all that a screen shows, and what each of
// them is called. Null, if nobody has made a project yet.
export function openProject() {
    const { project, projects, screens } = isMiracle && readNow(file) || {};
    if (!projects || !(project in projects))
        return null;
    const names = Object.fromEntries(Object.entries(projects).map(([key, { name }]) => [key, name || ""]));
    return { key: project, shown: [project, ...Object.values(screens ?? {})], names };
}

export class Projects {
    // `groups` says which group a project has: { key: { id, name } }, with the name the project had
    // the last time. `keep` is given the records that changed here.
    static async start(book, store, keep) {
        const projects = Object.assign(new Projects(), { book, store, keep, groups: await store.kept("projects") ?? {} });
        projects.tell();
        return projects;
    }
    write() {
        this.store.keep("projects", this.groups);
        this.tell();
    }
    // At its next start Firefox opens the windows long before we can read our own file. So it keeps
    // a note, together with them, which project has which group (last.mjs).
    tell() {
        SessionStore.setCustomGlobalValue(PROJECTS, JSON.stringify(Object.fromEntries(Object.entries(this.groups).map(([key, { id }]) => [key, id]))));
    }
    isThere(id) {
        const record = this.book.records.get(id);
        return id === DEFAULT_GROUP || !!record && !record.deletedAt;
    }
    // Those that nobody else knows of yet.
    get waiting() {
        return Object.values(this.groups).filter(({ id }) => !this.isThere(id));
    }
    // Every group with this name that no other project has. The older one comes first, so that
    // two computers that look at the same time choose the same.
    named(name, mine) {
        const taken = Object.values(this.groups).filter(group => group !== mine).map(({ id }) => id);
        const age = id => id === DEFAULT_GROUP ? -Infinity : Date.parse(this.book.records.get(id).stamps.name) || 0;
        return sessionOf(this.book).groups.filter(group => plain(group.name) === plain(name) && !taken.includes(group.id)).map(({ id }) => id)
            .sort((one, other) => age(one) - age(other) || (one < other ? -1 : 1));
    }

    // The group that is already there for a project with this name.
    waitsFor(name) {
        return name === "" ? DEFAULT_GROUP : this.named(name)[0];
    }

    // The group of the project that is open now, or nothing where there are no projects.
    group() {
        const project = openProject();
        if (!project)
            return undefined;
        if (!this.groups[project.key]) {
            const name = project.names[project.key];
            this.groups[project.key] = { id: this.waitsFor(name) ?? Services.uuid.generateUUID().toString().slice(1, -1), name };
            this.write();
        }
        return this.groups[project.key].id;
    }
    // The project that has this group, or that gets it as soon as somebody opens the browser there.
    projectOf(group) {
        return Object.entries(openProject()?.names ?? {}).find(([key, name]) => (this.groups[key]?.id ?? this.waitsFor(name)) === group)?.[0];
    }
    // Asks the desktop to go to this project, with the browser in front there. Says whether it did.
    async goTo(key) {
        try {
            const command = await Subprocess.pathSearch("miracleos-desktop"), asked = await Subprocess.call({ command, arguments: ["project", key, "miracleos-browser"] });
            if ((await asked.wait()).exitCode !== 0)
                return false;
        } catch (error) {
            complain(error);
            return false;
        }
        // It writes that down a moment later.
        for (let tries = 0; tries < 40; tries++) {
            if (openProject()?.shown.includes(key))
                return true;
            await new Promise(over => setTimeout(over, 50));
        }
        return false;
    }
    // Says whether something happened to the projects since the last time. One that got another name
    // takes its group along, unless somebody has given that a name of its own. The group of one that
    // is gone stays, with its pages.
    follow() {
        const names = openProject()?.names ?? {}, others = Object.entries(this.groups).filter(([key, group]) => names[key] !== group.name);
        if (Object.keys(names).length === 0 || others.length === 0)
            return false;
        for (const [key, group] of others) {
            if (!(key in names)) {
                delete this.groups[key];
                continue;
            }
            const all = sessionOf(this.book).groups.filter(({ id }) => this.book.records.has(id));
            this.keep(noteGroups(this.book, all.map(one => one.id === group.id && plain(one.name) === plain(group.name) ? { ...one, name: names[key] } : one), now()));
            group.name = names[key];
        }
        this.write();
        return true;
    }
    // Gives [from, to] for every group whose pages are in another one now.
    join() {
        const moved = [];
        for (const mine of Object.values(this.groups)) {
            const [first, ...others] = this.named(mine.name, mine);
            if (!first)
                continue;
            for (const other of others) {
                this.keep(joinGroups(this.book, other, first, now()));
                moved.push([other, first]);
            }
            if (mine.id === first)
                continue;
            if (!this.isThere(mine.id))
                moved.push([mine.id, first]);
            mine.id = first;
            this.write();
        }
        return moved;
    }
}
