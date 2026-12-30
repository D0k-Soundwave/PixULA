'use strict';
/**
 * GIF in a real browser: opening an animated one brings every frame into a screen animation, with the GIF's timing and one set
 * of import options; one frame alone can be opened instead; and saving a GIF of the picture. GifReader is checked against
 * Chrome's own decoder where there is one. The byte-level cases are in Node (tests/gif-reader.test.js, tests/gif-format.test.js).
 */
const { test, expect } = require('./clean-page');
const { boot, selectMode } = require('./helpers');
const { gif } = require('../helpers/gif-builder');

const PAL = [[0, 0, 0], [215, 0, 0], [0, 215, 0], [0, 0, 215], [215, 215, 215], [215, 215, 0], [0, 215, 215], [215, 0, 215]];
const W = 256, H = 192;
const solid = (c, delay) => ({ x: 0, y: 0, w: W, h: H, pixels: Array(W * H).fill(c), delay });
const box = (x, y, w, h, c, delay, more = {}) => ({ x, y, w, h, pixels: Array(w * h).fill(c), delay, ...more });

/** Red screen; a blue box; the box restored and a green one beside it. 100, 60 and 200 ms. */
const THREE = Array.from(gif(W, H, PAL, [
    solid(1, 10), box(16, 16, 32, 32, 3, 6, { disposal: 3 }), box(64, 16, 32, 32, 2, 20)
]));

/** Hand the file to the app as File > Open does; `window.__loaded` settles with the outcome. */
const open = (page, bytes, name = 'walk.gif') => page.evaluate(([b, n]) => {
    window.__loaded = null;
    FileManager.loadFile(new File([Uint8Array.from(b)], n, { type: 'image/gif' })).then((r) => { window.__loaded = { result: r }; });
}, [bytes, name]);
const dialog = (page) => page.locator('#dialog-import-image, dialog.app-dialog').first();
const ok = async (page) => {
    await dialog(page).getByRole('button', { name: /^OK$/ }).click();
    await page.waitForFunction(() => window.__loaded, null, { timeout: 60000 });
};
/** Canvas colour in the middle of a cell, as three numbers. */
const at = (page, x, y) => page.evaluate(([x, y]) => {
    LayerManager.composeToCanvas();
    const d = CanvasSystem.getImageData().data, o = (y * ZX_SPECTRUM.WIDTH + x) * 4;
    return [d[o], d[o + 1], d[o + 2]].map((v) => (v > 100 ? 1 : 0)).join('');
}, [x, y]);
const show = (page, i) => page.evaluate((i) => AnimationService.goTo(i), i);

test('every frame becomes a frame of a screen animation, with its time', async ({ page }) => {
    const log = await boot(page);
    await open(page, THREE);
    await expect(dialog(page)).toBeVisible();
    await expect(dialog(page).locator('#import-frames-all')).toHaveClass(/active/);
    await expect(dialog(page).locator('.import-frames')).toContainText('Frame 1 of 3 (0.4 seconds in all)');
    await dialog(page).locator('#import-dither').selectOption('none');
    await ok(page);
    const a = await page.evaluate(() => AnimationService.animations.map((x) => ({
        name: x.name, kind: x.kind, current: x.current, layers: x.layerIds.length, delays: x.frames.map((f) => f.delayTicks) })));
    expect(a).toEqual([{ name: 'walk', kind: 'screen', current: 0, layers: 1, delays: [5, 3, 10] }]);
    expect(await at(page, 20, 20), 'frame 1 is red all over').toBe('100');
    await show(page, 1);
    expect([await at(page, 20, 20), await at(page, 70, 20), await at(page, 200, 100)]).toEqual(['001', '100', '100']);
    await show(page, 2);
    expect([await at(page, 20, 20), await at(page, 70, 20), await at(page, 200, 100)], 'the box went, as the file says').toEqual(['100', '010', '100']);
    expect(log.errors).toEqual([]);
});

