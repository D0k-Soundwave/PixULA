'use strict';
/**
 * Phase 4 "UI shell parity" TESTLOG rows — chrome/layout, sidebar order,
 * status strip, panel-collapse persistence. Presence + wiring assertions
 * against the booted DOM; visual look stays a manual concern.
 */
const { test, expect } = require('./clean-page');
const { boot, reload, pickDrawMode, setDisplay } = require('./helpers');

test('header: menu bar, language/size selectors, Border', async ({ page }) => {
    await boot(page);
    const menus = await page.$$eval('#menu-bar .menu-item .menu-label',
        els => els.map(e => e.textContent.trim()));
    expect(menus).toEqual(['File', 'Edit', 'View', 'Layer', 'Animation', 'Image', 'Settings', 'Help']);
    expect(await page.$$eval('#language-selector option', o => o.length)).toBe(13);
    // Theme has no header control — Settings > Theme is the sole picker
    // (see i18n-themes.spec.js).
    await expect(page.locator('#theme-selector')).toHaveCount(0);
    await expect(page.locator('#font-scale-selector')).toBeAttached();
    // Border moved here from the drawing-modes toolbar (2026-08-26); Speak
    // moved OUT, into Settings > Preferences (see the Preferences test below).
    await expect(page.locator('#header-controls #border-select')).toBeAttached();
    await expect(page.locator('#tts-toggle')).toHaveCount(0);
});

/*
 * Speak (text-to-speech for UI announcements) moved from a header checkbox
 * into Settings > Preferences (2026-08-26). Unlike most preferences here,
 * it applies live via its own change listener rather than waiting for OK -
 * see js/ui/components/a11y-announcer.js.
 */
test('Preferences: Speak toggle applies live and persists', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => PreferencesDialog.open());

    const toggle = page.locator('#dialog-preferences-dialog #tts-toggle');
    await expect(toggle).toBeAttached();
    expect(await toggle.isChecked()).toBe(false);

    await toggle.check();
    expect(await page.evaluate(() => Storage.get('ttsEnabled'))).toBe(true);

    // Cancel, not OK — Speak already applied live, so it must survive a
    // Cancel exactly as the rest of the dialog's fields do not. Dialog.open()
    // reuses an already-open dialog with the same id instead of rebuilding it
    // (js/ui/components/dialog.js), so the old one must actually be gone
    // before reopening, or the second PreferencesDialog.open() would just focus the
    // dialog mid-close rather than building a fresh one.
    await page.locator('#dialog-preferences-dialog .app-dialog-footer button:not(.primary)').click();
    await expect(page.locator('#dialog-preferences-dialog')).toHaveCount(0);
    await page.evaluate(() => PreferencesDialog.open());
    expect(await page.locator('#dialog-preferences-dialog #tts-toggle').isChecked()).toBe(true);
});

test('colour rail: flash, 2×8 CLUT; left rail = tool registry; top strip keeps attr ops', async ({ page }) => {
    await boot(page);
    // Bright/Flash and the swatch cluster live in the vertical colour rail
    // between the tool rail and the canvas, not the top strip (2026-08-25).
    await expect(page.locator('#color-rail #flash-toggle')).toBeAttached();

    const clut = await page.evaluate(() => {
        const rows = [...document.querySelectorAll('#clut-cluster .clut-row')];
        return rows.map(r => r.querySelectorAll('.color-swatch').length);
    });
    expect(clut).toEqual([8, 8]); // ink row + paper row

    // The Ink/Paper preview wells live in #color-preview at the top of the
    // left tool rail; the drawing choices (#color-bar) and Border are in the header.
    const rail = await page.evaluate(() => ({
        wells: [...document.querySelectorAll('#color-preview .color-swatch[role="button"]')].length,
        colorBarHasNoSelect: document.querySelectorAll('#color-bar select').length === 0,
        borderSelectInHeader: [...document.querySelectorAll('#header-controls select')]
            .some((s) => s.id === 'border-select'),
        attrOps: [...document.querySelectorAll('#attr-tools button')].length   // the one cell-tool selector
    }));
    expect(rail.wells).toBeGreaterThanOrEqual(2);
    expect(rail.colorBarHasNoSelect).toBe(true);
    expect(rail.borderSelectInHeader).toBe(true);
    expect(rail.attrOps).toBe(1); // the cell-tool selector (Swap, Recolour and the rest open from it)

    // Tool rail is generated from the TOOLS registry — assert it matches.
    // `variantOf` entries are reached from another tool's options (the bezier
    // curve, from the Shape list), so they are registry rows without a button.
    const tools = await page.evaluate(() => ({
        rail: [...document.querySelectorAll('#tool-rail button[data-tool]')].map(b => b.dataset.tool),
        registry: (window.TOOL_GROUPS || []).flatMap(
            g => (g.tools || []).filter(t => !t.variantOf).map(t => t.id || t))
    }));
    expect(tools.rail.length).toBeGreaterThanOrEqual(13);
    if (tools.registry.length) {
        expect(tools.rail).toEqual(tools.registry);
    }
});

