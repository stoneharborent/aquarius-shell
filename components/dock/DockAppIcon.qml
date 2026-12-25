// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
import QtQuick

// Size the artwork, including icons whose files contain transparent margins.
// Vendor files stay untouched. A bounded enlargement preserves unusual marks.
Item {
    id: root
    property url source
    property real implicitSize: 48
    readonly property bool ready: original.status === Image.Ready && !emptyArtwork
    readonly property bool error: original.status === Image.Error || emptyArtwork
    implicitWidth: implicitSize
    implicitHeight: implicitSize

    property bool emptyArtwork: false
    property bool normalized: false
    property bool analysisFailed: false
    // Where the artwork sits inside its file, and how far it can be enlarged.
    // Shares of the whole icon, so they hold at any size and any screen scale.
    property real zoom: 1
    property real shiftX: 0
    property real shiftY: 0
    function reset() {
        normalized = false;
        emptyArtwork = false;
        analysisFailed = false;
        zoom = 1;
        shiftX = 0;
        shiftY = 0;
        reader.loadSource();
    }
    onSourceChanged: reset()

    Image {
        id: original
        width: parent.width
        height: parent.height
        x: root.shiftX * width
        y: root.shiftY * height
        scale: root.zoom
        source: root.source
        sourceSize: Qt.size(192, 192)
        asynchronous: true
        fillMode: Image.PreserveAspectFit
        smooth: true
        visible: root.ready
        onStatusChanged: root.reset()
    }

    // Reads the icon's own pixels, once per source and never on hover frames.
    // It draws nothing. Drawing the icon here and reading that back went wrong
    // on sharp screens: at 200% the drawing had two pixels for every point, and
    // icons from the theme were drawn at half size on top of that.
    Canvas {
        id: reader
        width: 1
        height: 1
        opacity: 0
        renderTarget: Canvas.Image
        property url loadedSource
        function loadSource() {
            if (loadedSource !== root.source && loadedSource.toString() !== "")
                unloadImage(loadedSource);
            loadedSource = root.source;
            if (available && root.source.toString() !== "")
                loadImage(root.source, Qt.size(192, 192));
            requestPaint();
        }
        onAvailableChanged: loadSource()
        onImageLoaded: requestPaint()
        onPaint: {
            if (!available || root.normalized || original.status !== Image.Ready || !isImageLoaded(root.source))
                return;
            try {
                const pixels = getContext("2d").createImageData(root.source.toString()).data;
                const ratio = original.implicitWidth / original.implicitHeight;
                const wide = Math.round(Math.sqrt(pixels.length / 4 * ratio));
                const high = Math.round(pixels.length / 4 / wide);
                if (!(wide > 0) || !(high > 0) || wide * high * 4 !== pixels.length)
                    throw new Error("Icon dimensions unavailable");
                // About 192 looks along the longer side, however big the file is.
                const step = Math.max(1, Math.floor(Math.max(wide, high) / 192));
                let left = wide, top = high, right = -1, bottom = -1;
                for (let py = 0; py < high; py += step) {
                    for (let px = 0; px < wide; px += step) {
                        if (pixels[(py * wide + px) * 4 + 3] > 8) {
                            left = Math.min(left, px);
                            right = Math.max(right, px);
                            top = Math.min(top, py);
                            bottom = Math.max(bottom, py);
                        }
                    }
                }
                if (right < left) {
                    root.emptyArtwork = true;
                    return;
                }
                // Keep a pixel around the sampled silhouette for antialiasing.
                left = Math.max(0, left - step);
                top = Math.max(0, top - step);
                right = Math.min(wide, right + 2 * step);
                bottom = Math.min(high, bottom + 2 * step);
                const whole = Math.max(wide, high);
                const zoom = Math.min(1.6, whole / Math.max(right - left, bottom - top));
                root.shiftX = (wide - left - right) / 2 / whole * zoom;
                root.shiftY = (high - top - bottom) / 2 / whole * zoom;
                root.zoom = zoom;
                root.normalized = true;
            } catch (e) {
                // An icon that cannot be read is shown as it is.
                root.analysisFailed = true;
            }
        }
    }
}
