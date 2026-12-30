'use strict';
(function() {

/**
 * App — pure phase orchestration, zero DOM wiring (docs/REFACTOR_PLAN.md §2).
 *
 * Grows one phase at a time as layers are ported:
 *   Phase 1: Core (Storage, StateManager, EventBus)
 *   Phase 2: Managers (CanvasSystem, LayerManager, ColorManager, UndoRedo)
 *   Phase 3: I/O (FormatRegistry, format handlers, FileManager)
 *   Phase 4: Tools (register tools into ToolManager)
 *   Phase 5: UI components
 *   Phase 6: Input (InputHandler)
 *   Phase 7: Final (events, autosave, initial render)
 *
 * Current port status: phases 1–2 + initial render. Later phases activate
 * as their modules land (see the boot manifest below).
 */

// Boot manifest: every global that must exist after script load, and the
// file that provides it. The assert names the missing file on failure —
// with 40+ dependency-ordered <script> tags and no bundler, a wrong or
// missing tag must fail loudly, not as a random TypeError later.
const BOOT_MANIFEST = [
    ['Logger',           'js/utils/logger.js'],
    ['Helpers',          'js/utils/helpers.js'],
    ['clamp',            'js/utils/helpers.js'],
    ['Validators',       'js/utils/validators.js'],
    ['TextSearch',       'js/utils/text-search.js'],
    ['PointerInfo',      'js/utils/pointer-info.js'],
    ['GridLines',        'js/utils/grid-lines.js'],
    ['MaskOps',          'js/utils/mask-ops.js'],
    ['CursorImage',      'js/utils/cursor-image.js'],
    ['BrushShapes',      'js/utils/brush-shapes.js'],
    ['TouchPolicy',      'js/utils/touch-policy.js'],
    ['UiFit',            'js/utils/ui-fit.js'],
    ['PaletteOps',       'js/utils/palette-ops.js'],
    ['GigaQuant',        'js/utils/giga-quant.js'],
    ['Dither',           'js/utils/dither.js'],
    ['SnapGrid',         'js/utils/snap-grid.js'],
    ['Placement',        'js/utils/placement.js'],
    ['BitmapText',       'js/utils/bitmap-text.js'],
    ['Storage',          'js/utils/storage.js'],
    ['BackupService',    'js/services/backup-service.js'],
    ['ProjectFormat',    'js/io/project-format.js'],
    ['FontProbe',        'js/utils/font-probe.js'],
    ['ImageSource',      'js/utils/image-source.js'],
    ['PresetCodec',      'js/utils/preset-codec.js'],
    ['ZX_SPECTRUM',      'js/core/constants.js'],
    ['SCREEN_MODES',     'js/core/constants.js'],
    ['ZX_PALETTE',       'js/core/constants.js'],
    ['EVENTS',           'js/core/constants.js'],
    ['TOOLS',            'js/core/constants.js'],
    ['DRAW_MODE',        'js/core/constants.js'],
    ['EventBus',         'js/core/event-bus.js'],
    ['StateManager',     'js/core/state-manager.js'],
    ['ColorManager',     'js/core/color-manager.js'],
    ['AttributeSystem',  'js/core/attribute-system.js'],
    ['CanvasSystem',     'js/core/canvas-system.js'],
    ['PixelDrawRoutine', 'js/core/pixel-draw-routine.js'],
    ['LayerManager',     'js/core/layer-manager.js'],
    ['AxisLock',         'js/core/axis-lock.js'],
    ['InputHandler',     'js/core/input-handler.js'],
    ['PATTERN_BITMAPS',  'js/data/pattern-bitmaps.js'],
    ['UndoRedo',         'js/services/undo-redo.js'],
    ['ScreenModeService', 'js/services/screen-mode-service.js'],
    ['SelectionService', 'js/services/selection-service.js'],
    ['SelectionMover', 'js/services/selection-mover.js'],
    ['TransformService', 'js/services/transform-service.js'],
    ['PatternService',   'js/services/pattern-service.js'],
    ['MapService',       'js/services/map-service.js'],
    ['FontService',      'js/services/font-service.js'],
    ['ReferenceLayerService', 'js/services/reference-layer-service.js'],
    ['PresetService',    'js/services/preset-service.js'],
    ['FormatRegistry',   'js/io/format-registry.js'],
    ['SCRFormat',        'js/io/scr-format.js'],
    ['MulticolorFormat', 'js/io/multicolor-format.js'],
    ['TimexFormat',      'js/io/timex-format.js'],
    ['GigascreenFormat', 'js/io/gigascreen-format.js'],
    ['CtileFormat',      'js/io/ctile-format.js'],
    ['TAPFormat',        'js/io/tap-format.js'],
    ['TZXFormat',        'js/io/tzx-format.js'],
    ['SNAFormat',        'js/io/sna-format.js'],
    ['PNGFormat',        'js/io/png-format.js'],
    ['JPGFormat',        'js/io/jpg-format.js'],
    ['BMPFormat',        'js/io/bmp-format.js'],
    ['DevFormat',        'js/io/dev-format.js'],
    ['PresetFormat',     'js/io/preset-format.js'],
    ['FileManager',      'js/io/file-manager.js'],
    ['ToolBase',         'js/tools/tool-base.js'],
    ['ToolManager',      'js/tools/tool-manager.js'],
    ['BrushEngine',      'js/tools/brush-engine.js'],
    ['ShapeGenerator',   'js/tools/shape-generator.js'],
    ['BrushTool',        'js/tools/brush-tool.js'],
    ['BezierTool',       'js/tools/bezier-tool.js'],
    ['FigureModel',      'js/tools/figure-model.js'],
    ['FigureEditor',     'js/tools/figure-editor.js'],
    ['FigureTool',       'js/tools/figure-tool.js'],
    ['EraserTool',       'js/tools/eraser-tool.js'],
    ['FillTool',         'js/tools/fill-tool.js'],
    ['ShapeTool',        'js/tools/shape-tool.js'],
    ['EyedropperTool',   'js/tools/eyedropper-tool.js'],
    ['SelectionTool',    'js/tools/selection-tool.js'],
    ['GradientTool',     'js/tools/gradient-tool.js'],
    ['TextTyping',       'js/tools/text-typing.js'],
    ['TextTool',         'js/tools/text-tool.js'],
    ['MoveTool',         'js/tools/move-tool.js'],
    ['ZoomTool',         'js/tools/zoom-tool.js'],
    ['PatternCreatorTool', 'js/tools/pattern-creator-tool.js'],
    ['PanelSection',     'js/ui/components/panel-section.js'],
    ['Dialog',           'js/ui/components/dialog.js'],
    ['ImportDialog',     'js/ui/components/import-dialog.js'],
    ['PaletteEditorDialog', 'js/ui/components/palette-editor-dialog.js'],
    ['PresetDialog',     'js/ui/components/preset-dialog.js'],
    ['A11yAnnouncer',    'js/ui/components/a11y-announcer.js'],
    ['Tooltip',          'js/ui/tooltip-manager.js'],
    ['CanvasContextMenu', 'js/ui/canvas-context-menu.js'],
    ['GridOverlay',      'js/ui/grid-overlay.js'],
    ['PatternPanel',     'js/ui/pattern-panel.js'],
    ['PatternCreatorPanel', 'js/ui/pattern-creator-panel.js'],
    ['OptionControls',   'js/ui/components/option-controls.js'],
    ['PresetControls',   'js/ui/components/preset-controls.js'],
    ['ToolPresetBar',    'js/ui/components/tool-preset-bar.js'],
    ['ToolPresetPanel',  'js/ui/components/tool-preset-panel.js'],
    ['ToolPresetDialog', 'js/ui/components/tool-preset-dialog.js'],
    ['ChangeAttributesDialog', 'js/ui/components/change-attributes-dialog.js'],
    ['CustomGridDialog', 'js/ui/components/custom-grid-dialog.js'],
    ['ToolRail',         'js/ui/components/tool-rail.js'],
    ['ClutBar',          'js/ui/components/clut-bar.js'],
    ['StripSelector', 'js/ui/components/strip-selector.js'],
    ['DrawModeBar',      'js/ui/components/draw-mode-bar.js'],
    ['HeaderFit',        'js/ui/components/header-fit.js'],
    ['LandscapeGuard',   'js/ui/components/landscape-guard.js'],
    ['ScreenModeButton', 'js/ui/components/screen-mode-button.js'],
    ['AutosaveSign',     'js/ui/components/autosave-sign.js'],
    ['SearchList',       'js/ui/components/search-list.js'],
    ['ManualSearch',     'js/ui/components/manual-search.js'],
    ['FindDialog',       'js/ui/components/find-dialog.js'],
    ['DisplaySettings',  'js/ui/components/display-settings.js'],
    ['ColorRailToggle',  'js/ui/components/colorrail-toggle.js'],
    ['TouchModeStatus',  'js/ui/components/touch-mode-status.js'],
    ['LayerPanel',       'js/ui/components/layer-panel.js'],
    ['TransformPanel',   'js/ui/components/transform-panel.js'],
    ['PreviewPanel',     'js/ui/components/preview-panel.js'],
    ['MapElementOverlay', 'js/ui/map-element-overlay.js'],
    ['MapElementsPanel', 'js/ui/components/map-elements-panel.js'],
    ['CanvasTextEntry',  'js/ui/components/canvas-text-entry.js'],
    ['AppSettings',      'js/ui/components/app-settings.js'],
    ['CanvasControls',   'js/ui/components/canvas-controls.js'],
    ['BorderControl',    'js/ui/border-control.js'],
    ['ReferenceLayerPanel', 'js/ui/reference-layer-panel.js'],
    ['ThemeManager',     'js/ui/theme-manager.js'],
    ['PreferencesDialog', 'js/ui/components/preferences-dialog.js'],
    ['MenuSystem',       'js/ui/menu-system.js'],
    ['I18n',             'js/i18n/i18n-manager.js']
];

class AppClass {

    async init() {
        try {
            this._assertBootManifest();

            await this._initCore();      // Phase 1
            await this._initManagers();  // Phase 2
            await this._initIO();        // Phase 3
            this._initTools();           // Phase 4
            await this._initUI();        // Phase 5
            this._initInput();           // Phase 6
            await this._initFinal();     // Phase 7

            Logger.info('App', 'Initialized');
            // Boot beacon for the browser test harness (tests/browser/):
            // waitForSelector('html[data-app-ready]') is the "fully booted" gate.
            document.documentElement.dataset.appReady = '1';
        } catch (error) {
            Logger.error('App', 'Initialization failed', error);
            throw error;
        }
    }

    _assertBootManifest() {
        const missing = BOOT_MANIFEST.filter(([name]) => window[name] === undefined);
        if (missing.length) {
            throw new Error(
                'Boot manifest check failed — missing global(s): ' +
                missing.map(([name, file]) => `${name} (${file})`).join(', ') +
                '. Check the <script> tags in index.html (order and presence).'
            );
        }
    }

    /** Phase 1: core systems (no dependencies) */
    async _initCore() {
        await Storage.initialize();

        // Default state values; autosave restore (Phase 7) overrides later.
        StateManager.setZoom(200);
        StateManager.set('gridEnabled', true);
        StateManager.setCurrentTool(TOOLS.BRUSH);
        StateManager.set('ink', 0);
        StateManager.set('paper', 7);
        StateManager.set('bright', false);
        StateManager.set('flash', false);
        StateManager.set('showPresetsPanel', false);

        // Seed persisted preferences into state (the Preferences dialog
        // saves them as one object; absent keys keep their defaults).
        try {
            const prefs = await Storage.get('preferences');
            if (prefs && typeof prefs === 'object') {
                // Autosave cadence. `autosaveMinutes` is the live preference;
                // `autosave` is the boolean this replaced on 2026-08-07, still
                // read so an existing "autosave: false" arrives as 0 minutes
                // rather than silently switching itself back on.
                if (typeof prefs.autosaveMinutes === 'number') {
                    StateManager.setAutosaveMinutes(prefs.autosaveMinutes);
                } else if (prefs.autosave === false) {
                    StateManager.setAutosaveMinutes(0);
                }
                if (typeof prefs.defaultScreenMode === 'string') StateManager.set('defaultScreenMode', prefs.defaultScreenMode);
                if (typeof prefs.restoreOnBoot === 'boolean') StateManager.set('restoreOnBoot', prefs.restoreOnBoot);
                if (typeof prefs.confirmClear === 'boolean') StateManager.set('confirmClear', prefs.confirmClear);
                if (typeof prefs.resetDrawModeOnTool === 'boolean') StateManager.set('resetDrawModeOnTool', prefs.resetDrawModeOnTool);
                if (typeof prefs.nudgeStep === 'number') StateManager.set('nudgeStep', prefs.nudgeStep);
                // Pointer readout (what it shows, which way Y counts) and the owner's grid colours
                if (Array.isArray(prefs.standardColours)) StateManager.set('standardColours', prefs.standardColours);
                StateManager.set('readout.detail', prefs.readoutDetail);
                StateManager.set('readout.yDirection', prefs.yDirection);
                if (prefs.gridColors && typeof prefs.gridColors === 'object') {
                    const colours = {};
                    for (const key of ['pixel', 'cell', 'block', 'custom']) {
                        colours[key] = Validators.normaliseHexColour(prefs.gridColors[key]);
                    }
                    StateManager.set('gridColors', colours);
                }
                if (typeof prefs.showPresetsPanel === 'boolean') StateManager.set('showPresetsPanel', prefs.showPresetsPanel);
                // Touch admission, layers 1 and 2 (js/utils/touch-policy.js).
                // Layer 3, the drawing switch, has its own key below — it is
                // toggled from the status bar, outside this record.
                if (typeof prefs.touchBlockWhileContact === 'boolean') {
                    StateManager.set('touchBlockWhileContact', prefs.touchBlockWhileContact);
                }
                if (typeof prefs.touchLockoutMs === 'number') {
                    StateManager.set('touchLockoutMs', TouchPolicy.normalizeLockout(prefs.touchLockoutMs));
                }
                // Pressure sensitivity (Preferences > Pen). Absent means nobody
                // has ever saved a choice, so InputHandler auto-enables it the
                // first time a pen shows up this session (see
                // _maybeAutoEnablePressure); a present boolean is an explicit
                // choice from a past session and must outrank that auto-detect.
                if (typeof prefs.pressureSensitivity === 'boolean') {
                    StateManager.set('pressureSensitivity', prefs.pressureSensitivity);
                    StateManager.set('pressureSensitivityExplicit', true);
                }
                if (typeof prefs.pressureStrength === 'number') {
                    StateManager.set('pressureStrength', prefs.pressureStrength);
                }
                // `touchPanOnly` was the single off-by-default checkbox this
                // replaced on 2026-08-10. Read once, never written again, so
                // anyone who had turned it on keeps the behaviour they chose.
                if (prefs.touchPanOnly === true) StateManager.set('touchDrawing', false);
                // Pen button assignments (Preferences > Pen). Absent keys leave
                // PEN_DEFAULT_ACTIONS in charge, so a pen behaves as it always
                // has until its owner says otherwise.
                if (typeof prefs.penProfile === 'string') StateManager.set('pen.profile', prefs.penProfile);
                if (prefs.penCustom && typeof prefs.penCustom === 'object') StateManager.set('pen.custom', prefs.penCustom);
                if (prefs.penActions && typeof prefs.penActions === 'object') StateManager.set('pen.actions', prefs.penActions);
            }
            // Grid snap persists under its own key (toggled outside the dialog)
            const snap = await Storage.get('gridSnap');
            const snapStep = await Storage.get('gridSnapStep');
            if (snapStep && typeof snapStep === 'object') StateManager.setGridSnapStep(snapStep);
            if (typeof snap === 'boolean') StateManager.setGridSnap(snap);
            // The display-only view switches (View menu). Raw state only here:
            // the compositor is not up yet, so _initManagers applies them.
            for (const [key, field] of [['viewColoursOff', 'coloursOff'], ['viewStopFlashing', 'stopFlashing'],
                ['viewColourGrid', 'colourGrid']]) {
                const v = await Storage.get(key);
                if (v === true) StateManager.set('view.' + field, true);
            }
            if (StateManager.get('view.coloursOff') && StateManager.get('view.colourGrid')) {
                StateManager.set('view.colourGrid', false);
            }
            // The four grids as the last session left them (pixel, cell, block, custom
            // and the custom steps). GridOverlay applies it when its canvases exist.
            const gridState = await Storage.get('gridState');
            if (gridState && typeof gridState === 'object') StateManager.set('grid.state', gridState);
            // Symmetry mode too (Phase 8 mirror-while-drawing)
            const sym = await Storage.get('symmetryMode');
            if (typeof sym === 'string') StateManager.setSymmetryMode(sym);
            // Drawing guide (selection confines/protects every tool's marks)
            const clip = await Storage.get('clipMode');
            if (typeof clip === 'string') StateManager.setClipMode(clip);
            // Global draw mode (top-bar selector)
            const dm = await Storage.get('drawMode', Storage.STORES.PREFERENCES);
            if (typeof dm === 'string') StateManager.setDrawMode(dm);
            // Inverse (the top strip's button), same store as the draw mode
            const inv = await Storage.get('inverse', Storage.STORES.PREFERENCES);
            if (inv === true) StateManager.setInverse(true);
            // The touch drawing switch, its own key for the same reason as grid
            // snap: the status-bar toggle writes it outside the dialog, which
            // saves `preferences` as one whole object. Last, so an explicit
            // choice outranks the migrated touchPanOnly above.
            const touchDraw = await Storage.get('touchDrawing');
            if (typeof touchDraw === 'boolean') StateManager.set('touchDrawing', touchDraw);
        } catch (error) {
            Logger.warn('App', 'Could not read preferences', error);
        }
    }

    /** Phase 2: managers + services (depend on core; CanvasSystem waits for the iframe) */
    async _initManagers() {
        await CanvasSystem.initialize();
        // The language is settled before the first layer exists, so the
        // starting layer is named in it ('Ebene 1', not 'Layer 1').
        await I18n.init();
        LayerManager.initialize();
        // The View menu's display-only switches: show them, and remember them
        // per browser (a view setting, like grid snap - never in a project).
        EventBus.on(EVENTS.GRID_VISIBILITY, (g) => {
            Storage.set('gridState', {
                pixel: !!g.pixel, cell: !!g.cell, block: !!g.block, custom: !!g.custom,
                customX: g.customX, customY: g.customY
            }).catch(() => {});
        });
        EventBus.on(EVENTS.DISPLAY_VIEW_CHANGED, (v) => {
            LayerManager.setDisplayView(v);
            Storage.set('viewColoursOff', !!v.coloursOff).catch(() => {});
            Storage.set('viewStopFlashing', !!v.stopFlashing).catch(() => {});
            Storage.set('viewColourGrid', !!v.colourGrid).catch(() => {});
        });
        ColorManager.initialize();
        // The remembered View switches apply before anything is drawn, so a
        // restored picture never shows in colour first.
        LayerManager.setDisplayView(StateManager.getDisplayView());
        UndoRedo.initialize();
        ReferenceLayerService.initialize(); // defers its work to CanvasSystem.onReady
    }

    /** Phase 3: I/O (FileManager initializes the registry and every format handler) */
    async _initIO() {
        FileManager.initialize();
        AnimationService.init();
        await PatternService.initialize();
        // Persistent internal clipboard (Phase 9): restore before the UI's
        // first render so Edit > Paste enable-state is right from boot
        await SelectionService.restorePersistedClipboard();
        // Persistent tileset + map (Phase 11): restored before the UI so the
        // map editor opens onto the user's working map
        await MapService.restorePersisted();
        // Persistent working font + named-font library (Phase 10): the
        // library cache must be warm before the text tool rasterizes
        await FontService.restorePersisted();
        // The user's own named setups: restored before the UI so both preset
        // lists are populated on their first render rather than after it
        await PresetService.restorePersisted();
        await PresetService.restoreToolPresets();
    }

    /** Phase 4: register the tools; shape and brush-type variants ride on
     *  ShapeTool / BrushTool respectively (ToolManager._shapeVariants,
     *  ._brushVariants), so they are rail buttons without their own classes. */
    _initTools() {
        ToolManager.register(new BrushTool());
        ToolManager.register(new EraserTool());
        ToolManager.register(new FillTool());
        ToolManager.register(new ShapeTool());
        ToolManager.register(new BezierTool());
        ToolManager.register(new FigureTool());
        ToolManager.register(new EyedropperTool());
        ToolManager.register(new SelectionTool());
        ToolManager.register(new GradientTool());
        ToolManager.register(new TextTool());
        ToolManager.register(new MoveTool());
        ToolManager.register(new ZoomTool());
        ToolManager.register(new PatternCreatorTool());

        ToolManager.initialize(TOOLS.BRUSH);
    }

    /** Phase 5: UI shell — every component renders from bus events;
     *  commands go down as direct singleton calls. */
    async _initUI() {
        // Theme first (the locale is set even earlier), so every component
        // below builds already translated/themed (they read I18n.t and the CSS tokens at build).
        // Both boot from the Storage keys the interim AppSettings paths
        // persisted under ('locale' / 'theme'), so earlier choices carry over.
        // (I18n itself is already initialised in _initManagers.)
        await ThemeManager.init();

        // Every tool as it was left, before the options panel reads them
        await PresetService.restoreLastTools();

        // Header
        MenuSystem.init('menu-bar');
        LandscapeGuard.init(); // before anything measures the page: an upright tablet keeps its sideways size
        AppSettings.init();

        // Colour rail, the drawing choices in the header, left rail tools
        ClutBar.init();
        ColorRailToggle.init(); // async (Storage) — restores a persisted collapse, fire-and-forget like PanelSection.restore()
        BorderControl.initialize();
        DrawModeBar.init();
        ScreenModeButton.init();
        AutosaveSign.init();
        FindDialog.init();
        DisplaySettings.init();
        HeaderFit.init(); // after everything in the header exists, before anything measures the page
        TouchModeStatus.init();
        ToolRail.init();

        // Canvas chrome + overlays
        GridOverlay.init();
        CanvasControls.init();

        // Right sidebar - creation order IS the visual/AT order: Tool Options
        // -> Patterns -> Reference -> Layers -> Transform -> the ones shown on
        // demand. Tool Options leads (2026-12-29): it is what every tool change
        // is followed by, and further down its controls ran off the screen.
        // Transform starts folded, being mostly for stamps. Presets is last and
        // only shown when the "Show Presets panel" preference (Preferences >
        // General) is on - see ToolPresetPanel's own display toggle. All panels
        // scroll together inside #panels (no sticky sections - see layout.css).
        OptionControls.init();
        ToolPresetBar.init();  // save/load row at the foot of the tool options
        PatternPanel.init();   // dedicated Patterns panel (shown only while the tool in hand uses a pattern)
        ReferenceLayerPanel.initialize();
        LayerPanel.init();
        TransformPanel.init();
        CanvasTextEntry.init();   // the hidden text field Type on canvas types into
        PreviewPanel.init();    // the map of the whole picture, hidden until View > Preview
        MapElementOverlay.init();   // numbered covers over the places of the map elements
        AnimationWindowOverlay.init();   // the open sprite animation's window, outlined
        MapElementsPanel.init();    // find repeated elements (Edit > Find Map Element), hidden until used
        AnimationPanel.init();      // frames and play controls, hidden until there is an animation
        ToolPresetPanel.init(); // the Presets panel, last and preference-gated
        PanelSection.restore(); // persisted collapse states (async)

        // Cross-cutting helpers
        A11yAnnouncer.init();
        Tooltip.init();
    }

    /** Phase 6: universal input — pointer capture, coalesced events,
     *  pointer-type routing, gestures, keyboard map (REFACTOR_PLAN §3). */
    _initInput() {
        InputHandler.init();
    }

    /** Phase 7: final setup — error surfacing, autosave, unload warning,
     *  initial render. Autosave restore runs after the fit-zoom so a
     *  restored zoom wins. */
    async _initFinal() {
        // Surface file load/save/export errors to the user
        EventBus.on(EVENTS.FILE_ERROR, (data) => {
            alert(data.message);
        });

        // The interface scale first: AppSettings initialised before the tool
        // rail existed, and on a small touch screen the rail is what decides
        // how far the one layout has to shrink (UiFit).
        AppSettings.refitScale();

        // Start at the largest clean 100% zoom that fits the frame here, and
        // follow the frame if it changes (a tablet turned from the rotate
        // notice, the scale settling) until the artist picks a zoom.
        CanvasSystem.zoomToFit();

        await this._checkAutosave();
        this._warnIfStorageBlocked();
        // Before the timer: restoring the folder handle decides whether the
        // first tick can write to disk or has to ask for permission back.
        await BackupService.initialize();
        this._setupAutosave();
        this._setupUnloadWarning();

        LayerManager.composeToCanvas();
        CanvasSystem.requestRender();
    }

    /**
     * Offer to restore autosaved work from a previous session (< 24h old).
     *
     * `restoreOnBoot` (Preferences > General, default on) gates the OFFER
     * only, not the writing — autosave keeps running on its own interval
     * either way, as crash protection within the current session. With it
     * off, any leftover record from a previous session is discarded here
     * rather than left to linger unreachable: someone who wants every
     * session to start blank should not find their last drawing still
     * sitting in storage the day they turn this back on.
     */
    async _checkAutosave() {
        let restored = false;
        try {
            const autosaveData = await Storage.get('autosave');
            if (!autosaveData || !autosaveData.timestamp) return;

            if (StateManager.get('restoreOnBoot') === false) {
                await Storage.delete('autosave');
                Logger.debug('App', 'Autosave restore offer skipped (restoreOnBoot off)');
                return;
            }

            const ageMs = Date.now() - autosaveData.timestamp;
            const maxAge = 24 * 60 * 60 * 1000;
            if (ageMs > maxAge) {
                Logger.debug('App', 'Autosave data too old, ignoring');
                await Storage.delete('autosave');
                return;
            }

            const ageMinutes = Math.floor(ageMs / 60000);
            const ageText = ageMinutes < 60
                ? I18n.plural('plural.minutesAgo', ageMinutes)
                : I18n.plural('plural.hoursAgo', Math.floor(ageMinutes / 60));

            if (confirm(I18n.t('msg.autosaveFound', { age: ageText }))) {
                await this._loadProjectData(autosaveData);
                restored = true;
                Logger.info('App', 'Autosave restored');
            } else {
                // User declined, clear the stale autosave
                await Storage.delete('autosave');
            }
        } catch (error) {
            Logger.warn('App', 'Failed to check autosave', error);
        } finally {
            // Frames stored for an autosave that is not coming back are dropped with it.
            if (!restored && window.AnimationService) await AnimationService.clearAutosaveCels();
        }
    }

    /**
     * Autosave on the cadence the artist chose (Preferences, in minutes).
     *
     * Re-arms whenever that preference changes rather than only at boot: the
     * interval decides how much work a crash can destroy, so someone who has
     * just raised it after losing some expects the new number to apply now,
     * not next session.
     *
     * Zero means off, and off means NO TIMER - not a timer that wakes up and
     * returns. A polling loop nobody asked for is still a polling loop.
     */
    _setupAutosave() {
        this._armAutosave();
        EventBus.on(EVENTS.AUTOSAVE_INTERVAL_CHANGED, () => this._armAutosave());
    }

    /** @private */
    _armAutosave() {
        // Always leave the field DEFINED, even on the first call with autosave
        // already off: "no timer" reads as null, and a property that is simply
        // absent makes "is it running?" unanswerable from outside.
        if (this._autosaveInterval) clearInterval(this._autosaveInterval);
        this._autosaveInterval = null;

        const minutes = StateManager.getAutosaveMinutes();
        if (minutes <= 0) {
            Logger.info('App', 'Autosave disabled');
            return;
        }

        const MS_PER_MINUTE = 60000;
        this._autosaveInterval = setInterval(() => this._autosaveNow(), minutes * MS_PER_MINUTE);
        Logger.info('App', `Autosave every ${minutes} minute(s)`);
    }

    /**
     * One autosave: the database record, then a backup version if a folder
     * is chosen. Nothing to do when the document has not changed.
     * @private
     */
    async _autosaveNow() {
        if (!FileManager.hasChanges()) return;
        // The callback is async and setInterval does not wait for it: a
        // slow disk (a backup folder on a network share) must not let a
        // second tick start writing the same versions over the first.
        if (this._autosaveInFlight) return;
        this._autosaveInFlight = true;
        try {
            // The record names animation frames by key; the frames themselves
            // are written once each, when new (AnimationService.storeAutosaveCels).
            const project = this._getProjectData({ packed: true, celRefs: true });

            // The database record FIRST and on its own try: it is the crash
            // recovery, and it must not be lost to a folder that went away.
            try {
                if (project.animations) await AnimationService.storeAutosaveCels(project.animations);
                await Storage.set('autosave', project);
                // Only now, with the new record on disk, may cels the old one named go.
                if (window.AnimationService) await AnimationService.pruneAutosaveCels(project.animations);
                Logger.debug('App', 'Autosaved');
                EventBus.emit(EVENTS.AUTOSAVE_DONE, { ok: true });
            } catch (error) {
                Logger.error('App', 'Autosave failed', error);
                EventBus.emit(EVENTS.AUTOSAVE_DONE, { ok: false });
            }

            // Versioned copies on disk are additive - better artefacts, but
            // allowed to fail. BackupService announces its own failures.
            if (window.BackupService && BackupService.isActive) {
                // A backup is a whole .pixula file, so it carries every frame.
                const full = project.animations ? this._getProjectData({ packed: true }) : project;
                await BackupService.writeVersion(full, this._backupBaseName());
            }
        } finally {
            this._autosaveInFlight = false;
        }
    }

    /**
     * Say once, at start-up, when the browser keeps nothing: IndexedDB and
     * localStorage both refused (site data blocked). Everything still works,
     * but preferences, autosave and the clipboard vanish with the tab - worth
     * knowing before the drawing, not after it.
     * @private
     */
    _warnIfStorageBlocked() {
        if (Storage.persistent !== false) return;
        alert(Helpers.localizedMessage('msg.storageBlocked',
            'This browser is blocking site storage, so PixULA cannot keep your settings or autosave after this tab closes. Save your work to a file before closing.'));
    }

    /** Warn before leaving with unsaved changes. */
    _setupUnloadWarning() {
        window.addEventListener('beforeunload', (e) => {
            if (FileManager.hasChanges()) {
                e.preventDefault();
                e.returnValue = '';
                return '';
            }
        });
    }

    /**
     * The name versioned backups are filed under.
     *
     * The document's own filename where it has one, so the trail sits next to
     * the picture it belongs to; otherwise a fixed 'Untitled', which means an
     * unnamed session keeps ONE numbered sequence rather than starting a fresh
     * one on every reload.
     * @private
     */
    _backupBaseName() {
        return (window.FileManager && FileManager.currentFilename) || 'Untitled';
    }

    /**
     * Snapshot the document for autosave / `.pixula`.
     *
     * `slices` is the SAME six `PresetServiceClass.SLICES` a workspace preset
     * captures - tool, colour, drawing modifiers, pattern, reference image +
     * placement, view - reusing their capture() rather than a second,
     * bespoke set of fields that could drift from what presets already do.
     * The reference image is embedded (not the preset-sized thumbnail: see
     * ProjectFormat's doc comment for the full reasoning), and its
     * FileSystemFileHandle is dropped unconditionally - it cannot survive
     * JSON regardless, the same reason PresetCodec.encodeFile drops it for a
     * shared `.zxpreset`.
     *
     * `packed` stores each layer's grid in the compact form undo uses (see
     * LayerClass.packAttributeData), which every released build reads back
     * (0.1.0-alpha.1 already did). Autosave, backups and saved files all use
     * it: the one-object-per-cell form made a 32-layer LAYER2_640 autosave
     * build ~50 MB and freeze the app for about a second each time (found
     * 2026-09-27). The plain form stays the default for callers that want
     * the live cell shape.
     * @param {{packed?: boolean}} [opts]
     * @private
     */
    _getProjectData({ packed = false, celRefs = false } = {}) {
        // embedReferenceAsset keeps the image inline on slices.reference.
        // assetData rather than lifted into a separate returned `asset` -
        // there is no content-addressed store to lift it into here.
        const { slices } = PresetService.capture(ProjectFormat.SLICE_IDS, {
            referenceMaxPx: ProjectFormat.REFERENCE_IMAGE_MAX_PX,
            referenceQuality: ProjectFormat.REFERENCE_IMAGE_QUALITY,
            embedReferenceAsset: true
        });
        if (slices.reference && slices.reference.assetData) {
            // Never the handle - it cannot survive JSON regardless of policy.
            slices.reference.assetData.handle = null;
        }

        return {
            version: 2,
            timestamp: Date.now(),
            screenMode: ScreenModeService.getModeId(),
            ulaplusRegisters: ColorManager.ulaplusRegisters
                ? Array.from(ColorManager.ulaplusRegisters) : null,
            nextRegisters: ColorManager.nextRegisters
                ? Array.from(ColorManager.nextRegisters) : null,
            // Written only once a palette slot has been used, so a document that never
            // touched them saves exactly as it always did.
            ...(ColorManager.exportPaletteSlots() ? { paletteSlots: ColorManager.exportPaletteSlots() } : {}),
            timexHiresInk: ColorManager.getTimexHiresInk(),
            timexHiresInkB: ColorManager.getTimexHiresInkB(),
            layers: LayerManager.getAllLayers({ packed }),
            // the picture's map elements travel with the project and the autosave (owner decision 2026-10-14)
            ...(window.MapService && MapService.elements.length ? { mapElements: MapService.getElements() } : {}),
            // Written only when there are animations, so a still picture saves exactly as before.
            ...(window.AnimationService && AnimationService.hasAnimations() ? { animations: AnimationService.serialize(LayerManager.layers, { celRefs }) } : {}),
            slices
        };
    }

    /**
     * Restore an autosave snapshot / opened `.pixula` over the boot defaults.
     *
     * `data.slices` is the current shape (version 2+); `data.state` is read
     * as a fallback so a file saved before this change still restores its
     * narrower tool/colour/zoom set rather than nothing at all - `slices`
     * always wins where both are present, since it is a strict superset.
     * @private
     */
    async _loadProjectData(data) {
        // An opened project is a new document: nothing before it can be undone (a partial snapshot of the old
        // document would be put back onto the project's layers).
        if (window.UndoRedo) UndoRedo.clear();
        // Mode first (raw — the layer data below already matches its
        // geometry), then the ULAplus palette it may reference.
        if (data.screenMode && data.screenMode !== ScreenModeService.getModeId()) {
            ScreenModeService.applyModeRaw(data.screenMode);
        }
        // A saved null IS the pristine defaults: apply it too, or this document would inherit
        // the palette of whatever was open before it.
        if ('ulaplusRegisters' in data) {
            ColorManager.setUlaplusRegisters(data.ulaplusRegisters);
        }
        if ('nextRegisters' in data) {
            ColorManager.setNextRegisters(data.nextRegisters);
        }
        if (data.timexHiresInk !== undefined && data.timexHiresInk !== null) {
            ColorManager.setTimexHiresInk(data.timexHiresInk);
        }
        if (data.timexHiresInkB !== undefined && data.timexHiresInkB !== null) {
            ColorManager.setTimexHiresInkB(data.timexHiresInkB);
        }

        if (data.layers) {
            LayerManager.restoreFromData(data.layers);
            // restoreFromData replaces the stack silently; announce it so
            // the layer panel re-renders (same fact menu-system emits).
            EventBus.emit(EVENTS.LAYER_ORDER);
        }
        // Over the restored layers (a project from before animations has none).
        // An autosave record names its frames by key: fetch them first.
        if (window.AnimationService) {
            await AnimationService.resolveAutosaveCels(data.animations);
            AnimationService.load(data.animations);
        }

        // Once the pixels are in: a Next palette saved unedited before
        // 2026-09-23 moves to today's defaults unless the picture uses the
        // entries that changed (ColorManager.upgradeLegacyNextDefaults).
        if (data.nextRegisters) {
            ColorManager.upgradeLegacyNextDefaults(LayerManager.usesPaletteIndices(
                NEXTRGB333.FLASH_PAPER_FIRST, NEXTRGB333.FLASH_PAPER_LAST));
        }
        // Palette slots last, so slots 2-4 of a file without slot data are copies of the
        // palette AFTER the legacy-default upgrade above. Missing or damaged data gives
        // slot 1 plus copies.
        ColorManager.importPaletteSlots(data.paletteSlots);

        if (data.slices) {
            await PresetService.applyCapturedSlices(data.slices);
        } else if (data.state) {
            // Pre-2026-08-23 file/autosave shape.
            if (data.state.tool) ToolManager.selectTool(data.state.tool);
            // Through ColorManager so the colour bar and the drawing gate both
            // see the restored selection (see _getProjectData above).
            if (data.state.ink !== undefined) ColorManager.setInk(data.state.ink);
            if (data.state.paper !== undefined) ColorManager.setPaper(data.state.paper);
            if (data.state.bright !== undefined) ColorManager.setBright(data.state.bright);
            if (data.state.flash !== undefined) ColorManager.setFlash(data.state.flash);
            if (data.state.border !== undefined) ColorManager.setBorder(data.state.border);
            if (data.state.zoom) CanvasSystem.setZoom(data.state.zoom);
        }

        // Map elements come back with the picture (a project from before elements has none)
        if (window.MapService) MapService.setElements(data.mapElements);

        // The restored document is still unsaved work
        FileManager.markModified();
        LayerManager.composeToCanvas();
    }
}

window.App = new AppClass();

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => window.App.init());
} else {
    window.App.init();
}

})();