/*
 * The drawing choices (#color-bar) stand in the header since 2026-12-29. They
 * had a strip of their own above the picture, which cost the picture a whole
 * zoom step (300% instead of 400% in a 1920x950 window), and showed icons only.
 */
test('the header holds the three drawing choices, each with its name and what is in force', async ({ page }) => {
    await boot(page);
    const got = await page.evaluate(() => {
        const header = document.getElementById('header').getBoundingClientRect();
        const buttons = [...document.querySelectorAll('#color-bar button')];
        const box = (e) => e.getBoundingClientRect();
        return {
            ids: buttons.map((b) => b.id),
            words: buttons.map((b) => [...b.querySelectorAll('span')].map((x) => x.textContent)),
            inHeader: buttons.every((b) => box(b).top >= header.top && box(b).bottom <= header.bottom),
            tops: new Set(buttons.map((b) => box(b).top)).size,
            heights: new Set(buttons.map((b) => box(b).height)).size,
            noSwatches: document.querySelectorAll('#color-bar .color-swatch, #color-bar select').length,
            canvasTop: Math.round(box(document.getElementById('canvas-area')).top - header.bottom)
        };
    });
    expect(got.ids).toEqual(['draw-mode-select', 'cell-tool-select', 'mirror-select']);
    expect(got.words).toEqual([['Draw', 'Normal'], ['Cells', 'Off'], ['Mirror', 'Off']]);
    expect(got.inHeader).toBe(true);
    expect(got.tops).toBe(1);
    expect(got.heights).toBe(1);
    expect(got.noSwatches).toBe(0);
    expect(got.canvasTop, 'the picture area starts right under the header').toBe(0);

    await pickDrawMode(page, 'xor');
    expect(await page.textContent('#draw-mode-select .strip-value')).toBe('XOR / Over');
});

test('at 1920x950 the picture fits at 400%', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 950 });
    await boot(page);
    await expect.poll(() => page.evaluate(() => StateManager.getZoom())).toBe(400);
});

/** The header is one row inside the window, its groups do not overlap, and the drawing choices sit on one line. */
const headerState = (page) => page.evaluate(() => {
    const box = (id) => document.getElementById(id).getBoundingClientRect();
    const [menu, bar, right] = ['menu-bar', 'color-bar', 'header-controls'].map(box);
    const tops = [...document.querySelectorAll('#color-bar button, #header-controls > * > button')]
        .map((e) => Math.round(e.getBoundingClientRect().top));
    return {
        rows: new Set(tops).size,
        apart: menu.right <= bar.left && bar.right <= right.left,
        inside: right.right <= innerWidth,
        fit: document.getElementById('header').dataset.fit,
        scale: parseFloat(document.getElementById('header').style.getPropertyValue('--colorbar-scale'))
    };
});

test.describe('the header is always one row that fits the window', () => {
    for (const width of [1024, 1366, 1600, 2560]) {
        test(`at ${width}px, in every language`, async ({ page }) => {
            await page.setViewportSize({ width, height: 900 });
            await boot(page);
            const codes = await page.$$eval('#language-selector option', (o) => o.map((x) => x.value));
            for (const code of codes) {
                await page.evaluate(async (c) => { await I18n.setLocale(c); HeaderFit.refit(); }, code);
                const h = await headerState(page);
                expect(h, `${code} at ${width}px`).toMatchObject({ rows: 1, apart: true, inside: true, scale: 1 });
            }
        });
    }
});

