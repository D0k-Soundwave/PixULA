'use strict';
/** Options that used to end nowhere: each is followed to what the person gets. */
const { test, expect } = require('./clean-page');
const { boot } = require('./helpers');

test('Reset All Preferences also resets how many backups are kept, and Speak', async ({ page }) => {
    await boot(page);
    page.on('dialog', (d) => d.accept());
    await page.evaluate(async () => { await BackupService.setKeepVersions(7); await Storage.set('ttsEnabled', true); });
    const fresh = page.waitForEvent('load');
    await page.evaluate(() => { MenuSystem._executeAction('settings:resetAll'); });
    await fresh;
    await page.waitForSelector('html[data-app-ready]');
    expect(await page.evaluate(() => BackupService.getKeepVersions())).toBe(20);
    expect(await page.evaluate(() => Storage.get('ttsEnabled'))).toBeFalsy();
});

test('Save Selection As lists only formats that can hold a part or the whole screen: no palettes and no .zxm', async ({ page }) => {
    await boot(page);
    const listed = await page.evaluate(() => MenuSystem.listCommands('export-selection').map((c) => c.action.split(':').pop()));
    expect(listed).toEqual(expect.arrayContaining(['png', 'zxp', 'scr']));
    expect(await page.evaluate((l) => l.filter((e) => !FormatRegistry.selectionRule(e)), listed)).toEqual([]);
});

test('the Pattern brush with no pattern chosen says so', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => { ToolManager.selectTool('brush'); ToolManager.getCurrentTool().setBrushType('pattern'); });
    const box = await page.frameLocator('#canvas-frame').locator('#main-canvas').boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator('#status-message')).toHaveText('No pattern selected');
});
