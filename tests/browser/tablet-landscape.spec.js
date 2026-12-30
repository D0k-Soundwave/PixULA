'use strict';
/**
 * Tablets: the ONE layout, held sideways, scaled to fit (2026-09-15).
 *
 * PixULA keeps its desktop layout on a tablet - tool rail | canvas | panels -
 * and makes it fit by shrinking the interface (UiFit, applied by AppSettings)
 * rather than rearranging it. It is landscape-only on finger-driven devices:
 * held upright, #rotate-notice covers the app. What this pins:
 *
 * - no panel is lost at <=1024px (two dead breakpoints once hid all of them
 *   in a drawer nothing could open - a 1024x768 iPad had no Tool Options);
 * - every tool fits the rail without scrolling, at a touchable size;
 * - the picture fits its frame, and re-fits when the device is turned;
 * - a zoom the artist chose survives a resize;
 * - a phone, either way up, gets #phone-notice and nothing else: PixULA is for
 *   computers and tablets only (2026-12-29);
 * - a desktop - even a small or upright one - is never blocked or shrunk.
 *
 * Viewports are emulated (isMobile + hasTouch make Chrome report
 * hover: none / pointer: coarse); real iPad and Android rows live in
 * tests/TESTLOG.md.
 */
const { test, expect } = require('./clean-page');
const { boot, reload, setDisplay } = require('./helpers');

/** Everything the assertions need, measured in one pass. */
async function layout(page) {
    return page.evaluate(() => {
        const byId = (id) => document.getElementById(id);
        const inViewport = (el) => {
            const b = el.getBoundingClientRect();
            return b.width > 0 && b.left >= -1 && b.top >= -1 &&
                b.right <= innerWidth + 1 && b.bottom <= innerHeight + 1;
        };
        const rail = byId('toolbar');
        const railBox = rail.getBoundingClientRect();
        const buttons = [...rail.querySelectorAll('.tool-btn')];
        const clipped = buttons.filter((b) => {
            const r = b.getBoundingClientRect();
            return r.top < railBox.top - 1 || r.bottom > railBox.bottom + 1;
        }).length;
        const smallest = Math.min(...buttons.map((b) => {
            const r = b.getBoundingClientRect();
            return Math.min(r.width, r.height);
        }));
        const frame = byId('canvas-frame');
        const scale = CanvasSystem.getScale();
        const barRows = new Set([...document.querySelectorAll('#color-bar button, #color-bar select')]
            .filter((el) => el.offsetParent !== null)
            .map((el) => Math.round(el.getBoundingClientRect().top / 10))).size;
        const notice = byId('rotate-notice');
        const noticeBox = notice.getBoundingClientRect();
        return {
            uiScale: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ui-scale')),
            panelsOnScreen: inViewport(byId('panels')),
            panelsWidth: byId('panels').getBoundingClientRect().width,
            toolCount: buttons.length,
            toolsClipped: clipped,
            smallestTool: smallest,
            zoom: CanvasSystem.zoom,
            fitZoom: CanvasSystem.fitZoom(),
            followFit: CanvasSystem._followFit,
            pictureFits: Math.round(ZX_SPECTRUM.WIDTH * scale) <= frame.clientWidth &&
                Math.round(ZX_SPECTRUM.HEIGHT * scale) <= frame.clientHeight,
            barRows,
            noticeShown: getComputedStyle(notice).display !== 'none',
            noticeCovers: noticeBox.width >= innerWidth - 1 && noticeBox.height >= innerHeight - 1
        };
    });
}

/** Wait until the interface scale and the canvas fit have both settled. */
async function settle(page) {
    await page.waitForTimeout(400);
}

// The common sizes from 7 inches up, sideways, in CSS pixels, and the same
// with 120 px of browser bars taken off (docs/FIGURES.md, "Tablets").
const TABLETS = [
    [1024, 600], [1007, 601], [1024, 768], [1133, 744], [1080, 810], [1180, 820],
    [1112, 834], [1210, 834], [1366, 1024], [1376, 1032], [1280, 800], [1333, 800],
    [1400, 876], [1480, 924], [1408, 960], [1440, 960], [1464, 976], [1280, 853]
];
/** Too low for every tool at a touchable size: there the rail scrolls. */
const railScrolls = (height) => height < 760;

