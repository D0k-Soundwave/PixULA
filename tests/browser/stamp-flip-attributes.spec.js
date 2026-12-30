'use strict';
/**
 * A pasted piece on Own attributes can be flipped, and turned by 90 degrees where the cells are square: its pixels and
 * its attribute cells go together. What is shown
 * is compared with what is placed, pixel by pixel in screen colours. The cell arithmetic for every offset and cell
 * size is in tests/clipboard-colours.test.js.
 */
const { test, expect } = require('./clean-page');
const { boot, openPanel, selectMode } = require('./helpers');

/** Paint a lopsided picture with other attributes in every cell, copy x,y,w,h of it, leave the piece in hand. */
const pick = (page, x, y, w, h) => page.evaluate(([x, y, w, h]) => {
    StateManager.setGridSnap(true);
    PixelDrawRoutine.beginBatch('t');
    const cw = ZX_SPECTRUM.CELL_WIDTH, ch = ZX_SPECTRUM.CELL_HEIGHT;
    for (let py = 0; py < 48; py++) for (let px = 0; px < 48; px++) {
        const n = Math.floor(px / cw) + 6 * Math.floor(py / ch);
        if ((px * 3 + py * 5) % 7 < 3) PixelDrawRoutine.draw(px, py, { ink: n % 4, paper: 4 + n % 3, bright: n % 2 === 1, flash: false }, DRAW_MODE.NORMAL);
    }
    PixelDrawRoutine.endBatch();
    SelectionService.setSelection({ x, y, width: w, height: h });
    SelectionService.copyOrCut(false);
}, [x, y, w, h]);

/** The piece: what each of its pixels looks like (set or not, ink, paper, bright), and where it is. */
const piece = (page) => page.evaluate(() => {
    const f = SelectionService.floatingPaste, g = SelectionService.stampAttrGrid(f);
    return {
        x: f.x, y: f.y, own: SelectionService.stampColoured(f),
        look: f.pixels.map((row, y) => row.map((on, x) =>
            `${on ? 1 : 0}:${JSON.stringify(f.attrs[Math.floor((y + g.oy) / g.ch) * g.cols + Math.floor((x + g.ox) / g.cw)])}`))
    };
});

/** The screen as drawn: one colour for each picture pixel, row by row. */
const canvas = (page) => page.evaluate(async () => {
    CanvasSystem.requestRender();
    await new Promise((r) => setTimeout(r, 100));
    const c = document.getElementById('canvas-frame').contentDocument.getElementById('main-canvas');
    const { WIDTH: w, HEIGHT: h } = ZX_SPECTRUM, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    return Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => {
        const i = 4 * (Math.floor((y + 0.5) * c.height / h) * c.width + Math.floor((x + 0.5) * c.width / w));
        return `${d[i]},${d[i + 1]},${d[i + 2]}`;
    }));
});
const cut = (rows, p) => rows.slice(p.y, p.y + 14).map((r) => r.slice(p.x, p.x + 18));

test('Flip H and Flip V mirror pixels and attributes; twice is the original; each is one undo step', async ({ page }) => {
    await boot(page);
    await pick(page, 3, 5, 18, 14);
    const start = await piece(page);
    expect(start.own).toBe(true);
    await page.click('[data-tp-transform="flipH"]');
    const h = await piece(page);
    expect(h.own).toBe(true);
    expect(h.look).toEqual(start.look.map((r) => [...r].reverse()));
    expect(h.look).not.toEqual(start.look);
    await page.evaluate(() => UndoRedo.undo());
    expect(await piece(page)).toEqual(start);
    await page.evaluate(() => UndoRedo.redo());
    expect(await piece(page)).toEqual(h);
    await page.click('[data-tp-transform="flipH"]');
    expect(await piece(page)).toEqual(start);
    await page.click('[data-tp-transform="flipV"]');
    expect((await piece(page)).look).toEqual([...start.look].reverse());
    await page.click('[data-tp-transform="flipV"]');
    expect(await piece(page)).toEqual(start);
});

for (const mode of ['standard_ula', 'multicolor_8x4', 'multicolor_8x2', 'multicolor_8x1']) {
    test(`${mode}: a flipped piece is placed as it is shown`, async ({ page }) => {
        await boot(page);
        page.on('dialog', (d) => d.accept());
        if (mode !== 'standard_ula') await selectMode(page, mode);
        await pick(page, 3, 5, 18, 14);
        expect((await piece(page)).own).toBe(true);
        await page.evaluate(() => { SelectionService.placeFloatingPaste(100, 100); });
        const before = cut(await canvas(page), await piece(page));
        expect(new Set(before.flat()).size, 'several colours are on show').toBeGreaterThan(4);
        await page.click('[data-tp-transform="flipH"]');
        await page.click('[data-tp-transform="flipV"]');
        const shown = await canvas(page);
        expect(cut(shown, await piece(page))).toEqual([...before].reverse().map((r) => [...r].reverse()));
        await page.evaluate(() => SelectionService.commitActiveStamp());
        expect(await page.evaluate(() => SelectionService.isFloating())).toBe(false);
        expect(await canvas(page)).toEqual(shown);
    });
}

