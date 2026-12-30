'use strict';
/**
 * Snap to grid for pasted and moved pieces: the tick box in the Selection tool and in the stamp settings is the one Snap
 * setting; a piece goes onto the grid by its own attribute cells, also one copied from the middle of a cell; the arrow keys
 * and the Shift pad follow the same rule. The grid arithmetic is pinned in Node (tests/snap-grid.test.js).
 */
const { test, expect } = require('./clean-page');
const { boot, selectMode } = require('./helpers');

async function at(page, px, py) {
    const box = await page.frameLocator('#canvas-frame').locator('#main-canvas').boundingBox();
    const dims = await page.evaluate(() => ({ w: ZX_SPECTRUM.WIDTH, h: ZX_SPECTRUM.HEIGHT }));
    return [box.x + (px + 0.5) * box.width / dims.w, box.y + (py + 0.5) * box.height / dims.h];
}
/** A selection with the Selection tool in hand, and a red block under it. */
const select = (page, x, y, w, h) => page.evaluate(([x, y, w, h]) => {
    PixelDrawRoutine.beginBatch('t');
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) PixelDrawRoutine.draw(x + i, y + j, { ink: 2, paper: 6, bright: false, flash: false }, DRAW_MODE.NORMAL);
    PixelDrawRoutine.endBatch();
    ToolManager.selectTool(TOOLS.SELECTION);
    SelectionService.setSelection({ x, y, width: w, height: h });
}, [x, y, w, h]);
const copy = (page) => page.evaluate(() => { SelectionService.copyOrCut(false); });
const where = (page) => page.evaluate(() => { const f = SelectionService.floatingPaste; return [f.x, f.y]; });
const mod = ([x, y], w, h) => [((x % w) + w) % w, ((y % h) + h) % h];

test('one setting: the tick box in the Selection tool, the one in the stamp settings and the Snap button', async ({ page }) => {
    await boot(page);
    await select(page, 16, 16, 16, 16);
    const row = page.locator('#opt-gridSnap');
    await expect(row).not.toBeChecked();
    await row.check();
    await expect(page.locator('#grid-snap-toggle')).toHaveAttribute('aria-pressed', 'true');
    await copy(page);
    const stamp = page.locator('#tp-snap');
    await expect(stamp).toBeVisible();
    await expect(stamp).toBeChecked();
    await stamp.uncheck();
    await expect(page.locator('#grid-snap-toggle')).toHaveAttribute('aria-pressed', 'false');
    await expect(row).not.toBeChecked();
    await page.locator('#grid-snap-toggle').click();
    await expect(stamp).toBeChecked();
});

for (const [mode, ch] of [['standard_ula', 8], ['multicolor_8x4', 4]]) {
    test(`${mode}: a piece copied from inside a cell keeps its cells on the picture's cells`, async ({ page }) => {
        await boot(page);
        page.on('dialog', (d) => d.accept());
        if (mode !== 'standard_ula') await selectMode(page, mode);
        await select(page, 19, 21, 20, 14);
        await copy(page);
        await page.locator('#tp-snap').check();
        for (const p of [[90, 70], [123, 101], [64, 33]]) {
            await page.mouse.move(...await at(page, ...p));
            expect(mod(await where(page), 8, ch), 'as far into a cell as it was copied from').toEqual([3, 21 % ch]);
        }
    });
}

test('what is placed is what the preview shows, in the cells it was copied to', async ({ page }) => {
    await boot(page);
    await select(page, 19, 19, 8, 8);
    await copy(page);
    await page.locator('#tp-snap').check();
    await page.mouse.move(...await at(page, 101, 101));
    const [x, y] = await where(page);
    await page.mouse.down();
    await page.mouse.up();
    const placed = await page.evaluate(([x, y]) => {
        const l = LayerManager.layers[LayerManager.activeDrawLayerIndex];
        return [l.getPixelState(x, y), l.getPixelState(x + 7, y + 7), l.getPixelState(x - 1, y), l.getPixelState(x + 8, y)];
    }, [x, y]);
    expect(placed).toEqual([true, true, false, false]);
    expect(await where(page)).toEqual([x, y]);
});

test('ticking it puts a piece that is off the grid onto it at once, and arrows then go line by line', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
        StateManager.setGridSnap(false);
        SelectionService.startFloatingPasteFromMask([[true, true], [true, true]], 2, 2, 43, 45, 'test', null, 'none');
    });
    await page.evaluate(() => StateManager.setGridSnap(true));
    expect(await where(page)).toEqual([40, 48]);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowUp');
    expect(await where(page)).toEqual([48, 40]);
    await page.evaluate(() => SelectionService.transformStamp('shiftRight', 1));
    expect(await where(page), 'the Shift pad too').toEqual([56, 40]);
});

