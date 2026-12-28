// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// disk.mjs: what the desktop writes down for its apps
// =============================================================================
// A window that opens can't wait for these, and they are small files. So they are read at once.
// =============================================================================
import { part } from "./parts.mjs";

const { FileUtils } = part("resource://gre/modules/FileUtils.sys.mjs");
const { NetUtil } = part("resource://gre/modules/NetUtil.sys.mjs");

// Null, if nobody has written it yet.
export function readNow(path) {
    try {
        const stream = Cc["@mozilla.org/network/file-input-stream;1"].createInstance(Ci.nsIFileInputStream);
        stream.init(new FileUtils.File(path), -1, 0, 0);
        return JSON.parse(NetUtil.readInputStreamToString(stream, stream.available(), { charset: "UTF-8" }));
    } catch {
        return null;
    }
}