for (const [width, height, screenHeight] of TABLETS.flatMap(([w, h]) => [[w, h, h], [w, h - 120, h]])) {
    test.describe(`landscape tablet ${width}x${height}`, () => {
        test.use({ viewport: { width, height }, contextOptions: { screen: { width, height: screenHeight } }, hasTouch: true, isMobile: true });

        test('the whole layout is on screen, touchable, and the picture fits', async ({ page }) => {
            const { errors } = await boot(page);
            await settle(page);
            const l = await layout(page);

            expect(l.noticeShown).toBe(false);
            await expect(page.locator('#phone-notice')).toBeHidden();
            expect(l.panelsOnScreen).toBe(true);
            expect(l.panelsWidth).toBeGreaterThan(0);
            expect(l.toolCount).toBeGreaterThan(0);
            if (!railScrolls(height)) expect(l.toolsClipped).toBe(0);
            // The WCAG 2.1 SC 2.5.5 target size UiFit's floor protects.
            expect(l.smallestTool).toBeGreaterThanOrEqual(44);
            expect(l.uiScale).toBeGreaterThanOrEqual(0.824);
            expect(l.uiScale).toBeLessThanOrEqual(1);
            if (l.fitZoom > 100) expect(l.pictureFits).toBe(true);
            expect(l.zoom).toBe(l.fitZoom);
            expect(l.barRows).toBe(1);
            expect(errors).toEqual([]);
        });
    });
}

test.describe('upright tablet', () => {
    test.use({ viewport: { width: 768, height: 1024 }, hasTouch: true, isMobile: true });

    test('is covered by the rotate notice', async ({ page }) => {
        await boot(page);
        const l = await layout(page);
        expect(l.noticeShown).toBe(true);
        expect(l.noticeCovers).toBe(true);
        await expect(page.locator('#rotate-notice')).toContainText('Turn your device sideways');
    });

    test('turning it sideways clears the notice and re-fits the picture', async ({ page }) => {
        await boot(page);
        await settle(page);
        const upright = await layout(page);
        expect(upright.followFit).toBe(true);

        await page.setViewportSize({ width: 1024, height: 768 });
        await settle(page);
        const sideways = await layout(page);

        expect(sideways.noticeShown).toBe(false);
        expect(sideways.toolsClipped).toBe(0);
        expect(sideways.pictureFits).toBe(true);
        // The frame grew from 1x room to 2x room; a view still following fit
        // must have moved with it rather than keeping the upright zoom.
        expect(sideways.zoom).toBe(sideways.fitZoom);
        expect(sideways.zoom).toBeGreaterThan(upright.zoom);
    });
});

/** Everything about the view that turning the tablet must not change. */
const view = (page) => page.evaluate(() => {
    const picture = document.getElementById('canvas-frame').contentDocument
        .getElementById('main-canvas').getBoundingClientRect();
    return {
        zoom: CanvasSystem.zoom, x: Math.round(picture.left), y: Math.round(picture.top),
        ui: getComputedStyle(document.documentElement).getPropertyValue('--ui-scale')
    };
});

test.describe('a tablet turned while working', () => {
    test.use({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true });

    test('comes back to the same picture, zoom and place', async ({ page }) => {
        const { errors } = await boot(page);
        for (const zoom of [100, 400, 1600]) {
            await page.evaluate((z) => CanvasSystem.setZoom(z), zoom);
            await settle(page);
            const before = await view(page);
            await page.setViewportSize({ width: 820, height: 1180 });
            await expect(page.locator('#rotate-notice')).toBeVisible();
            await settle(page);
            await page.setViewportSize({ width: 1180, height: 820 });
            await expect(page.locator('#rotate-notice')).toBeHidden();
            await settle(page);
            expect(await view(page)).toEqual(before);
        }
        expect(errors).toEqual([]);
    });

    test('the notice covers an open dialog, holds against Escape, and gives the dialog back', async ({ page }) => {
        await boot(page);
        await page.evaluate(() => MenuSystem._executeAction('settings:preferences'));
        const dialog = page.locator('dialog[open]:not(#rotate-cover)');
        await expect(dialog).toBeVisible();
        await page.setViewportSize({ width: 820, height: 1180 });
        await expect(page.locator('#rotate-notice')).toBeVisible();
        const onTop = () => page.evaluate(() =>
            !!document.elementFromPoint(innerWidth / 2, innerHeight / 2).closest('#rotate-cover'));
        expect(await onTop()).toBe(true);
        await page.keyboard.press('Escape');
        await page.keyboard.press('Escape');
        await page.waitForTimeout(100);
        expect(await onTop()).toBe(true);
        await page.setViewportSize({ width: 1180, height: 820 });
        await expect(page.locator('#rotate-notice')).toBeHidden();
        await expect(dialog).toBeVisible();
    });

    test('a tall narrow window on a sideways screen is no reason to ask', async ({ page }) => {
        // Split view, or the on-screen keyboard: the window changes shape, the tablet has not turned.
        await page.addInitScript(() => Object.defineProperty(ScreenOrientation.prototype, 'type',
            { get: () => 'landscape-primary' }));
        await boot(page);
        await page.setViewportSize({ width: 640, height: 820 });
        await settle(page);
        await expect(page.locator('#rotate-notice')).toBeHidden();
    });
});