test('the header leaves words out as the window narrows, never a button', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 900 });
    await boot(page);
    const at = async (width) => {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(250);
        return page.evaluate(() => {
            const seen = (sel) => [...document.querySelectorAll(sel)].filter((e) => e.offsetParent !== null).length;
            return { fit: Number(document.getElementById('header').dataset.fit), name: seen('.brand-name'),
                captions: seen('#color-bar .strip-caption'), values: seen('#color-bar .strip-value'),
                buttons: seen('#color-bar button, #header-controls > * > button') };
        });
    };
    const wide = await at(1920);
    expect(wide).toMatchObject({ fit: 0, name: 1, captions: 3, values: 3 });
    const narrow = await at(900);
    expect(narrow.fit).toBeGreaterThan(wide.fit);
    expect(narrow.name).toBe(0);
    expect(narrow.buttons, 'the same buttons at every width').toBe(wide.buttons);
    expect(await at(1920), 'the words come back').toEqual(wide);
});

/*
 * Where the header settles must not depend on which screen mode or draw mode
 * is in force, or the buttons would move under the pointer on a pick.
 */
test('switching the screen mode never changes how the header fits', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 900 });
    await boot(page);
    await setDisplay(page, '#font-scale-selector', '2');
    await page.waitForTimeout(300);
    page.on('dialog', (d) => d.accept());
    const read = async (mode) => {
        await page.evaluate((m) => { ScreenModeService.switchMode(m); HeaderFit.refit(); }, mode);
        return page.evaluate(() => {
            const b = document.getElementById('color-bar').getBoundingClientRect();
            const h = document.getElementById('header');
            return [h.dataset.fit, h.style.getPropertyValue('--colorbar-scale'), b.left, b.width, b.height];
        });
    };
    const classic = await read('standard_ula');
    for (const mode of ['timex_hires', 'layer2_256', 'timex_hires_giga', 'standard_ula']) {
        expect(await read(mode), mode).toEqual(classic);
    }
});

/*
 * HeaderFit (js/ui/components/header-fit.js) at the interface sizes: a size
 * picked by hand is applied as picked, and the header still fits, by leaving
 * words out and, only when icons alone are too wide, by shrinking them.
 */
test.describe('the header fits across interface sizes', () => {
    for (const width of [1024, 1366, 1600]) {
        for (const scale of ['1.25', '1.5', '2']) {
            test(`${width}px at ${Math.round(scale * 100)}%`, async ({ page }) => {
                await page.setViewportSize({ width, height: 900 });
                await boot(page);
                await setDisplay(page, '#font-scale-selector', scale);
                await page.waitForTimeout(250);
                expect(await headerState(page)).toMatchObject({ rows: 1, apart: true, inside: true });
            });
        }
    }

    test('the selector offers nothing above 200%, and a stale stored value above it is clamped down',
        async ({ page }) => {
            await boot(page);
            const values = await page.$$eval('#font-scale-selector option', o => o.map(x => x.value));
            // "fit" is the automatic entry (the default) and has no number;
            // the sizes are everything else - see the Interface Size tests in
            // tablet-landscape.spec.js.
            expect(values[0]).toBe('fit');
            const sizes = values.filter((v) => v !== 'fit').map(Number);
            expect(sizes).toEqual(expect.arrayContaining([0.65, 0.75, 0.85, 1, 1.25, 1.5, 2]));
            expect(Math.max(...sizes)).toBe(2);

            await page.evaluate(() => Storage.set('uiFontScale', '3'));
            await reload(page);
            const after = await page.evaluate(() => ({
                selector: document.getElementById('font-scale-selector').value,
                uiScale: getComputedStyle(document.documentElement)
                    .getPropertyValue('--ui-scale').trim()
            }));
            expect(after.selector).toBe('2');
            expect(after.uiScale).toBe('2');
        });

    // 1024px and 200% is where icons alone are too wide, so the shrink (and its margin) is in use.
    test('the safety margin actually grows at a fractional device pixel ratio',
        async ({ page }) => {
            const scaleAt = async (dpr) => {
                await page.setViewportSize({ width: 1024, height: 900 });
                const client = await page.context().newCDPSession(page);
                await client.send('Emulation.setDeviceMetricsOverride', {
                    width: 1024, height: 900, deviceScaleFactor: dpr, mobile: false
                });
                await boot(page);
                await setDisplay(page, '#font-scale-selector', '2');
                await page.waitForTimeout(300);
                return parseFloat(await page.evaluate(() =>
                    getComputedStyle(document.getElementById('header'))
                        .getPropertyValue('--colorbar-scale').trim()));
            };
            const atIntegerDpr = await scaleAt(1);
            const atFractionalDpr = await scaleAt(1.25);
            expect(atFractionalDpr).toBeLessThan(atIntegerDpr);
        });
});

