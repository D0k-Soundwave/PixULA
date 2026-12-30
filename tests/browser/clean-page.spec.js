'use strict';
/** The page watcher itself: it hears each kind of message, and a named one does not count. */
const { test, expect, createWatch, expectMessage } = require('./clean-page');
const { boot } = require('./helpers');

/** Watch a page of its own, outside this test's watch, and say what was found. */
async function findings(browser, act) {
    const watch = createWatch();
    const context = await browser.newContext();
    watch.watchContext(context);
    const page = await context.newPage();
    await page.goto('about:blank');
    await act(page);
    await expect.poll(() => watch.found.length).toBeGreaterThan(0);
    await context.close();
    return watch.found.map((f) => `${f.kind}: ${f.text}`);
}

test('it hears errors, warnings, uncaught errors and Issues panel entries', async ({ browser }) => {
    // the same page is watched by this test as well: name what is provoked
    expectMessage({ pattern: 'watcher-check', why: 'provoked here' });
    expectMessage({ kind: 'Chrome issue', pattern: 'FormEmptyIdAndNameAttributesForInputError', why: 'provoked here' });
    expect((await findings(browser, (p) => p.evaluate(() => console.error('watcher-check')))).join()).toContain('console error: watcher-check');
    expect((await findings(browser, (p) => p.evaluate(() => console.warn('watcher-check')))).join()).toContain('console warning: watcher-check');
    expect((await findings(browser, (p) => p.evaluate(() => { setTimeout(() => { throw new Error('watcher-check'); }, 0); }))).join()).toContain('page error: watcher-check');
    expect((await findings(browser, (p) => p.evaluate(() => { document.body.innerHTML = '<form><input type="text"></form>'; }))).join())
        .toContain('FormEmptyIdAndNameAttributesForInputError');
});

test('the app starts without a single message', async ({ page }) => {
    await boot(page);
    await page.waitForTimeout(300);   // Chrome reports form issues a moment after the page settles
});
