'use strict';
/**
 * BMP pictures open and import like PNG, JPG and GIF (they could only be saved before). The browser decodes the file; these
 * specs check the app lets it through everywhere a picture is taken, with the bytes of real BMP layouts.
 */
const { test, expect } = require('./clean-page');
const { boot } = require('./helpers');

/** A 16x8 BMP, left half blue and right half white: 24-bit, or 8, 4 or 1 bits with a palette. */
function bmp(depth) {
    const w = 16, h = 8, colours = depth === 24 ? 0 : 2;
    const row = Math.ceil(w * depth / 32) * 4, start = 54 + colours * 4;
    const b = Buffer.alloc(start + row * h);
    b.write('BM', 0, 'latin1');
    b.writeUInt32LE(b.length, 2); b.writeUInt32LE(start, 10); b.writeUInt32LE(40, 14);
    b.writeInt32LE(w, 18); b.writeInt32LE(h, 22);
    b.writeUInt16LE(1, 26); b.writeUInt16LE(depth, 28); b.writeUInt32LE(row * h, 34); b.writeUInt32LE(colours, 46);
    if (colours) { b.writeUInt32LE(0x0000FF, 54); b.writeUInt32LE(0xFFFFFF, 58); }   // blue, green, red, 0
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const white = x >= 8, o = start + y * row;
        if (depth === 24) { b[o + x * 3] = 255; b[o + x * 3 + 1] = b[o + x * 3 + 2] = white ? 255 : 0; }
        else if (white) b[o + Math.floor(x * depth / 8)] |= 1 << (8 - depth - (x * depth) % 8);
    }
    return b;
}
const load = (page, bytes, name) => page.evaluate(([b, n]) => {
    window.__loaded = FileManager.loadFile(new File([Uint8Array.from(b)], n));
}, [Array.from(bytes), name]);
const dialog = (page) => page.locator('#dialog-import-conversion');

for (const depth of [24, 8, 4, 1]) {
    test(`a ${depth}-bit BMP opens through the import options`, async ({ page }) => {
        const log = await boot(page);
        await load(page, bmp(depth), 'PIC.BMP');
        await expect(dialog(page)).toBeVisible();
        await expect(dialog(page).locator('#import-dither option').first()).toHaveAttribute('value', 'none');
        await dialog(page).locator('.app-dialog-footer button.primary').click();
        expect(await page.evaluate(() => window.__loaded)).toBe(true);
        // Fitted: 16x8 becomes 256x128 in the middle, blue then white
        const seen = await page.evaluate(() => [60, 200].map((x) => {
            const d = LayerManager.stillImageData(), o = (96 * d.width + x) * 4;
            return [d.data[o] > 100, d.data[o + 1] > 100, d.data[o + 2] > 100];
        }));
        expect(seen).toEqual([[false, false, true], [true, true, true]]);
        expect(await page.evaluate(() => FileManager.currentFilename)).toBe('PIC.BMP');
        expect(log.errors).toEqual([]);
    });
}

test('PixULA opens the BMP it saved, and the file pickers offer BMP', async ({ page }) => {
    await boot(page);
    expect(await page.evaluate(() => FormatRegistry.getImportAcceptString().split(','))).toContain('.bmp');
    await expect(page.locator('#psb-picture-input')).toHaveAttribute('accept', /\.bmp/);
    const same = await page.evaluate(async () => {
        for (let y = 0; y < 192; y += 3) for (let x = 0; x < 256; x += 5) PixelDrawRoutine.draw(x, y, ColorManager.getCurrentSelection());
        LayerManager.composeToCanvas();
        const before = Array.from(LayerManager.stillImageData().data);
        const file = BMPFormat.export();
        LayerManager.reset();
        const r = await FormatRegistry.getImportHandler('bmp').parse(file.buffer, { dithering: 'none' });
        const after = LayerManager.stillImageData().data;
        return r.success && before.every((v, i) => v === after[i]);
    });
    expect(same).toBe(true);
});

test('a damaged BMP says so and changes nothing', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => { window.__errs = []; EventBus.on(EVENTS.FILE_ERROR, (e) => window.__errs.push(e.message)); });
    await load(page, bmp(24).subarray(0, 20), 'bad.bmp');
    expect(await page.evaluate(() => window.__loaded)).toBe(false);
    expect(await page.evaluate(() => window.__errs.length)).toBe(1);
});

test('From picture... makes a fill from a BMP', async ({ page }) => {
    await boot(page);
    await page.click('.tool-btn[data-tool="pattern"]');
    await page.setInputFiles('#psb-picture-input', { name: 'pic.bmp', mimeType: 'image/bmp', buffer: bmp(8) });
    await expect(page.locator('#dialog-pattern-from-picture')).toBeVisible();
    await page.locator('#dialog-pattern-from-picture .app-dialog-footer button.primary').click();
    await expect.poll(() => page.evaluate(() => PatternService.getUserPatterns().then((p) => p.map((x) => x.name).join()))).toBe('pic');
});