test('top bar: global draw-mode selector drives StateManager and persists', async ({ page }) => {
    await boot(page);

    // No attributes_only: it did the same job as the Recolour attribute op and
    // was retired with it. StateManager rejects the value, so a document saved
    // in that mode comes back Normal rather than in a mode with no way out.
    await page.click('#draw-mode-select');
    const modes = await page.$$eval('.strip-popup .tool-btn', b => b.map(x => x.dataset.drawMode));
    await page.keyboard.press('Escape');
    expect(modes).toEqual(['normal', 'pixel_only', 'xor', 'xor_pixel', 'ink', 'paper', 'attributes']);
    const retired = await page.evaluate(() => {
        StateManager.setDrawMode('attributes_only');
        return StateManager.getDrawMode();
    });
    expect(retired).toBe('normal');

    // Draw mode is now global — no per-tool "Draw Mode" option survives.
    const perTool = await page.evaluate(() => ['BrushTool', 'ShapeTool', 'FillTool']
        .filter(n => window[n] && (window[n].optionsSchema || []).some(o => o.key === 'drawMode')));
    expect(perTool).toEqual([]);

    await pickDrawMode(page, 'xor');
    const st = await page.evaluate(() => ({
        dm: StateManager.getDrawMode(),
        shown: document.getElementById('draw-mode-select').dataset.value
    }));
    expect(st.dm).toBe('xor');
    expect(st.shown, 'the selector shows the mode in force').toBe('xor');

    await page.waitForTimeout(300); // persistence debounce (fire-and-forget Storage.set)
    await reload(page);
    const after = await page.evaluate(() => StateManager.getDrawMode());
    expect(after).toBe('xor'); // persisted across F5
});

/* A draw mode that cannot be seen is a trap: in Paper Recolour every tool
   paints paper on paper, which reads as "nothing works". The bar used to sit
   off the right edge of the colour bar on any window narrower than its ~1500px
   of content, behind an auto-hiding scrollbar. */
test.describe('the global draw mode can never hide', () => {
    test.use({ viewport: { width: 1366, height: 900 } });

    test('the selector stays on screen on a narrow window, and the status bar names it', async ({ page }) => {
        await boot(page);

        // Every mode button is inside the viewport — the bar wraps, not scrolls.
        const offscreen = await page.evaluate(() => {
            const vw = document.documentElement.clientWidth;
            return [...document.querySelectorAll('#color-bar-controls button')]
                .filter(b => { const r = b.getBoundingClientRect(); return r.right > vw || r.left < 0; })
                .map(b => b.id);
        });
        expect(offscreen).toEqual([]);

        // Normal is the quiet default: no readout.
        await expect(page.locator('#draw-mode-status')).toBeHidden();

        await pickDrawMode(page, 'paper');
        await expect(page.locator('#draw-mode-status')).toBeVisible();
        await expect(page.locator('#draw-mode-status')).toContainText('Paper Recolour');

        // The mode persists across F5, so the warning has to come back with it.
        await reload(page);
        await expect(page.locator('#draw-mode-status')).toContainText('Paper Recolour');

        // Preference off (the default): picking a tool leaves the mode alone.
        await page.click('#tool-rail .tool-btn[data-tool="fill"]');
        expect(await page.evaluate(() => StateManager.getDrawMode())).toBe('paper');

        // Preference on: picking a tool returns to Normal and clears the readout.
        await page.evaluate(() => StateManager.set('resetDrawModeOnTool', true));
        await page.click('#tool-rail .tool-btn[data-tool="brush"]');
        expect(await page.evaluate(() => StateManager.getDrawMode())).toBe('normal');
        await expect(page.locator('#draw-mode-status')).toBeHidden();
    });
});

