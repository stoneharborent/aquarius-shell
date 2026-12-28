// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// look.mjs: the colors of the desktop, and the edge of the window
// =============================================================================
// The desktop writes down what it looks like right now (miracle/Look.qml): light or dark,
// the color somebody chose, more contrast. The browser takes that, so it changes together
// with the rest of the screen. Without our desktop the colors in window.css count.
//
// A private window is dark at any time, like Private on the phone.
// =============================================================================
import { readNow } from "../disk.mjs";
import { part } from "../parts.mjs";

const FILE = PathUtils.join(Services.env.get("XDG_RUNTIME_DIR") || "/", "miracleos-look.json");
// Our style sheets, and how much each of them counts.
const SHEETS = [["window.css", "AUTHOR_SHEET"], ["colors.css", "USER_SHEET"], ["firefox.css", "USER_SHEET"], ["hints.css", "AGENT_SHEET"]];
// Where Firefox's own pages are. Left out: the two that belong to websites, the red one about a
// dangerous site, and the tools for those who build websites. Its drawings would count as pages too,
// and each would get a ground behind it.
const INSIDE = "(about:(?!blank|srcdoc|blocked|debugging|devtools)|chrome://(?!devtools/|browser/content/browser[.]xhtml|.*[.]svg)).*";
// Its reader for PDFs shows each of them under the address that the file has. Only this tells its page from
// a website.
const READER = ':root[mozdisallowselectionprint]:has(> head > link[href="resource://pdf.js/web/viewer.css"])';
// Letters that stand out more, when somebody has asked the desktop for that.
const STRONG = { ink: "#FFFFFF", quiet: "#DCE6EB", edge: "#FFFFFF99", line: "#FFFFFF66", field: "#FFFFFF24" };
const every = () => [...Services.wm.getEnumerator("navigator:browser")].filter(window => window.document.documentElement.hasAttribute("our-window"));

// The fonts belong to the desktop, and lie beside our own part.
const art = Services.io.newURI("resource://miracle/window/look.mjs"), folder = Services.io.getProtocolHandler("resource").QueryInterface(Ci.nsIResProtocolHandler);
const place = Services.io.newURI(folder.resolveURI(art)).QueryInterface(Ci.nsIFileURL).file;
place.normalize();
const top = place.parent.parent.parent.parent;
["miracle", "art"].forEach(step => top.append(step));
folder.setSubstitution("miracle-art", Services.io.newFileURI(top));

// By day only the color that somebody chose fits into a private window.
function colorsFor(window) {
    const colors = readNow(FILE) ?? {}, { chosen, chosenInk, ink = "#FFFFFF" } = colors, { g: light } = window.InspectorUtils.colorToRGBA(ink);
    if (light > 127 || !window.document.documentElement.hasAttribute("our-private"))
        return colors;
    return { chosen, chosenInk, ...light === 0 && STRONG };
}
const nameOf = name => `--desk-${name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)}`;
function paint(window) {
    const { style } = window.document.documentElement;
    [...style].filter(name => name.startsWith("--desk-")).forEach(name => style.removeProperty(name));
    for (const [name, color] of Object.entries(colorsFor(window)))
        style.setProperty(nameOf(name), color);
}

// Firefox's own pages have no window of ours around them that could tell them a color. So they get one
// sheet with everything in it, and a new one when the colors change.
const all = Cc["@mozilla.org/content/style-sheet-service;1"].getService(Ci.nsIStyleSheetService);
const text = name => Cu.readUTF8URI(Services.io.newURI(`resource://miracle/window/${name}`));
let inside = null;
export function paintInside() {
    const colors = Object.entries(readNow(FILE) ?? {}).map(([name, color]) => `${nameOf(name)}: ${color};`).join(" ");
    const ours = `:root { ${colors} } ${text("colors.css")}`, pages = `@-moz-document regexp("${INSIDE}") { ${ours} ${text("inside.css")} }`, reader = `${ours} ${text("reader.css")}`.replaceAll(":root", READER);
    const sheet = Services.io.newURI(`data:text/css;charset=utf-8,${encodeURIComponent(`${pages} ${reader}`)}`);
    if (inside?.equals(sheet))
        return;
    all.loadAndRegisterSheet(sheet, all.USER_SHEET);
    if (inside)
        all.unregisterSheet(inside, all.USER_SHEET);
    inside = sheet;
}

// GNOME tells every app when it gets light or dark. A new color of the same kind isn't told, so it is
// also looked up when somebody comes back to the browser.
Services.obs.addObserver(() => {
    every().forEach(paint);
    paintInside();
}, "look-and-feel-changed");

export function dress(window, isPrivate) {
    window.document.documentElement.setAttribute("our-window", "");
    window.document.documentElement.toggleAttribute("our-private", isPrivate);
    SHEETS.forEach(([name, kind]) => window.windowUtils.loadSheetUsingURIString(`resource://miracle/window/${name}`, window.windowUtils[kind]));
    window.addEventListener("activate", () => {
        paint(window);
        paintInside();
    });
    paint(window);
}
export function undress(window) {
    window.document.documentElement.removeAttribute("our-window");
    SHEETS.forEach(([name, kind]) => window.windowUtils.removeSheetUsingURIString(`resource://miracle/window/${name}`, window.windowUtils[kind]));
}

// The edge of a window belongs to GTK, and there it has a line of its own and other corners. This
// is for our program only. Out there, beyond the line, is where somebody takes hold of the window to pull it.
const EDGE = "decoration, decoration:backdrop { border-radius: 14px; box-shadow: none; margin: 10px; border: none; }";
export function cutCorners() {
    const { ctypes } = part("resource://gre/modules/ctypes.sys.mjs"), { default_abi: abi, voidptr_t: any, bool, char, ssize_t, unsigned_int, void_t } = ctypes;
    const gtk = ctypes.open("libgtk-3.so.0"), gdk = ctypes.open("libgdk-3.so.0");
    try {
        const style = gtk.declare("gtk_css_provider_new", abi, any)(), screen = gdk.declare("gdk_screen_get_default", abi, any)();
        if (screen.isNull() || !gtk.declare("gtk_css_provider_load_from_data", abi, bool, any, char.ptr, ssize_t, any)(style, EDGE, -1, null))
            return;
        // As strong as what somebody writes for themselves.
        gtk.declare("gtk_style_context_add_provider_for_screen", abi, void_t, any, any, unsigned_int)(screen, style, 800);
    } finally {
        gtk.close();
        gdk.close();
    }
}
