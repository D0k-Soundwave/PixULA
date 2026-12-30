'use strict';
/**
 * Keep background with the real controls: where the tick box shows, that it is
 * one setting for every pattern tool, and that a stroke leaves the picture under
 * the pattern's gaps alone.
 */
const { test, expect } = require('./clean-page');
const { boot } = require('./helpers');

/** Page coordinates of the centre of app pixel (px, py). */
async function pixelPoint(page, px, py) {
    const box = await page.frameLocator('#canvas-frame').locator('#main-canvas').boundingBox();
    const dims = await page.evaluate(() => ({ w: ZX_SPECTRUM.WIDTH, h: ZX_SPECTRUM.HEIGHT }));
    return {
        x: box.x + (px + 0.5) * box.width / dims.w,
        y: box.y + (py + 0.5) * box.height / dims.h
    };
}
const rail = (page, id) => page.click(`#tool-rail button[data-tool="${id}"]`);

test('the tick box shows exactly while a tool draws with a pattern, and is one setting', async ({ page }) => {
    const log = await boot(page);
    const keep = page.locator('#opt-keepBackground');

    await rail(page, 'brush');
    await expect(keep).toBeHidden();
    await page.click('#opt-usePattern');
    await expect(keep).toBeVisible();
    await expect(keep).not.toBeChecked();
    await keep.click();

    await rail(page, 'pattern');
    await expect(keep).toBeVisible();
    await expect(keep).toBeChecked();

    await rail(page, 'fade');
    await expect(keep).toBeHidden();
    await page.selectOption('#opt-fadeBrushType', 'pattern');
    await expect(keep).toBeVisible();
    await expect(keep).toBeChecked();

    await rail(page, 'spray');
    await expect(keep).toBeHidden();

    await rail(page, 'fill');
    await expect(keep).toBeHidden();
    await page.click('#opt-usePattern');
    await expect(keep).toBeChecked();
    await keep.click();
    await rail(page, 'pattern');
    await expect(keep).not.toBeChecked();
    expect(log.errors).toEqual([]);
});

test('a pattern stroke with Keep background leaves the picture in its gaps', async ({ page }, info) => {
    const log = await boot(page);
    // A picture: blue bars on yellow.
    await page.evaluate(() => {
        ColorManager.setInk(1);
        ColorManager.setPaper(6);
        const sel = ColorManager.getCurrentSelection();
        for (let y = 40; y < 120; y++) for (let x = 40; x < 200; x++) {
            PixelDrawRoutine.draw(x, y, sel, x % 16 < 5 ? DRAW_MODE.NORMAL : DRAW_MODE.NORMAL_ERASE);
        }
        ColorManager.setInk(2);
        ColorManager.setPaper(7);
    });
    await rail(page, 'brush');
    await page.evaluate(() => BrushEngine.setSize(20));
    await page.click('#opt-usePattern');
    await page.click('#opt-keepBackground');
    await page.locator('.pattern-item').nth(2).click();
    await page.waitForFunction(() => !!PatternService.getCurrentPatternData());

    const a = await pixelPoint(page, 60, 80), b = await pixelPoint(page, 180, 80);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 12 });
    await page.mouse.up();
    await page.screenshot({ path: info.outputPath('keep.png') });

    const r = await page.evaluate(() => {
        const layer = LayerManager.getCurrentLayer();
        let wrong = 0, recoloured = 0;
        for (let y = 74; y < 86; y++) for (let x = 64; x < 176; x++) {
            if (!!layer.getPixelState(x, y) !== (x % 16 < 5 || PatternService.shouldDrawPixel(x, y))) wrong++;
            const c = layer.getCell(x >> 3, y >> 3);
            if (c.paper !== 6 || c.ink !== 2) recoloured++;
        }
        return { wrong, recoloured };
    });
    expect(r).toEqual({ wrong: 0, recoloured: 0 });
    expect(log.errors).toEqual([]);
});
