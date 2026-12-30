'use strict';
/**
 * A picture copied in another program and pasted (Ctrl+V, Edit > Paste) in a real browser. It used to drop onto the canvas
 * in one ink colour with no questions; it goes through the Import dialog now and becomes a stamp in its own colours, over
 * the picture already there. The conversion itself is pinned in Node, in every screen mode (tests/clipboard-paste.test.js).
 */
const { test, expect } = require('./clean-page');
const { boot, selectMode } = require('./helpers');

/** Fire the browser's own paste event with a picture on it: red left half, blue-on-yellow right half. */
const paste = (page, w = 32, h = 16) => page.evaluate(async ({ w, h }) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w / 2, h);
    ctx.fillStyle = '#ff0000'; ctx.fillRect(0, 0, w / 4 - 1, h);
    ctx.fillStyle = '#ffff00'; ctx.fillRect(w / 2, 0, w / 2, h);
    ctx.fillStyle = '#0000ff'; ctx.fillRect(w / 2, 0, w / 4 - 1, h);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const dt = new DataTransfer();
    dt.items.add(new File([blob], 'image.png', { type: 'image/png' }));
    window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
}, { w, h });
const dialog = (page) => page.locator('#dialog-import-conversion');
const ok = (page) => dialog(page).locator('.app-dialog-footer button.primary').click();
const floating = (page) => page.evaluate(() => {
    const fp = SelectionService.floatingPaste;
    return fp && { x: fp.x, y: fp.y, w: fp.width, h: fp.height, coloured: SelectionService.stampColoured(fp), indexed: !!fp.indices };
});
const pixels = (page, x, y, w, h) => page.evaluate(([x, y, w, h]) =>
    Array.from(Helpers.cropImageData(LayerManager.stillImageData(), { x, y, width: w, height: h }).data).join(), [x, y, w, h]);

test('Ctrl+V of a picture opens the import options, No dithering included, and OK floats it in its own colours', async ({ page }) => {
    const log = await boot(page);
    await paste(page);
    await expect(dialog(page)).toBeVisible();
    await expect(dialog(page).locator('.app-dialog-title')).toHaveText('Paste Picture');
    expect(await dialog(page).locator('.import-method').count()).toBe(3);
    await dialog(page).locator('#import-dither').selectOption('none');
    expect(await floating(page), 'nothing lands before OK').toBeNull();
    await dialog(page).locator('.import-method[data-method="smooth"]').click();
    await page.waitForTimeout(400);
    const pane = await dialog(page).locator('.import-method[data-method="smooth"] canvas').evaluate((c) =>
        Array.from(c.getContext('2d').getImageData(0, 0, 32, 16).data).join());
    await ok(page);
    await expect.poll(() => floating(page)).toEqual({ x: 0, y: 0, w: 32, h: 16, coloured: true, indexed: false });
    await page.keyboard.press('Enter');
    const attrs = await page.evaluate(() => [0, 2].map((cx) => {
        const c = LayerManager.getCurrentLayer().getCell(cx, 0);
        return [c.ink, c.paper].sort().join('/');
    }));
    expect(attrs, 'red and white, blue and yellow').toEqual(['2/7', '1/6']);
    expect(await pixels(page, 0, 0, 32, 16), 'the canvas shows what the preview showed').toBe(pane);
    expect(log.errors).toEqual([]);
});

test('Cancel pastes nothing and leaves no undo step', async ({ page }) => {
    await boot(page);
    const before = await page.evaluate(() => LayerManager.layers.length);
    await paste(page);
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
    expect(await floating(page)).toBeNull();
    expect(await page.evaluate(() => [LayerManager.layers.length, UndoRedo.canUndo()])).toEqual([before, false]);
});

