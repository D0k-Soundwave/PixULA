'use strict';
/**
 * A floating paste is a true preview: what the canvas shows while it floats is,
 * pixel for pixel, what placing it there leaves - in every screen mode, with
 * every draw mode and stamp setting, over a two-layer picture. The comparison
 * is made on the canvas itself, so it covers the drawing as well as the data.
 *
 * It must also STAY true: when something else changes the page under the stamp,
 * and during a drag, where the canvas shows what has landed so far.
 */
const { test, expect } = require('./clean-page');
const { boot } = require('./helpers');

/** Page-side helpers: a two-layer picture, a 27x21 stamp over it, and the canvas read back. */
async function install(page) {
    await boot(page);
    await page.evaluate(() => {
        const mask = Array.from({ length: 21 }, (_, y) => Array.from({ length: 27 }, (_, x) => (x ^ y) % 3 !== 0));
        const paint = (test) => {
            PixelDrawRoutine.beginBatch();
            for (let y = 0; y < 70; y++) for (let x = 0; x < 100; x++) {
                if (test(x, y)) PixelDrawRoutine.draw(x, y, ColorManager.getCurrentSelection(), DRAW_MODE.NORMAL);
            }
            PixelDrawRoutine.endBatch();
        };
        window.T = {
            read() {
                LayerManager.flushPendingCompose();
                CanvasSystem._render();
                const c = CanvasSystem.getCanvasElement('main-canvas');
                return c.getContext('2d').getImageData(0, 0, c.width, c.height).data.slice();
            },
            /** The page with no stamp on it, whatever floats. */
            readWithoutStamp() {
                const layer = SelectionService.floatingPaste.floatingLayer;
                layer.visible = false;
                LayerManager.composeToCanvas();
                const out = T.read();
                layer.visible = true;
                LayerManager.composeToCanvas();
                return out;
            },
            diff(a, b) {
                let n = 0;
                for (let i = 0; i < a.length; i += 4) {
                    if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) n++;
                }
                return n;
            },
            picture() {
                if (SelectionService.isFloating()) SelectionService.cancelFloatingPaste();
                StateManager.setDrawMode('normal');
                StateManager.setInverse(false);
                LayerManager.initialize();
                LayerManager.addLayer('lower', false);
                LayerManager.setCurrentLayer(1);
                ColorManager.setInk(2); ColorManager.setPaper(6);
                paint((x, y) => (x * 7 + y * 3) % 5 === 0);
                LayerManager.addLayer('upper', false);
                LayerManager.setCurrentLayer(2);
                ColorManager.setInk(1); ColorManager.setPaper(5);
                paint((x, y) => x > 30 && y > 20 && (x + y) % 4 === 0);
                LayerManager.setCurrentLayer(1);
                ColorManager.setInk(4); ColorManager.setPaper(0);
                LayerManager.composeToCanvas();
            },
            float(x, y, opts = null, colours = null) {
                SelectionService.startFloatingPasteFromMask(mask, 27, 21, x, y, 'test', null, 'none', opts, null, null, colours);
                return SelectionService.floatingPaste.floatingLayer;
            }
        };
    });
}

const MODES = ['standard_ula', 'multicolor_8x4', 'multicolor_8x2', 'multicolor_8x1', 'ula_plus', 'ula_plus_8x1',
    'timex_hires', 'gigascreen', 'multigiga_8x4', 'multigiga_8x2', 'multigiga_8x1', 'timex_hires_giga', 'ulanext',
    'layer2_256', 'layer2_320', 'layer2_640', 'lores', 'lores_radastan'];

test('every screen mode is covered below', async ({ page }) => {
    await boot(page);
    expect(await page.evaluate(() => Object.values(SCREEN_MODES).map((m) => m.id))).toEqual(MODES);
});