test('Image menu: Flip works on such a piece, Rotate 180 and Invert stay shut and say why', async ({ page }) => {
    await boot(page);
    await pick(page, 0, 0, 16, 8);
    const start = await piece(page);
    await page.click('.menu-item[data-menu="image"] .menu-label');
    const row = (id) => page.locator(`#menu-image [data-id="${id}"]`);
    for (const id of ['rotate-180', 'invert']) {
        await expect(row(id)).toHaveClass(/disabled/);
        await expect(row(id)).toHaveAttribute('title', /can be flipped, and turned by 90 degrees/);
    }
    await expect(row('flip-v')).not.toHaveClass(/disabled/);
    await row('flip-h').click();
    expect((await piece(page)).look).toEqual(start.look.map((r) => [...r].reverse()));
});

const menu = (page, id) => page.click('.menu-item[data-menu="image"] .menu-label').then(() => page.click(`#menu-image [data-id="${id}"]`));
const right = (rows) => rows[0].map((_, r) => rows.map((_, c) => rows[rows.length - 1 - c][r]));
const left = (rows) => rows[0].map((_, r) => rows.map((_, c) => rows[c][rows[0].length - 1 - r]));

test('Image menu: Rotate 90 turns pixels and attributes, is placed as shown, and undoes in one step', async ({ page }) => {
    await boot(page);
    await pick(page, 3, 5, 18, 14);
    await page.evaluate(() => { SelectionService.placeFloatingPaste(100, 100); });
    const start = await piece(page), before = cut(await canvas(page), start);
    await menu(page, 'rotate-90cw');
    const cw = await piece(page);
    expect(cw.own).toBe(true);
    expect(cw.look).toEqual(right(start.look));
    const shown = await canvas(page);
    expect(shown.slice(cw.y, cw.y + 18).map((r) => r.slice(cw.x, cw.x + 14))).toEqual(right(before));
    await page.evaluate(() => UndoRedo.undo());
    expect(await piece(page)).toEqual(start);
    await page.evaluate(() => UndoRedo.redo());
    expect(await piece(page)).toEqual(cw);
    await menu(page, 'rotate-90ccw');
    expect(await piece(page)).toEqual(start);
    await menu(page, 'rotate-90ccw');
    expect((await piece(page)).look).toEqual(left(start.look));
    const last = await canvas(page);
    await page.evaluate(() => SelectionService.commitActiveStamp());
    expect(await canvas(page)).toEqual(last);
});

for (const mode of ['multicolor_8x4', 'multicolor_8x1']) {
    test(`${mode}: Rotate 90 is shut and says why; on Pixels only it opens`, async ({ page }) => {
        await boot(page);
        page.on('dialog', (d) => d.accept());
        await selectMode(page, mode);
        await pick(page, 3, 5, 18, 14);
        const start = await piece(page);
        await page.click('.menu-item[data-menu="image"] .menu-label');
        for (const id of ['rotate-90cw', 'rotate-90ccw']) {
            await expect(page.locator(`#menu-image [data-id="${id}"]`)).toHaveClass(/disabled/);
            await expect(page.locator(`#menu-image [data-id="${id}"]`)).toHaveAttribute('title', /not square/);
        }
        await page.keyboard.press('Escape');
        await page.evaluate(() => TransformPanel.applyTransform('rotate90CW'));
        expect(await piece(page)).toEqual(start);
        await page.evaluate(() => SelectionService.setStampOptions({ colours: 'pixels' }));
        await menu(page, 'rotate-90cw');
        expect(await page.evaluate(() => SelectionService.floatingPaste.width)).toBe(14);
    });
}

test('Transform panel: Turn left and Turn right do the same as the menu, for a piece and for the picture', async ({ page }) => {
    await boot(page);
    await pick(page, 3, 5, 18, 14);
    const start = await piece(page);
    await expect(page.locator('.tp-turn-blocked')).toBeHidden();
    await page.click('[data-tp-transform="rotate90CW"]');
    expect((await piece(page)).look).toEqual(right(start.look));
    await page.click('[data-tp-transform="rotate90CCW"]');
    expect(await piece(page)).toEqual(start);
    await page.click('[data-tp-transform="rotate90CCW"]');
    expect((await piece(page)).look).toEqual(left(start.look));
    await page.evaluate(() => { SelectionService.cancelFloatingPaste(); SelectionService.setSelection({ x: 0, y: 0, width: 32, height: 32 }); });
    await openPanel(page, 'transform-panel');
    const before = (await canvas(page)).slice(0, 32).map((r) => r.slice(0, 32));
    await page.click('[data-tp-transform="rotate90CW"]');
    expect((await canvas(page)).slice(0, 32)).not.toEqual(before);
    await page.click('[data-tp-transform="rotate90CCW"]');
});

test('Transform panel: flat cells shut the turn buttons and the panel says why', async ({ page }) => {
    await boot(page);
    page.on('dialog', (d) => d.accept());
    await selectMode(page, 'multicolor_8x1');
    await pick(page, 3, 5, 18, 14);
    const turns = page.locator('[data-tp-transform^="rotate90"]');
    await expect(turns).toHaveCount(2);
    for (const b of await turns.all()) await expect(b).toBeDisabled();
    await expect(page.locator('.tp-turn-blocked')).toBeVisible();
    await expect(page.locator('.tp-turn-blocked')).toContainText('not square');
    await expect(page.locator('[data-tp-transform="flipH"]')).toBeEnabled();
    await page.selectOption('#tp-stamp-colours', 'pixels');
    for (const b of await turns.all()) await expect(b).toBeEnabled();
    await expect(page.locator('.tp-turn-blocked')).toBeHidden();
});
