'use strict';
/**
 * Commands that change the whole picture at once, each followed by one Ctrl+Z: the picture comes back as it was, and Ctrl+Y does the
 * command again. Clear Canvas and moving a layer used to make no undo step, so Ctrl+Z took back the step before them instead; and
 * undoing a change of screen mode that leaves the cells alone (Standard to ULAplus or ULANext) used to leave the drawing blank.
 */
const { test, expect } = require('./clean-page');
const { boot } = require('./helpers');

/** Every layer's name, order and content, and the screen mode. */
const picture = (page) => page.evaluate(() => JSON.stringify([ScreenModeService.getModeId(), LayerManager.layers.map((l) => {
    const packed = l.packAttributeData();
    return [l.name, LayerManagerClass_keys().map((k) => (packed[k] ? Array.from(packed[k]).join() : null))];
    function LayerManagerClass_keys() { return ['ink', 'paper', 'flags', 'pixels', 'indices', 'inkB', 'paperB', 'flagsB', 'pixelsB']; }
})]));

const line = (page, y) => page.evaluate((py) => {
    UndoRedo.beginAction('line');
    for (let x = 10; x < 60; x++) PixelDrawRoutine.draw(x, py, ColorManager.getCurrentSelection(), DRAW_MODE.NORMAL);
    UndoRedo.endAction();
}, y);

const menu = (page, action) => page.evaluate((a) => MenuSystem._executeAction(a), action);

async function oneStep(page, act) {
    const before = await picture(page);
    const steps = await page.evaluate(() => UndoRedo.getUndoCount());
    await act();
    const after = await picture(page);
    expect(after, 'the command changes the picture').not.toBe(before);
    expect(await page.evaluate(() => UndoRedo.getUndoCount()), 'one undo step').toBe(steps + 1);
    await page.keyboard.press('Control+z');
    expect(await picture(page) === before, 'Ctrl+Z gives the picture back as it was').toBe(true);
    await page.keyboard.press('Control+y');
    expect(await picture(page) === after, 'Ctrl+Y does it again').toBe(true);
}

test('Clear Canvas is one undo step', async ({ page }) => {
    await boot(page);
    page.on('dialog', (d) => d.accept());
    await line(page, 20);
    await line(page, 40);
    await oneStep(page, () => menu(page, 'image:clear'));
});

test('Clear Canvas leaves a locked layer alone, says why, and makes no undo step', async ({ page }) => {
    await boot(page);
    page.on('dialog', (d) => d.accept());
    await line(page, 20);
    await page.evaluate(() => LayerManager.setLayerLocked(LayerManager.currentLayerIndex, true));
    const before = await picture(page);
    await menu(page, 'image:clear');
    expect(await picture(page) === before).toBe(true);
    expect(await page.evaluate(() => UndoRedo.getUndoCount())).toBe(1);
    await expect(page.locator('#status-message')).toHaveText('This layer is locked.');
});

test('moving a layer up or down is one undo step, and a move that cannot happen is none', async ({ page }) => {
    await boot(page);
    await line(page, 20);
    await page.evaluate(() => { LayerManager.addLayer('Top'); LayerManager.setCurrentLayer(2); });
    await line(page, 40);
    await oneStep(page, () => menu(page, 'layer:moveDown'));
    await oneStep(page, () => menu(page, 'layer:moveUp'));
    const steps = await page.evaluate(() => UndoRedo.getUndoCount());
    await menu(page, 'layer:moveUp');
    expect(await page.evaluate(() => UndoRedo.getUndoCount()), 'already on top').toBe(steps);
});

for (const mode of ['ula_plus', 'ulanext', 'gigascreen', 'multicolor_8x1', 'layer2_256', 'timex_hires']) {
    test(`changing the screen mode to ${mode} is one undo step`, async ({ page }) => {
        await boot(page);
        await line(page, 20);
        await page.evaluate(() => { LayerManager.addLayer('Second'); LayerManager.setCurrentLayer(2); });
        await line(page, 40);
        await oneStep(page, () => page.evaluate((m) => ScreenModeService.switchMode(m), mode));
    });
}
