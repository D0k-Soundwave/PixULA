'use strict';
/**
 * The right end of the header: the screen mode in force (js/ui/components/screen-mode-button.js) and the
 * display settings behind one button (js/ui/components/display-settings.js).
 */
const { test, expect } = require('./clean-page');
const { boot, openDisplaySettings } = require('./helpers');

const LIST = '.strip-popup--list';

test('the screen button names the machine and the mode, and lists every mode under its machine', async ({ page }) => {
    await boot(page);
    const value = page.locator('#screen-mode-select .strip-value');
    await expect(value).toHaveText('Spectrum: Standard ULA, 256 \u00d7 192');

    await page.click('#screen-mode-select');
    const got = await page.evaluate((sel) => ({
        headings: [...document.querySelectorAll(`${sel} .strip-popup-heading`)].map((h) => h.textContent),
        ids: [...document.querySelectorAll(`${sel} button`)].map((b) => b.id.replace('screen-mode-', '')),
        modes: Object.values(SCREEN_MODES).map((m) => m.id),
        inside: document.querySelector(sel).getBoundingClientRect().bottom <= innerHeight
    }), LIST);
    expect(got.headings).toEqual(['Spectrum', 'Timex', 'Spectrum Next']);
    expect([...got.ids].sort()).toEqual([...got.modes].sort());
    expect(got.inside).toBe(true);
    await expect(page.locator(`${LIST} #screen-mode-standard_ula`)).toHaveAttribute('aria-checked', 'true');
});

test('picking a screen mode asks before losing colours, and the button follows the mode', async ({ page }) => {
    await boot(page);
    await page.click('#screen-mode-select');
    await page.click(`${LIST} #screen-mode-multicolor_8x1`);   // finer cells: nothing lost, nothing asked
    await expect(page.locator('#screen-mode-select')).toHaveAttribute('data-value', 'multicolor_8x1');

    let asked = 0;
    page.once('dialog', (d) => { asked++; d.dismiss(); });
    await page.click('#screen-mode-select');
    await page.click(`${LIST} #screen-mode-standard_ula`);
    expect(asked).toBe(1);
    await expect(page.locator('#screen-mode-select'), 'refused: the mode stays').toHaveAttribute('data-value', 'multicolor_8x1');

    await page.evaluate(() => ScreenModeService.switchMode('layer2_320'));
    await expect(page.locator('#screen-mode-select .strip-value')).toHaveText('Spectrum Next: Layer 2 320\u00d7256');
});

test('the list works from the keyboard, one row at a time', async ({ page }) => {
    await boot(page);
    await page.locator('#screen-mode-select').focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    expect(await page.evaluate(() => document.activeElement.id)).toBe('screen-mode-multicolor_8x4');
    await page.keyboard.press('Enter');
    await expect(page.locator('#screen-mode-select')).toHaveAttribute('data-value', 'multicolor_8x4');
});

test('display settings: one button opens language, interface size and border, and closes like a menu', async ({ page }) => {
    await boot(page);
    const panel = page.locator('#display-settings-panel');
    await expect(panel).toBeHidden();
    await openDisplaySettings(page);
    for (const id of ['language-selector', 'font-scale-selector', 'border-select']) {
        await expect(page.locator('#' + id)).toBeVisible();
        expect(await page.locator(`label[for="${id}"]`).textContent()).toBeTruthy();
    }
    await page.selectOption('#border-select', '2');
    await expect(panel, 'a pick leaves it open: the others may be next').toBeVisible();
    expect(await page.evaluate(() => ColorManager.border)).toBe(2);

    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await openDisplaySettings(page);
    await page.mouse.click(800, 500);                 // on the picture, which is a frame
    await expect(panel).toBeHidden();
    await openDisplaySettings(page);
    await page.click('#draw-mode-select');            // one click closes it and acts
    await expect(panel).toBeHidden();
    await expect(page.locator('.strip-popup')).toHaveCount(1);
});

test('the tool\'s own settings lead the right column; Transform starts folded', async ({ page }) => {
    await boot(page);
    const shown = await page.$$eval('#panels > .panel', (p) => p.filter((x) => x.offsetParent !== null).map((x) => x.id));
    expect(shown).toEqual(['tool-options-panel', 'reference-panel', 'layer-panel', 'transform-panel']);
    expect(await page.evaluate(() => PanelSection.isCollapsed('transform-panel'))).toBe(true);
    expect(await page.evaluate(() => PanelSection.isCollapsed('tool-options-panel'))).toBe(false);
});
