// SPDX-FileCopyrightText: 2026 Stone Harbor Entertainment
// SPDX-License-Identifier: Apache-2.0
// Turns the icon drawings (source/icons/*.svg) into the pictures the desktop
// shows (icons/*.png). Needs Playwright and its Chromium. See draw-icons.py.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const from = path.join(__dirname, 'icons');
const to = path.join(__dirname, '..', 'icons');

(async () => {
    const browser = await chromium.launch();
    // 96 points at 3 times the size: sharp at 34 points on any Mac, and large
    // enough for the bigger icons that search and the wall of projects need.
    const page = await browser.newPage({ viewport: { width: 96, height: 96 }, deviceScaleFactor: 3 });
    fs.mkdirSync(to, { recursive: true });
    for (const file of fs.readdirSync(from).filter(f => f.endsWith('.svg'))) {
        const svg = fs.readFileSync(path.join(from, file), 'utf8');
        await page.setContent(`<style>body{margin:0}svg{display:block}</style>${svg}`);
        await page.screenshot({ path: path.join(to, file.replace('.svg', '.png')), omitBackground: true });
        console.log(file);
    }
    await browser.close();
})();
