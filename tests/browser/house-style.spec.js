'use strict';
/**
 * The look shared with FrenzAY: the app's own fonts, readable text in the two
 * shared themes, amber for "selected" and neutral for "switched on".
 */
const { test, expect } = require('./clean-page');
const { boot, setDisplay } = require('./helpers');

test('the interface fonts load from the app folder, and only from there', async ({ page }) => {
    const outside = [];
    page.on('request', (r) => { if (/^https?:/.test(r.url())) outside.push(r.url()); });
    await boot(page);
    const loaded = await page.evaluate(async () => {
        await document.fonts.ready;
        return [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/['"]/g, ''));
    });
    expect(loaded).toEqual(expect.arrayContaining(['Inter', 'JetBrains Mono', 'Space Grotesk']));
    expect(outside).toEqual([]);
});

test('a language the font files do not cover uses the system font throughout', async ({ page }) => {
    await boot(page);
    const font = async (lang) => {
        await setDisplay(page, '#language-selector', lang);
        await page.waitForFunction((l) => document.documentElement.lang === l, lang);
        return page.evaluate(() => getComputedStyle(document.querySelector('.menu-label')).fontFamily);
    };
    for (const lang of ['pl', 'cs', 'sk', 'hu', 'ro', 'tr', 'ru']) {
        expect(await font(lang), lang).not.toContain('Inter');
    }
    for (const lang of ['en', 'es', 'de', 'fr', 'it', 'pt']) {
        expect(await font(lang), lang).toContain('Inter');
    }
});

test('every text colour clears 4.5:1 on every surface it sits on, in Dark and Light', async ({ page }) => {
    await boot(page);
    for (const theme of ['dark', 'light']) {
        const low = await page.evaluate((t) => {
            ThemeManager.setTheme(t);
            const probe = document.body.appendChild(document.createElement('i'));
            const lum = (token) => {
                probe.style.transition = 'none';
                probe.style.color = `var(${token})`;
                const [r, g, b] = getComputedStyle(probe).color.match(/[\d.]+/g).map((v) => {
                    v /= 255;
                    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
                });
                return 0.2126 * r + 0.7152 * g + 0.0722 * b;
            };
            const out = [];
            for (const text of ['--text-primary', '--text-secondary', '--text-muted', '--accent-primary']) {
                for (const bg of ['--bg-well', '--bg-chrome', '--bg-app', '--bg-bar', '--bg-primary', '--bg-secondary', '--bg-tertiary']) {
                    const a = lum(text), b = lum(bg);
                    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
                    if (ratio < 4.5) out.push(`${t} ${text} on ${bg}: ${ratio.toFixed(2)}`);
                }
            }
            probe.remove();
            return out;
        }, theme);
        expect(low).toEqual([]);
    }
});

test('the tool in use is marked in the accent; a switch that is on is neutral', async ({ page }) => {
    await boot(page);
    await page.click('.grid-toggle >> nth=1');
    await page.mouse.move(700, 500);
    await page.waitForTimeout(300);
    const r = await page.evaluate(() => {
        const accent = document.body.appendChild(document.createElement('i'));
        accent.style.color = 'var(--accent-primary)';
        const c = getComputedStyle(accent).color;
        accent.remove();
        const border = (sel) => getComputedStyle(document.querySelector(sel)).borderTopColor;
        return { accent: c, tool: border('.tool-btn.active[data-tool]'), grid: border('.grid-toggle[aria-pressed="true"]') };
    });
    expect(r.tool).toBe(r.accent);
    expect(r.grid).not.toBe(r.accent);
});

test('a dialog opens in the middle of the window', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => MenuSystem._executeAction('help:about'));
    const box = await page.locator('dialog[open]').boundingBox();
    const view = page.viewportSize();
    expect(Math.abs(box.x + box.width / 2 - view.width / 2)).toBeLessThan(2);
    expect(Math.abs(box.y + box.height / 2 - view.height / 2)).toBeLessThan(2);
});
