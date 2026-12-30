'use strict';
/**
 * Dragging a selection with the real pointer, and Escape with a menu open. The rules of the move itself are pinned in Node
 * (tests/selection-mover.test.js); this checks the press, the pointer shape, the click that is still a click, and Escape.
 */
const { test, expect } = require('./clean-page');
const { boot, openPanel } = require('./helpers');

async function at(page, px, py) {
    const box = await page.frameLocator('#canvas-frame').locator('#main-canvas').boundingBox();
    const dims = await page.evaluate(() => ({ w: ZX_SPECTRUM.WIDTH, h: ZX_SPECTRUM.HEIGHT }));
    return [box.x + (px + 0.5) * box.width / dims.w, box.y + (py + 0.5) * box.height / dims.h];
}
const state = (page) => page.evaluate(() => {
    const s = SelectionService.getSelection();
    const l = LayerManager.getCurrentLayer();
    return { sel: s ? [s.x, s.y, s.width, s.height].join() : null, at18: l.getPixelState(18, 18), at58: l.getPixelState(58, 34),
             steps: UndoRedo.undoStack.length, tool: ToolManager.getCurrentTool().id };
});
async function start(page) {
    await boot(page);
    await page.evaluate(() => {
        PixelDrawRoutine.beginBatch();
        PixelDrawRoutine.draw(18, 18, { ink: 2, paper: 6, bright: false, flash: false }, DRAW_MODE.NORMAL);
        PixelDrawRoutine.endBatch();
        ToolManager.selectTool(TOOLS.SELECTION);
        SelectionService.setSelection({ x: 16, y: 16, width: 16, height: 16 });
    });
}
async function drag(page, from, to, release = true) {
    await page.mouse.move(...await at(page, ...from));
    await page.mouse.down();
    await page.mouse.move(...await at(page, ...to), { steps: 5 });
    if (release) await page.mouse.up();
}

test('a drag inside the selection moves it, in one undo step', async ({ page }) => {
    await start(page);
    const before = await state(page);
    await drag(page, [20, 20], [60, 36]);
    const after = await state(page);
    expect(after).toMatchObject({ sel: '56,32,16,16', at18: false, at58: true, steps: before.steps + 1 });
    await page.keyboard.press('Control+z');
    expect(await state(page)).toMatchObject({ sel: '16,16,16,16', at18: true, at58: false });
});

test('Move on Pixels only moves by the pixel', async ({ page }) => {
    await start(page);
    await openPanel(page, 'transform-panel');
    await page.locator('.tp-shift-move').selectOption('dots');
    await drag(page, [20, 20], [23, 21]);
    expect((await state(page)).sel).toBe('19,17,16,16');
});

test('a drag outside starts a new selection, and a click inside still clears it', async ({ page }) => {
    await start(page);
    await drag(page, [100, 100], [119, 109]);
    expect((await state(page)).sel).toBe('100,100,20,10');
    await drag(page, [105, 105], [105, 105]);
    expect(await state(page)).toMatchObject({ sel: null, at18: true });
});

test('the pointer shows a move inside the selection and a cross outside it', async ({ page }) => {
    await start(page);
    const cursor = () => page.frameLocator('#canvas-frame').locator('body').evaluate(b => b.style.cursor);
    await page.mouse.move(...await at(page, 20, 20));
    await expect.poll(cursor).toBe('move');
    await page.mouse.move(...await at(page, 80, 80));
    await expect.poll(cursor).not.toBe('move');
});

test('Escape during the drag puts it back, still selected', async ({ page }) => {
    await start(page);
    const before = await state(page);
    await drag(page, [20, 20], [60, 36], false);
    expect((await state(page)).at58).toBe(true);
    await page.keyboard.press('Escape');
    await page.mouse.move(...await at(page, 90, 90));
    await page.mouse.up();
    expect(await state(page)).toEqual(before);
});

test('Escape closes an open menu and leaves the selection and the tool', async ({ page }) => {
    await start(page);
    const before = await state(page);

    await page.mouse.click(...await at(page, 20, 20), { button: 'right' });
    await expect(page.locator('.canvas-context-menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.canvas-context-menu')).toHaveCount(0);
    expect(await state(page)).toEqual(before);

    // the menu bar: with the pointer's focus on the bar, and with it on the picture
    const label = page.locator('.menu-label').nth(1);
    const open = page.locator('.menu-item.active');
    for (const focus of ['bar', 'page', 'picture']) {
        await label.click();
        await expect(open).toHaveCount(1);
        await page.evaluate((f) => {
            if (f === 'page') document.activeElement.blur();
            if (f === 'picture') document.getElementById('canvas-frame').contentWindow.focus();
        }, focus);
        await page.keyboard.press('Escape');
        await expect(open, focus).toHaveCount(0);
        expect(await state(page), focus).toEqual(before);
    }

    // with nothing open it does what it always did
    await page.keyboard.press('Escape');
    expect(await state(page)).toMatchObject({ sel: null, tool: 'brush' });
});