test('the picture on the canvas is kept, one Ctrl+Z takes the paste away, and the options place it', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
        UndoRedo.beginAction('dot');
        PixelDrawRoutine.draw(200, 150, ColorManager.getCurrentSelection());
        UndoRedo.endAction();
        SelectionService.setSelection({ x: 40, y: 24, width: 8, height: 8 });
    });
    await paste(page);
    await expect(dialog(page)).toBeVisible();
    await expect(page.locator('#import-offset-x')).toHaveValue('40');
    await expect(page.locator('#import-offset-y')).toHaveValue('24');
    await page.locator('#import-offset-x').fill('64');
    await page.locator('#import-offset-x').dispatchEvent('change');
    await ok(page);
    await expect.poll(() => floating(page)).toMatchObject({ x: 64, y: 24, w: 32, h: 16 });
    expect(await page.evaluate(() => LayerManager.layers[1].getPixelState(200, 150))).toBe(true);
    await page.evaluate(() => UndoRedo.undo());
    expect(await floating(page)).toBeNull();
    expect(await page.evaluate(() => LayerManager.layers[1].getPixelState(200, 150))).toBe(true);
});

test('a picture bigger than the screen starts fitted, whole', async ({ page }) => {
    await boot(page);
    await paste(page, 1024, 512);
    await expect(dialog(page)).toBeVisible();
    await ok(page);
    await expect.poll(() => floating(page)).toMatchObject({ x: 0, y: 32, w: 256, h: 128 });
});

test('Edit > Paste goes the same way; a second paste while the options are open is ignored', async ({ page }) => {
    await boot(page);
    await page.evaluate(async () => {
        const c = document.createElement('canvas');
        c.width = c.height = 16;
        const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
        c.getContext('2d').fillRect(0, 0, 16, 16);
        const solid = await new Promise((r) => c.toBlob(r, 'image/png'));
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
            read: async () => [{ types: ['image/png'], getType: async () => solid }] } });
        window.__empty = blob;
    });
    const done = page.evaluate(() => FileManager.pasteFromSystemClipboard());
    await expect(dialog(page)).toBeVisible();
    await paste(page);
    await page.waitForTimeout(300);
    await expect(dialog(page)).toHaveCount(1);
    await ok(page);
    expect(await done).toBe(true);
    expect(await floating(page)).toMatchObject({ w: 16, h: 16 });
});

test('a paste that cannot land says why: no picture, moved off the screen, no room for a layer', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
        window.__seen = [];
        EventBus.on(EVENTS.FILE_ERROR, (e) => window.__seen.push(e.message));
    });
    const seen = () => page.evaluate(() => window.__seen.splice(0));
    await page.evaluate(() => FileManager._importImageBlobAsStamp(new Blob([new Uint8Array(20)], { type: 'image/png' })));
    expect(await seen()).toEqual(['Could not read an image from the clipboard.']);

    await paste(page);
    await expect(dialog(page)).toBeVisible();
    await page.locator('#import-offset-x').fill('900');
    await page.locator('#import-offset-x').dispatchEvent('change');
    await ok(page);
    await expect.poll(seen).toEqual(['No part of the picture is on the screen, so nothing was pasted.']);

    await page.evaluate(() => { while (LayerManager.layers.length < LayerManager.maxLayers) LayerManager.addLayer(); });
    await paste(page);
    await expect(dialog(page)).toBeVisible();
    await ok(page);
    await expect.poll(seen).toEqual(['Maximum layer limit reached']);
    expect(await floating(page)).toBeNull();
});

test('two pastes in the same moment open one set of options, and the next paste still works', async ({ page }) => {
    await boot(page);
    await Promise.all([paste(page), paste(page)]);
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
    await page.waitForTimeout(300);
    await expect(dialog(page), 'the second did not queue up').toHaveCount(0);
    await paste(page);
    await expect(dialog(page)).toBeVisible();
});

test('in Layer 2 the paste keeps its palette colours, and the palette does not move', async ({ page }) => {
    await boot(page);
    page.on('dialog', (d) => d.accept());
    await selectMode(page, 'layer2_256');
    const regs = () => page.evaluate(() => Array.from(ColorManager.getNextRegisters()).join());
    const before = await regs();
    await paste(page);
    await expect(dialog(page)).toBeVisible();
    await ok(page);
    await expect.poll(() => floating(page)).toMatchObject({ w: 32, h: 16, indexed: true });
    await page.keyboard.press('Enter');
    const used = await page.evaluate(() => {
        const L = LayerManager.getCurrentLayer();
        return new Set([0, 12, 17, 30].map((x) => L.getPixelIndex(x, 4))).size;
    });
    expect(used, 'red, white, blue and yellow').toBe(4);
    expect(await regs()).toBe(before);
});
