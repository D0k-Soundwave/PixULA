'use strict';
/**
 * The search inside Help > Manual (manual-search.js): every place in the text that holds what is typed, in the language
 * in use, listed under its heading and shown in the text.
 */
const { test, expect } = require('./clean-page');
const { boot } = require('./helpers');

async function openManual(page) {
    await page.click('.menu-item[data-menu="help"] .menu-label');
    await page.click('.menu-action[data-action="help:manual"]');
    await page.waitForSelector('.manual-dialog .manual .mn-chapter', { timeout: 15000 });
}
const field = (page) => page.locator('.manual-dialog .find-input');
const rows = (page) => page.locator('.manual-dialog [role="option"]');
const active = (page) => page.locator('.manual-dialog [role="option"].active');

/** The place the search shows: its text, and whether its first mark is inside the visible part of the text. */
const here = (page) => page.evaluate(() => {
    const at = document.querySelectorAll('.manual-search-here');
    if (at.length !== 1) return { places: at.length };
    const mark = (at[0].querySelector('.search-mark') || at[0]).getBoundingClientRect();
    const body = document.querySelector('.manual .mn-body').getBoundingClientRect();
    return { places: 1, text: at[0].textContent, seen: mark.top >= body.top && mark.bottom <= body.bottom };
});

test('typing finds places in the text, shows the first, and Enter goes from one to the next', async ({ page }) => {
    await boot(page);
    await openManual(page);
    await expect(field(page)).toBeFocused();
    await expect(page.locator('.manual .mn-toc')).toBeVisible();

    await page.keyboard.type('attribute clash');
    await expect(page.locator('.manual .mn-toc')).toBeHidden();
    const count = await rows(page).count();
    expect(count).toBeGreaterThan(2);
    await expect(page.locator('.manual-search-count')).toHaveText(`1 of ${count}`);
    // The chapter of that name comes first, chosen by its own heading
    await expect(active(page)).toHaveText('Attribute clash');
    expect(await here(page)).toEqual({ places: 1, text: 'Attribute clash', seen: true });

    for (let i = 2; i <= count; i++) {
        await page.keyboard.press('Enter');
        await expect(page.locator('.manual-search-count')).toHaveText(`${i} of ${count}`);
        const at = await here(page);
        expect(at.places).toBe(1);
        expect(at.seen, `place ${i} is not in view: ${at.text.slice(0, 80)}`).toBe(true);
    }
    await page.keyboard.press('Enter');
    await expect(page.locator('.manual-search-count')).toHaveText(`1 of ${count}`);
    await page.keyboard.press('Shift+Enter');
    await expect(page.locator('.manual-search-count')).toHaveText(`${count} of ${count}`);
    await page.keyboard.press('ArrowUp');
    await expect(page.locator('.manual-search-count')).toHaveText(`${count - 1} of ${count}`);
});

test('it answers while typing, also when another program reads the window (accessibility on)', async ({ playwright }) => {
    const browser = await playwright.chromium.launch({ channel: 'chrome', headless: true, args: ['--force-renderer-accessibility'] });
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    await boot(page);
    await openManual(page);
    for (const letter of 'attribute') {
        const took = await page.evaluate(async (c) => {
            const input = document.querySelector('.manual-dialog .find-input');
            const from = performance.now();
            input.value += c;
            input.dispatchEvent(new Event('input'));
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
            return performance.now() - from;
        }, letter);
        // One second is where a wait breaks a train of thought (Nielsen, Usability Engineering, 1993)
        expect(took, `after "${letter}"`).toBeLessThan(1000);
    }
    await browser.close();
});

