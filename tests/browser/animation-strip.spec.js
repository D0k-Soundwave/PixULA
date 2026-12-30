'use strict';
/** The animation's frames side by side under the picture, there only while there is an animation. */
const { test, expect } = require('./clean-page');
const { boot } = require('./helpers');

test('the strip comes with the first animation, keeps the picture at 300%, and goes with the last', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 950 });
    await boot(page);
    const strip = page.locator('#animation-strip');
    await expect(strip).toBeHidden();
    await page.evaluate(() => { AnimationService.createScreen(); for (let i = 0; i < 7; i++) AnimationService.addFrame(); });
    await expect(strip).toBeVisible();
    await expect(strip.locator('.anim-frame')).toHaveCount(8);
    await expect.poll(() => page.evaluate(() => CanvasSystem.fitZoom())).toBeGreaterThanOrEqual(3);

    // it is under the zoom strip, inside the picture's column, and every frame of eight is in view
    const g = await page.evaluate(() => {
        const r = (s) => document.querySelector(s).getBoundingClientRect().toJSON();
        const list = document.querySelector('.anim-strip');
        return { strip: r('#animation-strip'), zoom: r('#canvas-controls'), area: r('#canvas-area'), wide: list.scrollWidth <= list.clientWidth + 1 };
    });
    expect(g.strip.top).toBeGreaterThanOrEqual(g.zoom.bottom - 1);
    expect(g.strip.bottom).toBeLessThanOrEqual(g.area.bottom + 1);
    expect(g.strip.right).toBeLessThanOrEqual(g.area.right + 1);
    expect(g.wide).toBe(true);

    await page.evaluate(() => { while (AnimationService.hasAnimations()) AnimationService.deleteAnimation(AnimationService.getOpen().id); });
    await expect(strip).toBeHidden();
});

test('frames and buttons in the strip work, with the panel folded or not, and View > Animation hides both', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => { AnimationService.createScreen(); PanelSection.setCollapsed('animation-panel', true); });
    const strip = page.locator('#animation-strip');
    await strip.locator('.anim-dup').click();
    await strip.locator('.anim-add').click();
    await expect(strip.locator('.anim-frame')).toHaveCount(3);
    await strip.locator('.anim-thumb').first().click();
    expect(await page.evaluate(() => AnimationService.getOpen().current)).toBe(0);
    await strip.locator('.anim-next').click();
    await expect(strip.locator('.anim-frame.current')).toHaveAttribute('data-index', '1');
    await strip.locator('.anim-play').click();
    expect(await page.evaluate(() => AnimationService.isPlaying())).toBe(true);
    await strip.locator('.anim-stop').click();
    expect(await page.evaluate(() => AnimationService.isPlaying())).toBe(false);
    await page.evaluate(() => PanelSection.setVisible('animation-panel', false));
    await expect(strip).toBeHidden();
});

test('nothing in the strip is cut off at tablet size', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await boot(page);
    await page.evaluate(() => { AnimationService.createScreen(); for (let i = 0; i < 20; i++) AnimationService.addFrame(); });
    const out = await page.evaluate(() => {
        const box = document.getElementById('animation-strip').getBoundingClientRect();
        return [...document.querySelectorAll('#animation-strip button:not(.anim-trace), #animation-strip .anim-scrub')]
            .filter(b => { const r = b.getBoundingClientRect(); return r.left < box.left - 1 || r.right > box.right + 1 || r.bottom > box.bottom + 1; })
            .map(b => b.className);
    });
    expect(out).toEqual([]);
    expect(await page.evaluate(() => document.querySelector('.anim-strip').clientWidth)).toBeGreaterThan(100);
});
