// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// look.mjs: the colors of the desktop, and the edge of the window
// =============================================================================
// The desktop writes down what it looks like right now (miracle/Look.qml): light or dark,
// the color somebody chose, more contrast. The browser takes that, so it changes together
// with the rest of the screen. Without our desktop the colors in window.css count.
// =============================================================================
import { readNow } from "../disk.mjs";
import { part } from "../parts.mjs";

const FILE = PathUtils.join(Services.env.get("XDG_RUNTIME_DIR") || "/", "miracleos-look.json");
const OURS = "resource://miracle/window/window.css", THEIRS = "resource://miracle/window/firefox.css";
const every = () => [...Services.wm.getEnumerator("navigator:browser")].filter(window => window.document.documentElement.hasAttribute("our-window"));

// The fonts belong to the desktop, and lie beside our own part.
const art = Services.io.newURI("resource://miracle/window/look.mjs"), folder = Services.io.getProtocolHandler("resource").QueryInterface(Ci.nsIResProtocolHandler);
const place = Services.io.newURI(folder.resolveURI(art)).QueryInterface(Ci.nsIFileURL).file;
place.normalize();
const top = place.parent.parent.parent.parent;
["miracle", "art"].forEach(step => top.append(step));
folder.setSubstitution("miracle-art", Services.io.newFileURI(top));

function paint(window) {
    const { style } = window.document.documentElement;
    [...style].filter(name => name.startsWith("--desk-")).forEach(name => style.removeProperty(name));
    for (const [name, color] of Object.entries(readNow(FILE) ?? {}))
        style.setProperty(`--desk-${name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)}`, color);
}
// GNOME tells every app when it gets light or dark. A new color of the same kind isn't told, so it is
// also looked up when somebody comes back to the browser.
Services.obs.addObserver(() => every().forEach(paint), "look-and-feel-changed");

export function dress(window) {
    window.document.documentElement.setAttribute("our-window", "");
    window.windowUtils.loadSheetUsingURIString(OURS, window.windowUtils.AUTHOR_SHEET);
    window.windowUtils.loadSheetUsingURIString(THEIRS, window.windowUtils.USER_SHEET);
    window.addEventListener("activate", () => paint(window));
    paint(window);
}
export function undress(window) {
    window.document.documentElement.removeAttribute("our-window");
    window.windowUtils.removeSheetUsingURIString(OURS, window.windowUtils.AUTHOR_SHEET);
    window.windowUtils.removeSheetUsingURIString(THEIRS, window.windowUtils.USER_SHEET);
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
