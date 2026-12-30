'use strict';
/**
 * Small time-savers: the Find box, the last-used save format, Alt to pick a colour, the selection's right-click menu,
 * zoom buttons for a finger, the layer buttons and the autosave sign.
 */
const { test, expect, expectMessage } = require('./clean-page');
const { boot, reload } = require('./helpers');

/** Page coordinates of the centre of picture pixel (px, py). */
async function at(page, px, py) {
    const box = await page.frameLocator('#canvas-frame').locator('#main-canvas').boundingBox();
    const w = await page.evaluate(() => ZX_SPECTRUM.WIDTH);
    return [box.x + (px + 0.5) * box.width / w, box.y + (py + 0.5) * box.width / w];
}
const inks = (page) => page.evaluate(() => {
    const layer = LayerManager.getCurrentLayer();
    let n = 0;
    for (let y = 0; y < 24; y++) for (let x = 0; x < 32; x++) for (const row of layer.getCell(x, y).pixels) n += row.toString(2).replace(/0/g, '').length;
    return n;
});

test.describe('Find box', () => {
    test('Ctrl+K finds a command by part of its name, and Enter runs it', async ({ page }) => {
        await boot(page);
        await page.keyboard.press('Control+k');
        const box = page.locator('#dialog-find-command');
        await expect(box.locator('.find-input')).toBeFocused();
        const every = await page.evaluate(() => document.querySelectorAll('#menu-bar .menu-action:not(.menu-action--parent)').length);
        await expect(box.locator('.find-row')).toHaveCount(every);
        await box.locator('.find-input').fill('layer new');
        await expect(box.locator('.find-row.active .find-name')).toHaveText('New Layer');
        const before = await page.evaluate(() => LayerManager.layers.length);
        await page.keyboard.press('Enter');
        await expect(box).toHaveCount(0);
        expect(await page.evaluate(() => LayerManager.layers.length)).toBe(before + 1);
    });

    test('shut commands are shown shut and do not run; Escape closes the box only', async ({ page }) => {
        await boot(page);
        await page.locator('#find-btn').click();
        const box = page.locator('#dialog-find-command');
        await box.locator('.find-input').fill('deselect');
        await expect(box.locator('.find-row').first()).toHaveClass(/disabled/);
        await page.keyboard.press('Enter');
        await expect(box).toBeVisible();
        await box.locator('.find-input').fill('zzzz');
        await expect(box.locator('.find-none')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(box).toHaveCount(0);
    });

    test('it searches in the language in use, with or without accents', async ({ page }) => {
        await boot(page);
        await page.evaluate(() => I18n.setLocale('cs'));
        await page.keyboard.press('Control+k');
        await page.locator('.find-input').fill('najit prikaz');
        await expect(page.locator('.find-row.active .find-name')).toHaveText(/Najít příkaz/);
    });
});

test('the last-used save format is first in Save Image As, also after a reload', async ({ page }) => {
    await boot(page);
    page.on('dialog', (d) => d.accept());
    const order = () => page.evaluate(() => [...document.querySelectorAll('#menu-export-as > .menu-action')].map(e => e.dataset.id.replace('export-as-', '')));
    const usual = await order();
    await page.evaluate(() => { FileManager.exportAs = async () => false; return MenuSystem._executeAction('file:exportAs:tap'); });
    expect(await order(), 'a cancelled save changes nothing').toEqual(usual);
    await page.evaluate(() => { FileManager.exportAs = async () => true; MenuSystem._executeAction('file:exportAs:tap'); });
    const wanted = ['tap', ...usual.filter(f => f !== 'tap')];
    await expect.poll(order).toEqual(wanted);
    await page.evaluate(() => MenuSystem._executeAction('file:exportAs:png'));
    await expect.poll(order).toEqual(['png', ...usual.filter(f => f !== 'png')]);
    await page.waitForTimeout(200);
    await reload(page);
    await expect.poll(order).toEqual(['png', ...usual.filter(f => f !== 'png')]);
});

test('Alt+click takes the colours under the pointer, draws nothing and keeps the tool', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
        const c = LayerManager.getCurrentLayer().getCell(5, 5);
        Object.assign(c, { ink: 3, paper: 5, bright: true, altered: true });
        ColorManager.setInk(1);
    });
    const before = await inks(page);
    await page.mouse.move(...await at(page, 44, 44));
    await page.keyboard.down('Alt');
    await page.mouse.down();
    await page.mouse.up();
    await page.keyboard.up('Alt');
    expect(await page.evaluate(() => [ColorManager.getInk(), ColorManager.getPaper()])).toEqual([3, 5]);
    expect(await page.evaluate(() => StateManager.getCurrentTool())).toBe('brush');
    expect(await inks(page)).toBe(before);
    // and the next press draws again
    await page.mouse.down();
    await page.mouse.up();
    expect(await inks(page)).toBeGreaterThan(before);
});