// Reference leads because it is set up once at the start of a picture.
// Presets is last and preference-gated (Preferences > General, off by
// default), so it stays in the DOM (for its own specs) but is not laid out
// unless that preference is on.
test('right sidebar order: Tool Options -> Patterns -> Reference -> Layers -> Transform -> Preview (hidden) -> Presets (collapsed)', async ({ page }) => {
    await boot(page);
    const panels = await page.$$eval('#panels > section', els => els.map(e => e.id));
    expect(panels).toEqual(['tool-options-panel', 'patterns-panel', 'reference-panel',
        'layer-panel', 'transform-panel', 'preview-panel', 'map-elements-panel', 'animation-panel', 'tool-preset-panel']);
    // The Map Elements panel (Batch 11B) is in the DOM but hidden until a find starts or View > Map Elements
    expect(await page.evaluate(() => getComputedStyle(document.getElementById('map-elements-panel')).display)).toBe('none');
    // The Animation panel is in the DOM but hidden until there is an animation or View > Animation
    expect(await page.evaluate(() => getComputedStyle(document.getElementById('animation-panel')).display)).toBe('none');
    // The Preview map is in the DOM but hidden until View > Preview (Batch 9 part 9B)
    expect(await page.evaluate(() => getComputedStyle(document.getElementById('preview-panel')).display)).toBe('none');
    const refCollapsed = await page.evaluate(() =>
        window.PanelSection ? PanelSection.isCollapsed('reference-panel') : null);
    if (refCollapsed !== null) expect(refCollapsed).toBe(true);
    // Off by default, so the Presets panel takes up no room in the sidebar
    expect(await page.evaluate(() =>
        getComputedStyle(document.getElementById('tool-preset-panel')).display)).toBe('none');
});

test('panel collapse state persists across F5 (WINDOW_STATE)', async ({ page }) => {
    await boot(page);
    const before = await page.evaluate(() => {
        const was = PanelSection.isCollapsed('transform-panel');
        PanelSection.setCollapsed('transform-panel', !was);
        return !was;
    });
    await page.waitForTimeout(300); // persistence debounce
    await reload(page);
    const after = await page.evaluate(() => PanelSection.isCollapsed('transform-panel'));
    expect(after).toBe(before);
});

test('panel visibility (whole-panel add/remove) persists across F5 (WINDOW_STATE)', async ({ page }) => {
    await boot(page);
    const before = await page.evaluate(() => {
        const was = PanelSection.isVisible('layer-panel');
        PanelSection.setVisible('layer-panel', !was);
        return !was;
    });
    await page.waitForTimeout(300); // persistence debounce
    await reload(page);
    const after = await page.evaluate(() => PanelSection.isVisible('layer-panel'));
    expect(after).toBe(before);
});

test('status strip: zoom controls, grid toggles, readouts', async ({ page }) => {
    await boot(page);
    await expect(page.locator('#zoom-out')).toBeAttached();
    await expect(page.locator('#zoom-in')).toBeAttached();
    await expect(page.locator('#zoom-fit')).toBeAttached();
    await expect(page.locator('#zoom-level')).toBeAttached();
    for (const id of ['grid-1x1-toggle', 'grid-8x8-toggle', 'grid-16x16-toggle', 'grid-snap-toggle']) {
        await expect(page.locator('#' + id)).toBeAttached();
    }
    await expect(page.locator('#cursor-position')).toBeAttached();
    await expect(page.locator('#canvas-size')).toHaveText(/256\s*×\s*192/);
});