test('This Frame Only opens the frame shown, without an animation', async ({ page }) => {
    await boot(page);
    await open(page, THREE);
    const pane = () => dialog(page).locator('.import-method[data-method="flat"] canvas').evaluate((c) => c.toDataURL());
    await expect(dialog(page)).toBeVisible();
    await page.waitForTimeout(500);
    const first = await pane();
    await dialog(page).locator('#import-frame').evaluate((r) => { r.value = '3'; r.dispatchEvent(new Event('input', { bubbles: true })); });
    await expect.poll(pane, 'the previews follow the slider').not.toBe(first);
    await dialog(page).locator('#import-frames-one').click();
    await expect(dialog(page).locator('#import-frames-one')).toHaveAttribute('aria-checked', 'true');
    await ok(page);
    expect(await page.evaluate(() => AnimationService.animations.length)).toBe(0);
    expect([await at(page, 20, 20), await at(page, 70, 20)]).toEqual(['100', '010']);
});

test('a still GIF has no frame choice, and a damaged tail does not stop the good frames', async ({ page }) => {
    await boot(page);
    await open(page, Array.from(gif(W, H, PAL, [solid(2, 0)])), 'still.gif');
    await expect(dialog(page)).toBeVisible();
    await expect(dialog(page).locator('.import-frames')).toHaveCount(0);
    await ok(page);
    expect(await at(page, 50, 50)).toBe('010');
    await open(page, THREE.slice(0, -40), 'cut.gif');
    await expect(dialog(page).locator('.import-frames')).toContainText('of 3');
    await page.keyboard.press('Escape');
});

test('one Undo takes the whole import back, also from another frame and over an earlier import', async ({ page }) => {
    await boot(page);
    await open(page, THREE);
    await ok(page);
    await show(page, 1);
    const before = await page.evaluate(() => CanvasSystem.getImageData().data.join());
    await open(page, Array.from(gif(W, H, PAL, [solid(6, 10), solid(5, 10), solid(7, 10)])), 'second.gif');
    await ok(page);
    await show(page, 2);
    expect(await at(page, 100, 100)).toBe('101');
    await page.evaluate(() => UndoRedo.undo());
    expect(await page.evaluate(() => AnimationService.animations.map((a) => [a.name, a.current]))).toEqual([['walk', 1]]);
    expect(await page.evaluate(() => { LayerManager.composeToCanvas(); return CanvasSystem.getImageData().data.join(); }) === before, 'the first import, on the frame it showed').toBe(true);
    for (const [i, want] of [[0, '100'], [1, '001'], [2, '100']]) { await show(page, i); expect(await at(page, 20, 20), 'frame ' + (i + 1)).toBe(want); }
    await page.evaluate(() => UndoRedo.redo());
    expect(await page.evaluate(() => AnimationService.animations.map((a) => a.name))).toEqual(['second']);
    for (const [i, want] of [[0, '011'], [1, '110'], [2, '101']]) { await show(page, i); expect(await at(page, 100, 100), 'second, frame ' + (i + 1)).toBe(want); }
});

test('undo of making an animation is right when no layer grid changed and another frame is live', async ({ page }) => {
    await boot(page);
    const r = await page.evaluate(() => {
        const layer = LayerManager.getCurrentLayer();
        const one = layer.packAttributeData();
        UndoRedo.beginAction('dot'); PixelDrawRoutine.draw(3, 3, StateManager.getColorSelection()); UndoRedo.endAction();
        const dot = layer.packAttributeData();
        AnimationService.createFromFrames({ layer, frames: [{ cel: dot, delayTicks: 5 }, { cel: one, delayTicks: 5 }] });
        AnimationService.goTo(1);
        UndoRedo.undo();
        return LayerManagerClass.packedGridsEqual(LayerManager.getCurrentLayer().packAttributeData(), dot);
    });
    expect(r, 'the dot drawn before is still there').toBe(true);
});