test('a stamp with its own attributes steps a whole cell by the arrow keys, Snap or not', async ({ page }) => {
    await boot(page);
    await select(page, 19, 16, 16, 16);
    await copy(page);
    await page.locator('#tp-stamp-colours').selectOption('coloured');
    await page.evaluate(() => document.activeElement.blur());
    const [x, y] = await where(page);
    await page.keyboard.press('ArrowRight');
    expect(await where(page)).toEqual([x + 8, y]);
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowDown');
    expect(await where(page)).toEqual([x, y + 8]);
});

test('dragging a selection with Snap on: held near its edge it still moves, in steps', async ({ page }) => {
    await boot(page);
    await select(page, 19, 19, 12, 12);
    await page.locator('#opt-gridSnap').check();
    await page.locator('.tp-shift-move').evaluate((el) => { el.value = 'dots'; el.dispatchEvent(new Event('change')); });
    await page.mouse.move(...await at(page, 29, 29));   // snapped, this pixel is (32, 32): outside
    await page.mouse.down();
    await page.mouse.move(...await at(page, 47, 40), { steps: 5 });
    await page.mouse.up();
    const s = await page.evaluate(() => { const q = SelectionService.getSelection(); return [q.x, q.y, q.width]; });
    expect(s).toEqual([35, 27, 12]);
});

test('a 16x16 step also moves pixels with their attributes by 16', async ({ page }) => {
    await boot(page);
    await select(page, 16, 16, 16, 16);
    await page.selectOption('#grid-snap-step', 'block16');
    await page.mouse.move(...await at(page, 20, 20));
    await page.mouse.down();
    await page.mouse.move(...await at(page, 31, 20), { steps: 5 });
    await page.mouse.up();
    expect(await page.evaluate(() => SelectionService.getSelection().x)).toBe(32);
});

const attributes = (page) => page.evaluate(() => SelectionService.stampOptions(SelectionService.floatingPaste).colours);

test('a paste starts on Own attributes with Snap on, on Pixels only with it off', async ({ page }) => {
    await boot(page);
    await select(page, 19, 19, 8, 8);
    await copy(page);
    expect(await attributes(page)).toBe('pixels');
    await page.keyboard.press('Escape');
    await page.evaluate(() => { StateManager.setGridSnap(true); SelectionService.startFloatingPaste(19, 19); });
    expect(await attributes(page)).toBe('coloured');
    expect(await where(page)).toEqual([19, 19]);
    await expect(page.locator('#tp-stamp-colours')).toHaveValue('coloured');
    // it brings the copied paper (6) and ink (2) along, whatever the colour rail says
    await page.mouse.move(...await at(page, 101, 101));
    const [x, y] = await where(page);
    await page.mouse.down();
    await page.mouse.up();
    expect(await page.evaluate(([x, y]) => {
        const c = LayerManager.layers[LayerManager.activeDrawLayerIndex].getCell(x >> 3, y >> 3);
        return [c.ink, c.paper];
    }, [x, y])).toEqual([2, 6]);
});

test('Attributes changed by hand stays for that paste, also when Snap is switched; the next paste starts afresh', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => StateManager.setGridSnap(true));
    await select(page, 16, 16, 8, 8);
    await copy(page);
    await page.locator('#tp-stamp-colours').selectOption('pixels');
    await page.mouse.move(...await at(page, 90, 90));
    await page.evaluate(() => { StateManager.setGridSnap(false); StateManager.setGridSnap(true); });
    expect(await attributes(page)).toBe('pixels');
    await page.evaluate(() => SelectionService.startFloatingPaste(16, 16));
    expect(await attributes(page)).toBe('coloured');
});

test('undo and redo of a paste keep its attributes', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => StateManager.setGridSnap(true));
    await select(page, 16, 16, 8, 8);
    await copy(page);
    await page.evaluate(() => { UndoRedo.undo(); UndoRedo.redo(); });
    expect(await page.evaluate(() => {
        const d = SelectionService.getStampData(LayerManager.layers.find((l) => l.isStamp));
        return [!!d.attrs, SelectionService.stampOptions(d).colours];
    })).toEqual([true, 'coloured']);
});

test('where the attributes cannot be placed, a paste starts on Pixels only', async ({ page }) => {
    await boot(page);
    page.on('dialog', (d) => d.accept());
    await page.evaluate(() => StateManager.setGridSnap(true));
    await select(page, 16, 16, 8, 8);
    await copy(page);
    await page.keyboard.press('Escape');
    for (const mode of ['multicolor_8x4', 'timex_hires', 'layer2_256']) {
        await selectMode(page, mode);
        await page.evaluate(() => SelectionService.startFloatingPaste(16, 16));
        expect(await attributes(page), mode).toBe('pixels');
        await page.keyboard.press('Escape');
    }
});
