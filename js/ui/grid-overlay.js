'use strict';
(function() {

/**
 * GridOverlay - Displays pixel and cell grid overlays on the canvas
 * Manages separate canvases for 1x1 pixel grid, 8x8 cell grid, and 16x16 block grid
 * Also manages the function/composite preview canvases (tool drag previews) and
 * the selection overlay (selection border, stamp edge, lasso preview).
 *
 * Ported from H:\smsh (2026-07-03) and conformed:
 *  - grid cache canvases come from Helpers.createCanvas (single scratch-canvas source)
 *  - EVENTS.* constants only (legacy 'ui:*Toggle' string channels dropped —
 *    commands come in as direct method calls from the UI)
 *  - visibility changes are announced as EVENTS.GRID_VISIBILITY facts; the
 *    canvas-controls component owns the toggle buttons (UI renders from bus events)
 *  - overlay colours resolve from CSS custom properties (theme-aware)
 */
class GridOverlayClass {
    constructor() {
        // Grid canvases (separate for independent visibility control)
        this.grid1x1Canvas = null;
        this.grid1x1Ctx = null;
        this.grid8x8Canvas = null;
        this.grid8x8Ctx = null;
        this.grid16x16Canvas = null;
        this.grid16x16Ctx = null;
        this.gridCustomCanvas = null;
        this.gridCustomCtx = null;

        // Preview canvases
        this.functionPreviewCanvas = null;
        this.functionPreviewCtx = null;
        this.compositePreviewCanvas = null;
        this.compositePreviewCtx = null;

        // Cursor-layer canvas (z 400 — above both previews): tool chrome that
        // must stay legible ON TOP of what the tool is previewing, which is
        // where the bezier handles live. A marker under the curve it bends is
        // half a marker.
        this.cursorCanvas = null;
        this.cursorCtx = null;

        // Pointer-layer canvas (z 500 - above everything, including a tracing
        // photo laid over the picture): the active tool's own mark, standing in
        // for the mouse pointer. Its OWN canvas because a pointer and a preview
        // must not be able to clear each other - sharing the function-preview
        // canvas is exactly why the gradient and the curve tools had no mark at
        // all while they were previewing (2026-09-16).
        this.pointerCanvas = null;
        this.pointerCtx = null;
        // The mark as shown right now (markPixels), the hardware brush
        // cursor's current image and plan, and rendered images by look.
        this._mark = null;
        this._cursorPlan = null;
        this._cursorImages = new Map();

        // Selection overlay canvas
        this.selectionCanvas = null;
        this.selectionCtx = null;
        // Signature of what the selection overlay last drew, so an unchanged
        // selection is not re-rendered on every frame. See
        // _selectionOverlaySignature; null means "redraw next time".
        this._lastSelectionSig = null;
        this._maskIds = null;
        this._maskSeq = 0;
        this._selectionImageData = null;  // cached ImageData for mask rendering

        // Visibility states
        this.pixelGridVisible = false;   // 1x1 grid
        this.cellGridVisible = false;    // 8x8 grid (attribute cells)
        this.blockGridVisible = false;   // 16x16 grid
        // The user-defined grid: any X step and Y step, set independently.
        // Stored as typed (1 and up) and clamped when drawn, so a trip through
        // a smaller screen mode and back keeps the user's numbers.
        this.customGridVisible = false;
        this.customStepX = GridLines.DEFAULT_STEP;
        this.customStepY = GridLines.DEFAULT_STEP;
        this.zoom = DEFAULT_ZOOM || 100; // percent
        this._initialized = false;

        // Grid colors — resolved from CSS variables at init (and on theme change)
        this.pixelGridColor = '#000000';
        this.cellGridColor  = '#FF0000';
        this.blockGridColor = '#0000FF';
        this.customGridColor = '#00AA00';

        // Overlay chrome colours (selection border, handles, footprint/stamp
        // outlines, selection fill/dim) — resolved once here and on
        // EVENTS.THEME_CHANGED rather than via getComputedStyle() on every
        // draw call.
        this._overlayColors = {
            outline:         'rgba(255,255,255,0.85)',
            outlineBrush:    'rgba(255,255,255,0.6)',
            handleBg:        '#ffffff',
            handleStroke:    'rgba(0,0,0,0.7)',
            rotationHandle:  '#ffcc00',
            selectionFill:   'rgba(255,255,255,0.07)',
            selectionBorder: '#3399ff'
        };

        // What each grid canvas was last drawn for (_renderGrid); null = not drawn
        this._gridSigs = { '1x1': null, '8x8': null, '16x16': null, 'custom': null };

        // Grid wrapper div (sub-pixel grid rendering lives outside CSS-scaled canvas-container)
        this._gridWrapper = null;
        // The floating stamp's edge mark, and the box it was last placed at
        this._stampEdge = null;
        this._stampEdgeSig = '';
    }

    /**
     * Read a CSS custom property from the document root (for canvas colour usage).
     * @param {string} name   - e.g. '--overlay-handle-bg'
     * @param {string} [fallback]
     * @returns {string}
     */
    _cssVar(name, fallback = '') {
        return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
    }

    /**
     * Initialize the grid overlay. Waits for CanvasSystem's iframe.
     */
    init() {
        if (this._initialized) return;
        CanvasSystem.onReady(() => this._initCanvases());
    }

    /**
     * Initialize all canvas references from iframe
     * @private
     */
    _initCanvases() {
        this.grid1x1Canvas   = CanvasSystem.getCanvasElement('grid-1x1-canvas');
        this.grid8x8Canvas   = CanvasSystem.getCanvasElement('grid-8x8-canvas');
        this.grid16x16Canvas = CanvasSystem.getCanvasElement('grid-16x16-canvas');
        this.gridCustomCanvas = CanvasSystem.getCanvasElement('grid-custom-canvas');

        const iDoc = CanvasSystem.getIframeDocument();
        this._gridWrapper = iDoc ? iDoc.getElementById('grid-wrapper') : null;
        this._stampEdge = iDoc ? iDoc.getElementById('stamp-edge') : null;

        this.functionPreviewCanvas  = CanvasSystem.getCanvasElement('function-preview-canvas');
        this.compositePreviewCanvas = CanvasSystem.getCanvasElement('composite-preview-canvas');
        this.selectionCanvas        = CanvasSystem.getCanvasElement('selection-canvas');
        this.cursorCanvas           = CanvasSystem.getCanvasElement('cursor-canvas');
        this.pointerCanvas          = CanvasSystem.getCanvasElement('pointer-canvas');

        if (!this.grid8x8Canvas) {
            Logger.error('GridOverlay', 'Grid canvases not found in iframe');
            return;
        }

        this._finishInit();
    }

    /**
     * Finish initialization after canvases are available
     * @private
     */
    _finishInit() {
        if (this.grid1x1Canvas)   this.grid1x1Ctx   = this.grid1x1Canvas.getContext('2d');
        if (this.grid8x8Canvas)   this.grid8x8Ctx   = this.grid8x8Canvas.getContext('2d');
        if (this.grid16x16Canvas) this.grid16x16Ctx = this.grid16x16Canvas.getContext('2d');
        if (this.gridCustomCanvas) this.gridCustomCtx = this.gridCustomCanvas.getContext('2d');
        if (this.functionPreviewCanvas)  this.functionPreviewCtx  = this.functionPreviewCanvas.getContext('2d');
        if (this.compositePreviewCanvas) this.compositePreviewCtx = this.compositePreviewCanvas.getContext('2d');
        if (this.selectionCanvas)        this.selectionCtx        = this.selectionCanvas.getContext('2d');
        if (this.cursorCanvas)           this.cursorCtx           = this.cursorCanvas.getContext('2d');
        if (this.pointerCanvas)          this.pointerCtx          = this.pointerCanvas.getContext('2d');

        this._attachEvents();
        this._refreshGridColors();
        this._restoreSavedGrids();
        this._initialized = true;

        // Sync zoom from the authoritative source in case setZoom() fired before we initialised
        if (window.StateManager && typeof StateManager.getZoom === 'function') {
            this.zoom = StateManager.getZoom() || this.zoom;
        }

        this._updateGridLayout(this._scale());
        this._updateCanvasVisibility();
        this.render();
        // The remembered grids may have switched some on: tell the buttons and
        // the menu, which subscribed before this ran.
        this._emitVisibility();

        Logger.info('GridOverlay', 'Initialized with separate grid canvases');
    }

    /**
     * Put the four grids back as the last session left them (App restores the
     * stored record into StateManager 'grid.state' before the UI starts).
     * Values are checked, not trusted: the record is a stored file.
     * @private
     */
    _restoreSavedGrids() {
        const saved = window.StateManager ? StateManager.get('grid.state') : null;
        if (!saved || typeof saved !== 'object') return;
        this.pixelGridVisible = saved.pixel === true;
        this.cellGridVisible = saved.cell === true;
        this.blockGridVisible = saved.block === true;
        this.customGridVisible = saved.custom === true;
        const x = Number(saved.customX), y = Number(saved.customY);
        if (Number.isFinite(x) && x >= 1) this.customStepX = Math.round(x);
        if (Number.isFinite(y) && y >= 1) this.customStepY = Math.round(y);
    }

    /**
     * Effective CSS scale for the current zoom. CanvasSystem owns the
     * device-pixel-aligned scale (getScale ≠ zoom/100 at fractional DPR);
     * the grid must use the same value or its lines drift off the cells.
     * @private
     */
    _scale() {
        return (window.CanvasSystem && typeof CanvasSystem.getScale === 'function')
            ? CanvasSystem.getScale()
            : this.zoom / 100;
    }

    /**
     * Read grid and overlay colours from CSS variables so they respond to theme changes.
     * @private
     */
    _refreshGridColors() {
        this.pixelGridColor = this._cssVar('--grid-pixel-color', '#000000');
        this.cellGridColor  = this._cssVar('--grid-cell-color',  '#FF0000');
        this.blockGridColor = this._cssVar('--grid-block-color', '#0000FF');
        this.customGridColor = this._cssVar('--grid-custom-color', '#00AA00');
        // The owner's own colours (Preferences) replace the theme's, per grid.
        // null = follow the theme, so a theme change still recolours that grid.
        const own = (window.StateManager && StateManager.get('gridColors')) || {};
        const pick = (key, themed) => Validators.normaliseHexColour(own[key]) || themed;
        this.pixelGridColor = pick('pixel', this.pixelGridColor);
        this.cellGridColor = pick('cell', this.cellGridColor);
        this.blockGridColor = pick('block', this.blockGridColor);
        this.customGridColor = pick('custom', this.customGridColor);

        this._overlayColors = {
            outline:         this._cssVar('--overlay-outline',          'rgba(255,255,255,0.85)'),
            outlineBrush:    this._cssVar('--overlay-outline-brush',    'rgba(255,255,255,0.6)'),
            handleBg:        this._cssVar('--overlay-handle-bg',        '#ffffff'),
            handleStroke:    this._cssVar('--overlay-handle-stroke',    'rgba(0,0,0,0.7)'),
            rotationHandle:  this._cssVar('--overlay-rotation-handle',  '#ffcc00'),
            selectionFill:   this._cssVar('--overlay-selection-fill',   'rgba(255,255,255,0.07)'),
            selectionBorder: this._cssVar('--overlay-selection-border', '#3399ff'),
            // The dim veil outside a selection. Its alpha used to be the bare
            // literal 38 in _drawSelectionBorder with a comment claiming it
            // "matches --overlay-dim" - but the light and sepia themes both
            // override that token (to 0.08 against the default 0.15), so on
            // those themes the veil was nearly twice as dark as the theme
            // asked for, and the token was dead. Read it properly instead.
            dim:             this._cssVar('--overlay-dim',              'rgba(0,0,0,0.15)')
        };
        this._dimAlpha = GridOverlayClass.alphaByteOf(this._overlayColors.dim, 38);
        // No invalidation needed: a grid's colour is part of what _renderGrid
        // compares, so the next render() redraws any grid whose colour moved.
    }

    /**
     * Attach event listeners (facts only — commands arrive as direct calls)
     * @private
     */
    _attachEvents() {
        EventBus.on(EVENTS.CANVAS_ZOOM, (data) => {
            this.zoom = data.zoom || DEFAULT_ZOOM;
            this._updateGridLayout(this._scale());
            this._updateCanvasVisibility();
            this.render();
        });

        // Same zoom, new devicePixelRatio -> the effective scale moved
        EventBus.on(EVENTS.CANVAS_SCALE_CHANGED, () => {
            this._updateGridLayout(this._scale());
            this.render();
        });

        // A grid larger than the window holds only the part around what is on show
        EventBus.on(EVENTS.CANVAS_SCROLL, () => {
            if (this.isVisible() || this.customGridVisible) this.render();
        });

        // Re-render selection overlay on canvas render events
        EventBus.on(EVENTS.CANVAS_RENDER, () => {
            this._renderSelectionOverlay();
        });

        // Refresh colours whenever the theme changes
        EventBus.on(EVENTS.THEME_CHANGED, () => {
            this._refreshGridColors();
            this.render();
        });

        // Rebuild grid layout + caches when the screen mode changes (cell
        // geometry and possibly the canvas size differ per mode)
        EventBus.on(EVENTS.SCREEN_MODE_CHANGED, () => {
            this.resize(ZX_SPECTRUM.WIDTH, ZX_SPECTRUM.HEIGHT);
        });
    }

    /**
     * Render every grid overlay. Only a VISIBLE grid owns a backing store: it
     * is sized to the picture at the current zoom x DPR and its lines are
     * stroked straight into it, once per change of anything they depend on
     * (_renderGrid's signature). A hidden grid is shrunk to 0x0.
     *
     * This used to size all three grid canvases, plus a same-size cache canvas
     * of each, on every zoom step whether any grid was on or not: at 1600% on
     * a 2x screen that is six 8192x6144 surfaces (~1.2 GB) at 256x192, and
     * more at 640 wide. Stroking into the grid's own canvas leaves exactly the
     * pixels the cache's 1:1 drawImage copied in.
     *
     * One full-size grid was still ~200 MB there (671 MB at 640 wide), nearly
     * all of it outside the window, so a grid bigger than the window now holds
     * only the part around what is on show (_gridWindow) and follows the scroll.
     */
    render() {
        if (!this._initialized) return;
        this._window = this._gridWindow(this._window);
        // Only show pixel grid at high zoom (4x or higher; zoom stored as percentage)
        this._renderGrid('1x1', this.grid1x1Canvas, this.grid1x1Ctx,
            this.pixelGridVisible && this.zoom >= 400, this.pixelGridColor, 0.05, this._path1x1);
        this._renderGrid('8x8', this.grid8x8Canvas, this.grid8x8Ctx,
            this.cellGridVisible, this.cellGridColor, 0.1, this._path8x8);
        this._renderGrid('16x16', this.grid16x16Canvas, this.grid16x16Ctx,
            this.blockGridVisible, this.blockGridColor, 0.1, this._path16x16);
        const customLines = (ctx, scale, half, dW, dH) => this._pathCustom(ctx, scale, half, dW, dH);
        this._renderGrid('custom', this.gridCustomCanvas, this.gridCustomCtx,
            this.customGridVisible, this.customGridColor, 0.1, customLines,
            `${this.customStepX}x${this.customStepY}`);
    }

    /** The custom grid's lines: GridLines decides which, this strokes them. @private */
    _pathCustom(ctx, scale, half, dW, dH) {
        const { xs, ys } = GridLines.lines(ZX_SPECTRUM.WIDTH, ZX_SPECTRUM.HEIGHT,
            this.customStepX, this.customStepY, scale);
        for (const col of xs) {
            const x = col * scale;
            ctx.moveTo(x - half, 0);  ctx.lineTo(x - half, dH);
            ctx.moveTo(x + half, 0);  ctx.lineTo(x + half, dH);
        }
        for (const row of ys) {
            const y = row * scale;
            ctx.moveTo(0, y - half);  ctx.lineTo(dW, y - half);
            ctx.moveTo(0, y + half);  ctx.lineTo(dW, y + half);
        }
    }

    /**
     * Resize the grid wrapper to the picture's display size at the current
     * zoom. Grid canvases live OUTSIDE the CSS-scaled canvas-container so they
     * can render at the actual on-screen pixel size - this is what makes
     * sub-pixel grid lines possible. The canvases themselves are sized by
     * _renderGrid, and only while visible.
     * @private
     * @param {number} scale - zoom factor (e.g. 4 for 400%)
     */
    _updateGridLayout(scale) {
        const displayW = Math.round(ZX_SPECTRUM.WIDTH  * scale);
        const displayH = Math.round(ZX_SPECTRUM.HEIGHT * scale);

        if (this._gridWrapper) {
            this._gridWrapper.style.width  = displayW + 'px';
            this._gridWrapper.style.height = displayH + 'px';
        }
        this._placeStampEdge();
    }

    /**
     * The part of the picture the grid canvases cover, in the wrapper's CSS
     * px. All of it while that is no more than the window and its margins;
     * otherwise what is on show plus MARGIN on every side, so a scroll has
     * somewhere to go before the lines need drawing again. The last window is
     * kept until the view comes within a quarter of a margin of its edge.
     *
     * Its corner is on a whole CSS px that is also a whole device px, or the
     * lines would be anti-aliased differently from a full-size canvas's. A
     * display scale with no such step up to 64 px gets the full size.
     * @param {?Object} last - the window in use
     * @returns {{x: number, y: number, w: number, h: number, of: string}}
     * @private
     */
    _gridWindow(last) {
        const MARGIN = 256;
        const scale = this._scale(), dpr = window.devicePixelRatio || 1;
        const W = Math.round(ZX_SPECTRUM.WIDTH * scale), H = Math.round(ZX_SPECTRUM.HEIGHT * scale);
        const of = `${W}x${H}@${dpr}`;
        const whole = { x: 0, y: 0, w: W, h: H, of };
        const vp = CanvasSystem.getViewportSize();
        if (!this._gridWrapper || !vp.width || !vp.height ||
            (W <= vp.width + 2 * MARGIN && H <= vp.height + 2 * MARGIN)) return whole;
        let step = 1;
        while (step <= 64 && Math.abs(step * dpr - Math.round(step * dpr)) > 1e-6) step++;
        if (step > 64) return whole;

        // Measured, so that it is right during a pinch too, when the wrapper is scaled
        const r = this._gridWrapper.getBoundingClientRect();
        const k = r.width / W || 1;
        const along = (start, size, view, lastStart, lastSize) => {
            const from = Helpers.clamp(-start / k, 0, size), to = Helpers.clamp((view - start) / k, 0, size);
            const near = MARGIN / 4;
            if (last && last.of === of && (lastStart === 0 || from - lastStart >= near) &&
                (lastStart + lastSize === size || lastStart + lastSize - to >= near) &&
                lastSize <= to - from + 3 * MARGIN) return [lastStart, lastSize];
            const a = Math.max(0, Math.floor((from - MARGIN) / step) * step);
            const b = Math.min(size, Math.ceil((to + MARGIN) / step) * step);
            return [a, Math.max(0, b - a)];
        };
        const [x, w] = along(r.left, W, vp.width, last ? last.x : 0, last ? last.w : 0);
        const [y, h] = along(r.top, H, vp.height, last ? last.y : 0, last ? last.h : 0);
        return { x, y, w, h, of };
    }

    /**
     * Draw one grid into its own canvas at the current zoom + DPR, or release
     * the canvas's backing store if the grid is not showing. Skips the work
     * when nothing the lines depend on has changed since they were drawn.
     * @private
     */
    _renderGrid(key, canvas, ctx, visible, strokeStyle, lineWidthZx, pathFn, extra = '') {
        if (!canvas || !ctx) return;
        if (!visible) {
            if (canvas.width || canvas.height) {
                canvas.width = 0;
                canvas.height = 0;
            }
            this._gridSigs[key] = null;
            return;
        }

        const scale = this._scale();
        const DPR   = window.devicePixelRatio || 1;
        const part  = this._window;
        const sig = [scale, DPR, part.x, part.y, part.w, part.h, strokeStyle, lineWidthZx, ZX_SPECTRUM.WIDTH, ZX_SPECTRUM.HEIGHT,
            ZX_SPECTRUM.CELL_WIDTH, ZX_SPECTRUM.CELL_HEIGHT, ZX_SPECTRUM.CELL_SIZE, extra].join('|');
        if (this._gridSigs[key] === sig) return;
        this._gridSigs[key] = sig;

        const displayW = Math.round(ZX_SPECTRUM.WIDTH  * scale);
        const displayH = Math.round(ZX_SPECTRUM.HEIGHT * scale);
        // Assigning the size also clears the canvas and resets its context.
        canvas.width  = Math.round(part.w * DPR);
        canvas.height = Math.round(part.h * DPR);
        canvas.style.left   = part.x + 'px';
        canvas.style.top    = part.y + 'px';
        canvas.style.width  = part.w + 'px';
        canvas.style.height = part.h + 'px';

        ctx.setTransform(DPR, 0, 0, DPR, -Math.round(part.x * DPR), -Math.round(part.y * DPR));

        const lw   = lineWidthZx * scale;  // ZX pixels -> CSS units
        const half = lw / 2;

        ctx.strokeStyle = strokeStyle;
        ctx.lineWidth   = lw;
        ctx.beginPath();
        pathFn(ctx, scale, half, displayW, displayH);
        ctx.stroke();
    }

    /** 1x1 pixel grid lines. @private */
    _path1x1(ctx, scale, half, dW, dH) {
        for (let col = 1; col < ZX_SPECTRUM.WIDTH; col++) {
            const x = col * scale;
            ctx.moveTo(x - half, 0);  ctx.lineTo(x - half, dH);
            ctx.moveTo(x + half, 0);  ctx.lineTo(x + half, dH);
        }
        for (let row = 1; row < ZX_SPECTRUM.HEIGHT; row++) {
            const y = row * scale;
            ctx.moveTo(0, y - half);  ctx.lineTo(dW, y - half);
            ctx.moveTo(0, y + half);  ctx.lineTo(dW, y + half);
        }
    }

    /** Attribute-cell grid lines (cell geometry from the mode). @private */
    _path8x8(ctx, scale, half, dW, dH) {
        const cellW = ZX_SPECTRUM.CELL_WIDTH;
        const cellH = ZX_SPECTRUM.CELL_HEIGHT;
        for (let col = 1; col < ZX_SPECTRUM.GRID_COLS; col++) {
            const x = col * cellW * scale;
            ctx.moveTo(x - half, 0);  ctx.lineTo(x - half, dH);
            ctx.moveTo(x + half, 0);  ctx.lineTo(x + half, dH);
        }
        for (let row = 1; row < ZX_SPECTRUM.GRID_ROWS; row++) {
            const y = row * cellH * scale;
            ctx.moveTo(0, y - half);  ctx.lineTo(dW, y - half);
            ctx.moveTo(0, y + half);  ctx.lineTo(dW, y + half);
        }
    }

    /** 16x16 block grid lines. @private */
    _path16x16(ctx, scale, half, dW, dH) {
        const blockSize = ZX_SPECTRUM.CELL_SIZE * 2;
        const cols = Math.ceil(ZX_SPECTRUM.WIDTH  / blockSize);
        const rows = Math.ceil(ZX_SPECTRUM.HEIGHT / blockSize);
        for (let col = 1; col < cols; col++) {
            const x = col * blockSize * scale;
            ctx.moveTo(x - half, 0);  ctx.lineTo(x - half, dH);
            ctx.moveTo(x + half, 0);  ctx.lineTo(x + half, dH);
        }
        for (let row = 1; row < rows; row++) {
            const y = row * blockSize * scale;
            ctx.moveTo(0, y - half);  ctx.lineTo(dW, y - half);
            ctx.moveTo(0, y + half);  ctx.lineTo(dW, y + half);
        }
    }

    /** Show the primary (8x8 cell) grid. */
    show() { this.setCellGridVisible(true); }

    /** Hide the primary (8x8 cell) grid. */
    hide() { this.setCellGridVisible(false); }

    /** Toggle the primary (8x8 cell) grid. */
    toggle() { this.toggleCellGrid(); }

    /** @private */
    _updateCanvasVisibility() {
        if (this.grid1x1Canvas) {
            this.grid1x1Canvas.style.display = (this.pixelGridVisible && this.zoom >= 400) ? '' : 'none';
        }
        if (this.grid8x8Canvas) {
            this.grid8x8Canvas.style.display = this.cellGridVisible ? '' : 'none';
        }
        if (this.grid16x16Canvas) {
            this.grid16x16Canvas.style.display = this.blockGridVisible ? '' : 'none';
        }
        if (this.gridCustomCanvas) {
            this.gridCustomCanvas.style.display = this.customGridVisible ? '' : 'none';
        }
    }

    /**
     * Announce a grid-visibility fact so toggle buttons (canvas-controls) and
     * menu checkmarks can sync without GridOverlay knowing about their DOM.
     * @private
     */
    _emitVisibility() {
        EventBus.emit(EVENTS.GRID_VISIBILITY, {
            pixel: this.pixelGridVisible,
            cell:  this.cellGridVisible,
            block: this.blockGridVisible,
            custom: this.customGridVisible,
            customX: this.customStepX,
            customY: this.customStepY
        });
    }

    /**
     * The THEME's colour for a grid ("#rrggbb"), ignoring the owner's own
     * override: what the Preferences picker starts from and what Reset returns to.
     * @param {'pixel'|'cell'|'block'|'custom'} key
     * @returns {string}
     */
    themeGridColour(key) {
        const vars = { pixel: '--grid-pixel-color', cell: '--grid-cell-color',
            block: '--grid-block-color', custom: '--grid-custom-color' };
        return Validators.normaliseHexColour(this._cssVar(vars[key], '')) || '#808080';
    }

    /** Set the user-defined grid's visibility. */
    setCustomGridVisible(visible) {
        this.customGridVisible = !!visible;
        this._updateCanvasVisibility();
        this.render();
        this._emitVisibility();
    }

    toggleCustomGrid() { this.setCustomGridVisible(!this.customGridVisible); }

    /**
     * Set the user-defined grid's steps (whole pixels, 1 and up, X and Y set
     * independently). Larger than the picture is allowed and simply draws no
     * lines until the picture is big enough.
     * @param {number} x
     * @param {number} y
     */
    setCustomGridSteps(x, y) {
        const clean = (v, old) => {
            const n = Math.round(Number(v));
            return Number.isFinite(n) && n >= 1 ? n : old;
        };
        this.customStepX = clean(x, this.customStepX);
        this.customStepY = clean(y, this.customStepY);
        this.render();
        this._emitVisibility();
    }

    /**
     * Use the owner's grid colours in place of the theme's.
     * @param {{pixel: ?string, cell: ?string, block: ?string, custom: ?string}} colours
     *   "#rrggbb" per grid, or null to follow the theme
     */
    setGridColorOverrides(colours) {
        StateManager.set('gridColors', colours || {});
        this._refreshGridColors();
        this.render();
    }

    /** Set 1x1 pixel grid visibility. */
    setPixelGridVisible(visible) {
        this.pixelGridVisible = visible;
        this._updateCanvasVisibility();
        this.render();
        this._emitVisibility();
    }

    togglePixelGrid() { this.setPixelGridVisible(!this.pixelGridVisible); }

    /** Set 8x8 cell grid visibility. */
    setCellGridVisible(visible) {
        this.cellGridVisible = visible;
        this._updateCanvasVisibility();
        this.render();
        this._emitVisibility();
    }

    toggleCellGrid() { this.setCellGridVisible(!this.cellGridVisible); }

    /** Set 16x16 block grid visibility. */
    setBlockGridVisible(visible) {
        this.blockGridVisible = visible;
        this._updateCanvasVisibility();
        this.render();
        this._emitVisibility();
    }

    toggleBlockGrid() { this.setBlockGridVisible(!this.blockGridVisible); }

    /** Is the primary (cell) grid visible? */
    isVisible() {
        return this.cellGridVisible;
    }

    /**
     * Resize all overlay canvases (mode change / future non-256×192 modes).
     * @param {number} width - New width in ZX pixels
     * @param {number} height - New height in ZX pixels
     */
    resize(width, height) {
        if (this.functionPreviewCanvas) {
            this.functionPreviewCanvas.width  = width;
            this.functionPreviewCanvas.height = height;
        }
        if (this.compositePreviewCanvas) {
            this.compositePreviewCanvas.width  = width;
            this.compositePreviewCanvas.height = height;
        }
        if (this.cursorCanvas) {
            this.cursorCanvas.width  = width;
            this.cursorCanvas.height = height;
        }
        if (this.pointerCanvas) {
            this.pointerCanvas.width  = width;
            this.pointerCanvas.height = height;
        }
        this._updateGridLayout(this._scale());
        this.render();
    }

    /**
     * Set zoom level (percent). Normally arrives via EVENTS.CANVAS_ZOOM.
     * @param {number} zoom
     */
    setZoom(zoom) {
        this.zoom = zoom;
        this._updateGridLayout(this._scale());
        this._updateCanvasVisibility();  // 1×1 pixel grid only shows at ≥400%
        this.render();
    }

    /** Clear the function preview canvas. */
    clearFunctionPreview() {
        if (this.functionPreviewCtx && this.functionPreviewCanvas) {
            this.functionPreviewCtx.clearRect(0, 0, this.functionPreviewCanvas.width, this.functionPreviewCanvas.height);
        }
    }

    /** Clear the composite preview canvas. */
    clearCompositePreview() {
        if (this.compositePreviewCtx && this.compositePreviewCanvas) {
            this.compositePreviewCtx.clearRect(0, 0, this.compositePreviewCanvas.width, this.compositePreviewCanvas.height);
        }
    }

    /**
     * Draw the text caret (Type on canvas) on the cursor layer: the given picture pixels, in the overlay outline colour with a
     * dark edge, so it can be seen on any colour. An empty list just takes it down (the blink's off half).
     * @param {Array<{x:number,y:number}>} pixels
     */
    drawCaret(pixels) {
        if (!this._initialized || !this.cursorCtx || !this.cursorCanvas) return;
        const ctx = this.cursorCtx;
        ctx.clearRect(0, 0, this.cursorCanvas.width, this.cursorCanvas.height);
        if (!pixels || !pixels.length) return;
        ctx.fillStyle = '#000';
        for (const p of pixels) {
            if (p.x < 0 || p.y < 0 || p.x >= ZX_SPECTRUM.WIDTH || p.y >= ZX_SPECTRUM.HEIGHT) continue;
            ctx.fillRect(p.x - 0.25, p.y - 0.25, 1.5, 1.5);
        }
        ctx.fillStyle = '#fff';
        for (const p of pixels) {
            if (p.x < 0 || p.y < 0 || p.x >= ZX_SPECTRUM.WIDTH || p.y >= ZX_SPECTRUM.HEIGHT) continue;
            ctx.fillRect(p.x, p.y, 1, 1);
        }
    }

    /** Clear the cursor-layer canvas (tool chrome: handles). */
    clearCursorOverlay() {
        if (this.cursorCtx && this.cursorCanvas) {
            this.cursorCtx.clearRect(0, 0, this.cursorCanvas.width, this.cursorCanvas.height);
        }
    }

    /**
     * Clear the pointer layer - the tool's mark standing in for the pointer.
     *
     * Deliberately NOT part of clearPreview() below: the mark belongs to the
     * INPUT layer (InputHandler decides when a pointer is over the picture),
     * not to whichever tool happens to be previewing. A tool taking its own
     * preview down must not take the pointer with it.
     */
    clearPointerOverlay() {
        this._mark = null;
        if (this.pointerCtx && this.pointerCanvas) {
            this.pointerCtx.clearRect(0, 0, this.pointerCanvas.width, this.pointerCanvas.height);
        }
    }

    /**
     * Clear all preview canvases. Includes the cursor layer, so a tool that
     * puts handles up (ToolBase.clearPreview on deactivate / commit) takes
     * them down by the same one call — no separate teardown to forget.
     */
    clearPreview() {
        this.clearFunctionPreview();
        this.clearCompositePreview();
        this.clearCursorOverlay();
    }

    /**
     * Draw a preview from an array of pixel coordinates on the function preview canvas.
     * @param {Array<{x: number, y: number}>} pixels
     * @param {string} [color] - defaults to the --overlay-outline token
     */
    drawPreviewPixels(pixels, color) {
        if (!this._initialized) return;

        const ctx = this.functionPreviewCtx || this.compositePreviewCtx;
        const canvas = this.functionPreviewCanvas || this.compositePreviewCanvas;
        if (!ctx || !canvas) return;

        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (!pixels || pixels.length === 0) return;

        ctx.fillStyle = color || this._overlayColors.outline;

        for (let i = 0; i < pixels.length; i++) {
            const p = pixels[i];
            if (p.x >= 0 && p.x < ZX_SPECTRUM.WIDTH && p.y >= 0 && p.y < ZX_SPECTRUM.HEIGHT) {
                ctx.fillRect(p.x, p.y, 1, 1);
            }
        }
    }

    /**
     * The pixels of a tool's mark and the colour of each: the BOUNDARY of the
     * footprint (MaskOps.boundaryPoints), so a size-32 disc is a ring rather
     * than 800 opaque pixels hiding the artwork being aimed at, while a size-1
     * or size-2 brush - all boundary - shows every pixel. Each takes the colour
     * it will be left in (PixelDrawRoutine.markColours); where there is no
     * colour to promise it takes the --overlay-outline-brush token. One rule
     * for both ways a mark is shown, the hardware cursor and the pointer
     * canvas, so the two cannot disagree.
     * @private
     */
    _markPoints(pixels, colourAt) {
        if (!pixels || pixels.length === 0) return [];
        const edge = MaskOps.boundaryPoints(pixels, ZX_SPECTRUM.WIDTH, ZX_SPECTRUM.HEIGHT);
        const fallback = this._overlayColors.outlineBrush;
        const out = new Array(edge.length);
        for (let i = 0; i < edge.length; i++) {
            out[i] = { x: edge[i].x, y: edge[i].y,
                colour: (colourAt && colourAt(edge[i].x, edge[i].y)) || fallback };
        }
        return out;
    }

    /**
     * Draw a tool's mark on the pointer canvas (#pointer-canvas, z 500). This
     * is the FALLBACK for a tool whose mark is its pointer - used only where
     * the hardware brush cursor cannot be (brushCursor) - and the normal path
     * for a tool whose mark is not its pointer. Exact, but drawn by the app,
     * so it reaches the screen a refresh after the pen.
     *
     * @param {Array<{x: number, y: number}>} pixels - the tool's footprint
     * @param {function(number, number): (string|null)} [colourAt]
     */
    drawFootprintOutline(pixels, colourAt) {
        if (!this._initialized) return;

        const ctx = this.pointerCtx || this.functionPreviewCtx;
        const canvas = this.pointerCanvas || this.functionPreviewCanvas;
        if (!ctx || !canvas) return;

        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const points = this._markPoints(pixels, colourAt);
        this._mark = points.length ? { via: 'canvas', points } : null;

        // Grouped so each colour sets fillStyle once.
        const groups = new Map();
        for (let i = 0; i < points.length; i++) {
            let list = groups.get(points[i].colour);
            if (!list) groups.set(points[i].colour, (list = []));
            list.push(points[i]);
        }
        for (const [colour, list] of groups) {
            ctx.fillStyle = colour;
            for (let i = 0; i < list.length; i++) ctx.fillRect(list[i].x, list[i].y, 1, 1);
        }
    }

    /**
     * The tool's mark AS the system pointer: the same pixels in the same
     * colours, rendered into a cursor image at the current zoom, so the
     * operating system moves it with the pen and it never trails. One brush
     * pixel is one canvas pixel at every zoom (the artist's rule, 2026-09-16).
     *
     * Returns null where Chrome would refuse the image - wider or taller than
     * its 128 DIP cap, or not wholly inside the window - and the caller then
     * draws the mark on the pointer canvas instead. Geometry and both limits
     * are CursorImage's (pure, Node-tested); this only renders and caches.
     *
     * @param {Array<{x:number,y:number}>} pixels - the tool's footprint
     * @param {function(number, number): (string|null)} colourAt
     * @param {{fx:number, fy:number, clientX:number, clientY:number}} at -
     *   the pointer in fractional picture pixels and in canvas-frame client px
     * @returns {string|null} a CSS cursor value
     */
    brushCursor(pixels, colourAt, at) {
        if (!this._initialized || !window.CursorImage || !pixels || !pixels.length) return null;
        const scale = CanvasSystem.getScale();
        const dpr = this._frameDpr();
        // Too big for Chrome is known from the footprint's bounds alone; stop
        // before the colours are worked out, because the caller works them
        // out again for the fallback.
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (let i = 0; i < pixels.length; i++) {
            const q = pixels[i];
            if (q.x < minX) minX = q.x;
            if (q.x > maxX) maxX = q.x;
            if (q.y < minY) minY = q.y;
            if (q.y > maxY) maxY = q.y;
        }
        const cell = Math.max(1, Math.round(scale * dpr)) / dpr;
        if ((maxX - minX + 1) * cell > CursorImage.MAX_DIP ||
            (maxY - minY + 1) * cell > CursorImage.MAX_DIP) return null;
        const points = this._markPoints(pixels, colourAt);
        const plan = CursorImage.plan(points, scale, dpr);
        if (!plan || !plan.fits) return null;

        let url = this._cursorImages.get(plan.key);
        if (url) {
            this._cursorImages.delete(plan.key);         // most recent last
        } else {
            url = this._renderCursorImage(plan, points);
            if (this._cursorImages.size >= 64) {
                this._cursorImages.delete(this._cursorImages.keys().next().value);
            }
        }
        this._cursorImages.set(plan.key, url);

        this._cursorPlan = { plan, url, scale, dpr };
        const value = this.moveBrushCursor(at);
        if (value) {
            this.clearPointerOverlay();
            this._mark = { via: 'cursor', points };
        }
        return value;
    }

    /**
     * Re-seat the current brush cursor for a pointer that moved within the
     * same canvas pixel: the image is unchanged, only the hotspot moves, so
     * the image's grid stays on the canvas grid.
     * @param {{fx:number, fy:number, clientX:number, clientY:number}} at
     * @returns {string|null} a CSS cursor value, or null if it no longer fits
     */
    moveBrushCursor(at) {
        const c = this._cursorPlan;
        if (!c || !at) return null;
        const hot = CursorImage.hotspot(c.plan, at.fx, at.fy, c.scale);
        if (!hot) return null;
        const frame = CanvasSystem.iframe;
        if (!frame) return null;
        const box = frame.getBoundingClientRect();
        const topX = box.left + frame.clientLeft + at.clientX;
        const topY = box.top + frame.clientTop + at.clientY;
        const root = document.documentElement;
        if (!CursorImage.insideViewport(c.plan, hot, topX, topY, root.clientWidth, root.clientHeight)) {
            return null;
        }
        return CursorImage.cssValue(c.url, c.dpr, hot);
    }

    /**
     * What the mark currently shows and how - for tests, which cannot see a
     * system cursor. null when no mark is up.
     * @returns {{via: string, points: Array<{x:number,y:number,colour:string}>}|null}
     */
    markPixels() {
        return this._mark || null;
    }

    /** Device pixel ratio of the canvas frame. @private */
    _frameDpr() {
        const doc = CanvasSystem.getIframeDocument();
        const win = doc && doc.defaultView;
        return (win && win.devicePixelRatio) || window.devicePixelRatio || 1;
    }

    /** One cell of device pixels per canvas pixel, no smoothing. @private */
    _renderCursorImage(plan, points) {
        const canvas = Helpers.createCanvas(plan.devW, plan.devH);
        const ctx = canvas.getContext('2d');
        const cell = plan.cellDev;
        for (let i = 0; i < points.length; i++) {
            const p = points[i];
            ctx.fillStyle = p.colour;
            ctx.fillRect((p.x - plan.minX) * cell, (p.y - plan.minY) * cell, cell, cell);
        }
        return canvas.toDataURL('image/png');
    }

    /**
     * Draw drag handles on the function preview canvas — the grab markers a
     * tool puts on the artwork (the bezier curve's anchors and control points).
     *
     * Two things make a marker findable on a picture whose colours we do not
     * control, and a single-colour dot has neither: CONTRAST and SHAPE. Every
     * marker is therefore painted twice — a body in --overlay-handle-bg over a
     * one-pixel skirt in --overlay-handle-stroke, which are opposites in every
     * theme, so whichever the artwork resembles the other still reads. And the
     * kinds differ in outline, the vector-editor convention: an anchor is a
     * SQUARE (a point on the curve), a control a DIAMOND (a point that only
     * pulls it). The dragged one takes --overlay-rotation-handle, the same
     * "this is the live one" colour the transform handles use.
     *
     * `radius` is the caller's, in ZX pixels: the tool sizes it against the
     * zoom so the marker stays roughly one on-screen size (see BezierTool
     * ._handleRadius) instead of becoming a 40-pixel slab at 800%.
     *
     * @param {Array<{x: number, y: number, radius: number, kind: string,
     *                active: boolean}>} handles - kind: 'anchor' | 'control'
     * @param {Array<{x: number, y: number}>} [linkPixels] - rasterized guide
     *        lines (anchor -> its control), drawn as a two-tone dash so they
     *        read over ink and paper alike
     */
    drawHandles(handles, linkPixels) {
        if (!this._initialized) return;

        // The cursor layer, NOT the preview canvases: the composite preview
        // (z 150) carries the curve itself, so handles drawn below it would be
        // struck through by the very line they steer.
        const ctx = this.cursorCtx || this.functionPreviewCtx;
        const canvas = this.cursorCanvas || this.functionPreviewCanvas;
        if (!ctx || !canvas) return;

        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (!handles || handles.length === 0) return;

        const body = this._overlayColors.handleBg;
        const edge = this._overlayColors.handleStroke;
        const hot  = this._overlayColors.rotationHandle;

        // Guide lines first — the markers sit on top of their own ends.
        if (linkPixels && linkPixels.length) {
            for (let i = 0; i < linkPixels.length; i++) {
                const p = linkPixels[i];
                if (p.x < 0 || p.x >= ZX_SPECTRUM.WIDTH || p.y < 0 || p.y >= ZX_SPECTRUM.HEIGHT) continue;
                ctx.fillStyle = (i & 2) ? edge : body;   // 2 on, 2 off
                ctx.fillRect(p.x, p.y, 1, 1);
            }
        }

        for (const h of handles) {
            const r = Math.max(1, Math.round(h.radius || 1));
            const fill = h.active ? hot : body;
            if (h.kind === 'control') {
                this._fillDiamond(ctx, h.x, h.y, r + 1, edge);
                this._fillDiamond(ctx, h.x, h.y, r, fill);
            } else if (h.kind === 'rotate') {
                // the turn knob is a round disc, so it reads as different from the square point handles
                this._fillDisc(ctx, h.x, h.y, r + 1, edge);
                this._fillDisc(ctx, h.x, h.y, r, fill);
            } else {
                ctx.fillStyle = edge;
                ctx.fillRect(h.x - r - 1, h.y - r - 1, 2 * r + 3, 2 * r + 3);
                ctx.fillStyle = fill;
                ctx.fillRect(h.x - r, h.y - r, 2 * r + 1, 2 * r + 1);
            }
        }
    }

    /** Solid disc of radius r, row by row (crisp at any size). @private */
    _fillDisc(ctx, cx, cy, r, color) {
        ctx.fillStyle = color;
        for (let dy = -r; dy <= r; dy++) {
            const half = Math.floor(Math.sqrt(r * r - dy * dy) + 0.5);
            ctx.fillRect(cx - half, cy + dy, 2 * half + 1, 1);
        }
    }

    /** Solid diamond of radius r, row by row (crisp at any size). @private */
    _fillDiamond(ctx, cx, cy, r, color) {
        ctx.fillStyle = color;
        for (let dy = -r; dy <= r; dy++) {
            const half = r - Math.abs(dy);
            ctx.fillRect(cx - half, cy + dy, 2 * half + 1, 1);
        }
    }

    /**
     * Compositor-accurate preview for any drawing operation.
     * Simulates the operation already applied to the active layer, then runs the
     * same compositor logic as composeCellToCanvas() over every affected cell.
     * Accepts Array<{x,y}> or Set<"x,y"> for both pixel lists.
     * @param {Array|Set} inkPixels - pixels that will be set to ink
     * @param {Array|Set} erasePixels - pixels that will be cleared to paper
     */
    drawCompositorPreview(inkPixels, erasePixels) {
        if (!this._initialized) return;
        const ctx = this.compositePreviewCtx;
        const canvas = this.compositePreviewCanvas;
        if (!ctx || !canvas) return;

        const pending = this.newPixelMarks();
        const put = (list, value) => {
            if (!list) return;
            for (const p of list) {
                if (typeof p === 'string') {
                    const c = p.indexOf(',');
                    pending.mark(parseInt(p.slice(0, c), 10), parseInt(p.slice(c + 1), 10), value);
                } else {
                    pending.mark(p.x, p.y, value);
                }
            }
        };
        put(inkPixels, 1);
        put(erasePixels, 2);

        this._renderCompositorPreview(ctx, canvas, pending,
            ColorManager.getCurrentSelection(), LayerManager.currentLayerIndex);
    }

    /**
     * A blank set of pending writes for drawMarksPreview, one byte a picture
     * pixel: mark(x, y, 1) for an ink write, mark(x, y, 2) for a paper (erase)
     * write; the first mark on a pixel stands. It keeps the cells it touched,
     * so the preview visits only those. Numbers, not "x,y" strings: a
     * full-screen gradient built and looked up some 49,000 of those strings
     * on every redraw, half of its preview's time (profiled 2026-10-26).
     * @returns {{marks: Uint8Array, cells: number[], mark: function(number, number, number)}}
     *   cells are cy * GRID_COLS + cx
     */
    newPixelMarks() {
        const W = ZX_SPECTRUM.WIDTH;
        const cellW = ZX_SPECTRUM.CELL_WIDTH, cellH = ZX_SPECTRUM.CELL_HEIGHT, cols = ZX_SPECTRUM.GRID_COLS;
        const marks = new Uint8Array(W * ZX_SPECTRUM.HEIGHT);
        const cellSeen = new Uint8Array(cols * ZX_SPECTRUM.GRID_ROWS);
        const cells = [];
        return {
            marks,
            cells,
            mark(x, y, value) {
                if (!Validators.isValidPixelCoord(x, y)) return;
                const k = y * W + x;
                if (!marks[k]) marks[k] = value;
                const c = Math.floor(y / cellH) * cols + Math.floor(x / cellW);
                if (!cellSeen[c]) { cellSeen[c] = 1; cells.push(c); }
            }
        };
    }

    /**
     * Preview pending writes made with newPixelMarks, with an explicit colour
     * selection and layer (the gradient's).
     * @param {Object} pending - from newPixelMarks
     * @param {Object} colorSelection
     * @param {number} activeLayerIndex
     */
    drawMarksPreview(pending, colorSelection, activeLayerIndex) {
        if (!this._initialized) return;
        const ctx = this.compositePreviewCtx;
        const canvas = this.compositePreviewCanvas;
        if (!ctx || !canvas) return;
        this._renderCompositorPreview(ctx, canvas, pending, colorSelection, activeLayerIndex);
    }

    /**
     * Shared preview used by both drawCompositorPreview and drawMarksPreview.
     *
     * It does not reimplement the drawing rules: it SIMULATES the pending
     * write through the real gate (PixelDrawRoutine.simulateCell) and asks the
     * real compositor how the page would then show it
     * (LayerManager.previewCellColours). So the preview follows the draw mode,
     * the "use existing" boxes, Bright and Flash, the indexed Next modes, the
     * GigaScreen blend and the FLASH phase for free - all of which it used to
     * ignore, showing a Normal stroke in the rail's colours whatever was
     * actually about to happen (2026-09-16).
     * @private
     */
    _renderCompositorPreview(ctx, canvas, pending, colorSelection, activeLayerIndex) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (pending.cells.length === 0) return;

        const cellW = ZX_SPECTRUM.CELL_WIDTH;
        const cellH = ZX_SPECTRUM.CELL_HEIGHT;
        const cols = ZX_SPECTRUM.GRID_COLS;
        const W = ZX_SPECTRUM.WIDTH;
        const marks = pending.marks;
        const layer = LayerManager.layers[activeLayerIndex];
        if (!layer) return;
        // The modes the tools really commit with: left button for the ink
        // list, right button for the erase list.
        const inkMode = PixelDrawRoutine.resolveUserMode(true);
        const paperMode = PixelDrawRoutine.resolveUserMode(false);

        // The pending writes that fall inside each cell, in the tools' own
        // terms: which pixel, and which button's mode. One set of write
        // objects serves every cell - they are read only while their cell is
        // simulated, and a big shape has 100,000 of them on every redraw.
        const cored = PixelDrawRoutine.hasColourCore();
        const pool = [];
        const writes = [];
        const writesOf = (c) => {
            const baseX = (c % cols) * cellW;
            const baseY = Math.floor(c / cols) * cellH;
            writes.length = 0;
            for (let row = 0; row < cellH; row++) {
                const line = (baseY + row) * W + baseX;
                for (let col = 0; col < cellW; col++) {
                    const m = marks[line + col];
                    if (!m) continue;
                    const wanted = m === 1 ? inkMode : paperMode;
                    // Under a colour core the pixels outside it keep their dot but
                    // not their colours: the same rule the commit applies.
                    const kept = cored
                        ? PixelDrawRoutine.classifyCore(baseX + col, baseY + row, wanted, colorSelection) : null;
                    if (cored && kept === null) continue;
                    const w = pool[writes.length] || (pool[writes.length] = {});
                    w.localX = col;
                    w.localY = row;
                    w.mode = cored ? kept.mode : wanted;
                    w.sel = cored && kept.sel !== colorSelection ? kept.sel : undefined;
                    writes.push(w);
                }
            }
            return writes;
        };
        this._paintCellWrites(ctx, pending.cells, writesOf, layer, colorSelection);
    }

    /**
     * Preview an explicit list of writes - the stamp write plan, with a mode (and maybe colours) of its own for each pixel -
     * exactly as the commit would leave the picture. Used by Type on canvas, whose text is not a layer.
     * @param {Array<{x:number,y:number,mode:number,sel:Object}>} writes - picture pixels
     * @param {number} activeLayerIndex - the layer the writes would land on
     */
    drawWritesPreview(writes, activeLayerIndex) {
        if (!this._initialized) return;
        const ctx = this.compositePreviewCtx;
        const canvas = this.compositePreviewCanvas;
        if (!ctx || !canvas) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const layer = LayerManager.layers[activeLayerIndex];
        if (!layer || !writes || !writes.length) return;
        const cellW = ZX_SPECTRUM.CELL_WIDTH, cellH = ZX_SPECTRUM.CELL_HEIGHT;
        const cellWrites = new Map();
        for (const w of writes) {
            const key = Math.floor(w.y / cellH) * ZX_SPECTRUM.GRID_COLS + Math.floor(w.x / cellW);
            let list = cellWrites.get(key);
            if (!list) { list = []; cellWrites.set(key, list); }
            list.push({ localX: w.x % cellW, localY: w.y % cellH, mode: w.mode, sel: w.sel });
        }
        this._paintCellWrites(ctx, [...cellWrites.keys()], (c) => cellWrites.get(c), layer, ColorManager.getCurrentSelection());
    }

    /**
     * Paint the cells' result of simulating their writes: one buffer, one putImageData, whatever the pixel count.
     * @param {number[]} cells - the cells touched, as cy * GRID_COLS + cx
     * @param {function(number): Array} writesOf - a cell's [{localX, localY, mode, sel}], good until the next call
     * @private
     */
    _paintCellWrites(ctx, cells, writesOf, layer, colorSelection) {
        const cellW = ZX_SPECTRUM.CELL_WIDTH;
        const cellH = ZX_SPECTRUM.CELL_HEIGHT;
        const cols = ZX_SPECTRUM.GRID_COLS;

        // Every touched pixel is written straight into one RGBA buffer and
        // painted with a single putImageData, instead of a fillStyle+fillRect
        // pair per pixel. A full-canvas gradient preview used to issue tens
        // of thousands of canvas-API calls on every pointermove; this issues
        // one, regardless of how many pixels are affected. The buffer only
        // spans the bounding box of the cells - cells inside the box but
        // not in the set are left at alpha 0 (transparent), matching the old
        // behaviour of simply never drawing them (the clearRect above already
        // cleared that area).
        let minCX = Infinity, minCY = Infinity, maxCX = -Infinity, maxCY = -Infinity;
        for (const key of cells) {
            const cellX = key % cols;
            const cellY = Math.floor(key / cols);
            if (cellX < minCX) minCX = cellX;
            if (cellX > maxCX) maxCX = cellX;
            if (cellY < minCY) minCY = cellY;
            if (cellY > maxCY) maxCY = cellY;
        }

        const bboxX = minCX * cellW;
        const bboxY = minCY * cellH;
        const bboxW = (maxCX - minCX + 1) * cellW;
        const bboxH = (maxCY - minCY + 1) * cellH;
        const imgData = ctx.createImageData(bboxW, bboxH);
        const buf = imgData.data;

        for (const key of cells) {
            const cellX = key % cols;
            const cellY = Math.floor(key / cols);
            const baseX = cellX * cellW;
            const baseY = cellY * cellH;

            const simulated = PixelDrawRoutine.simulateCell(
                layer, cellX, cellY, writesOf(key), colorSelection);
            const colours = LayerManager.previewCellColours(
                cellX, cellY, layer, simulated);

            // Write every pixel of the cell straight into the shared buffer —
            // fully opaque, pixel-perfect match of final canvas.
            const cellOffX = baseX - bboxX;
            const cellOffY = baseY - bboxY;
            for (let row = 0; row < cellH; row++) {
                const py = cellOffY + row;
                for (let col = 0; col < cellW; col++) {
                    const rgb = colours[row * cellW + col];
                    const idx = (py * bboxW + cellOffX + col) * 4;
                    buf[idx]     = rgb[0];
                    buf[idx + 1] = rgb[1];
                    buf[idx + 2] = rgb[2];
                    buf[idx + 3] = 255;
                }
            }
        }

        ctx.putImageData(imgData, bboxX, bboxY);
    }

    /** Function preview context (for tools that need direct access). */
    getFunctionPreviewContext() {
        return this.functionPreviewCtx;
    }

    /** Composite preview context (for tools that need direct access). */
    getCompositePreviewContext() {
        return this.compositePreviewCtx;
    }

    /**
     * Mark the edge of the floating stamp, or take the mark away when nothing
     * floats. The stamp itself is in the picture already (SelectionService
     * draws there what placing it would leave), so the mark must not touch it:
     * it is an element in the grid wrapper, sized in screen pixels and drawn
     * just OUTSIDE the stamp's box - one dark line and one light, still, the
     * same weight at every zoom (#stamp-edge in index.html).
     * @private
     */
    _placeStampEdge() {
        const el = this._stampEdge;
        if (!el) return;
        const fp = window.SelectionService ? SelectionService.floatingPaste : null;
        let sig = '';
        if (fp) {
            const s = this._scale();
            // Rounded outwards, so a fractional zoom cannot bring a line in over the stamp
            const left = Math.floor(fp.x * s), top = Math.floor(fp.y * s);
            sig = [left, top, Math.ceil((fp.x + fp.width) * s) - left, Math.ceil((fp.y + fp.height) * s) - top].join('px,') + 'px';
        }
        if (sig === this._stampEdgeSig) return;
        this._stampEdgeSig = sig;
        el.style.display = fp ? 'block' : 'none';
        if (fp) [el.style.left, el.style.top, el.style.width, el.style.height] = sig.split(',');
    }

    /**
     * Render the selection overlay (stamp edge or selection border).
     * Called on EVENTS.CANVAS_RENDER.
     * @private
     */
    _renderSelectionOverlay() {
        if (!this._initialized) return;
        this._placeStampEdge();

        // This runs on EVERY frame that had a dirty cell, for as long as a
        // selection exists - which includes the whole time an artist draws
        // inside one (the clip/frisket modes). The work it does is not small:
        // measured 2026-08-29, one pass over a quarter-canvas selection cost
        // 0.469 ms, against 0.200 ms for a FULL recompose of the same canvas.
        // Almost all of it is repeated for nothing, because the marks being
        // drawn do not move the selection.
        //
        // So the overlay is redrawn only when something it actually depends
        // on has changed. The signature is compared, not the pixels: the
        // selection canvas is written from this method alone, so no other
        // code can invalidate the cached image behind us - verified by grep
        // over js/ before this was added, and the reason to check again
        // before giving anything else a handle on `selectionCtx`.
        const sig = this._selectionOverlaySignature();
        if (sig !== null && sig === this._lastSelectionSig) return;
        this._lastSelectionSig = sig;

        // A floating stamp has its own edge mark (_placeStampEdge), and no selection shows meanwhile
        if (!window.SelectionService || SelectionService.isFloating() || !SelectionService.hasSelection()) {
            this._clearSelectionCanvas();
            return;
        }

        const sel = SelectionService.getSelection();
        if (!sel) { this._clearSelectionCanvas(); return; }

        this._drawSelectionBorder(this.selectionCtx, sel.x, sel.y, sel.width, sel.height, sel.mask);
    }

    /**
     * A compact description of everything the selection overlay's appearance
     * depends on: which of the three states it is in, the geometry of the
     * selection, the identity of any mask (masks are rebuilt rather
     * than edited in place), the theme colour it strokes with, and the canvas
     * size. Any change to any of those changes the string.
     *
     * Returns null to mean "cannot be summarised - always redraw", which is
     * the safe answer whenever the state is not one of the three known ones.
     * @returns {string|null}
     * @private
     */
    _selectionOverlaySignature() {
        const S = window.SelectionService;
        if (!S) return null;

        const canvas = this.selectionCanvas;
        const chrome = canvas
            ? `${canvas.width}x${canvas.height}:${this._overlayColors.selectionBorder}:${this._dimAlpha}`
            : 'nocanvas';

        if (S.isFloating()) return 'float:' + chrome;

        if (!S.hasSelection()) return 'none:' + chrome;

        const sel = S.getSelection();
        if (!sel) return 'none:' + chrome;

        // The mask is identified rather than hashed: SelectionService replaces
        // it on every change (setSelection builds a fresh object), so identity
        // moves whenever the shape does. `_maskIds` keeps the mapping small
        // and stable without holding the masks alive any longer than the
        // selection does.
        return `sel:${sel.x},${sel.y},${sel.width},${sel.height}:` +
               `${sel.mask ? this._maskId(sel.mask) : 0}:${chrome}`;
    }

    /**
     * A small stable number for a mask object, for use in the overlay
     * signature. Uses a WeakMap so a discarded mask is collectable.
     * @param {Object} mask
     * @returns {number}
     * @private
     */
    _maskId(mask) {
        if (!this._maskIds) { this._maskIds = new WeakMap(); this._maskSeq = 0; }
        let id = this._maskIds.get(mask);
        if (id === undefined) { id = ++this._maskSeq; this._maskIds.set(mask, id); }
        return id;
    }

    /**
     * Force the next _renderSelectionOverlay to redraw regardless of its
     * signature. For anything that changes the overlay's appearance without
     * changing the selection itself - a theme swap, a resize, a mask edited
     * in place.
     */
    invalidateSelectionOverlay() {
        this._lastSelectionSig = null;
    }

    /** @private */
    _clearSelectionCanvas() {
        if (this.selectionCtx && this.selectionCanvas) {
            this.selectionCtx.clearRect(0, 0, this.selectionCanvas.width, this.selectionCanvas.height);
        }
    }

    /**
     * Draw a drag-in-progress selection preview on the function-preview canvas.
     * Shows ink pixels from all visible layers ORed together as a translucent
     * highlight, plus a solid border — no layer colour data is altered. Same
     * plain-line style as the committed selection (_drawSelectionBorder), so
     * nothing changes look when the drag ends.
     * Called directly by SelectionTool.onPointerMove().
     * @param {number} x @param {number} y @param {number} w @param {number} h
     */
    drawSelectionPreview(x, y, w, h) {
        if (!this._initialized) return;
        const ctx = this.functionPreviewCtx;
        const canvas = this.functionPreviewCanvas;
        if (!ctx || !canvas) return;

        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (w <= 0 || h <= 0) return;

        const cellW = ZX_SPECTRUM.CELL_WIDTH;
        const cellH = ZX_SPECTRUM.CELL_HEIGHT;
        const layers = LayerManager.layers;
        const fill = this._overlayColors.selectionFill;

        // Highlight ink pixels from all visible non-background layers. Each
        // cell's rows are ORed across the layers once - not every layer per
        // pixel - into a byte mask, and the mask is drawn in one go and then
        // tinted: this runs on every move of a marquee drag, and a pixel-by-
        // pixel fillRect over a busy full canvas was tens of thousands of
        // draw calls a move. Tinting with source-in over the just-cleared
        // canvas leaves exactly what a fillRect of `fill` per pixel did.
        const x0 = Math.max(0, x), y0 = Math.max(0, y);
        const x1 = Math.min(ZX_SPECTRUM.WIDTH, x + w), y1 = Math.min(ZX_SPECTRUM.HEIGHT, y + h);
        if (x1 > x0 && y1 > y0) {
            const mw = x1 - x0, mh = y1 - y0;
            const mask = this._selectionPreviewMask();
            const stride = mask.image.width;
            const d = mask.image.data;
            d.fill(0, 0, mh * stride * 4);

            const drawLayers = [];
            for (let i = 1; i < layers.length; i++) {
                if (layers[i].visible && !layers[i].isStamp) drawLayers.push(layers[i]);
            }

            let any = false;
            const cells = [];
            for (let cellY = Math.floor(y0 / cellH); cellY <= Math.floor((y1 - 1) / cellH); cellY++) {
                for (let cellX = Math.floor(x0 / cellW); cellX <= Math.floor((x1 - 1) / cellW); cellX++) {
                    cells.length = 0;
                    for (let i = 0; i < drawLayers.length; i++) {
                        const cell = drawLayers[i].getCell(cellX, cellY);
                        if (cell && cell.altered) cells.push(cell);
                    }
                    if (!cells.length) continue;

                    const baseX = cellX * cellW, baseY = cellY * cellH;
                    // This cell's share of the rectangle.
                    const px0 = Math.max(x0, baseX);
                    const py0 = Math.max(y0, baseY);
                    const px1 = Math.min(x1, baseX + cellW);
                    const py1 = Math.min(y1, baseY + cellH);
                    for (let py = py0; py < py1; py++) {
                        const localY = py - baseY;
                        let row = 0;
                        for (let i = 0; i < cells.length; i++) row |= cells[i].pixels[localY];
                        if (!row) continue;
                        for (let px = px0; px < px1; px++) {
                            if ((row >> (cellW - 1 - (px - baseX))) & 1) {
                                d[((py - y0) * stride + (px - x0)) * 4 + 3] = 255;
                                any = true;
                            }
                        }
                    }
                }
            }

            if (any) {
                mask.ctx.putImageData(mask.image, 0, 0, 0, 0, mw, mh);
                ctx.drawImage(mask.canvas, 0, 0, mw, mh, x0, y0, mw, mh);
                ctx.save();
                ctx.globalCompositeOperation = 'source-in';
                ctx.fillStyle = fill;
                ctx.fillRect(x0, y0, mw, mh);
                ctx.restore();
            }
        }

        // Solid border (see the doc comment above for why it isn't dashed).
        ctx.save();
        ctx.strokeStyle = this._overlayColors.selectionBorder;
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
        ctx.restore();
    }

    /**
     * The marquee preview's scratch mask: an offscreen canvas and ImageData
     * the size of the picture, made once per screen mode and reused for every
     * move of every drag (the drag's rectangle changes size on nearly every
     * move, so a mask sized to it would be reallocated each time).
     * @private
     * @returns {{canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, image: ImageData}}
     */
    _selectionPreviewMask() {
        const W = ZX_SPECTRUM.WIDTH, H = ZX_SPECTRUM.HEIGHT;
        let m = this._previewMask;
        if (!m || m.image.width !== W || m.image.height !== H) {
            const canvas = Helpers.createCanvas(W, H);
            const maskCtx = canvas.getContext('2d');
            m = this._previewMask = { canvas, ctx: maskCtx, image: maskCtx.createImageData(W, H) };
        }
        return m;
    }

    /**
     * Draw the selection border, rectangular or masked. A rectangular
     * selection (`mask` omitted) is treated as fully selected within (w, h) —
     * same boundary-tracing renderer either way, so a plain marquee and a
     * lasso/ellipse selection share one crisp outline style instead of
     * two independently-drifting ones. Solid line, no dash, no animation —
     * matches the drag-in-progress preview, so committing a selection stays
     * one continuous look instead of jumping into a crawling marquee.
     * @param {boolean[][]} [mask] - Row-major mask relative to (x,y); omit for a solid rect
     * @private
     */
    _drawSelectionBorder(ctx, x, y, w, h, mask) {
        const canvas = this.selectionCanvas;
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        const isSelected = mask
            ? (rx, ry) => { const row = mask[ry]; return !!row && !!row[rx]; }
            : () => true;

        // Dim overlay — transparent where selected.
        // Reuse a cached ImageData to avoid a full-canvas allocation every frame.
        if (!this._selectionImageData ||
                this._selectionImageData.width  !== canvas.width ||
                this._selectionImageData.height !== canvas.height) {
            this._selectionImageData = ctx.createImageData(canvas.width, canvas.height);
        }
        const imgData = this._selectionImageData;
        const d = imgData.data;
        d.fill(0);
        const dimAlpha = this._dimAlpha;
        for (let i = 3; i < d.length; i += 4) d[i] = dimAlpha;
        for (let ry = 0; ry < h; ry++) {
            for (let rx = 0; rx < w; rx++) {
                if (!isSelected(rx, ry)) continue;
                const px = x + rx, py = y + ry;
                if (px >= 0 && px < canvas.width && py >= 0 && py < canvas.height) {
                    d[(py * canvas.width + px) * 4 + 3] = 0;
                }
            }
        }
        ctx.putImageData(imgData, 0, 0);

        this._strokeCrispOutline(ctx, x, y, w, h, isSelected);
    }

    /**
     * Trace and stroke the crisp per-pixel boundary of a selected region —
     * shared by the committed selection border and every live drag preview,
     * so nothing ever looks different once a drag ends. Each edge segment is
     * offset 0.5px into the boundary pixel's own row/column: a 1px stroke
     * centered on a bare integer coordinate straddles two pixel rows at 50%
     * opacity each, which reads as a soft blurred band once the canvas is
     * scaled up by zoom. Only ever draws axis-aligned segments (never a
     * diagonal), which is what keeps it free of antialiasing regardless of
     * the shape's true outline — see drawLassoPreview for why that matters.
     * @param {(rx: number, ry: number) => boolean} isSelected - predicate over region-local coords
     * @private
     */
    _strokeCrispOutline(ctx, x, y, w, h, isSelected) {
        ctx.beginPath();
        for (let ry = 0; ry < h; ry++) {
            for (let rx = 0; rx < w; rx++) {
                if (!isSelected(rx, ry)) continue;
                const px = x + rx, py = y + ry;
                if (ry === 0 || !isSelected(rx, ry - 1)) { ctx.moveTo(px, py + 0.5);     ctx.lineTo(px + 1, py + 0.5); }
                if (ry === h - 1 || !isSelected(rx, ry + 1)) { ctx.moveTo(px, py + 0.5); ctx.lineTo(px + 1, py + 0.5); }
                if (rx === 0 || !isSelected(rx - 1, ry)) { ctx.moveTo(px + 0.5, py);     ctx.lineTo(px + 0.5, py + 1); }
                if (rx === w - 1 || !isSelected(rx + 1, ry)) { ctx.moveTo(px + 0.5, py); ctx.lineTo(px + 0.5, py + 1); }
            }
        }
        ctx.save();
        ctx.strokeStyle = this._overlayColors.selectionBorder;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
    }

    /**
     * Draw a live lasso/ellipse selection preview on the function-preview
     * canvas during drag — exactly the pixels `path` itself passes through,
     * walked with the canonical Bresenham line (ToolBase.getLinePoints) and
     * filled directly. Never closed into a region: a freeform lasso path
     * isn't a loop until the artist releases (SelectionTool._rasterizeLasso
     * is what closes it, at commit), so treating it as one early — filling
     * it and tracing the fill's boundary, as an earlier version of this did
     * — drew a straight anchor line bridging the last point back to the
     * first, which is not anything the artist has actually traced yet. An
     * ellipse's outline polygon already loops back on itself (its last
     * point repeats the first), so the same open walk closes it correctly
     * too, with no separate case needed. A plain vector stroke along `path`
     * was tried before this and rejected: canvas always antialiases
     * diagonal segments regardless of pixel-centre offsets, so it looked
     * blurred; walking Bresenham pixels is what a freehand pencil stroke
     * does, and is crisp by construction.
     * @param {Array<{x,y}>} path - Current accumulated lasso path, or an
     *        ellipse's outline polygon
     */
    drawLassoPreview(path) {
        if (!this._initialized || path.length < 2) return;
        const ctx    = this.functionPreviewCtx;
        const canvas = this.functionPreviewCanvas;
        if (!ctx || !canvas) return;

        ctx.clearRect(0, 0, canvas.width, canvas.height);

        ctx.fillStyle = this._overlayColors.selectionBorder;
        for (let i = 1; i < path.length; i++) {
            const x0 = Math.round(path[i - 1].x), y0 = Math.round(path[i - 1].y);
            const x1 = Math.round(path[i].x),     y1 = Math.round(path[i].y);
            ToolBase.forEachLinePoint(x0, y0, x1, y1, (x, y) => {
                if (x >= 0 && x < canvas.width && y >= 0 && y < canvas.height) {
                    ctx.fillRect(x, y, 1, 1);
                }
            });
        }
    }

}

// Create singleton instance
/**
 * The alpha channel of a CSS colour string, as a 0-255 byte.
 *
 * Only the forms the overlay tokens actually use are parsed - rgba()/rgb()
 * and #RGBA/#RRGGBBAA - because a token that turns out to be something else
 * should fall back to the caller's default rather than silently render at
 * alpha 0 (an invisible veil reads as "the selection dim is broken", which is
 * worse than the wrong shade).
 * @param {string} color - CSS colour string
 * @param {number} fallback - alpha byte to use when none can be read
 * @returns {number} 0-255
 */
GridOverlayClass.alphaByteOf = function(color, fallback) {
    if (typeof color !== 'string') return fallback;

    const rgba = color.match(/rgba?\(([^)]+)\)/i);
    if (rgba) {
        const parts = rgba[1].split(/[,/]/).map((p) => p.trim());
        if (parts.length < 4) return 255;               // rgb() is opaque
        const a = parseFloat(parts[3]);
        if (!Number.isFinite(a)) return fallback;
        return Math.round(Helpers.clamp(a, 0, 1) * 255);
    }

    const hex = color.trim();
    if (hex[0] === '#') {
        if (hex.length === 5) return parseInt(hex[4] + hex[4], 16);   // #RGBA
        if (hex.length === 9) return parseInt(hex.slice(7, 9), 16);   // #RRGGBBAA
        if (hex.length === 4 || hex.length === 7) return 255;         // opaque
    }

    return fallback;
};

window.GridOverlay = new GridOverlayClass();

Logger.debug('GridOverlay', 'Grid overlay module loaded');

})(); // End IIFE
