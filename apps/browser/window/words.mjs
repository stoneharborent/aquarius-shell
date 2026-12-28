// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// words.mjs: sizes, days and times, in the words of our other apps
// =============================================================================
// Files says "48 MB" and "2 minutes left" (apps/files/plan.js and Words.qml), and so does the
// browser. tests/browser-tests.mjs compares the two.
// =============================================================================
const UNITS = ["bytes", "KB", "MB", "GB", "TB", "PB"], HERE = "en-US";

export function sizeText(bytes) {
    let size = Math.max(0, Number(bytes) || 0), at = 0;
    for (; size >= 999.5 && at < UNITS.length - 1; at++)
        size /= 1000;
    if (at === 0)
        return size === 1 ? "1 byte" : `${size} bytes`;
    return `${size < 9.95 ? size.toFixed(1).replace(/\.0$/, "") : Math.round(size)} ${UNITS[at]}`;
}
export function leftText(seconds) {
    const minutes = Math.round(seconds / 60), hours = Math.floor(minutes / 60);
    if (seconds < 55)
        return "Less than a minute left";
    if (minutes < 60)
        return minutes === 1 ? "1 minute left" : `${minutes} minutes left`;
    return hours === 1 ? `1 hour and ${minutes % 60} minutes left` : `${Math.round(minutes / 60)} hours left`;
}
export const clockText = date => date.toLocaleTimeString(HERE, { hour: "numeric", minute: "2-digit" });
export function dayText(date, now = new Date()) {
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    if (date.toDateString() === now.toDateString())
        return "Today";
    if (date.toDateString() === yesterday.toDateString())
        return "Yesterday";
    return date.toLocaleDateString(HERE, date.getFullYear() === now.getFullYear() ? { weekday: "long", month: "long", day: "numeric" } : { month: "long", day: "numeric", year: "numeric" });
}
