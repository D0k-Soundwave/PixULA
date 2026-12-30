'use strict';
/**
 * Only a VISIBLE grid owns a backing store.
 *
 * GridOverlay's canvases sit outside the CSS-scaled picture so their lines can
 * be drawn at the real on-screen pixel size, which means each one is the
 * picture at zoom x devicePixelRatio - 8192x6144 (~200 MB) at 1600% on a 2x
 * screen. Until 2026-09-26 all three were sized on every zoom step, plus a
 * same-size cache canvas each, whether any grid was on or not: 1.2 GB of
 * canvas, and 0.75 s a zoom step (docs/FIGURES.md section 8). Now a hidden
 * grid is shrunk to 0x0 and a shown one is drawn straight into its own canvas.
 *
 * Since 2026-12-30 a shown grid bigger than the window holds only what is on
 * show and a margin round it, so "the size it should be" is that part of the
 * picture rather than all of it. What has to stay true is that every line in
 * view is there, and is the same line a full-size grid would draw.
 */
const { test, expect } = require('./clean-page');
const { boot } = require('./helpers');

test.use({ deviceScaleFactor: 2 });

/** Every grid canvas's backing-store size, plus what a visible one should be. */
const sizes = (page) => page.evaluate(() => {
    const dims = (c) => [c.width, c.height];
    const scale = CanvasSystem.getScale();
    const dpr = window.devicePixelRatio || 1;
    return {
        px: dims(GridOverlay.grid1x1Canvas),
        cell: dims(GridOverlay.grid8x8Canvas),
        block: dims(GridOverlay.grid16x16Canvas),
        expected: ['WIDTH', 'HEIGHT'].map((k, i) => Math.round(Math.min(Math.round(ZX_SPECTRUM[k] * scale),
            GridOverlay._window[i ? 'h' : 'w']) * dpr)),
        full: [Math.round(Math.round(ZX_SPECTRUM.WIDTH * scale) * dpr),
               Math.round(Math.round(ZX_SPECTRUM.HEIGHT * scale) * dpr)]
    };
});

test('with every grid off, zooming to 1600% allocates no grid canvas at all', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
        GridOverlay.setPixelGridVisible(false);
        GridOverlay.setCellGridVisible(false);
        GridOverlay.setBlockGridVisible(false);
        CanvasSystem.setZoom(1600);
    });

    const s = await sizes(page);
    expect(s.px).toEqual([0, 0]);
    expect(s.cell).toEqual([0, 0]);
    expect(s.block).toEqual([0, 0]);
    // The old per-grid cache copies are gone too
    expect(await page.evaluate(() => [GridOverlay._grid1x1Cache, GridOverlay._grid8x8Cache,
        GridOverlay._grid16x16Cache].every((c) => !c))).toBe(true);
});

test('switching one grid on sizes only that grid, and switching it off frees it', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
        GridOverlay.setPixelGridVisible(false);
        GridOverlay.setBlockGridVisible(false);
        GridOverlay.setCellGridVisible(true);
        CanvasSystem.setZoom(800);
    });

    let s = await sizes(page);
    expect(s.cell).toEqual(s.expected);
    expect(s.px).toEqual([0, 0]);
    expect(s.block).toEqual([0, 0]);

    // Something is actually drawn on it
    const inked = await page.evaluate(() => {
        const c = GridOverlay.grid8x8Canvas;
        const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        for (let i = 3; i < d.length; i += 4) if (d[i]) return true;
        return false;
    });
    expect(inked).toBe(true);

    await page.evaluate(() => GridOverlay.setCellGridVisible(false));
    s = await sizes(page);
    expect(s.cell).toEqual([0, 0]);
});

test('the pixel grid only takes memory from 400% up, where it is shown', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
        GridOverlay.setPixelGridVisible(true);
        CanvasSystem.setZoom(200);
    });
    expect((await sizes(page)).px).toEqual([0, 0]);

    await page.evaluate(() => CanvasSystem.setZoom(400));
    const s = await sizes(page);
    expect(s.px).toEqual(s.expected);
});

