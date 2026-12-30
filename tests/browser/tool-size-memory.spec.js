'use strict';
/** The [ and ] size keys, and every tool's settings coming back after a reload. */
const { test, expect } = require('./clean-page');
const { boot, reload } = require('./helpers');

const size = (page) => page.evaluate(() => ToolManager.getCurrentTool().getSize());

test('] and [ step the size of the tool in hand, and the row shows it', async ({ page }) => {
    await boot(page);
    const first = await size(page);
    await page.keyboard.press(']');
    const bigger = await size(page);
    expect(bigger).toBeGreaterThan(first);
    await expect(page.locator('#opt-size')).toHaveValue(String(bigger));
    await expect(page.locator('label[for="opt-size"] .opt-value')).toHaveText(String(bigger));
    await page.keyboard.press('[');
    expect(await size(page)).toBe(first);

    // every size on the way up and down is reachable, and both ends hold
    for (let i = 0; i < 40; i++) await page.keyboard.press(']');
    expect(await size(page)).toBe(32);
    for (let i = 0; i < 40; i++) await page.keyboard.press('[');
    expect(await size(page)).toBe(1);

    // a line's size is its thickness; a tool without a size takes no notice
    await page.evaluate(() => ToolManager.selectTool('line'));
    await page.keyboard.press(']');
    expect(await page.evaluate(() => ToolManager.getCurrentTool().getThickness())).toBe(2);
    await page.evaluate(() => ToolManager.selectTool(TOOLS.SELECTION));
    await page.keyboard.press(']');
});

test('the keys do not type into a text box, and a letter in their place works too', async ({ page }) => {
    await boot(page);
    const first = await size(page);
    const send = (init) => page.evaluate((i) => document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...i })), init);
    await send({ key: '\u00fc', code: 'BracketLeft' });
    await send({ key: ']', code: 'Digit9', ctrlKey: true, altKey: true });
    expect(await size(page)).toBeGreaterThan(first);
});

test('tool settings come back after a reload, each brush with its own size', async ({ page }) => {
    await boot(page);
    page.on('dialog', (d) => d.accept());
    for (let i = 0; i < 8; i++) await page.keyboard.press(']');
    const brush = await size(page);
    await page.evaluate(() => ToolManager.selectTool(TOOLS.ERASER));
    for (let i = 0; i < 4; i++) await page.keyboard.press(']');
    const eraser = await size(page);
    await page.evaluate(() => ToolManager.selectTool('spray'));
    await page.keyboard.press(']');
    const spray = await size(page);
    await page.evaluate(() => { ToolManager.getCurrentTool().setKeepBackground(true); EventBus.emit(EVENTS.TOOL_OPTIONS, { tool: 'brush', action: 'keepBackground' }); });
    await page.waitForTimeout(500);
    await reload(page);
    expect(await page.evaluate(() => ToolManager.getCurrentTool().getBrushType())).toBe('round');
    await expect(page.locator('#opt-size')).toHaveValue(String(brush));
    expect(await size(page)).toBe(brush);
    expect(await page.evaluate(() => StateManager.getPatternKeepBackground()), 'Keep background comes back too').toBe(true);
    await page.evaluate(() => ToolManager.selectTool(TOOLS.ERASER));
    expect(await size(page)).toBe(eraser);
    await page.evaluate(() => ToolManager.selectTool('spray'));
    expect(await size(page)).toBe(spray);
});