for (const mode of ['ula_plus', 'layer2_256', 'timex_hires_giga', 'gigascreen']) {
    test(`${mode}: what the pane shows for each frame is what the animation holds`, async ({ page }) => {
        test.setTimeout(90000);
        await boot(page);
        page.on('dialog', (d) => d.accept());
        await selectMode(page, mode);
        const r = await page.evaluate(async (bytes) => {
            const buffer = Uint8Array.from(bytes).buffer;
            const reader = GIFFormat.framesOf(buffer);
            const options = { dithering: 'none', method: 'standard', scaling: 'fit', brightness: 10, contrast: 20 };
            const sheet = PNGFormat.makesPalette() ? PNGFormat.paletteSheet(GIFFormat.paletteFrames(reader), options) : null;
            const panes = [];
            for (let i = 0; i < reader.count; i++) {
                const image = PNGFormat.applyBrightnessContrast(GIFFormat.frameImage(reader, i), 10, 20);
                panes.push(PNGFormat.previewRenderer(image, 'fit', null, false, sheet)('flat').data);
            }
            const res = await GIFFormat.parse(buffer, { ...options, frames: 'all', name: 'x' });
            const off = [];
            for (let i = 0; i < reader.count; i++) {
                AnimationService.goTo(i);
                LayerManager.composeToCanvas();
                const bmp = await createImageBitmap(await PNGFormat.export());
                const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
                const ctx = c.getContext('2d'); ctx.drawImage(bmp, 0, 0);
                const got = ctx.getImageData(0, 0, c.width, c.height).data;
                let n = 0;
                for (let k = 0; k < got.length; k += 4) if (Math.abs(got[k] - panes[i][k]) + Math.abs(got[k + 1] - panes[i][k + 1]) + Math.abs(got[k + 2] - panes[i][k + 2]) > 6) n++;
                off.push(n);
            }
            return { success: res.success, off, frames: AnimationService.animations[0].frames.length };
        }, THREE);
        expect(r.success).toBe(true);
        expect(r.frames).toBe(3);
        expect(r.off).toEqual([0, 0, 0]);
    });
}

test('Cancel while the frames are converted leaves the picture and palette alone', async ({ page }) => {
    await boot(page);
    const frames = Array.from({ length: 120 }, (_, i) => (i ? box((i * 8) % 240, 40, 8, 8, i % 8, 4) : solid(1, 4)));
    await open(page, Array.from(gif(W, H, PAL, frames)), 'long.gif');
    await expect(dialog(page).locator('.import-frames')).toContainText('of 120');
    await page.evaluate(() => {
        window.__before = CanvasSystem.getImageData().data.join();
        window.__steps = UndoRedo.getUndoCount();
        const real = ImportDialog.progress.bind(ImportDialog);
        ImportDialog.progress = (n) => { const p = real(n); setTimeout(() => document.querySelector('#dialog-import-progress .panel-button').click(), 60); return p; };
    });
    await ok(page);
    const r = await page.evaluate(() => ({
        loaded: window.__loaded.result, anims: AnimationService.animations.length, steps: UndoRedo.getUndoCount() - window.__steps,
        same: CanvasSystem.getImageData().data.join() === window.__before, open: document.querySelectorAll('dialog[open]').length }));
    expect(r).toEqual({ loaded: false, anims: 0, steps: 0, same: true, open: 0 });
});