test.describe('holding the tablet sideways', () => {
    test.use({ viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true });

    /** Stand in for a browser that holds the screen, or has the call and refuses. */
    const standIn = (page, holds) => page.addInitScript((holds) => {
        window.__calls = [];
        Element.prototype.requestFullscreen = async function() { window.__calls.push('full'); };
        ScreenOrientation.prototype.lock = async function(to) {
            window.__calls.push(to);
            if (!holds) throw new DOMException('no', 'NotSupportedError');
            Object.defineProperty(ScreenOrientation.prototype, 'type', { get: () => 'landscape-primary' });
        };
    }, holds);

    test('the button fills the screen, holds it, and the notice goes', async ({ page }) => {
        await standIn(page, true);
        await boot(page);
        await page.tap('#rotate-hold');
        await expect(page.locator('#rotate-notice')).toBeHidden();
        expect(await page.evaluate(() => window.__calls)).toEqual(['full', 'landscape']);
    });

    test('a browser that refuses loses the button, and the notice stays', async ({ page }) => {
        await standIn(page, false);
        await boot(page);
        await page.tap('#rotate-hold');
        await expect(page.locator('#rotate-hold')).toBeHidden();
        await expect(page.locator('#rotate-notice')).toBeVisible();
    });

    test('a browser without the call never shows the button', async ({ page }) => {
        await page.addInitScript(() => { delete ScreenOrientation.prototype.lock; });
        await boot(page);
        await expect(page.locator('#rotate-notice')).toBeVisible();
        await expect(page.locator('#rotate-hold')).toBeHidden();
    });
});

for (const [width, height] of [[1024, 480], [1280, 680]]) {
    test.describe(`menus on a low screen ${width}x${height}`, () => {
        test.use({ viewport: { width, height }, contextOptions: { screen: { width, height: height + 120 } }, hasTouch: true, isMobile: true });

        test('every menu and submenu stays on screen and scrolls to its last row', async ({ page }) => {
            const { errors } = await boot(page);
            /** What is wrong with an open menu once scrolled to its end; '' when nothing is. */
            const fault = (id) => page.evaluate((id) => {
                const menu = document.getElementById(id);
                menu.scrollTop = menu.scrollHeight;
                const box = menu.getBoundingClientRect();
                const last = [...menu.children].filter((c) => c.classList.contains('menu-action')).pop();
                const row = last.getBoundingClientRect();
                if (!box.width) return `${id} did not open`;
                if (box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight) return `${id} is off the screen`;
                if (row.top < box.top - 1 || row.bottom > box.bottom + 1) return `${id}: last row out of reach`;
                return '';
            }, id);
            const faults = [];
            for (const id of await page.$$eval('.menu-item[data-menu]', (els) => els.map((e) => e.dataset.menu))) {
                await page.tap(`.menu-item[data-menu="${id}"] .menu-label`);
                for (const sub of await page.$$eval(`#menu-${id} > .menu-action--parent:not(.disabled)`, (els) => els.map((e) => e.dataset.id))) {
                    await page.tap(`.menu-action--parent[data-id="${sub}"] > .menu-action-label`);
                    faults.push(await fault(`menu-${sub}`));
                }
                faults.push(await fault(`menu-${id}`));
                await page.evaluate(() => MenuSystem._closeAllMenus());
            }
            expect(faults.filter(Boolean)).toEqual([]);
            expect(errors).toEqual([]);
        });
    });
}

