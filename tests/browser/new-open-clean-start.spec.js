'use strict';
/**
 * What File > New and File > Open leave behind. A selection, a paste still floating and a stamp's preview belong to the old picture:
 * New used to keep the selection and a floating paste whose layer was gone, and Open wrote the new picture into the floating
 * stamp's own layer, where placing or cancelling the stamp lost it.
 */
const { test, expect } = require('./clean-page');
const { boot } = require('./helpers');

const inked = (page) => page.evaluate(() => {
    const flat = LayerManager.flattenVisible();
    let n = 0;
    for (let cy = 0; cy < ZX_SPECTRUM.GRID_ROWS; cy++) for (let cx = 0; cx < ZX_SPECTRUM.GRID_COLS; cx++) {
        for (const row of flat.getCell(cx, cy).pixels) for (let b = row; b; b &= b - 1) n++;
    }
    return n;
});
const state = (page) => page.evaluate(() => ({
    selected: SelectionService.hasSelection(),
    floating: SelectionService.isFloating(),
    onStamp: LayerManager.getCurrentLayer().isStamp
}));

async function start(page) {
    await boot(page);
    page.on('dialog', (d) => d.accept());
    // a picture file of 20 ink pixels, then another picture with a selection copied out of it and floating
    await page.evaluate(() => {
        const line = (y, n) => { UndoRedo.beginAction('l'); for (let x = 8; x < 8 + n; x++) PixelDrawRoutine.draw(x, y, ColorManager.getCurrentSelection(), DRAW_MODE.NORMAL); UndoRedo.endAction(); };
        line(10, 20);
        window.__file = Array.from(SCRFormat.export());
        line(12, 30);
        SelectionService.setSelection({ x: 8, y: 8, width: 24, height: 8 });
    });
}
const paste = (page) => page.evaluate(() => { SelectionService.copyToClipboard(); SelectionService.startFloatingPaste(100, 100); });
const open = (page) => page.evaluate(() => FileManager.loadFile(new File([new Uint8Array(window.__file)], 'pic.scr')));

for (const floating of [false, true]) {
    const what = floating ? 'a floating paste' : 'a selection';
    test(`File > New starts without ${what}`, async ({ page }) => {
        await start(page);
        if (floating) await paste(page);
        await page.evaluate(() => FileManager.newFile());
        expect(await state(page)).toEqual({ selected: false, floating: false, onStamp: false });
        expect(await inked(page)).toBe(0);
        expect(await page.evaluate(() => LayerManager.layers.length)).toBe(2);
    });

    test(`File > Open starts without ${what}, on the drawing layer, and Ctrl+Z gives the old picture back`, async ({ page }) => {
        await start(page);
        if (floating) await paste(page);
        const before = await inked(page);
        expect(before).toBeGreaterThanOrEqual(50);
        expect(await open(page)).toBe(true);
        expect(await state(page)).toEqual({ selected: false, floating: false, onStamp: false });
        expect(await inked(page), 'the file as it was saved').toBe(20);
        await page.keyboard.press('Control+z');
        expect(await inked(page)).toBe(before);
        expect((await state(page)).floating).toBe(floating);
    });
}

test('a file opened onto a hidden layer is shown, and Ctrl+Z hides the layer again', async ({ page }) => {
    await start(page);
    await page.evaluate(() => LayerManager.setLayerVisibility(1, false));
    expect(await open(page)).toBe(true);
    expect(await inked(page)).toBe(20);
    await page.keyboard.press('Control+z');
    expect(await page.evaluate(() => LayerManager.getLayerVisibility(1))).toBe(false);
});

test('a file that cannot be read leaves the selection and the floating paste alone', async ({ page }) => {
    await start(page);
    await paste(page);
    const before = await state(page);
    expect(before.floating).toBe(true);
    expect(await page.evaluate(() => FileManager.loadFile(new File([new Uint8Array(77)], 'bad.scr')))).toBe(false);
    const after = await state(page);
    expect([after.selected, after.floating]).toEqual([before.selected, before.floating]);
});
