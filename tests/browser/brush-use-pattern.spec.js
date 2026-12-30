'use strict';
/**
 * Use pattern on the round and square brush, driven with the real controls:
 * tick the option, pick a tile in the panel that opens, drag on the canvas.
 */
const { test, expect } = require('./clean-page');
const { boot } = require('./helpers');

const panelVisible = (page) => page.evaluate(() => {
    const s = document.getElementById('patterns-panel');
    return !!s && s.style.display !== 'none';
});

async function pixelPoint(page, px, py) {
    const box = await page.frameLocator('#canvas-frame').locator('#main-canvas').boundingBox();
    const dims = await page.evaluate(() => ({ w: ZX_SPECTRUM.WIDTH, h: ZX_SPECTRUM.HEIGHT }));
    return {
        x: box.x + (px + 0.5) * box.width / dims.w,
        y: box.y + (py + 0.5) * box.height / dims.h
    };
}

async function drag(page, from, to) {
    const a = await pixelPoint(page, ...from), b = await pixelPoint(page, ...to);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 12 });
    await page.mouse.up();
}

test('Use pattern opens the library, and separate strokes uncover one seamless pattern', async ({ page }, info) => {
    const log = await boot(page);
    await page.click('#tool-rail button[data-tool="brush"]');
    await expect(page.locator('#opt-usePattern')).toBeVisible();
    expect(await panelVisible(page)).toBe(false);

    await page.evaluate(() => BrushEngine.setSize(16));
    await page.click('#opt-usePattern');
    expect(await panelVisible(page)).toBe(true);
    await page.locator('.pattern-item').nth(6).click();
    await page.waitForFunction(() => !!PatternService.getCurrentPatternData());
    expect(await page.evaluate(() => BrushEngine.currentBrush)).toBe('round');

    await drag(page, [40, 60], [160, 60]);
    await drag(page, [163, 71], [43, 71]);
    await drag(page, [100, 40], [103, 95]);

    const r = await page.evaluate(() => {
        const layer = LayerManager.getCurrentLayer();
        let wrong = 0, ink = 0, paper = 0;
        for (let y = 56; y < 76; y++) for (let x = 45; x < 155; x++) {
            const got = !!layer.getPixelState(x, y);
            if (got !== PatternService.shouldDrawPixel(x, y)) wrong++;
            if (got) ink++; else paper++;
        }
        return { wrong, ink, paper };
    });
    expect(r.wrong).toBe(0);
    expect(r.ink).toBeGreaterThan(0);
    expect(r.paper).toBeGreaterThan(0);
    await page.screenshot({ path: info.outputPath('reveal.png') });

    await page.click('#opt-usePattern');
    expect(await panelVisible(page)).toBe(false);
    expect(log.errors).toEqual([]);
});

test('only the round and square brush offer it, and it hides with them', async ({ page }) => {
    await boot(page);
    await page.click('#tool-rail button[data-tool="brush"]');
    await page.click('#opt-usePattern');
    for (const id of ['spray', 'hatch', 'fade']) {
        await page.click(`#tool-rail button[data-tool="${id}"]`);
        await expect(page.locator('#opt-usePattern')).toBeHidden();
        expect(await panelVisible(page), id).toBe(false);
    }
    await page.click('#tool-rail button[data-tool="brush"]');
    await expect(page.locator('#opt-usePattern')).toBeChecked();
    expect(await panelVisible(page)).toBe(true);
});

test('Fade opens the library when its brush is Pattern, and draws with it', async ({ page }) => {
    const log = await boot(page);
    await page.click('#tool-rail button[data-tool="fade"]');
    expect(await panelVisible(page)).toBe(false);
    await page.selectOption('#opt-fadeBrushType', 'pattern');
    expect(await panelVisible(page)).toBe(true);
    await page.locator('.pattern-item').nth(6).click();
    await page.waitForFunction(() => !!PatternService.getCurrentPatternData());
    await page.evaluate(() => BrushEngine.setSize(16));
    await drag(page, [60, 60], [90, 60]);
    const r = await page.evaluate(() => {
        const layer = LayerManager.getCurrentLayer();
        let ink = 0, stray = 0;
        for (let y = 50; y < 70; y++) for (let x = 50; x < 100; x++) {
            if (!layer.getPixelState(x, y)) continue;
            ink++;
            if (!PatternService.shouldDrawPixel(x, y)) stray++;
        }
        return { ink, stray };
    });
    expect(r.ink).toBeGreaterThan(0);
    expect(r.stray).toBe(0);
    await page.selectOption('#opt-fadeBrushType', 'round');
    expect(await panelVisible(page)).toBe(false);
    expect(log.errors).toEqual([]);
});

test('Fill opens the library with Use pattern, and fills with the tile picked there', async ({ page }) => {
    const log = await boot(page);
    await page.click('#tool-rail button[data-tool="fill"]');
    expect(await panelVisible(page)).toBe(false);
    await page.click('#opt-usePattern');
    expect(await panelVisible(page)).toBe(true);
    // Fill attributes hides Use pattern, so the library goes with it.
    await page.click('#opt-attributesOnly');
    expect(await panelVisible(page)).toBe(false);
    await page.click('#opt-attributesOnly');
    expect(await panelVisible(page)).toBe(true);

    await page.locator('.pattern-item').nth(6).click();
    await page.waitForFunction(() => !!PatternService.getCurrentPatternData());
    const at = await pixelPoint(page, 100, 100);
    await page.mouse.click(at.x, at.y);
    expect(await page.evaluate(() => {
        const layer = LayerManager.getCurrentLayer();
        for (let y = 0; y < ZX_SPECTRUM.HEIGHT; y++) for (let x = 0; x < ZX_SPECTRUM.WIDTH; x++) {
            if (!!layer.getPixelState(x, y) !== PatternService.shouldDrawPixel(x, y)) return false;
        }
        return true;
    })).toBe(true);

    // Taking up another pattern leaves the fill in hand.
    expect(await page.evaluate(() => {
        ToolManager.getTool(TOOLS.BRUSH).takeUpPattern();
        return ToolManager.getCurrentTool().id;
    })).toBe('fill');
    await page.click('#tool-rail button[data-tool="eraser"]');
    expect(await panelVisible(page)).toBe(false);
    expect(log.errors).toEqual([]);
});

test('taking up a saved pattern keeps a brush that already reveals one', async ({ page }) => {
    await boot(page);
    const type = (setup) => page.evaluate((s) => {
        const b = ToolManager.getTool(TOOLS.BRUSH);
        ToolManager.selectTool(s.tool);
        b.setUsePattern(s.on);
        b.takeUpPattern();
        return BrushEngine.currentBrush;
    }, setup);
    expect(await type({ tool: 'brush', on: true })).toBe('round');
    expect(await type({ tool: 'brush', on: false })).toBe('pattern');
    expect(await type({ tool: 'pattern', on: true })).toBe('pattern');
    expect(await type({ tool: 'spray', on: true })).toBe('pattern');
});
