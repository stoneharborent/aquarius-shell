// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// =============================================================================
// record-plan.js: where the screen and the camera go in a video of the screen
// =============================================================================
// The layouts and their measures come from Record, our game capture app
// (pip_layout and canvas_layout in record-core/src/plans.rs), so that a video
// made here looks like one made there. "Side by side" is new.
//
// Plain JavaScript without a pixel of drawing, so tests/record-plan-tests.mjs
// can run it. Used by the panel that shows the video before it is made, and by
// record.js that makes it.
// =============================================================================
.pragma library

var LAYOUTS = [
    { id: "classic", tall: false, corner: "right bottom", size: 0.22, shape: "rounded" },
    { id: "corner", tall: false, corner: "left bottom", size: 0.22, shape: "rounded" },
    { id: "bubble", tall: false, corner: "left bottom", size: 0.16, shape: "circle" },
    { id: "bubble-top", tall: false, corner: "right top", size: 0.16, shape: "circle" },
    { id: "big", tall: false, corner: "right bottom", size: 0.30, shape: "rounded" },
    { id: "square", tall: false, corner: "left top", size: 0.22, shape: "square" },
    { id: "beside", tall: false },
    { id: "split", tall: true },
    { id: "whole", tall: true }
];
var MARGIN = 0.035;     // from the edge, as a part of the height
var SPLIT = 0.57;       // how much of a tall video is the screen
var BESIDE = 0.64;      // how much of a wide one is, side by side

function even(value) {
    return Math.max(2, Math.round(value / 2) * 2);
}
function find(id) {
    return LAYOUTS.find(function (layout) { return layout.id === id; }) || null;
}

// A picture that covers this area without stretching. What sticks out goes to
// the right and below the area, or to the left and above: `pan` 0 to 1.
function cover(screen, area, pan) {
    var scale = Math.max(area.width / screen.width, area.height / screen.height);
    var width = screen.width * scale;
    var height = screen.height * scale;
    return {
        x: Math.round(area.x - (width - area.width) * pan),
        y: Math.round(area.y - (height - area.height) * 0.5),
        width: Math.round(width),
        height: Math.round(height)
    };
}

// screen: { width, height } in pixels. layout: one of the ids, or "" without a
// camera. pan: what a tall or a side by side video shows of the screen, 0 is
// its left and 1 its right.
// Gives { canvas, screen, camera }. The camera always lies on top, so what the
// screen has too much of disappears behind it.
function plan(screen, layout, pan) {
    var kind = find(layout);
    var shown = pan === undefined ? 0.5 : Math.min(1, Math.max(0, pan));
    if (!kind || !kind.tall) {
        var canvas = { width: even(screen.width), height: even(screen.height) };
        var all = { x: 0, y: 0, width: canvas.width, height: canvas.height };
        if (!kind)
            return { canvas: canvas, screen: all, camera: null };
        if (!kind.shape) {
            var left = even(canvas.width * BESIDE);
            return {
                canvas: canvas,
                screen: cover(screen, { x: 0, y: 0, width: left, height: canvas.height }, shown),
                camera: { x: left, y: 0, width: canvas.width - left, height: canvas.height, radius: 0, border: false }
            };
        }
        var wide = Math.round(canvas.width * kind.size);
        var high = Math.round(wide * (kind.shape === "rounded" ? 9 / 16 : 0.72));
        if (kind.shape !== "rounded")
            wide = high;
        var margin = Math.round(canvas.height * MARGIN);
        return {
            canvas: canvas,
            screen: all,
            camera: {
                x: kind.corner.indexOf("left") >= 0 ? margin : canvas.width - margin - wide,
                y: kind.corner.indexOf("top") >= 0 ? margin : canvas.height - margin - high,
                width: wide,
                height: high,
                radius: kind.shape === "circle" ? high / 2 : Math.round(high * (kind.shape === "square" ? 0.12 : 0.09)),
                border: true
            }
        };
    }
    // Never smaller than what phones show, however small the part is.
    var width = Math.min(2160, Math.max(1080, even(Math.min(screen.width, screen.height))));
    var height = even(width * 16 / 9);
    if (kind.id === "split") {
        var part = even(height * SPLIT);
        return {
            canvas: { width: width, height: height },
            screen: cover(screen, { x: 0, y: height - part, width: width, height: part }, shown),
            camera: { x: 0, y: 0, width: width, height: height - part, radius: 0, border: false }
        };
    }
    // The whole screen below. A part that is tall itself leaves the camera
    // less, but never less than a third.
    var most = height - even(height / 3);
    var tall = even(width * screen.height / screen.width);
    var below = Math.min(tall, most);
    var across = tall > most ? even(most * screen.width / screen.height) : width;
    return {
        canvas: { width: width, height: height },
        screen: { x: Math.round((width - across) / 2), y: height - below, width: across, height: below },
        camera: { x: 0, y: 0, width: width, height: height - below, radius: 0, border: false }
    };
}