test.describe('small fields in the panels', () => {
    test.use({ viewport: { width: 1024, height: 648 }, contextOptions: { screen: { width: 1024, height: 768 } }, hasTouch: true, isMobile: true });

    test('are at least 24 px each way for a finger, with every tool', async ({ page }) => {
        await boot(page);
        const small = await page.evaluate(() => {
            const found = new Set();
            for (const tool of new Set([...document.querySelectorAll('#toolbar [data-tool]')].map((e) => e.dataset.tool))) {
                ToolManager.selectTool(tool);
                document.querySelectorAll('#panels .panel-collapse[aria-expanded="false"]').forEach((b) => b.click());
                for (const el of document.querySelectorAll('#panels :is(button, select, input)')) {
                    const box = el.getBoundingClientRect();
                    if (!box.width || getComputedStyle(el).visibility === 'hidden') continue;
                    const label = el.labels && el.labels[0] && el.labels[0].getBoundingClientRect();
                    const w = Math.max(box.width, label ? label.width : 0);
                    const h = Math.max(box.height, label ? label.height : 0);
                    // WCAG 2.2 SC 2.5.8
                    if (Math.min(w, h) < 24) found.add(`${el.id || el.className} ${Math.round(w)}x${Math.round(h)}`);
                }
            }
            return [...found];
        });
        expect(small).toEqual([]);
    });
});

test.describe('a zoom the artist chose', () => {
    test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true, isMobile: true });

    test('survives a resize instead of being re-fitted', async ({ page }) => {
        await boot(page);
        await settle(page);
        await page.evaluate(() => CanvasSystem.setZoom(400));
        await page.setViewportSize({ width: 1280, height: 800 });
        await settle(page);
        const l = await layout(page);
        expect(l.followFit).toBe(false);
        expect(l.zoom).toBe(400);
    });

    test('Fit re-arms following, so the next resize re-fits', async ({ page }) => {
        await boot(page);
        await settle(page);
        await page.evaluate(() => CanvasSystem.setZoom(400));
        await page.evaluate(() => CanvasControls.applyFit());
        await page.setViewportSize({ width: 1280, height: 800 });
        await settle(page);
        const l = await layout(page);
        expect(l.followFit).toBe(true);
        expect(l.zoom).toBe(l.fitZoom);
    });
});

/*
 * Interface Size on a tablet.
 *
 * The automatic fit used to apply on top of EVERY choice, and on a tablet it
 * lands around 84% - below the smallest size the list offered - so all five
 * entries applied the same scale and the control did nothing at all (reported
 * from a real tablet, 2026-09-16). Fitting is now one entry in the list, and
 * the default; a size the artist picks is applied exactly, on any device.
 */
test.describe('tablet: the Interface Size control', () => {
    test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true });

    const applied = (page) => page.evaluate(() =>
        parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ui-scale')));

    const choose = async (page, value) => {
        await setDisplay(page, '#font-scale-selector', value);
        await page.waitForTimeout(150);
        return applied(page);
    };

    test('every size does what it says, and "Fit to screen" still fits', async ({ page }) => {
        await boot(page);
        await settle(page);

        // The default is the fit, so a tablet still shrinks to fit on first use
        expect(await page.locator('#font-scale-selector').inputValue()).toBe('fit');
        const fitted = await applied(page);
        expect(fitted).toBeGreaterThanOrEqual(0.824);
        expect(fitted).toBeLessThanOrEqual(1);

        // ...and a chosen size is that size, above the fitted value as well as
        // below it - each one distinct, which is what "the control works" means
        const seen = new Set();
        for (const [value, expected] of [['0.65', 0.65], ['0.85', 0.85],
            ['1', 1], ['1.5', 1.5], ['2', 2]]) {
            const got = await choose(page, value);
            expect(got, `choosing ${value} applies ${expected}`).toBeCloseTo(expected, 3);
            seen.add(got);
        }
        expect(seen.size, 'five choices, five different scales').toBe(5);

        // Back to fitting, and the rail stays reachable at the fitted size
        const back = await choose(page, 'fit');
        expect(back).toBeCloseTo(fitted, 3);
        const l = await layout(page);
        expect(l.toolsClipped).toBe(0);
        expect(l.smallestTool).toBeGreaterThanOrEqual(44);
    });

    test('the chosen size survives a reload', async ({ page }) => {
        await boot(page);
        await settle(page);
        await choose(page, '1.5');
        await reload(page);
        await settle(page);
        expect(await page.locator('#font-scale-selector').inputValue()).toBe('1.5');
        expect(await applied(page)).toBeCloseTo(1.5, 3);
    });
});