test('at 1600% a grid takes a fraction of the picture-sized canvas, and always covers what is on show', async ({ page }) => {
    await boot(page);
    const r = await page.evaluate(async () => {
        const frame = () => new Promise((res) => requestAnimationFrame(() => setTimeout(res, 0)));
        ScreenModeService.applyModeRaw('layer2_640');
        GridOverlay.setCellGridVisible(true);
        CanvasSystem.setZoom(1600);
        await frame(); await frame();
        const s = CanvasSystem.getIframeDocument().scrollingElement;
        const out = { missed: 0, moved: 0, biggest: 0 };
        let last = '';
        for (let i = 0; i < 30; i++) {
            s.scrollLeft = (Math.sin(i * 0.7) + 1) / 2 * s.scrollWidth;
            s.scrollTop = (Math.cos(i * 0.4) + 1) / 2 * s.scrollHeight;
            await frame();
            const vp = CanvasSystem.getViewportSize();
            const pic = CanvasSystem.canvas.getBoundingClientRect();
            const grid = GridOverlay.grid8x8Canvas.getBoundingClientRect();
            if (grid.left > Math.max(0, pic.left) + 0.6 || grid.top > Math.max(0, pic.top) + 0.6 ||
                grid.right < Math.min(vp.width, pic.right) - 0.6 ||
                grid.bottom < Math.min(vp.height, pic.bottom) - 0.6) out.missed++;
            const at = GridOverlay.grid8x8Canvas.style.left + GridOverlay.grid8x8Canvas.style.top;
            if (at !== last) { out.moved++; last = at; }
            out.biggest = Math.max(out.biggest, GridOverlay.grid8x8Canvas.width * GridOverlay.grid8x8Canvas.height);
        }
        return out;
    });
    const { full } = await sizes(page);
    expect(r.missed).toBe(0);
    expect(r.moved).toBeGreaterThan(3);
    expect(r.biggest * 10).toBeLessThan(full[0] * full[1]);
});

test('the part of a grid that is drawn is exactly that part of the full-size grid', async ({ page }) => {
    await boot(page);
    const differing = await page.evaluate(async () => {
        const frame = () => new Promise((res) => requestAnimationFrame(() => setTimeout(res, 0)));
        const G = GridOverlay;
        G.setPixelGridVisible(true);
        G.setCellGridVisible(true);
        G.setBlockGridVisible(true);
        G.setCustomGridSteps(20, 12);
        G.setCustomGridVisible(true);
        CanvasSystem.setZoom(800);
        await frame(); await frame();
        const s = CanvasSystem.getIframeDocument().scrollingElement;
        s.scrollLeft = 700; s.scrollTop = 500;
        await frame();
        const part = G._window, dpr = devicePixelRatio;
        const grids = [G.grid1x1Canvas, G.grid8x8Canvas, G.grid16x16Canvas, G.gridCustomCanvas];
        const read = (c, x, y, w, h) => c.getContext('2d').getImageData(x, y, w, h).data;
        const w = Math.round(part.w * dpr), h = Math.round(part.h * dpr);
        const drawn = grids.map((c) => read(c, 0, 0, w, h));
        const W = Math.round(ZX_SPECTRUM.WIDTH * G._scale()), H = Math.round(ZX_SPECTRUM.HEIGHT * G._scale());
        G._gridWindow = () => ({ x: 0, y: 0, w: W, h: H, of: 'full' });
        G.render();
        const same = grids.map((c, i) => {
            const want = read(c, Math.round(part.x * dpr), Math.round(part.y * dpr), w, h);
            return want.every((v, k) => v === drawn[i][k]) && want.some((v) => v > 0);
        });
        delete G._gridWindow;
        return { partial: part.w < W && part.x > 0, same };
    });
    expect(differing).toEqual({ partial: true, same: [true, true, true, true] });
});

test('a visible grid is redrawn when the theme changes its colour', async ({ page }) => {
    await boot(page);

    const r = await page.evaluate(async () => {
        GridOverlay.setCellGridVisible(true);
        CanvasSystem.setZoom(400);
        const hash = async () => {
            const c = GridOverlay.grid8x8Canvas;
            const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
            const h = await crypto.subtle.digest('SHA-1', d);
            return Array.from(new Uint8Array(h)).join(',');
        };
        const before = await hash();
        const colourBefore = GridOverlay.cellGridColor;
        // Find a theme whose cell-grid colour differs from the current one
        for (const theme of ThemeManager.getAvailableThemes()) {
            ThemeManager.setTheme(theme);
            if (GridOverlay.cellGridColor !== colourBefore) break;
        }
        return { changed: GridOverlay.cellGridColor !== colourBefore, before, after: await hash() };
    });

    expect(r.changed).toBe(true);
    expect(r.after).not.toBe(r.before);
});