for (const mode of MODES) {
    test(`${mode}: the canvas with a stamp floating is the canvas after placing it`, async ({ page }) => {
        await install(page);
        const r = await page.evaluate(async (id) => {
            await ScreenModeService.switchMode(id);
            const wrong = [];
            let cases = 0, visible = 0;
            const CW = ZX_SPECTRUM.CELL_WIDTH, CH = ZX_SPECTRUM.CELL_HEIGHT;
            const cols = Math.ceil(27 / CW), rows = Math.ceil(21 / CH);
            const own = { attrs: Array(cols * rows).fill(0x51), attrGrid: { cols, rows, cw: CW, ch: CH, ox: 0, oy: 0 } };
            for (const draw of ['normal', 'pixel_only', 'xor', 'xor_pixel', 'ink', 'paper', 'attributes']) {
                for (const kind of ['plain', 'clear background', 'xor box', 'own attributes', 'inverse']) {
                    for (const [x, y] of [[13, 11], [-9, -5]]) {
                        T.picture();
                        const empty = T.read();
                        StateManager.setDrawMode(draw);
                        StateManager.setInverse(kind === 'inverse');
                        const layer = T.float(60, 40, kind === 'clear background' ? { clearDots: 'overlap' } : null,
                            kind === 'own attributes' ? own : null);
                        if (kind === 'xor box') LayerManager.setLayerXorMode(layer.index, true);
                        SelectionService.moveFloatingPaste(x, y);
                        const floating = T.read();
                        SelectionService.commitStamp(layer);
                        const off = T.diff(floating, T.read());
                        cases++;
                        if (T.diff(floating, empty)) visible++;
                        if (off) wrong.push(`${draw}, ${kind}, at ${x},${y}: ${off} pixels`);
                    }
                }
            }
            return { active: ACTIVE_SCREEN_MODE.id, wrong, cases, visible };
        }, mode);

        expect(r.active).toBe(mode);
        expect(r.wrong).toEqual([]);
        // The comparison would also pass on a preview that shows nothing
        expect(r.visible).toBeGreaterThan(r.cases / 3);
    });
}

test('a change to the layers under a floating stamp updates the preview at once', async ({ page }) => {
    await install(page);
    const r = await page.evaluate(() => {
        const changes = {
            'hide the layer above': () => LayerManager.setLayerVisibility(2, false),
            'hide the target layer': () => LayerManager.setLayerVisibility(1, false),
            'lock the target layer': () => LayerManager.setLayerLocked(1, true),
            'delete the layer above': () => LayerManager.removeLayer(2),
            'move a layer': () => LayerManager.moveLayer(2, 1),
            'merge down': () => LayerManager.mergeDown(2),
            'tick the XOR box': () => LayerManager.setLayerXorMode(SelectionService.floatingPaste.floatingLayer.index, true)
        };
        const out = {};
        for (const [name, change] of Object.entries(changes)) {
            T.picture();
            T.float(25, 15);
            const before = T.read();
            change();
            const now = T.read();
            SelectionService.moveFloatingPaste(150, 100);
            SelectionService.moveFloatingPaste(25, 15);
            out[name] = { changed: T.diff(before, now) > 0, outOfDate: T.diff(now, T.read()) };
        }
        return out;
    });
    for (const [name, v] of Object.entries(r)) expect(v, name).toEqual({ changed: true, outOfDate: 0 });
});

test('a stamp picked up again is shown before the pointer moves', async ({ page }) => {
    await install(page);
    const r = await page.evaluate(() => {
        T.picture();
        const layer = T.float(25, 15);
        const floating = T.read();
        SelectionService.endFloatingPaste();
        const parked = T.read();
        LayerManager.setCurrentLayer(layer.index);
        SelectionService.startComponentReposition(layer);
        return { same: T.diff(floating, T.read()), parkedDiffers: T.diff(floating, parked) > 0 };
    });
    expect(r).toEqual({ same: 0, parkedDiffers: true });
});

for (const [name, button, draw] of [['Normal', 'left', 'normal'], ['XOR', 'left', 'xor'], ['the right button', 'right', 'normal']]) {
    test(`dragging with ${name} shows what has landed, and the preview returns on the next move`, async ({ page }) => {
        await install(page);
        await page.evaluate((d) => { T.picture(); T.float(25, 15); StateManager.setDrawMode(d); }, draw);
        const box = await page.frameLocator('#canvas-frame').locator('#main-canvas').boundingBox();
        const at = async (x, y) => page.mouse.move(box.x + (x + 0.5) * box.width / 256, box.y + (y + 0.5) * box.height / 192);
        const wrong = () => page.evaluate(() => T.diff(T.read(), T.readWithoutStamp()));

        await at(40, 30);
        expect(await wrong(), 'the preview is up before the press').toBeGreaterThan(0);
        await page.mouse.down({ button });
        expect(await wrong(), 'after the press').toBe(0);
        for (const [x, y] of [[43, 31], [47, 33], [52, 34]]) {
            await at(x, y);
            expect(await wrong(), `mid-drag at ${x},${y}`).toBe(0);
        }
        await page.mouse.up({ button });
        expect(await wrong(), 'after release').toBe(0);
        await at(90, 60);
        expect(await wrong(), 'the preview is back').toBeGreaterThan(0);
    });
}