test('zoom in/out/fit buttons have real two-stage tooltips', async ({ page }) => {
    await boot(page);
    const cases = [
        { id: '#zoom-out', hintKey: 'view.zoomOut.hint', shortcut: '-' },
        { id: '#zoom-in', hintKey: 'view.zoomIn.hint', shortcut: '+' },
        { id: '#zoom-fit', hintKey: 'view.zoomFit.hint', shortcut: null }
    ];
    for (const { id, hintKey, shortcut } of cases) {
        const title = await page.getAttribute(id, 'title');
        expect(title).toBeTruthy();
        const { name, desc } = await page.evaluate(
            (t) => Helpers.splitTitle(t), title);
        expect(desc).toBeTruthy();
        expect(desc).not.toBe(name);
        const expectedHint = await page.evaluate((k) => window.I18n.t(k), hintKey);
        expect(desc).toBe(expectedHint);
        if (shortcut) expect(name).toContain(`(${shortcut})`);
    }
});

test('Image > Screen Mode lists every registered mode as a radio', async ({ page }) => {
    await boot(page);
    await page.click('.menu-item[data-menu="image"] .menu-label');
    await page.click('.menu-action--parent[data-id="screen-mode"]');
    const modes = await page.$$eval('.menu-action[data-id^="mode-"]', els => els.map(e => e.dataset.id));
    // Every registered mode, counted from the registry so a new mode cannot
    // leave this number stale (it read 14 until the flicker pairs made 18).
    const registered = await page.evaluate(() => Object.values(SCREEN_MODES).map(m => `mode-${m.id}`));
    expect(modes.sort()).toEqual(registered.sort());
    await page.keyboard.press('Escape');
});

test('drawing guide: toggle confines every tool to the selection, and persists', async ({ page }) => {
    await boot(page);

    const guide = page.locator('#clip-inside-toggle');
    const protectBtn = page.locator('#clip-outside-toggle');
    await expect(guide).toBeAttached();
    await expect(protectBtn).toBeAttached();

    // The rail paints its lit state from .active, so assert the CLASS, not just
    // aria-pressed: checking the ARIA alone passes happily on a button that
    // renders completely dead, which is exactly how this shipped once.
    const lit = async (loc) => (await loc.getAttribute('class') || '').split(/\s+/).includes('active');
    expect(await guide.getAttribute('aria-pressed')).toBe('false');
    expect(await lit(guide), 'starts unlit').toBe(false);

    // A selection plus the guide on: the brush may not paint outside it.
    await page.evaluate(() => {
        SelectionService.setSelection({ x: 40, y: 40, width: 8, height: 8 });
    });
    await guide.click();
    expect(await guide.getAttribute('aria-pressed')).toBe('true');
    expect(await lit(guide), 'lights when armed').toBe(true);

    const paint = (x, y) => page.evaluate(([px, py]) => {
        UndoRedo.beginAction('guide-test');
        PixelDrawRoutine.draw(px, py, ColorManager.getCurrentSelection(), DRAW_MODE.NORMAL);
        UndoRedo.endAction();
        return PixelDrawRoutine.getPixelState(px, py)?.isInk === true;
    }, [x, y]);

    expect(await paint(43, 43), 'inside the guide paints').toBe(true);
    expect(await paint(80, 80), 'outside the guide is blocked').toBe(false);

    // The fill tool inherits containment from the same seam — it is the gate,
    // not the tool, that enforces it. A flood from far outside the region is
    // CONTAINED, not merely suppressed: it stops at the barrier and still
    // fills what lies within it.
    await page.evaluate(() => {
        UndoRedo.beginAction('guide-fill');
        ToolManager.selectTool('fill');
        ToolManager.getCurrentTool().onPointerDown(120, 120, { button: 0 });
        UndoRedo.endAction();
    });
    expect(await page.evaluate(() =>
        PixelDrawRoutine.getPixelState(120, 120)?.isInk === true),
        'the flood never escapes the barrier').toBe(false);
    expect(await page.evaluate(() =>
        PixelDrawRoutine.getPixelState(45, 45)?.isInk === true),
        'but it does fill inside it').toBe(true);

    // Wipe between phases (suspended, so the guide cannot block the wipe).
    const clearCanvas = () => page.evaluate(() => {
        UndoRedo.beginAction('wipe');
        PixelDrawRoutine.suspendStrokeHooks(() => PixelDrawRoutine.clearAll());
        UndoRedo.endAction();
    });
    await clearCanvas();

    // Out is the frisket: the same region, opposite polarity. Exclusive with
    // In, exactly like the mirror group.
    await protectBtn.click();
    expect(await guide.getAttribute('aria-pressed')).toBe('false');
    expect(await protectBtn.getAttribute('aria-pressed')).toBe('true');
    expect(await lit(guide), 'In unlights when Out takes over').toBe(false);
    expect(await lit(protectBtn), 'Out lights').toBe(true);
    expect(await paint(44, 44), 'inside is now protected').toBe(false);
    expect(await paint(81, 81), 'outside now paints').toBe(true);

    // Clicking the active mode turns the guide off entirely.
    await protectBtn.click();
    expect(await page.evaluate(() => StateManager.getClipMode())).toBe('off');
    expect(await lit(guide) || await lit(protectBtn), 'neither lit when off').toBe(false);
    expect(await paint(82, 82), 'guide off paints anywhere').toBe(true);

    // The guide is a mode, not a tool: switching tools must not un-press it.
    // _sync() renders tool active-state across every .tool-btn, and the guide
    // toggles share that class — without a data-tool guard it silently cleared
    // them on the next tool click and at boot.
    await guide.click();
    await page.click('.tool-btn[data-tool="hatch"]');
    expect(await guide.getAttribute('aria-pressed'),
        'guide survives a tool switch').toBe('true');
    expect(await lit(guide), 'and stays lit through it').toBe(true);
    expect(await page.evaluate(() => StateManager.getClipMode())).toBe('inside');

    // Survives a reload under its own Storage key.
    await page.reload();
    await page.waitForSelector('html[data-app-ready]');
    expect(await page.locator('#clip-inside-toggle').getAttribute('aria-pressed')).toBe('true');
    expect(await lit(page.locator('#clip-inside-toggle')), 'lit after reload').toBe(true);
    expect(await page.evaluate(() => StateManager.getClipMode())).toBe('inside');
});

