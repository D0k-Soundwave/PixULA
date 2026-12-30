'use strict';
/**
 * Every command in the menus, one after another, in four kinds of screen mode, opened from the folder and from a web address - and
 * not one message or issue from Chrome (the watcher in clean-page.js fails the test on the first). Each command is run on a picture
 * with two layers, a selection and something to undo, so as many of them as possible have work to do; every dialog one opens is
 * drawn, then closed. The list is the menus themselves, so a new command is covered the day it is added.
 */
const fs = require('fs');
const path = require('path');
const { test, expect, markStep } = require('./clean-page');
const { boot } = require('./helpers');

const ROOT = path.resolve(__dirname, '..', '..');
// These end the page or leave it: they have tests of their own.
const NOT_HERE = new Set(['settings:resetAll']);

async function openApp(page, from) {
    if (from === 'the folder') return boot(page);
    await page.route('http://localhost/**', (route) => {
        const rel = decodeURIComponent(new URL(route.request().url()).pathname).replace(/^\/+/, '') || 'index.html';
        const file = path.join(ROOT, rel);
        return file.startsWith(ROOT) && fs.existsSync(file) ? route.fulfill({ path: file }) : route.fulfill({ status: 404, body: '' });
    });
    await page.goto('http://localhost/index.html');
    await page.waitForSelector('html[data-app-ready]', { timeout: 15000 });
}

for (const [mode, from] of [['standard_ula', 'the folder'], ['standard_ula', 'a web address'], ['ula_plus', 'the folder'],
    ['layer2_256', 'a web address'], ['gigascreen', 'the folder']]) {
    test(`every menu command in ${mode}, opened from ${from}, without a message from Chrome`, async ({ page }) => {
        test.setTimeout(90000);
        page.on('dialog', (d) => d.accept().catch(() => {}));
        // No file chooser and no save window may open: files go nowhere, choosers answer "cancelled".
        await page.addInitScript(() => {
            window.showSaveFilePicker = async () => ({ name: 'x', createWritable: async () => ({ write: async () => {}, close: async () => {}, abort: async () => {} }) });
            window.showOpenFilePicker = window.showDirectoryPicker = async () => { throw new DOMException('cancelled', 'AbortError'); };
            const click = HTMLInputElement.prototype.click;
            HTMLInputElement.prototype.click = function () {
                if (this.type === 'file') this.dispatchEvent(new Event('cancel')); else click.call(this);
            };
        });
        await openApp(page, from);
        const actions = await page.evaluate(() => [...new Set(MenuSystem.listCommands().map((c) => c.action))]);
        expect(actions.length).toBeGreaterThan(100);
        let ran = 0;
        for (const action of actions) {
            if (NOT_HERE.has(action)) continue;
            markStep(page, action);
            ran += await page.evaluate(async ([a, m]) => {
                for (const el of document.querySelectorAll('[id^="dialog-"]')) Dialog.close(el.id.slice(7));
                FileManager.hasUnsavedChanges = false;
                ScreenModeService.applyModeRaw(m);
                LayerManager.reset();
                UndoRedo.clear();
                const draw = (y) => {
                    UndoRedo.beginAction('line');
                    for (let x = 10; x < 60; x++) PixelDrawRoutine.draw(x, y, ColorManager.getCurrentSelection(), DRAW_MODE.NORMAL);
                    UndoRedo.endAction();
                };
                draw(20);
                LayerManager.setCurrentLayer(LayerManager.addLayer().index);
                draw(24);
                SelectionService.setSelection({ x: 8, y: 16, width: 32, height: 16 });
                const command = MenuSystem.listCommands().find((c) => c.action === a);
                if (!command || command.disabled) return 0;
                MenuSystem._executeAction(a);
                await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
                return 1;
            }, [action, mode]);
        }
        expect(ran, 'most of the commands could run').toBeGreaterThan(80);
        await page.waitForTimeout(500);   // Chrome reports form issues a moment after a dialog has settled
    });
}