test('the reader agrees with the browser on every frame', async ({ page }) => {
    await boot(page);
    let seed = 11;
    const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 16) % n; };
    const frames = Array.from({ length: 24 }, (_, i) => {
        const w = i ? 1 + rnd(40) : 60, h = i ? 1 + rnd(30) : 40, x = i ? rnd(60 - Math.min(w, 59)) : 0, y = i ? rnd(40 - Math.min(h, 39)) : 0;
        return { x, y, w, h, pixels: Array.from({ length: w * h }, () => rnd(8)), delay: i < 3 ? i : 2 + rnd(30), disposal: rnd(4),
            transparent: rnd(2) ? rnd(8) : undefined, interlaced: rnd(2) === 1 };
    });
    const r = await page.evaluate(async (bytes) => {
        if (!window.ImageDecoder) return null;
        const data = Uint8Array.from(bytes);
        const reader = GifReader.read(data);
        const dec = new ImageDecoder({ data, type: 'image/gif' });
        await dec.tracks.ready; await dec.completed;
        const bad = [];
        for (let i = 0; i < reader.count; i++) {
            const { image } = await dec.decode({ frameIndex: i });
            const c = document.createElement('canvas'); c.width = 60; c.height = 40;
            const ctx = c.getContext('2d'); ctx.drawImage(image, 0, 0);
            const theirs = ctx.getImageData(0, 0, 60, 40).data, ours = reader.frame(i);
            let n = 0;
            for (let k = 0; k < theirs.length; k++) if (theirs[k] !== ours[k]) n++;
            if (n) bad.push([i, n]);
            // The decoder reports 0 and 1 as written; a page plays them as 10 (docs/FIGURES.md), and so does the reader
            const cs = Math.round(image.duration / 10000);
            if ((cs <= 1 ? 10 : cs) !== reader.frames[i].delayCs) bad.push([i, 'delay', image.duration, reader.frames[i].delayCs]);
        }
        return { bad, count: dec.tracks.selectedTrack.frameCount === reader.count };
    }, Array.from(gif(60, 40, PAL, frames)));
    test.skip(r === null, 'this browser has no ImageDecoder on file://');
    expect(r).toEqual({ bad: [], count: true });
});

test('saving: a GIF of the picture is the picture, a selection is a crop of it, and Flash flashes', async ({ page }) => {
    await boot(page);
    const r = await page.evaluate(async () => {
        let written = null;
        window.showSaveFilePicker = async () => ({ name: 'o', createWritable: async () => ({
            write: async (d) => { written = new Uint8Array(d instanceof Blob ? await d.arrayBuffer() : d); }, close: async () => {} }) });
        const pixels = (reader, i) => Array.from(reader.frame(i));
        UndoRedo.beginAction('t');
        for (let i = 0; i < 90; i++) PixelDrawRoutine.draw(20 + i, 30 + (i % 23), StateManager.getColorSelection());
        UndoRedo.endAction();
        LayerManager.composeToCanvas();
        const canvas = Array.from(CanvasSystem.getImageData().data);
        await FileManager.exportAs('gif');
        const full = GifReader.read(written);
        const whole = pixels(full, 0);
        SelectionService.setSelection({ x: 25, y: 31, width: 41, height: 17 });
        await FileManager.exportSelectionAs('gif');
        const part = GifReader.read(written), crop = pixels(part, 0);
        let bad = 0;
        for (let y = 0; y < 17; y++) for (let x = 0; x < 41 * 4; x++) if (crop[y * 164 + x] !== whole[(31 + y) * 1024 + 100 + x]) bad++;
        const layer = LayerManager.getCurrentLayer();
        const cell = layer.getCell(3, 4);
        layer.setCell(3, 4, { ...cell, ink: 0, paper: 7, flash: true, pixels: new Uint8Array(8).fill(0xF0) });
        LayerManager.composeToCanvas();
        await FileManager.exportAs('gif');
        const flash = GifReader.read(written).count;
        SelectionService.setSelection({ x: 100, y: 100, width: 20, height: 20 });
        await FileManager.exportSelectionAs('gif');
        return { size: [full.width, full.height, full.count], same: whole.join() === canvas.join(), part: [part.width, part.height], bad, flash,
            away: GifReader.read(written).count };
    });
    expect(r).toEqual({ size: [256, 192, 1], same: true, part: [41, 17], bad: 0, flash: 2, away: 1 });
});
