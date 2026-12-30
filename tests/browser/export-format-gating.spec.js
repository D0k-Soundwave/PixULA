'use strict';
/**
 * File > Save Image As offers only the formats the ACTIVE screen mode can
 * actually export (FormatRegistry.isExportCompatible(), backed by each
 * handler's own canExport()) — a ZX Spectrum standard screen shows no
 * Next/GigaScreen/Timex-only formats greyed in, and a GigaScreen document
 * shows no classic SCREEN$-family formats enabled. This is the ONE
 * save-format surface in the app (2026-08-28) — the separate File >
 * Save.../Ctrl+E action (a native showSaveFilePicker with a multi-format
 * "Save as type" list on Chromium, an in-app dropdown fallback on
 * Firefox/Safari) was withdrawn so the menu looks and behaves the same on
 * every browser; see js/ui/menu-system.js's EXPORT_FORMATS comment.
 */
const { test, expect } = require('./clean-page');
const { boot } = require('./helpers');

const openMenu = async (page, id) => {
    await page.click(`.menu-item[data-menu="${id}"] .menu-label`);
    await page.waitForSelector(`.menu-item[data-menu="${id}"] .menu-action`, { state: 'visible' });
};

test('File > Save Image As enables exactly the formats FormatRegistry.isExportCompatible allows, in every screen mode',
    async ({ page }) => {
        // Exhaustive, not a spot check: every SCREEN_MODES id x every
        // EXPORT_FORMATS extension, so a format wired to the wrong gate (or a
        // new mode/format added without wiring _updateExportAsMenuState) fails
        // the build here instead of quietly letting an incompatible export
        // through the menu, or hiding a compatible one.
        await boot(page);
        page.on('dialog', (d) => d.accept()); // lossy mode-switch confirms

        const modes = await page.evaluate(() => ScreenModeService.getModes().map((m) => m.id));
        const mismatches = [];

        for (const mode of modes) {
            await page.evaluate((m) => ScreenModeService.switchMode(m), mode);
            await openMenu(page, 'file');
            await page.click('.menu-action--parent[data-id="export-as"]');
            await page.waitForSelector('#menu-export-as.visible', { state: 'visible' });

            const perExt = await page.evaluate(() => {
                const out = {};
                document.querySelectorAll('#menu-export-as > .menu-action').forEach((el) => {
                    const ext = el.dataset.id.replace('export-as-', '');
                    out[ext] = {
                        menuEnabled: !el.classList.contains('disabled'),
                        registryCompatible: FormatRegistry.isExportCompatible(ext)
                    };
                });
                return out;
            });
            await page.keyboard.press('Escape');

            for (const [ext, { menuEnabled, registryCompatible }] of Object.entries(perExt)) {
                if (menuEnabled !== registryCompatible) {
                    mismatches.push(`${mode} / ${ext}: menu says ${menuEnabled}, registry says ${registryCompatible}`);
                }
            }
        }

        expect(mismatches, mismatches.join('\n')).toEqual([]);
    });

// CHANGED on purpose (owner, 2026-12-29): the leaf used to be absent.
test('File > Save Image As lists a gif leaf, and it is open', async ({ page }) => {
    await boot(page);
    await openMenu(page, 'file');
    await page.click('.menu-action--parent[data-id="export-as"]');
    await page.waitForSelector('#menu-export-as.visible', { state: 'visible' });

    const hasGif = await page.evaluate(() =>
        !!document.querySelector('#menu-export-as [data-id="export-as-gif"]:not(.disabled)'));
    await page.keyboard.press('Escape');

    expect(hasGif).toBe(true);
});

test.describe('why a format is shut', () => {
    test('every shut Save Image As row names the screen modes it works in, an open one says nothing', async ({ page }) => {
        await boot(page);
        await openMenu(page, 'file');
        const rows = await page.evaluate(() => [...document.querySelectorAll('#menu-export-as > .menu-action')].map((el) => {
            const ext = el.dataset.id.replace('export-as-', '');
            return {
                ext, shut: el.classList.contains('disabled'), title: el.getAttribute('title') || '',
                modes: FormatRegistry.exportModes(ext).map((m) => I18n.t(m.i18n))
            };
        }));
        expect(rows.some((r) => r.shut)).toBe(true);
        for (const row of rows) {
            if (!row.shut) { expect(row.title, row.ext).toBe(''); continue; }
            expect(row.modes.length, row.ext).toBeGreaterThan(0);
            for (const mode of row.modes) expect(row.title, row.ext).toContain(mode);
        }
    });

    test.describe('on a touch screen', () => {
        test.use({ viewport: { width: 1280, height: 680 }, hasTouch: true, isMobile: true });

        test('a tap on a shut row shows the reason and leaves the menu open', async ({ page }) => {
            await boot(page);
            await page.tap('.menu-item[data-menu="file"] .menu-label');
            await page.tap('.menu-action--parent[data-id="export-as"] > .menu-action-label');
            const row = page.locator('[data-id="export-as-hrg"]');
            await row.scrollIntoViewIfNeeded();
            const box = await row.boundingBox();
            await page.touchscreen.tap(box.x + 30, box.y + box.height / 2);
            await expect(page.locator('.app-tooltip')).toBeVisible();
            await expect(page.locator('.app-tooltip')).toContainText('can only be saved in these screen modes');
            await expect(page.locator('#menu-export-as')).toBeVisible();
        });
    });
});