test('selection modes are one-click rail buttons that drive the one SelectionTool', async ({ page }) => {
    await boot(page);

    const modes = {
        'select-lasso': 'freeform',
        'select-ellipse': 'ellipse',
        'select-cell': 'cell'
    };
    for (const [id, mode] of Object.entries(modes)) {
        expect(await page.locator(`.tool-btn[data-tool="${id}"]`).count(), `${id} exists`).toBe(1);
        await page.click(`.tool-btn[data-tool="${id}"]`);
        expect(await page.evaluate(() => ToolManager.getCurrentTool().id)).toBe('selection');
        expect(await page.evaluate(() => ToolManager.getTool('selection')._selectMode)).toBe(mode);
    }

    // The base Select button is the rectangle marquee, so it returns there
    // rather than silently keeping the last mode behind an icon that says otherwise.
    await page.click('.tool-btn[data-tool="selection"]');
    expect(await page.evaluate(() => ToolManager.getTool('selection')._selectMode)).toBe('rectangle');
});

test('ellipse selection commits a round mask, not its bounding box', async ({ page }) => {
    await boot(page);

    const shape = await page.evaluate(() => {
        const sel = ToolManager.getTool('selection')
            ._rasterizeEllipse({ x: 8, y: 8, width: 32, height: 32 });
        if (!sel || !sel.mask) return null;
        let on = 0;
        for (const row of sel.mask) for (const v of row) if (v) on++;
        return {
            corner: sel.mask[0][0],
            centre: sel.mask[16][16],
            widestRow: sel.mask[16][1],
            coverage: on / (sel.width * sel.height)
        };
    });

    expect(shape, 'ellipse rasterised').not.toBeNull();
    expect(shape.corner, 'corners fall outside the ellipse').toBe(false);
    expect(shape.centre, 'the centre is inside').toBe(true);
    expect(shape.widestRow, 'the widest row reaches the edge').toBe(true);
    // A circle covers pi/4 of its bounding box; allow for rasterisation.
    expect(shape.coverage).toBeGreaterThan(0.72);
    expect(shape.coverage).toBeLessThan(0.82);
});