test('the search is in plain sight from every way into the manual, at every window size', async ({ page }) => {
    // The magnifying glass of the Find button and a full-size field: a thin line of grey text was overlooked
    const inSight = () => page.evaluate(() => {
        const input = document.querySelector('.manual-dialog .find-input');
        const box = input.getBoundingClientRect();
        const icon = document.querySelector('.manual-dialog .find-field .find-icon').getBoundingClientRect();
        const hit = (x, y) => document.elementFromPoint(x, y) === input;
        return {
            whole: hit(box.left + 3, box.top + 3) && hit(box.right - 3, box.bottom - 3),
            icon: icon.width >= 16 && icon.left >= box.left && icon.right < box.left + parseFloat(getComputedStyle(input).paddingLeft),
            tall: box.height >= 44, words: input.placeholder
        };
    });
    const good = { whole: true, icon: true, tall: true, words: 'Search the manual' };
    const byFind = async () => {
        await page.keyboard.press('Control+k');
        await page.locator('#dialog-find-command .find-input').fill('manual');
        await page.locator('#dialog-find-command .find-row', { hasText: 'Manual' }).first().click();
        await page.waitForSelector('.manual-dialog .manual .mn-chapter');
    };
    await boot(page);
    for (const [width, height] of [[1920, 945], [1366, 650], [1024, 600], [900, 700]]) {
        await page.setViewportSize({ width, height });
        for (const way of [() => openManual(page), byFind]) {
            await way();
            expect(await inSight(), `${width}x${height}`).toEqual(good);
            // It stays while the text is read
            await page.evaluate(() => document.querySelectorAll('.manual-dialog .mn-chapter')[4].scrollIntoView());
            expect(await inSight(), `${width}x${height}, further down`).toEqual(good);
            await page.keyboard.press('Escape');
            await expect(page.locator('.manual-dialog')).toHaveCount(0);
        }
    }
});

test('clicking a place shows it', async ({ page }) => {
    await boot(page);
    await openManual(page);
    await field(page).fill('Ctrl+K');
    const row = page.locator('.manual-search-row', { hasText: 'finds any entry' });
    await row.click();
    await expect(row).toHaveClass(/active/);
    const at = await here(page);
    expect(at.text).toContain('finds any entry of these menus');
    expect(at.seen).toBe(true);
});

test('words may stand apart: in a place and the heading above it, else anywhere in one section', async ({ page }) => {
    await boot(page);
    await openManual(page);
    await field(page).fill('brush size');
    await expect(page.locator('.manual-dialog [role="group"][aria-label="The tools > Brush"] .manual-search-row',
        { hasText: /^Size - 1 to 32/ })).toHaveCount(1);
    // Found far into a table row, the row still says which one it is
    await expect(page.locator('.manual-search-row', { hasText: /^Ink Recolour - \.\.\. .*brush size/ })).toHaveCount(1);
    // 'Unzip' and 'Spectrum' are in different paragraphs of the first chapter
    await field(page).fill('unzip internet');
    expect(await rows(page).count()).toBeGreaterThan(0);
    await expect(page.locator('.manual-dialog [role="group"]').first()).toHaveAttribute('aria-label', 'Getting started');
});

test('nothing found says so; Escape empties the field, puts the contents back, then closes', async ({ page }) => {
    await boot(page);
    await openManual(page);
    const before = await page.evaluate(() => document.querySelector('.manual .mn-body').innerHTML);
    await field(page).fill('zzzz');
    await expect(page.locator('.manual-dialog .find-none')).toBeVisible();
    await expect(page.locator('.manual-search-count')).toBeHidden();
    await page.keyboard.press('Enter');
    await field(page).fill('pixel');
    expect(await page.locator('.manual .mn-body .search-mark').count()).toBeGreaterThan(0);

    await page.keyboard.press('Escape');
    await expect(field(page)).toHaveValue('');
    await expect(page.locator('.manual .mn-toc')).toBeVisible();
    await expect(page.locator('.manual-dialog .find-none')).toBeHidden();
    // Every mark is gone and the text is as it was
    expect(await page.evaluate(() => {
        const body = document.querySelector('.manual .mn-body');
        body.querySelectorAll('[class=""]').forEach((el) => el.removeAttribute('class'));
        return body.innerHTML;
    })).toBe(before);
    await page.keyboard.press('Escape');
    await expect(page.locator('.manual-dialog')).toHaveCount(0);
});

