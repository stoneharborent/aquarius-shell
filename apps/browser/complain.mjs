// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// complain.mjs: when something of ours didn't work
// =============================================================================
// Firefox writes that into a console that nobody opens. So it goes to the error output as
// well, and from there into the journal of the computer (session/gnome/miracleos-browser).
//
// The journal is kept, and it is read by others when they help. Where somebody was in the web is
// none of their business, so no address gets in there.
// =============================================================================
import { part } from "./parts.mjs";

const PLACES = /\b(?:https?|wss?|ftp|file|blob|data):[^\s"'<>)]*/gi;
const ERRORS = 2;                       // the number of that output

// All of it in one line, because that is what the journal keeps together.
const textOf = one => one?.message ? [`${one.name ?? "Error"}: ${one.message}`, ...(one.stack ?? "").trim().split("\n")].join(" < ") : String(one);
let write = null;
function open() {
    const { ctypes } = part("resource://gre/modules/ctypes.sys.mjs");
    return ctypes.open("libc.so.6").declare("write", ctypes.default_abi, ctypes.ssize_t, ctypes.int, ctypes.char.ptr, ctypes.size_t);
}

export function complain(...what) {
    console.error("MiracleOS:", ...what);
    const text = `MiracleOS: ${what.map(textOf).join(" ").replace(PLACES, "…").replaceAll("\n", " ")}\n`;
    try {
        write ??= open();
        write(ERRORS, text, new TextEncoder().encode(text).length);
    } catch (error) {
        console.error(error);
    }
}