/** The edge mark: where it is on screen, against where the stamp is. */
const edge = (page) => page.evaluate(() => {
    const doc = CanvasSystem.getIframeDocument();
    const e = doc.getElementById('stamp-edge');
    const fp = SelectionService.floatingPaste;
    const css = doc.defaultView.getComputedStyle(e);
    if (css.display === 'none' || !fp) return { shown: css.display !== 'none' };
    const r = e.getBoundingClientRect();
    const c = doc.getElementById('main-canvas').getBoundingClientRect();
    const s = c.width / ZX_SPECTRUM.WIDTH;
    const gap = [
        (c.left + fp.x * s) - r.left, (c.top + fp.y * s) - r.top,
        r.right - (c.left + (fp.x + fp.width) * s), r.bottom - (c.top + (fp.y + fp.height) * s)
    ];
    return { shown: true, gap, outline: `${css.outlineColor} ${css.outlineStyle} ${css.outlineWidth} ${css.outlineOffset}`,
        shadow: css.boxShadow, moving: css.animationName !== 'none' || css.transitionDuration !== '0s' };
});

test('the edge line hugs the stamp from outside at every zoom, follows it, and goes with it', async ({ page }) => {
    await install(page);
    expect((await edge(page)).shown, 'nothing floating').toBe(false);
    await page.evaluate(() => { T.picture(); T.float(10, 10); });

    for (const zoom of [25, 50, 100, 200, 300, 400, 800, 1600]) {
        for (const [x, y] of [[10, 10], [61, 43]]) {
            await page.evaluate(([z, px, py]) => {
                CanvasSystem.setZoom(z);
                SelectionService.moveFloatingPaste(px, py);
            }, [zoom, x, y]);
            const e = await edge(page);
            expect(e.shown, `${zoom}%`).toBe(true);
            // Never inside the stamp's box, never more than a screen pixel or so off it
            for (const g of e.gap) {
                expect(g, `${zoom}% at ${x},${y}`).toBeGreaterThan(-0.01);
                expect(g, `${zoom}% at ${x},${y}`).toBeLessThan(1.01);
            }
            // One light line and one dark, so it shows on any colour; the same weight whatever the zoom; still
            expect(e.outline).toBe('rgb(255, 255, 255) solid 1px 1px');
            expect(e.shadow).toBe('rgb(0, 0, 0) 0px 0px 0px 1px');
            expect(e.moving).toBe(false);
        }
    }
    await page.evaluate(() => SelectionService.cancelFloatingPaste());
    expect((await edge(page)).shown, 'after cancel').toBe(false);
});

test('on screen the edge line changes no pixel of the stamp', async ({ page }) => {
    await install(page);
    await page.evaluate(() => { T.picture(); CanvasSystem.setZoom(400); T.float(60, 40); });
    const canvas = await page.frameLocator('#canvas-frame').locator('#main-canvas').boundingBox();
    const s = canvas.width / 256;
    const stamp = { x: canvas.x + 60 * s, y: canvas.y + 40 * s, width: 27 * s, height: 21 * s };
    const around = { x: stamp.x - 3, y: stamp.y - 3, width: stamp.width + 6, height: stamp.height + 6 };
    const shots = async () => [await page.screenshot({ clip: stamp }), await page.screenshot({ clip: around })];
    const [insideWith, aroundWith] = await shots();
    await page.evaluate(() => { CanvasSystem.getIframeDocument().getElementById('stamp-edge').style.visibility = 'hidden'; });
    const [insideWithout, aroundWithout] = await shots();
    expect(insideWith.equals(insideWithout)).toBe(true);
    expect(aroundWith.equals(aroundWithout)).toBe(false);
});