test('in an indexed mode Alt+click takes ink with the left button and paper with the right', async ({ page }) => {
    await boot(page);
    page.on('dialog', (d) => d.accept());
    await page.evaluate(() => {
        ScreenModeService.switchMode('layer2_256');
        ColorManager.setNextInk(20);
        UndoRedo.beginAction('t');
        for (let y = 40; y < 50; y++) for (let x = 40; x < 50; x++) PixelDrawRoutine.draw(x, y, ColorManager.getCurrentSelection(), DRAW_MODE.NORMAL);
        UndoRedo.endAction();
        ColorManager.setNextInk(1); ColorManager.setNextPaper(2);
    });
    const picked = () => page.evaluate(() => [ColorManager.nextInk, ColorManager.nextPaper]);
    await page.mouse.move(...await at(page, 44, 44));
    await page.keyboard.down('Alt');
    await page.mouse.down(); await page.mouse.up();
    expect(await picked()).toEqual([20, 2]);
    await page.evaluate(() => ColorManager.setNextInk(1));
    await page.mouse.down({ button: 'right' }); await page.mouse.up({ button: 'right' });
    await page.keyboard.up('Alt');
    expect(await picked()).toEqual([1, 20]);
});

test('the right-click menu on a selection turns it, changes its colours and saves it', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
        UndoRedo.beginAction('t');
        for (let i = 0; i < 8; i++) PixelDrawRoutine.draw(40 + i, 40, ColorManager.getCurrentSelection(), DRAW_MODE.NORMAL);
        UndoRedo.endAction();
        ToolManager.selectTool(TOOLS.SELECTION);
        SelectionService.setSelection({ x: 40, y: 40, width: 16, height: 16 });
    });
    const p = await at(page, 44, 44);
    const items = page.locator('.canvas-context-menu__item');
    await page.mouse.click(...p, { button: 'right' });
    for (const name of ['Flip Horizontal', 'Flip Vertical', 'Invert Pixels', 'Attributes: Change...', 'Save Selection As...']) {
        await expect(items.filter({ hasText: name })).toHaveCount(1);
    }
    await items.filter({ hasText: 'Flip Horizontal' }).click();
    const row = () => page.evaluate(() => [5, 6].map(x => LayerManager.getCurrentLayer().getCell(x, 5).pixels[0]));
    expect(await row()).toEqual([0, 255]);
    await page.mouse.click(...p, { button: 'right' });
    await items.filter({ hasText: 'Save Selection As...' }).click();
    await expect(items.filter({ hasText: 'PNG Image' })).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(items).toHaveCount(0);
    expect(await page.evaluate(() => SelectionService.hasSelection())).toBe(true);
    // without a selection the menu stays short
    await page.evaluate(() => SelectionService.clear());
    await page.mouse.click(...p, { button: 'right' });
    await expect(items.filter({ hasText: 'Flip Horizontal' })).toHaveCount(0);
});

test('the layer buttons are larger, and their help is in the tooltips', async ({ page }) => {
    await boot(page);
    const sizes = await page.evaluate(() => [...document.querySelectorAll('#layer-controls .layer-ctrl-btn')].map(b => b.getBoundingClientRect()).map(r => [r.width, r.height]));
    for (const [w, h] of sizes) { expect(w).toBeGreaterThanOrEqual(28); expect(h).toBeGreaterThanOrEqual(25); }
    await expect(page.locator('#layer-panel .panel-help')).toHaveCount(0);
    await page.locator('.layer-name').first().hover();
    await expect(page.locator('.layer-name').first()).toHaveAttribute('data-i18n-title', 'layer.selectHint');
    expect(await page.evaluate(() => I18n.t('layer.selectHint'))).toContain('Ctrl+click');
});

test('the autosave sign says when, and says so when it did not work', async ({ page }) => {
    expectMessage({ kind: 'console error', pattern: 'Autosave failed', why: 'the browser storage is made to be full' });
    await boot(page);
    const sign = page.locator('#autosave-sign');
    await expect(sign).toBeHidden();
    await page.evaluate(async () => { FileManager.hasUnsavedChanges = true; await App._autosaveNow(); });
    await expect(sign).toBeVisible();
    await expect(sign).toHaveText(/^Autosaved .*\d\d.\d\d/);
    await page.evaluate(async () => {
        const set = Storage.set;
        Storage.set = async (k, ...rest) => { if (k === 'autosave') throw new Error('full'); return set.call(Storage, k, ...rest); };
        await App._autosaveNow();
        Storage.set = set;
    });
    await expect(sign).toHaveText('Not autosaved');
    await page.evaluate(() => EventBus.emit(EVENTS.FILE_NEW));
    await expect(sign).toBeHidden();
});

test.describe('with a finger', () => {
    test.use({ hasTouch: true, isMobile: false, viewport: { width: 1180, height: 820 } });
    test('the zoom buttons are full-size targets and the strip still fits', async ({ page }) => {
        await boot(page);
        test.skip(!await page.evaluate(() => matchMedia('(pointer: coarse)').matches), 'this browser build reports no coarse pointer');
        const r = await page.evaluate(() => ({
            target: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hit-target')),
            zoom: [...document.querySelectorAll('#zoom-controls button')].map(b => b.getBoundingClientRect().toJSON()),
            scale: parseFloat(getComputedStyle(document.getElementById('canvas-controls')).zoom) || 1,
            over: document.getElementById('canvas-controls').scrollWidth - document.getElementById('canvas-controls').clientWidth
        }));
        for (const b of r.zoom) {
            expect(b.width).toBeGreaterThanOrEqual(r.target * r.scale - 1);
            expect(b.height).toBeGreaterThanOrEqual(r.target * r.scale - 1);
        }
        expect(r.over).toBeLessThanOrEqual(0);
    });
});