test('Ctrl+F in the manual goes to the search, not to the picture', async ({ page }) => {
    await boot(page);
    await openManual(page);
    await field(page).fill('layer');
    await page.locator('.manual .mn-body').click({ position: { x: 5, y: 5 } });
    await expect(field(page)).not.toBeFocused();
    await page.keyboard.press('Control+f');
    await expect(field(page)).toBeFocused();
    await page.keyboard.type('gradient');
    await expect(field(page)).toHaveValue('gradient');
});

test('in every language it finds every place, and only those', async ({ page }) => {
    test.setTimeout(120000);
    await boot(page);
    const langs = await page.evaluate(() => I18n.supportedLocales);
    expect(langs.length).toBe(13);
    for (const code of langs) {
        await page.evaluate((c) => I18n.setLocale(c), code);
        await openManual(page);
        // The name of the Layer menu, typed without capitals or accents
        const got = await page.evaluate(() => {
            const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
                .replace(/\u0131/g, 'i').replace(/\u0142/g, 'l');
            const word = plain(I18n.t('menu.layer')).trim();
            const want = [...document.querySelectorAll('.manual .mn-body :is(h2,h3,p,li,tr,figcaption,pre)')]
                .filter((el) => !el.closest('thead') && plain(el.textContent).includes(word));
            const input = document.querySelector('.manual-dialog .find-input');
            input.value = word;
            input.dispatchEvent(new Event('input'));
            // Choose every row: each shows its own place, with the word marked in it
            const options = [...document.querySelectorAll('.manual-dialog [role="option"]')];
            const shown = new Set(options.map((row) => {
                row.click();
                const el = document.querySelector('.manual-search-here');
                return el.querySelector('.search-mark') ? el : null;
            }));
            return {
                word, want: want.length, missed: want.filter((el) => !shown.has(el)).length, shown: shown.size,
                rows: options.length,
                label: input.placeholder, wantLabel: window['i18n_' + I18n.getLocale()]['manual.search']
            };
        });
        expect(got.want, `${code}: ${got.word}`).toBeGreaterThan(5);
        expect([got.rows, got.shown, got.missed], `${code}: ${got.word}`).toEqual([got.want, got.want, 0]);
        expect(got.label, code).toBe(got.wantLabel);
        await page.keyboard.press('Escape');
        await page.keyboard.press('Escape');
        await expect(page.locator('.manual-dialog')).toHaveCount(0);
    }
});

test('on a tablet the search does not raise the keyboard by itself', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await boot(page);
    await page.evaluate(() => ManualDialog.open());
    await page.waitForSelector('.manual-dialog .manual .mn-chapter');
    await expect(field(page)).not.toBeFocused();
    await field(page).tap();
    await field(page).fill('palette');
    await rows(page).nth(2).tap();
    expect((await here(page)).seen).toBe(true);
    await context.close();
});

test('Ctrl+K searches the manual when no command matches', async ({ page }) => {
    await boot(page);
    await page.keyboard.press('Control+k');
    const box = page.locator('#dialog-find-command');
    await box.locator('.find-input').fill('paste');
    await expect(box.locator('.find-manual')).toHaveCount(0);
    // Typed signs are shown as they are
    await box.locator('.find-input').fill('zz $& {text} <b>');
    await expect(box.locator('.find-row')).toHaveText('Search the manual for "zz $& {text} <b>"');
    await expect(box.locator('.find-none')).toBeVisible();
    await box.locator('.find-input').fill('unzip');
    await page.keyboard.press('Enter');
    await expect(box).toHaveCount(0);
    await expect(field(page)).toHaveValue('unzip');
    expect(await rows(page).count()).toBeGreaterThan(0);
    const at = await here(page);
    expect(at.text).toContain('Unzip');
    expect(at.seen).toBe(true);
    // Escape works as after typing: the contents, then the picture
    await page.keyboard.press('Escape');
    await expect(page.locator('.manual .mn-toc')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog[open]')).toHaveCount(0);
});
