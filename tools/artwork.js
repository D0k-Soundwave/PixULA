'use strict';
/**
 * artwork.js - shows the finished pictures in docs/artwork/ in a running app,
 * for the README's pictures (readme-shots.js) and the manual's
 * (manual-shots.js).
 *
 * The files go through FileManager.loadFile, the call File > Load makes once a
 * file is chosen, so a picture is shown exactly as a person opening it sees it.
 */
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', 'docs', 'artwork');

/** Reload the app and wait until it can be used. */
async function fresh(page) {
    await page.reload();
    await page.waitForSelector('html[data-app-ready]', { timeout: 30000 });
}

/**
 * Open a picture in a freshly opened app, fitted to the window, with a tool in
 * hand. Fresh, because the app asks before it replaces a changed picture.
 * @param {Object} page - a page with the app ready
 * @param {string} name - a file in docs/artwork/
 * @param {string} toolId - the tool to select, one of the TOOLS ids
 */
async function openArtwork(page, name, toolId) {
    await fresh(page);
    const bytes = Array.from(fs.readFileSync(path.join(DIR, name)));
    const opened = await page.evaluate(async ({ bytes, name, toolId }) => {
        const ok = await FileManager.loadFile(new File([new Uint8Array(bytes)], name));
        ToolManager.selectTool(toolId);
        CanvasSystem.zoomToFit();
        return ok;
    }, { bytes, name, toolId });
    if (!opened) throw new Error('the app did not open docs/artwork/' + name);
    await page.mouse.move(2, 2);
    await page.waitForTimeout(500);
}

/**
 * Close in on one screen pixel at 800%, with the cell grid on, and take a
 * picture of the canvas area alone (right of the colour rail's collapse tab).
 * The app remembers its grids, so the cell grid is put back afterwards.
 */
async function shootCells(page, x, y, file) {
    await page.evaluate(() => {
        GridOverlay.toggleCellGrid();
        CanvasSystem.setZoom(800);
    });
    await page.waitForTimeout(400);
    await page.evaluate(({ x, y }) => {
        const s = CanvasSystem.iframeDoc.scrollingElement || CanvasSystem.iframeDoc.body;
        const canvas = CanvasSystem.iframeDoc.querySelector('canvas');
        const scale = CanvasSystem.getScale();
        s.scrollLeft = canvas.offsetLeft + x * scale - s.clientWidth / 2;
        s.scrollTop = canvas.offsetTop + y * scale - s.clientHeight / 2;
    }, { x, y });
    await page.mouse.move(2, 2);
    await page.waitForTimeout(400);
    const view = await page.locator('#canvas-viewport').boundingBox();
    const rail = await page.locator('#color-rail').boundingBox();
    const left = Math.ceil(rail.x + rail.width) + 48;
    await page.screenshot({
        path: file,
        clip: { x: left, y: view.y, width: view.x + view.width - left, height: view.height }
    });
    await page.evaluate(() => GridOverlay.toggleCellGrid());
}

module.exports = { fresh, openArtwork, shootCells };