/*
 * Phones are not supported. The test is the SCREEN's short side, not the
 * window's, so a small window on a tablet or a computer is never a phone.
 */
const phoneNotice = (page) => page.evaluate(() => {
    const n = document.getElementById('phone-notice');
    const b = n.getBoundingClientRect();
    const at = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
    return {
        shown: getComputedStyle(n).display !== 'none',
        covers: b.width >= innerWidth - 1 && b.height >= innerHeight - 1 && n.contains(at),
        rotateShown: getComputedStyle(document.getElementById('rotate-notice')).display !== 'none',
        clipped: [...n.children].some((c) => {
            const r = c.getBoundingClientRect();
            return r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight;
        })
    };
});

for (const [name, width, height] of [['upright', 390, 844], ['sideways', 844, 390],
    ['the largest, sideways', 960, 480], ['the smallest, upright', 320, 568]]) {
    test.describe(`phone ${name} ${width}x${height}`, () => {
        test.use({ viewport: { width, height }, contextOptions: { screen: { width, height } }, hasTouch: true, isMobile: true });

        test('shows only the message that PixULA needs a bigger screen', async ({ page }) => {
            await boot(page);
            expect(await phoneNotice(page)).toEqual({ shown: true, covers: true, rotateShown: false, clipped: false });
            await expect(page.locator('#phone-notice')).toContainText('computers and tablets');
            // A dialog sits in the top layer, so it has to be kept off the notice
            await page.evaluate(() => MenuSystem._executeAction('settings:preferences'));
            await expect(page.locator('dialog[open]')).toBeHidden();
            expect((await phoneNotice(page)).shown).toBe(true);
        });
    });
}

for (const [name, options] of [
    ['a 7-inch tablet, sideways', { viewport: { width: 1024, height: 600 }, contextOptions: { screen: { width: 1024, height: 600 } }, hasTouch: true, isMobile: true }],
    ['a tablet, upright', { viewport: { width: 768, height: 1024 }, contextOptions: { screen: { width: 768, height: 1024 } }, hasTouch: true, isMobile: true }],
    ['a split view on a tablet', { viewport: { width: 500, height: 400 }, contextOptions: { screen: { width: 1024, height: 768 } }, hasTouch: true, isMobile: true }],
    ['a small computer window', { viewport: { width: 500, height: 400 } }],
    ['a computer whose whole screen is small', { viewport: { width: 960, height: 540 }, contextOptions: { screen: { width: 960, height: 540 } } }],
    ['a touchscreen laptop in a small window', { viewport: { width: 500, height: 400 }, contextOptions: { screen: { width: 1280, height: 800 } }, hasTouch: true }]
]) {
    test.describe(`not a phone: ${name}`, () => {
        test.use(options);
        test('never shows the phone message', async ({ page }) => {
            await boot(page);
            expect((await phoneNotice(page)).shown).toBe(false);
        });
    });
}

test.describe('desktop', () => {
    test.use({ viewport: { width: 800, height: 1000 } });

    test('an upright window with a mouse is never blocked or shrunk', async ({ page }) => {
        await boot(page);
        await settle(page);
        const l = await layout(page);
        expect(l.noticeShown).toBe(false);
        expect(l.panelsOnScreen).toBe(true);
        expect(l.uiScale).toBe(1);
    });
});

test.describe('desktop at tablet width', () => {
    test.use({ viewport: { width: 1024, height: 768 } });

    test('keeps every panel and the Interface Size the artist chose', async ({ page }) => {
        await boot(page);
        await settle(page);
        const l = await layout(page);
        expect(l.panelsOnScreen).toBe(true);
        expect(l.uiScale).toBe(1);
    });
});
