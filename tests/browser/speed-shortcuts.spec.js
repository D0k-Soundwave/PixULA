'use strict';
/**
 * Shortcuts taken for speed must give the answer the long way gives:
 * comparing a layer with its undo record without copying it, painting a
 * GigaScreen cell in one go, and keeping the flicker display's two screens.
 */
const { test, expect } = require('./clean-page');
const { boot } = require('./helpers');

for (const mode of ['standard_ula', 'gigascreen', 'layer2_256']) {
    test(`${mode}: a layer is called unchanged exactly when its copy is the same`, async ({ page }) => {
        await boot(page);
        const r = await page.evaluate((id) => {
            ScreenModeService.applyModeRaw(id);
            const layer = LayerManager.getCurrentLayer();
            const sel = ColorManager.getCurrentSelection();
            for (let i = 0; i < 400; i++) PixelDrawRoutine.draw((i * 37) % 256, (i * 91) % 192, sel, DRAW_MODE.NORMAL);
            const was = layer.packAttributeData();
            const agree = () => [layer.matchesPacked(was), LayerManagerClass.packedGridsEqual(was, layer.packAttributeData())];
            const out = { same: agree(), changed: {} };
            // Change one thing at a time in the last cell of the grid, then put it back
            const cell = layer.getCell(ZX_SPECTRUM.GRID_COLS - 1, ZX_SPECTRUM.GRID_ROWS - 1);
            const tryIt = (name, set, undo) => { set(); out.changed[name] = agree(); undo(); };
            for (const key of ['ink', 'paper', 'bright', 'flash', 'altered', 'inkB', 'paperB', 'brightB', 'flashB']) {
                if (!(key in cell)) continue;
                const old = cell[key];
                tryIt(key, () => { cell[key] = typeof old === 'number' ? old ^ 1 : !old; }, () => { cell[key] = old; });
            }
            for (const key of ['pixels', 'pixelsB', 'indices']) {
                if (!cell[key]) continue;
                const last = cell[key].length - 1, old = cell[key][last];
                tryIt(key, () => { cell[key][last] = old === 1 ? 0 : 1; }, () => { cell[key][last] = old; });
            }
            const ink = cell.ink;
            tryIt('no colours', () => { cell.ink = undefined; }, () => { cell.ink = ink; });
            out.after = agree();
            return out;
        }, mode);
        expect(r.same).toEqual([true, true]);
        expect(r.after).toEqual([true, true]);
        expect(Object.keys(r.changed).length).toBeGreaterThan(5);
        for (const [name, answer] of Object.entries(r.changed)) expect([name, ...answer]).toEqual([name, false, false]);
    });
}

/** A picture with ink on screen A only, B only, both and neither, in several colours. */
const paintBoth = () => {
    ScreenModeService.applyModeRaw('gigascreen');
    const layer = LayerManager.getCurrentLayer();
    for (let cy = 0; cy < 24; cy++) {
        for (let cx = 0; cx < 32; cx++) {
            layer.setCell(cx, cy, { ink: cx % 8, paper: (cx + cy + 3) % 8, bright: cy % 2 === 0, flash: false,
                inkB: (cy + 1) % 8, paperB: (cx * 3) % 8, brightB: cx % 2 === 0, flashB: false,
                pixels: Array.from({ length: 8 }, (_, i) => (cx * 29 + i * 57) & 255),
                pixelsB: Array.from({ length: 8 }, (_, i) => (cy * 43 + i * 101) & 255) });
        }
    }
};

test('GigaScreen: the painted picture is the colours each cell is worked out to have, in every view', async ({ page }) => {
    await boot(page);
    await page.evaluate(paintBoth);
    const wrong = await page.evaluate(() => {
        const out = {};
        for (const view of ['average', 'a', 'b']) {
            LayerManager.setGigaView(view);
            LayerManager.composeToCanvas();
            out[view] = 0;
            for (let cy = 0; cy < 24; cy++) {
                for (let cx = 0; cx < 32; cx++) {
                    LayerManager.previewCellColours(cx, cy, null, null).forEach((rgb, i) => {
                        const at = (cy * 8 + (i >> 3)) * 256 + cx * 8 + (i & 7);
                        if ((CanvasSystem.pixels[at] >>> 0) !== (CanvasSystem.packRGB(rgb) >>> 0)) out[view]++;
                    });
                }
            }
        }
        return out;
    });
    expect(wrong).toEqual({ average: 0, a: 0, b: 0 });
});

test('the flicker display keeps its two screens, and shows a change at once', async ({ page }) => {
    await boot(page);
    await page.evaluate(paintBoth);
    const r = await page.evaluate(async () => {
        const still = {};
        for (const view of ['a', 'b']) {
            LayerManager.setGigaView(view);
            LayerManager.composeToCanvas();
            still[view] = CanvasSystem.pixels.slice().join();
        }
        LayerManager.setGigaView('flicker');
        let composed = 0;
        const real = LayerManager._composeAll;
        LayerManager._composeAll = function() { composed++; return real.call(this); };
        const frame = () => new Promise((res) => requestAnimationFrame(res));
        const watch = async (n) => {
            const seen = { a: 0, b: 0, other: 0 };
            for (let i = 0; i < n; i++) {
                await frame();
                const now = CanvasSystem.pixels.slice().join();
                const want = LayerManager._gigaFlickerPhase ? 'b' : 'a';
                seen[now === still[want] ? want : 'other']++;
            }
            return seen;
        };
        await watch(20);
        composed = 0;
        const steady = await watch(40);
        const composedWhileStill = composed;
        PixelDrawRoutine.draw(3, 3, { ink: 2, paper: 2, bright: false, flash: false }, DRAW_MODE.NORMAL);
        CanvasSystem._render();
        for (const view of ['a', 'b']) still[view] = null;
        const before = composed;
        for (let i = 0; i < 20; i++) await frame();
        const recomposed = composed > before;
        const live = LayerManager._gigaFlickerPhase ? 'b' : 'a';
        const shown = CanvasSystem.pixels.slice().join();
        LayerManager.setGigaView(live);
        LayerManager.composeToCanvas();
        const changed = shown === CanvasSystem.pixels.slice().join();
        LayerManager._composeAll = real;
        return { steady, composedWhileStill, recomposed, changed };
    });
    expect(r.steady.other).toBe(0);
    expect(r.steady.a).toBeGreaterThan(3);
    expect(r.steady.b).toBeGreaterThan(3);
    expect(r.composedWhileStill).toBe(0);
    expect(r.recomposed).toBe(true);
    expect(r.changed).toBe(true);
});
