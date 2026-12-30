/**
 * PixelDrawRoutine
 *
 * THE SINGLE ENTRY POINT FOR ALL PIXEL MODIFICATIONS
 *
 * All tools, all operations, everything that changes pixels
 * MUST go through this class. No exceptions.
 *
 * This ensures:
 * - Consistent 2-color constraint enforcement
 * - Proper undo state capture
 * - Correct layer targeting
 * - Unified event emission
 * - Coordinated canvas rendering
 */

'use strict';

(function() {

class PixelDrawRoutineClass {
  constructor() {
    this._colourCore = null; // see withColourCore
    this.pendingChanges = new Map(); // key: cellY*GRID_COLS+cellX -> {cellX,cellY}
    this.isInBatch = false;
    this._inMirror = false;        // reentrancy guard for symmetry expansion
    this._mirrorSuspend = 0;       // depth counter — see suspendMirror()
    this._clipSuspend = 0;         // depth counter — see suspendClip()
    this._ditherGate = null;       // active thinning predicate — see withDitherGate()
    this._xorStroke = new Map();   // layer id -> Uint8Array: pixels XOR has toggled in this batch - see _xorGate
    this._passActive = null;       // layer id -> Map(pixel -> reach): the brush's current pass - see nextPass
    this._passCentres = null;      // the current brush stamp's centre(s), mirrored ones included
    this._passReach = 0;           // how far the current stamp can reach - see nextPass
    this._eraseStroke = new Map(); // cell -> "was empty when this batch reached it" - see _applyEraseAll
    this._shownStroke = new Map(); // cell -> what the page showed there when this batch reached it - see _shownFor
  }

  // ── The dither gate (thinning) ─────────────────────────────────────────────
  //
  // The third tool-stroke hook. A brush that wants to thin its own output —
  // the fade dissolving over distance — cannot do it by asking its delegate
  // nicely: `flow` is honoured only by the scattering brushes, so a fade
  // wrapped around hatch or pattern used to draw at full strength and then
  // stop dead at the end of its length, with nothing in between.
  //
  // Rather than teach seven brushes about density, the gate sits where every
  // write already passes. Set it around a delegate's stamp and each pixel is
  // tested on its own coordinates — which is also what makes the dither align
  // between strokes, since the predicate reads canvas-absolute x/y.

  /**
   * Run fn with a per-pixel thinning predicate installed. Any write whose
   * (x, y) the predicate rejects is dropped, exactly as if the brush had not
   * asked for it. Nested calls restore the outer gate; a single write opts out
   * with options.dither === false.
   * @param {Function} predicate - (x, y) => boolean, true to keep the pixel
   * @param {Function} fn
   */
  withDitherGate(predicate, fn) {
    const previous = this._ditherGate;
    this._ditherGate = predicate;
    try {
      return fn();
    } finally {
      this._ditherGate = previous;
    }
  }

  // -- Colour core (batch 4 part 4A) ------------------------------------------
  //
  // ZX Paintbrush's "colour attribute line thickness": a thick line sets ALL
  // its dots, but only the cells under its 1- or 4-pixel-wide core take the
  // colours, so thick lines clash less. Like the dither gate, the rule sits
  // where every write already passes; the TOOL says which pixels are the core
  // (a predicate over canvas coordinates) and the gate says what a pixel
  // outside it may write.

  /**
   * Run fn with a colour-core predicate installed. A write whose pixel the
   * predicate rejects keeps its dot but loses its colours (see classifyCore).
   * Installed only where cells have colours; anywhere else, or with no
   * predicate, fn runs unchanged. Nested calls restore the outer one.
   * @param {Function|null} isCore - (x, y) => boolean, true if (x, y) is core
   * @param {Function} fn
   */
  withColourCore(isCore, fn) {
    const previous = this._colourCore;
    const usable = typeof isCore === 'function' && window.ColorManager &&
      ColorManager.hasCellAttributes();
    this._colourCore = usable ? isCore : null;
    try {
      return fn();
    } finally {
      this._colourCore = previous;
    }
  }

  /**
   * What a write at (x, y) becomes under a colour core. THE one rule, used by
   * draw() and by every preview, so a preview cannot disagree with its commit.
   *   in the core, or no core ... unchanged
   *   Normal, left button ...... Pixels Only (the dot, no colours)
   *   Normal, right button ..... Erase (the dot cleared, colours kept)
   *   Ink / Paper / Attributes . dropped (they write no dots, only colours)
   *   XOR modes ................ the same mode, writing no colours (keepColours):
   *                              XOR does stamp the cell's colours, and its
   *                              once-per-stroke gate needs the mode unchanged
   * @param {number} x
   * @param {number} y
   * @param {string} mode - DRAW_MODE value
   * @param {Object} sel - colour selection
   * @param {Function|null} [isCore] - defaults to the installed predicate
   * @returns {{mode: string, sel: Object}|null} null = write nothing
   */
  classifyCore(x, y, mode, sel, isCore = this._colourCore) {
    if (!isCore || isCore(x, y)) return { mode, sel };
    switch (mode) {
      case DRAW_MODE.NORMAL:       return { mode: DRAW_MODE.PIXEL_ONLY, sel };
      case DRAW_MODE.NORMAL_ERASE: return { mode: DRAW_MODE.ERASE, sel };
      case DRAW_MODE.INK:
      case DRAW_MODE.PAPER:
      case DRAW_MODE.ATTRIBUTES_ONLY:
        return null;
      case DRAW_MODE.XOR:
      case DRAW_MODE.XOR_PIXEL:
        // keepColours: _applyXOR leaves the cell's colours exactly as they are. (Marking
        // every part "use existing" is not the same: that resolves against what the
        // page showed when the stroke began, and would undo colours the core just set.)
        return { mode, sel: { ...sel, keepColours: true } };
      default:
        return { mode, sel };
    }
  }

  /** Is a colour core installed (withColourCore)? Without one classifyCore keeps every write as it is. */
  hasColourCore() { return !!this._colourCore; }

  // ── Symmetry (mirror-while-drawing) ────────────────────────────────────────
  //
  // The one hook every tool inherits: draw() expands each write into its
  // mirrored counterparts when StateManager's symmetry mode is on. Axes come
  // from the active screen mode, never hardcoded. Every tool works with it:
  // stamps and text placed on the canvas mirror through draw() too, and the
  // whole-cell tools mirror their cells via getMirrorCells(). The previews show
  // the copies too: strokeTargets / forEachStrokeTarget for the shapes, curves,
  // figures and the gradient, mirrorWritePlan for the write plans of a floating
  // stamp or text and Type on canvas. Writes that are not a tool putting
  // something down (transforms, menu commands on a selection, Flatten baking
  // stamps) wrap their loops in suspendMirror().

  /**
   * Run fn with every TOOL-STROKE hook suspended — symmetry expansion and the
   * drawing guide (clip). For services whose writes are not freehand strokes
   * (paste/stamp commit, transforms, attribute paint, pattern area fills,
   * map/sprite render-to-canvas): they must write exactly the pixels they
   * compute. Both hooks share one rule, so they share one switch — a service
   * cannot opt out of half of it by accident.
   * Re-entrant; the return value of fn is passed through.
   * @param {Function} fn
   */
  suspendStrokeHooks(fn) {
    this._mirrorSuspend++;
    this._clipSuspend++;
    try {
      return fn();
    } finally {
      this._mirrorSuspend--;
      this._clipSuspend--;
    }
  }

  /**
   * The historical name for suspendStrokeHooks, and the one every service
   * already calls. Kept as public API; it suspends the drawing guide too,
   * because "not a tool stroke" is exactly the same condition.
   * @param {Function} fn
   */
  suspendMirror(fn) {
    return this.suspendStrokeHooks(fn);
  }

  /**
   * The mirrored counterparts of a pixel for the active symmetry mode.
   * 'h' mirrors across the vertical centre axis, 'v' across the horizontal
   * one, 'quad' across both (three extra points). Geometry comes from the
   * active SCREEN_MODES descriptor. The original point is not included;
   * points that coincide with it are dropped.
   * @param {number} x
   * @param {number} y
   * @param {string} mode - 'h' | 'v' | 'quad'
   * @returns {Array<{x: number, y: number}>}
   */
  getMirrorPoints(x, y, mode) {
    const mx = ACTIVE_SCREEN_MODE.width - 1 - x;
    const my = ACTIVE_SCREEN_MODE.height - 1 - y;
    const points = [];
    if (mode === 'h' || mode === 'quad') points.push({ x: mx, y });
    if (mode === 'v' || mode === 'quad') points.push({ x, y: my });
    if (mode === 'quad') points.push({ x: mx, y: my });
    return points.filter(p => p.x !== x || p.y !== y);
  }

  /**
   * The mirrored counterparts of a whole CELL for the active symmetry mode, for the
   * whole-cell tools (Swap, Recolour, Copy colours, the two inverts): they work on
   * cells, not through draw(), so they ask here. The picture is a whole number of
   * cells across and down in every mode, so a cell's mirror image is exactly one
   * cell - the one that holds the mirror of any of its pixels. Empty when Mirror
   * is off; the cell itself is not included.
   * @param {number} cx
   * @param {number} cy
   * @returns {Array<{x: number, y: number}>}
   */
  getMirrorCells(cx, cy) {
    const sym = window.StateManager && StateManager.getSymmetryMode
      ? StateManager.getSymmetryMode() : 'off';
    if (sym === 'off' || this._mirrorSuspend > 0) return [];
    const px = cx * ZX_SPECTRUM.CELL_WIDTH, py = cy * ZX_SPECTRUM.CELL_HEIGHT;
    return this.getMirrorPoints(px, py, sym).map(p => ({
      x: Math.floor(p.x / ZX_SPECTRUM.CELL_WIDTH),
      y: Math.floor(p.y / ZX_SPECTRUM.CELL_HEIGHT)
    })).filter(c => c.x !== cx || c.y !== cy);
  }

  /**
   * A write plan as draw() will carry it out with Mirror on, for a preview that simulates a plan of draw() calls
   * (a floating stamp or text, Type on canvas): each write's mirrored copies, then the write itself - draw() expands
   * before it writes - and an XOR write only the first time it reaches a pixel, as the batch's XOR gate lets it.
   * The drawing guide is not applied: those commits suspend it. The plan comes back as it was when Mirror is off
   * or suspended.
   * @param {Array<{x:number,y:number,sel:Object,mode:string}>} writes
   * @returns {Array<{x:number,y:number,sel:Object,mode:string}>}
   */
  mirrorWritePlan(writes) {
    const sym = window.StateManager && StateManager.getSymmetryMode
      ? StateManager.getSymmetryMode() : 'off';
    if (sym === 'off' || this._mirrorSuspend > 0) return writes;
    const W = ZX_SPECTRUM.WIDTH;
    const xorSeen = new Set();
    const out = [];
    const put = (x, y, w) => {
      if (!Validators.isValidPixelCoord(x, y)) return;
      if (w.mode === DRAW_MODE.XOR || w.mode === DRAW_MODE.XOR_PIXEL) {
        const k = y * W + x;
        if (xorSeen.has(k)) return;
        xorSeen.add(k);
      }
      out.push(x === w.x && y === w.y ? w : { ...w, x, y });
    };
    for (const w of writes) {
      for (const p of this.getMirrorPoints(w.x, w.y, sym)) put(p.x, p.y, w);
      put(w.x, w.y, w);
    }
    return out;
  }

  /** @private */
  _expandSymmetry(pixelX, pixelY, colorSelection, mode, options) {
    const sym = window.StateManager && StateManager.getSymmetryMode
      ? StateManager.getSymmetryMode() : 'off';
    if (sym === 'off') return;

    this._inMirror = true;
    try {
      for (const p of this.getMirrorPoints(pixelX, pixelY, sym)) {
        this.draw(p.x, p.y, colorSelection, mode, options);
      }
    } finally {
      this._inMirror = false;
    }
  }

  /**
   * The pixels a stroke of `pixels` would actually be written to, read-only: the same bounds check,
   * symmetry expansion and drawing-guide clip that draw() applies, in the same order, and nothing
   * when the current layer is missing or locked. A live PREVIEW asks this so it shows what the
   * commit will leave.
   * Each mirrored copy counts as colour-core exactly when its source pixel does (see draw()).
   * The dither gate is not applied: no shape tool uses it.
   * @param {Array<{x:number,y:number}>} pixels
   * @param {?function(number, number): boolean} [isCore] - the colour-core predicate, or null
   * @returns {{pixels: Array<{x:number,y:number}>, isCore: ?function(number, number): boolean}}
   */
  strokeTargets(pixels, isCore = null) {
    const layer = window.LayerManager ? LayerManager.getCurrentLayer() : null;
    if (!layer || layer.locked) return { pixels: [], isCore: isCore ? () => false : null };
    const sym = window.StateManager && StateManager.getSymmetryMode ? StateManager.getSymmetryMode() : 'off';
    // One byte a pixel rather than Sets, and the guide asked for only when it
    // is on: a big filled shape brings 100,000 pixels here on every pointer move.
    const W = ZX_SPECTRUM.WIDTH, H = ZX_SPECTRUM.HEIGHT;
    const clipMode = window.StateManager && StateManager.getClipMode ? StateManager.getClipMode() : 'off';
    const clip = this._clipSuspend === 0 && clipMode !== 'off';
    const seen = new Uint8Array(W * H);
    const core = isCore ? new Uint8Array(W * H) : null;
    const out = [];
    // Every point here is a whole number - a checked source pixel or its mirror - so the bounds are all to check.
    const take = (x, y, coreOfSource, point) => {
      if (x < 0 || y < 0 || x >= W || y >= H) return;
      if (clip && this.isClipped(x, y)) return;
      const k = y * W + x;
      if (coreOfSource) core[k] = 1;
      if (seen[k]) return;
      seen[k] = 1;
      out.push(point);
    };
    for (const p of pixels) {
      if (!Validators.isValidPixelCoord(p.x, p.y)) continue;
      const c = isCore ? !!isCore(p.x, p.y) : false;
      take(p.x, p.y, c, p);
      if (sym !== 'off') {
        for (const m of this.getMirrorPoints(p.x, p.y, sym)) take(m.x, m.y, c, m);
      }
    }
    return { pixels: out, isCore: isCore ? (x, y) => core[y * W + x] === 1 : null };
  }

  /**
   * strokeTargets for a stroke too big for an object per pixel (the gradient previews up to a whole screen):
   * visit(x, y) once for each pixel the stroke's draw() calls would write - the same bounds check, Mirror copies
   * (getMirrorPoints's geometry) and drawing-guide clip, and nothing when the current layer is missing or locked.
   * @param {ArrayLike<number>} xs - the stroke's pixels, x
   * @param {ArrayLike<number>} ys - and y
   * @param {function(number, number)} visit
   */
  forEachStrokeTarget(xs, ys, visit) {
    const layer = window.LayerManager ? LayerManager.getCurrentLayer() : null;
    if (!layer || layer.locked) return;
    const sym = window.StateManager && StateManager.getSymmetryMode ? StateManager.getSymmetryMode() : 'off';
    const W = ZX_SPECTRUM.WIDTH;
    const mx = ACTIVE_SCREEN_MODE.width - 1, my = ACTIVE_SCREEN_MODE.height - 1;
    const across = sym === 'h' || sym === 'quad', down = sym === 'v' || sym === 'quad';
    // isClipped reads the guide's setting on every call: ask it only when the guide is on.
    const clipMode = window.StateManager && StateManager.getClipMode ? StateManager.getClipMode() : 'off';
    const clip = this._clipSuspend === 0 && clipMode !== 'off';
    const HH = ZX_SPECTRUM.HEIGHT;
    const seen = new Uint8Array(W * HH);
    // Every point here is a whole number - a checked source pixel or its mirror - so the bounds are all to check.
    const take = (x, y) => {
      if (x < 0 || y < 0 || x >= W || y >= HH) return;
      const k = y * W + x;
      if (seen[k]) return;
      seen[k] = 1;
      if (clip && this.isClipped(x, y)) return;
      visit(x, y);
    };
    for (let i = 0; i < xs.length; i++) {
      const x = xs[i], y = ys[i];
      if (!Validators.isValidPixelCoord(x, y)) continue;
      take(x, y);
      if (across) take(mx - x, y);
      if (down) take(x, my - y);
      if (across && down) take(mx - x, my - y);
    }
  }

  // ── Clip region (the drawing guide / barrier) ──────────────────────────────
  //
  // A region that confines every pixel write. Because draw() is THE gate, one
  // check contains every tool at once — brush, hatch, fade, spray, fill,
  // shapes, text — rather than each tool reimplementing containment.
  //
  // The documented bulk exceptions (layer flatten/merge, stamp drag preview,
  // io codecs) bypass draw() entirely and are therefore never clipped, which
  // is correct: they reproduce existing data rather than lay down new marks.
  // Services that must write exactly the pixels they compute wrap their loops
  // in suspendClip(), exactly as they do for suspendMirror().
  //
  // The region is READ LAZILY from the active selection rather than mirrored
  // into local state: a cached copy would desync the moment a selection moved,
  // and draw() already reads StateManager the same defensive way. Geometry is
  // SelectionService's: bounds plus an optional bbox-relative mask[ry][rx]
  // (null = the whole rect).

  /**
   * Run fn with the clip suspended — for services that must write exactly the
   * pixels they compute. Re-entrant; fn's return value is passed through.
   * @param {Function} fn
   */
  suspendClip(fn) {
    this._clipSuspend++;
    try {
      return fn();
    } finally {
      this._clipSuspend--;
    }
  }

  /**
   * The active clip region, or null when the guide is off / nothing selected.
   * @returns {Object|null} {x, y, width, height, mask}
   * @private
   */
  _getClipRegion() {
    if (!window.SelectionService || !SelectionService.getSelection) return null;
    return SelectionService.getSelection() || null;
  }

  /** Does (x, y) fall within the region's shape? @private */
  _isInRegion(x, y, region) {
    const inBounds = x >= region.x && x < region.x + region.width &&
                     y >= region.y && y < region.y + region.height;
    if (!inBounds) return false;
    if (!region.mask) return true;            // plain rectangle — all of it counts

    const row = region.mask[y - region.y];
    return !!(row && row[x - region.x]);
  }

  /**
   * Would the drawing guide block a write at (x, y)? False whenever no guide
   * is active, so the check costs one property read in the common case.
   *
   * 'inside' confines marks to the region; 'outside' protects it — the frisket
   * you want when shading AROUND an object rather than within it.
   * @param {number} x
   * @param {number} y
   * @returns {boolean}
   */
  isClipped(x, y) {
    const mode = window.StateManager && StateManager.getClipMode
      ? StateManager.getClipMode() : 'off';
    if (mode === 'off') return false;

    const region = this._getClipRegion();
    if (!region) return false;

    const inside = this._isInRegion(x, y, region);
    return mode === 'outside' ? inside : !inside;
  }

  /**
   * Resolve the GLOBAL draw mode (StateManager) into a concrete DRAW_MODE for
   * a single write, given whether it is an ink (left-button) or paper
   * (right-button/erase) action. Every direct drawing tool routes its
   * NORMAL/ERASE decision through here so the top-bar draw-mode selector
   * governs them all uniformly. Dedicated attribute ops (Swap/Apply) and the
   * eraser tool bypass this and pass their fixed mode.
   * @param {boolean} isInk - true = left-button/ink action, false = paper/erase
   * @returns {string} DRAW_MODE value
   */
  resolveUserMode(isInk) {
    const dm = (window.StateManager && StateManager.getDrawMode)
      ? StateManager.getDrawMode() : 'normal';
    // Inverse swaps the buttons: left clears, right sets. Only the modes that
    // read isInk are affected (Normal and Pixels Only); Ink, Paper, Attributes
    // and the XOR modes give both buttons the same job, so there is nothing to swap.
    // Patterns follow too: their gap mode comes from resolveUserMode(false).
    if (window.StateManager && StateManager.getInverse && StateManager.getInverse()) isInk = !isInk;
    switch (dm) {
      // Pixels Only means exactly that on BOTH buttons, so its right button
      // keeps the attribute-preserving primitive.
      case 'pixel_only':      return isInk ? DRAW_MODE.PIXEL_ONLY : DRAW_MODE.ERASE;
      // Ink / Paper draw are pure attribute recolours — the same on either
      // button (they never place or clear a pixel).
      case 'ink':             return DRAW_MODE.INK;
      case 'paper':           return DRAW_MODE.PAPER;
      // Attributes Only: ZX Paintbrush with pixel drawing off - the cell takes
      // Ink, Paper, Bright and Flash, each "use existing" box keeping its own
      // (_resolveTransparent), and no pixel is written.
      case 'attributes':      return DRAW_MODE.ATTRIBUTES_ONLY;
      case 'xor':             return DRAW_MODE.XOR;
      case 'xor_pixel':       return DRAW_MODE.XOR_PIXEL;
      default:                return isInk ? DRAW_MODE.NORMAL : DRAW_MODE.NORMAL_ERASE;
    }
  }

  /**
   * The mode a PATTERN's gap pixels take - the 0-bits of the tile, the half
   * that is not ink - or null when they must not be written at all.
   *
   * A pattern lays ink on its 1-bits and paper on its 0-bits, so the gaps
   * normally take the right-button mode (they clear the pixel and colour the
   * cell, the scratch-off the pattern brush is named for). XOR has no paper
   * half: it only toggles, so writing the gaps toggled the WHOLE footprint and
   * the pattern vanished into a plain rectangular invert (2026-09-16). In the
   * XOR modes the gaps are left alone, which is what makes an XOR pattern
   * stroke still a pattern. Keep background leaves them alone in every mode.
   * @returns {string|null} DRAW_MODE value, or null to skip the gap
   */
  resolvePatternGapMode() {
    if (StateManager.getPatternKeepBackground && StateManager.getPatternKeepBackground()) return null;
    const mode = this.resolveUserMode(false);
    return (mode === DRAW_MODE.XOR || mode === DRAW_MODE.XOR_PIXEL) ? null : mode;
  }

  /**
   * The colours a PATTERN's own pixels carry. With Keep background on they
   * bring their Ink and nothing else: each cell keeps the Paper, Bright and
   * Flash it shows, by the same rule as the "use existing" boxes. Leaving the
   * gaps unwritten is not enough by itself, because one ink pixel normally
   * colours its whole cell, and that would repaint the paper being kept.
   *
   * The recolour modes (Ink, Paper, Attributes) are left as they are: colours
   * are the whole of what they write, so there Keep background is only about
   * which cells they reach.
   * @param {Object} selection - ColorManager.getCurrentSelection()
   * @returns {Object} the selection to draw with (the same one when off)
   */
  patternColours(selection) {
    if (!selection || !StateManager.getPatternKeepBackground || !StateManager.getPatternKeepBackground()) return selection;
    if (!ColorManager.hasCellAttributes()) return selection;
    const mode = StateManager.getDrawMode();
    if (mode === 'ink' || mode === 'paper' || mode === 'attributes') return selection;
    return { ...selection, paperTransparent: true, brightTransparent: true, flashTransparent: true };
  }

  /**
   * The colour each pixel of a tool's mark should be drawn in - what makes the
   * mark "the colour about to be painted or used" rather than a generic
   * outline (the artist's ask, 2026-09-16).
   *
   * By the tool's `markColour`:
   *   'paint'  - the colour the pixel will show AFTER a left click. Worked out
   *              by simulating the tool's own writes (tool.markWrite) through
   *              the gate and compositing the result, one CELL at a time with
   *              every footprint write that lands in it - on this hardware one
   *              ink write recolours the whole cell, so pixels cannot be asked
   *              about one by one. A pixel the click would leave exactly as it
   *              is returns null (the caller draws it in the neutral outline
   *              colour): painting red over red changes nothing there, and a
   *              red outline over red would make the brush's extent vanish.
   *   'sample' - the colour showing there now, which is what the tool takes
   *   'none'   - always null
   * Mid-stroke (`live`) a painting tool shows what it has just painted, the
   * way shownIndex does, because a fresh-click simulation would disagree with
   * the stroke in progress (an XOR stroke toggles each pixel once).
   *
   * Pure logic: returns a lookup, computing and caching a cell only when one of
   * its pixels is asked for, so an outline pays for the cells on its boundary
   * and not for the ones inside it.
   * @param {Object} tool
   * @param {Array<{x: number, y: number}>} pixels - the tool's footprint
   * @param {Object} [opts]
   * @param {boolean} [opts.live] - a stroke is in progress
   * @returns {function(number, number): (string|null)} CSS colour, or null
   */
  markColours(tool, pixels, { live = false, centre = null } = {}) {
    const kind = (tool && tool.markColour) || 'paint';
    if (kind === 'none' || !window.LayerManager || !window.ColorManager) return () => null;

    const layer = LayerManager.getCurrentLayer();
    const cw = ZX_SPECTRUM.CELL_WIDTH, ch = ZX_SPECTRUM.CELL_HEIGHT, cols = ZX_SPECTRUM.GRID_COLS;
    const simulate = kind === 'paint' && !live && !!layer &&
      typeof tool.markWrite === 'function';

    let selection = simulate ? ColorManager.getCurrentSelection() : null;
    if (selection && typeof tool.markSelection === 'function') selection = tool.markSelection(selection);
    // A tool with a colour core says which pixels of this mark are the core;
    // the rest lose their colours here exactly as they will in the stroke.
    const core = simulate && centre && typeof tool.markCore === 'function'
      ? tool.markCore(centre) : null;

    // Every footprint write, grouped by the cell it lands in.
    let byCell = null;
    if (simulate) {
      byCell = new Map();
      for (let i = 0; i < pixels.length; i++) {
        const p = pixels[i];
        if (!Validators.isValidPixelCoord(p.x, p.y)) continue;
        let mode = tool.markWrite(p.x, p.y);
        if (!mode) continue;
        let sel;
        if (core) {
          const kept = this.classifyCore(p.x, p.y, mode, selection, core);
          if (kept === null) continue;
          mode = kept.mode;
          if (kept.sel !== selection) sel = kept.sel;
        }
        const key = Math.floor(p.y / ch) * cols + Math.floor(p.x / cw);
        let list = byCell.get(key);
        if (!list) byCell.set(key, (list = []));
        list.push({ localX: p.x % cw, localY: p.y % ch, mode, sel });
      }
    }
    const cells = new Map();
    const css = (rgb) => `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;

    return (x, y) => {
      if (!Validators.isValidPixelCoord(x, y)) return null;
      const cx = Math.floor(x / cw), cy = Math.floor(y / ch);
      const key = cy * cols + cx;
      let entry = cells.get(key);
      if (!entry) {
        const now = LayerManager.previewCellColours(cx, cy, null, null);
        let after = now;
        const writes = simulate ? byCell.get(key) : null;
        if (writes) {
          after = LayerManager.previewCellColours(cx, cy, layer,
            this.simulateCell(layer, cx, cy, writes, selection));
        }
        entry = { now, after };
        cells.set(key, entry);
      }
      const i = (y % ch) * cw + (x % cw);
      if (!simulate) return css(entry.now[i]);
      const a = entry.after[i], n = entry.now[i];
      if (a[0] === n[0] && a[1] === n[1] && a[2] === n[2]) return null;
      return css(a);
    };
  }

  /**
   * The palette index a LEFT-button write at (x, y) would leave showing - the
   * centre dot of the size-1 brush cursor, which promises the colour the click
   * will actually paint rather than merely the selected ink.
   *
   * It SIMULATES the write (simulateCell) rather than reproducing its rules,
   * so the dot cannot disagree with what the click does - which modes set,
   * keep or toggle the pixel, which channels a transparent box takes from the
   * page, bright and flash written by every mode except Pixels Only. Pinned
   * by tests/brush-cursor-colour.test.js.
   *
   * It reads the CURRENT layer's own cell, because that is where the write
   * lands; an empty cell there is seeded from what the page shows, exactly as
   * a real write seeds it.
   *
   * @param {number} pixelX
   * @param {number} pixelY
   * @returns {number|null} index into ColorManager's active palette; null off
   *   the picture, with no layer, or where the write would leave the pixel
   *   transparent (an indexed XOR clearing an upper-layer pixel)
   */
  previewInkIndex(pixelX, pixelY) {
    if (!Validators.isValidPixelCoord(pixelX, pixelY)) return null;
    if (!window.ColorManager || !window.LayerManager) return null;
    const layer = LayerManager.getCurrentLayer();
    if (!layer) return null;

    const cellX = Math.floor(pixelX / ZX_SPECTRUM.CELL_WIDTH);
    const cellY = Math.floor(pixelY / ZX_SPECTRUM.CELL_HEIGHT);
    const localX = pixelX % ZX_SPECTRUM.CELL_WIDTH;
    const localY = pixelY % ZX_SPECTRUM.CELL_HEIGHT;

    const after = this.simulateCell(layer, cellX, cellY,
      [{ localX, localY, mode: this.resolveUserMode(true) }],
      ColorManager.getCurrentSelection());
    if (!after) return null;

    if (after.indices) {
      const index = after.indices[localY * ZX_SPECTRUM.CELL_WIDTH + localX];
      return index < 0 ? null : index;
    }

    const resolved = ColorManager.attrToIndices(LayerManagerClass.cellAttrs(after));
    return (after.pixels[localY] & (1 << (ZX_SPECTRUM.CELL_WIDTH - 1 - localX)))
      ? resolved.ink : resolved.paper;
  }

  /**
   * The palette index the CURRENT layer shows at (x, y) right now - the
   * centre of the size-1 brush cursor DURING a stroke. Mid-stroke the dot
   * reports what was just painted: asking previewInkIndex there would answer
   * for a fresh click, and an XOR stroke (which toggles each pixel once) would
   * show paper under a pixel it had just inked.
   * @param {number} pixelX
   * @param {number} pixelY
   * @returns {number|null} null off the picture, with no layer, or where this
   *   layer is transparent and the layers below show through
   */
  shownIndex(pixelX, pixelY) {
    if (!Validators.isValidPixelCoord(pixelX, pixelY)) return null;
    if (!window.ColorManager || !window.LayerManager) return null;
    const layer = LayerManager.getCurrentLayer();
    if (!layer) return null;

    const localX = pixelX % ZX_SPECTRUM.CELL_WIDTH;
    const localY = pixelY % ZX_SPECTRUM.CELL_HEIGHT;
    const cell = layer.getCell(Math.floor(pixelX / ZX_SPECTRUM.CELL_WIDTH),
                               Math.floor(pixelY / ZX_SPECTRUM.CELL_HEIGHT));
    if (!cell) return null;

    if (cell.indices) {
      const v = cell.indices[localY * ZX_SPECTRUM.CELL_WIDTH + localX];
      return v < 0 ? null : v;
    }
    if (!cell.altered && !layer.isBackground) return null;

    const resolved = ColorManager.attrToIndices(LayerManagerClass.cellAttrs(cell));
    return (cell.pixels[localY] & (1 << (7 - localX))) !== 0 ? resolved.ink : resolved.paper;
  }

  /**
   * Draw a pixel
   *
   * This is the ONLY method that should modify pixel data.
   * All tools must call this method.
   *
   * @param {number} pixelX - X coordinate (0-255)
   * @param {number} pixelY - Y coordinate (0-191)
   * @param {Object} colorSelection - { ink, paper, bright, flash }
   * @param {string} mode - a DRAW_MODE value (constants.js lists them all)
   * @param {Object} options - Additional options { layer, skipUndo }
   * @returns {boolean} True if a pixel/attribute write actually happened -
   *   false for anything the gate rejected (bounds, clip, dither, locked/
   *   missing layer, a no-op mode). Callers that need to know whether their
   *   stamp really changed something (not just "was in bounds") read this.
   */
  draw(pixelX, pixelY, colorSelection, mode = DRAW_MODE.NORMAL, options = {}) {
    // Validate coordinates - silently ignore out-of-bounds
    if (!Validators.isValidPixelCoord(pixelX, pixelY)) {
      return false;
    }

    // Colour core: classify the ORIGINAL pixel before it is mirrored, so each
    // mirrored copy takes its original's treatment (the core is the stroke's
    // own line, mirrored, not a second thing to measure).
    if (this._colourCore && !this._inMirror) {
      const kept = this.classifyCore(pixelX, pixelY, mode, colorSelection);
      if (kept === null) return false;
      mode = kept.mode;
      colorSelection = kept.sel;
    }

    // The dither gate thins a stroke to a density. It judges the ORIGINAL
    // pixel, before the symmetry expansion, and each mirrored copy takes that
    // verdict (as it takes its colour-core treatment above): judged again at
    // its own coordinates, the mirrored side of a fade came out a different
    // pattern and, in the attribute draw modes, missed cells the drawn side
    // coloured. The size-1 fade already judged before draw().
    if (this._ditherGate && options.dither !== false && !this._inMirror &&
        !this._ditherGate(pixelX, pixelY)) {
      return false;
    }

    // Symmetry: expand this write into its mirrored counterparts. The
    // _inMirror guard stops recursion; suspendMirror() exempts non-stroke
    // callers; options.mirror === false exempts a single call.
    if (!this._inMirror && this._mirrorSuspend === 0 && options.mirror !== false) {
      this._expandSymmetry(pixelX, pixelY, colorSelection, mode, options);
    }

    // The drawing guide confines every tool's marks. Deliberately placed AFTER
    // the symmetry expansion so each mirrored counterpart is judged on its own
    // position: the invariant is "no ink lands outside the region", not "a
    // stroke that strays outside stops producing its mirror inside".
    if (this._clipSuspend === 0 && options.clip !== false &&
        this.isClipped(pixelX, pixelY)) {
      return false;
    }

    // Get target layer
    const layer = options.layer || LayerManager.getCurrentLayer();
    if (!layer) {
      Logger.warn('PixelDrawRoutine', 'No active layer');
      return false;
    }

    // Check if layer is locked
    if (layer.locked) {
      return false;
    }

    // The XOR modes toggle once per stroke (XOR / Over) or once per pass
    // (XOR / Every Pass), never once per call - see _xorGate.
    if ((mode === DRAW_MODE.XOR || mode === DRAW_MODE.XOR_PIXEL) && this.isInBatch &&
        !this._xorGate(layer, pixelX, pixelY, mode)) {
      return false;
    }

    // Calculate cell coordinates (cell geometry from the active screen mode)
    const cellX = Math.floor(pixelX / ZX_SPECTRUM.CELL_WIDTH);
    const cellY = Math.floor(pixelY / ZX_SPECTRUM.CELL_HEIGHT);
    const localX = pixelX % ZX_SPECTRUM.CELL_WIDTH;
    const localY = pixelY % ZX_SPECTRUM.CELL_HEIGHT;

    // Get cell data
    const cell = layer.getCell(cellX, cellY);
    if (!cell) return false;

    // Undo capture happens at action boundaries (UndoRedo.beginAction /
    // endAction wraps the whole tool stroke). Individual draw calls do
    // not record state. The `skipUndo` option is accepted for backward
    // compatibility but has no effect in the snapshot model.

    if (!this._applyToCell(layer, cell, cellX, cellY, localX, localY,
      colorSelection, mode, this._eraseStroke, this.isInBatch, this._shownStroke)) {
      return false;
    }

    // Defer cell composition to the RAF render pass — each unique cell is
    // composed once per frame regardless of how many pixels were drawn in it.
    LayerManager.deferCellCompose(cellX, cellY);

    // Track changes and emit events
    if (!this.isInBatch) {
      this._emitModified([{ cellX, cellY }]);
    } else {
      // Deduplicate changes within batch — O(1) Map lookup
      const key = cellY * ZX_SPECTRUM.GRID_COLS + cellX;
      if (!this.pendingChanges.has(key)) {
        this.pendingChanges.set(key, { cellX, cellY });
      }
    }

    return true;
  }

  /**
   * Set a pixel directly (convenience method for simple operations)
   *
   * @param {number} pixelX - X coordinate (0-255)
   * @param {number} pixelY - Y coordinate (0-191)
   * @param {boolean} isInk - True for INK color, false for PAPER color
   * @param {Object} colorSelection - { ink, paper, bright, flash }
   * @param {Object} options - Additional options
   */
  setPixel(pixelX, pixelY, isInk, colorSelection, options = {}) {
    const mode = isInk ? DRAW_MODE.NORMAL : DRAW_MODE.ERASE;
    this.draw(pixelX, pixelY, colorSelection, mode, options);
  }

  /**
   * Start a batch operation (multiple pixels, single undo state).
   * Delegates undo capture to UndoRedo.beginAction. Locally tracks
   * `isInBatch` only for change-event deduplication.
   */
  beginBatch(label = null) {
    if (this.isInBatch) {
      Logger.warn('PixelDrawRoutine', 'Already in batch mode');
      return;
    }

    this.isInBatch = true;
    this.pendingChanges.clear();
    this._clearXorMemory();
    this._eraseStroke.clear();
    this._shownStroke.clear();

    if (window.UndoRedo) UndoRedo.beginAction(label);

    EventBus.emit(EVENTS.PIXEL_BATCH_START);
  }

  /** Record a cell a service put back by hand inside a batch, so it is recomposed and in the change event. */
  noteCellChanged(cellX, cellY) {
    LayerManager.deferCellCompose(cellX, cellY);
    if (this.isInBatch) this.pendingChanges.set(cellY * ZX_SPECTRUM.GRID_COLS + cellX, { cellX, cellY });
  }

  /** Close a batch whose writes have all been taken back by its owner: no undo step. */
  discardBatch() {
    if (!this.isInBatch) return;
    this.pendingChanges.clear();
    this.endBatch();
  }

  /**
   * End a batch operation.
   * Closes the UndoRedo action and emits the consolidated change event.
   */
  endBatch() {
    if (!this.isInBatch) {
      Logger.warn('PixelDrawRoutine', 'Not in batch mode');
      return;
    }

    this.isInBatch = false;
    this._clearXorMemory();
    this._eraseStroke.clear();
    this._shownStroke.clear();

    // Close the UndoRedo action. If NO cell was modified during the batch
    // (e.g. a stamp click with no valid draw layer below it), cancel instead of
    // commit. This avoids phantom undo entries AND preserves the redo stack —
    // endAction() unconditionally pushes an entry and clears redo, so a no-op
    // batch would otherwise both add an empty step and wipe pending redos.
    if (window.UndoRedo) {
      if (this.pendingChanges.size === 0) {
        UndoRedo.cancelAction();
      } else {
        UndoRedo.endAction();
      }
    }

    // Emit modification event for all changed cells
    if (this.pendingChanges.size > 0) {
      const cells = [...this.pendingChanges.values()];
      this._emitModified(cells);
    }

    this.pendingChanges.clear();

    EventBus.emit(EVENTS.PIXEL_BATCH_END);
  }

  // -- XOR strokes and passes -------------------------------------------------
  //
  // A stroke writes the same pixel many times over: consecutive brush stamps
  // overlap (spacing is half the brush size), and a thin curved outline writes
  // the joins between its segments twice. A second toggle undoes the first, so
  // an XOR mode that toggled on every write painted holes wherever its own
  // writes overlapped - more of them the faster the hand moved (measured
  // 2026-10-07: a size-5 stroke kept 205 of 221 pixels at 1-pixel steps and
  // 115 at 4-pixel steps).
  //
  //   XOR / Over        - each pixel toggles once per STROKE (the batch).
  //   XOR / Every Pass  - each pixel toggles once per PASS: when a brush stroke
  //                       arrives on it, and again each time the stroke comes
  //                       back after leaving it, so a stroke cancels where it
  //                       crosses itself. Anything that is not a brush stroke
  //                       (shapes, curves, fills, text, stamps) is one pass,
  //                       since its pixels come as a de-duplicated set with no
  //                       path to cross.
  //
  // Outside a batch every call is its own stroke, and both modes toggle.

  /**
   * Start the next stamp of a brush stroke. BrushEngine.applyBrush calls this
   * once per stamp; nothing else does, which is what makes every other tool's
   * batch a single pass.
   *
   * A pixel stays in the current pass for as long as the brush is still over
   * it, and leaves it once the brush has moved away. "Away" is measured from
   * the stamp centre, not from which pixels this stamp happens to write: a
   * footprint is a raster, so at a corner, under a scatter brush or with a
   * wobbling pen a stamp can skip a pixel the brush is plainly still on, and
   * leaving the pass on that would toggle it again and punch a hole.
   *
   * The reach is the farthest any brush can write from its centre plus a
   * pixel of slack. Every footprint fits its size x size box centred on
   * floor(size / 2) (BrushShapes.maskOffsets), the scatter envelope adds at
   * most one pixel to that (BrushShapes.scatterEnvelope), and the diagonal
   * of that box is the farthest point: (floor(size / 2) + 1) x sqrt(2). That
   * margin also covers the half-pixel rounding of each interpolated stamp
   * centre (BrushEngine.applyContinuousBrush). Erring wide is the safe side: a
   * loop tighter than the brush is not counted as a crossing, which is far
   * less surprising than a hole in a straight stroke.
   *
   * Mirror (symmetry) writes reach draw() at their own coordinates, so their
   * centres are the stamp centre's mirror points.
   * @param {number} x - stamp centre
   * @param {number} y - stamp centre
   * @param {number} size - the stamp's effective size (after pressure and jitter)
   */
  nextPass(x, y, size) {
    if (!this.isInBatch) return;
    const centres = [{ x, y }];
    const sym = window.StateManager && StateManager.getSymmetryMode
      ? StateManager.getSymmetryMode() : 'off';
    if (sym !== 'off' && this._mirrorSuspend === 0) {
      for (const p of this.getMirrorPoints(x, y, sym)) centres.push(p);
    }
    this._passCentres = centres;
    this._passReach = (Math.floor(Math.max(1, size) / 2) + 1) * Math.SQRT2;

    if (!this._passActive) {
      this._passActive = new Map();
      return;
    }
    // Close the pass for every pixel the brush is now clear of.
    const W = ZX_SPECTRUM.WIDTH;
    for (const active of this._passActive.values()) {
      for (const [p, reach] of active) {
        const px = p % W;
        const py = (p - px) / W;
        const rr = reach * reach;
        let near = false;
        for (let i = 0; i < centres.length; i++) {
          const dx = px - centres[i].x;
          const dy = py - centres[i].y;
          if (dx * dx + dy * dy <= rr) { near = true; break; }
        }
        if (!near) active.delete(p);
      }
    }
  }

  /**
   * Should this XOR write toggle the pixel? Called only inside a batch.
   * @param {Layer} layer
   * @param {number} x
   * @param {number} y
   * @param {string} mode - DRAW_MODE.XOR or DRAW_MODE.XOR_PIXEL
   * @returns {boolean} false when this stroke or pass has already toggled it
   * @private
   */
  _xorGate(layer, x, y, mode) {
    const p = y * ZX_SPECTRUM.WIDTH + x;

    if (mode === DRAW_MODE.XOR_PIXEL && this._passCentres) {
      let active = this._passActive.get(layer.id);
      if (!active) this._passActive.set(layer.id, (active = new Map()));
      const held = active.get(p);
      if (held !== undefined) {
        // Still the same pass. Keep the widest reach that wrote it, so a
        // stamp shrunk by pressure does not close a pass a wider one opened.
        if (this._passReach > held) active.set(p, this._passReach);
        return false;
      }
      active.set(p, this._passReach);
      return true;
    }

    // XOR / Over, and Every Pass outside a brush stroke: once per batch. A
    // byte per pixel, not a Set of "layer:pixel" strings - building a string
    // for every write made an XOR fill nearly twice as slow as any other
    // mode (measured 2026-10-07, Node: 12.0 ms against 6.6 ms full-screen).
    let seen = this._xorStroke.get(layer.id);
    if (!seen) {
      seen = new Uint8Array(ZX_SPECTRUM.WIDTH * ZX_SPECTRUM.HEIGHT);
      this._xorStroke.set(layer.id, seen);
    }
    if (seen[p]) return false;
    seen[p] = 1;
    return true;
  }

  /** Forget every stroke and pass - a new batch starts clean. @private */
  _clearXorMemory() {
    this._xorStroke.clear();
    this._passActive = null;
    this._passCentres = null;
    this._passReach = 0;
  }

  // ── The apply core ─────────────────────────────────────────────────────────
  //
  // Everything draw() does once the write has passed its gates (bounds,
  // symmetry, clip, dither, layer, XOR stroke and pass gate), factored out so a
  // PREVIEW can run exactly the same rules against a copy of the cell -
  // see simulateCell. draw() owns the gates; this owns the pixel and the
  // attributes.

  /**
   * Apply one write to one cell.
   * @param {Layer} layer - the layer the cell belongs to
   * @param {Object} cell - the cell to write (a copy, when simulating)
   * @param {number} cellX
   * @param {number} cellY
   * @param {number} localX - 0..CELL_WIDTH-1
   * @param {number} localY - 0..CELL_HEIGHT-1
   * @param {Object} colorSelection - { ink, paper, bright, flash, *Transparent }
   * @param {string} mode - DRAW_MODE value
   * @param {Map} eraseStroke - per-batch "wipe or keep" memory for ERASE_ALL
   * @param {boolean} inBatch - whether a stroke is open (see _applyEraseAll)
   * @param {Map} [shownStroke] - per-batch "what the page shows" memory (see _shownFor)
   * @returns {boolean} true if the write changed something
   * @private
   */
  _applyToCell(layer, cell, cellX, cellY, localX, localY, colorSelection, mode,
    eraseStroke, inBatch, shownStroke) {
    // Indexed modes (pixelDepth > 1, Phase 13): pixels are palette indices,
    // not ink bits. No cell attributes, so nothing here applies to them.
    if (cell.indices) {
      return this._applyIndexed(layer, cell, localX, localY, colorSelection, mode);
    }

    if (!layer.isBackground && !cell.altered) {
      // An empty upper-layer cell is see-through, and its stored attributes
      // are placeholder black-on-white that the artist never saw. Clearing a
      // pixel there has nothing to clear: marking it altered would turn a
      // transparent square opaque, which is what Delete, Outline and every
      // flip used to do to the layers below (2026-09-16).
      if (this._clearsOnly(cell, colorSelection, mode)) return false;
      // Every other mode is about to make this cell real, so it starts from
      // what the page shows there - otherwise the channels this mode does not
      // write (Pixels Only's four, Ink Recolour's paper) would come out as
      // that placeholder. ERASE_ALL is exempt: it resets to the defaults by
      // definition and leaves the cell see-through.
      if (mode !== DRAW_MODE.ERASE_ALL) {
        const shown = this._shownFor(layer, cellX, cellY, shownStroke, inBatch);
        cell.ink = shown.ink;
        cell.paper = shown.paper;
        cell.bright = shown.bright;
        cell.flash = shown.flash;
        if (cell.pixelsB) {
          const shownB = this._shownFor(layer, cellX, cellY, shownStroke, inBatch, 1);
          cell.inkB = shownB.ink;
          cell.paperB = shownB.paper;
          cell.brightB = shownB.bright;
          cell.flashB = shownB.flash;
        }
      }
    }

    const sel = this._resolveTransparent(layer, cellX, cellY, colorSelection, mode,
      shownStroke, inBatch);

    if (cell.pixelsB) {
      return this._applyGiga(layer, cell, cellX, cellY, localX, localY, sel, mode,
        eraseStroke, inBatch);
    }
    return this._applyMode(layer, cell, cellX, cellY, localX, localY, sel, mode,
      eraseStroke, inBatch);
  }

  /**
   * The per-mode rules on one bitmap plane and one attribute set - the whole
   * classic cell, or one screen of a GigaScreen cell (see _applyGiga).
   * @returns {boolean} true if the write changed something
   * @private
   */
  _applyMode(layer, cell, cellX, cellY, localX, localY, sel, mode, eraseStroke, inBatch) {
    switch (mode) {
      case DRAW_MODE.NORMAL:
        this._applyNormalDraw(cell, localX, localY, sel);
        return true;

      case DRAW_MODE.NORMAL_ERASE:
        this._applyNormalErase(cell, localX, localY, sel);
        return true;

      case DRAW_MODE.ERASE_ALL:
        this._applyEraseAll(cell, localX, localY, layer,
          `${layer.id}:${cellY * ZX_SPECTRUM.GRID_COLS + cellX}`, eraseStroke, inBatch);
        return true;

      case DRAW_MODE.ERASE:
        this._applyErase(cell, localX, localY);
        return true;

      case DRAW_MODE.ATTRIBUTES_ONLY:
        this._applyAttributesOnly(cell, sel);
        return true;

      case DRAW_MODE.PIXEL_ONLY:
        this._applyPixelOnly(cell, localX, localY);
        return true;

      case DRAW_MODE.INK:
        this._applyInkDraw(cell, localX, localY, sel);
        return true;

      case DRAW_MODE.PAPER:
        this._applyPaperDraw(cell, localX, localY, sel);
        return true;

      case DRAW_MODE.XOR:
      case DRAW_MODE.XOR_PIXEL:
        this._applyXOR(cell, localX, localY, sel);
        return true;

      default:
        Logger.warn('PixelDrawRoutine', `Unknown draw mode: ${mode}`);
        return false;
    }
  }

  /**
   * What the page shows at a cell - LayerManager.attrsShowing - asked once per
   * cell per stroke rather than once per pixel write.
   *
   * attrsShowing walks the layer stack top-down, so asking it on every write
   * made a "use existing" stroke cost one walk per PIXEL: measured 2026-09-16,
   * 100,000 writes with the Ink box on went from 13 ms to 31 ms at eight
   * layers, and the cost grows with every layer added.
   *
   * Holding the answer for the length of the batch is exact, not approximate,
   * for the same reason _eraseStroke is: inside one batch the only thing
   * writing to the document is the batch itself. The one cell it can change is
   * the drawing layer's own, and the first write there copies the shown value
   * into exactly the channels a transparent box asks for - so asking again
   * would return that same value. Outside a batch every write is its own
   * stroke and is answered fresh.
   * @private
   */
  _shownFor(layer, cellX, cellY, shownStroke, inBatch, plane = 0) {
    if (!inBatch || !shownStroke) return LayerManager.attrsShowing(cellX, cellY, plane);
    const key = (plane * ZX_SPECTRUM.GRID_ROWS + cellY) * ZX_SPECTRUM.GRID_COLS + cellX;
    let shown = shownStroke.get(key);
    if (shown === undefined) {
      shown = LayerManager.attrsShowing(cellX, cellY, plane);
      shownStroke.set(key, shown);
    }
    return shown;
  }

  /**
   * GigaScreen: one write lands on BOTH screens of the cell (2026-09-23).
   *
   * The artist paints one of the cell's four blends (GIGA_SLOTS, carried as
   * `colorSelection.gigaSlot`; ink on both screens when absent, so every
   * caller that knows nothing of GigaScreen paints a solid colour). The slot
   * says, per screen, whether that screen's pixel is ink or paper, and the
   * ordinary per-mode rules then run once on each screen - screen B swapped
   * into place so there is ONE definition of every mode, not two. Screen B's
   * colours come from `inkB`/`paperB`/`brightB`/`flashB`, falling back to
   * screen A's.
   *
   * What each mode does with the slot:
   *   NORMAL                - each screen's bit set or cleared by the slot; both
   *                           colour sets stamped. Slot 0 paints the paper blend.
   *   PIXEL_ONLY            - the same bits, no colours
   *   NORMAL_ERASE, ERASE   - clear both screens (the right button's paper,
   *                           the primitive)
   *   XOR / XOR_PIXEL       - invert both screens: slot s becomes 3 - s
   *   INK, PAPER, ATTRIBUTES_ONLY - recolour each screen from its own colours
   *   ERASE_ALL             - see _applyGigaEraseAll
   * @returns {boolean} true if the write changed something
   * @private
   */
  _applyGiga(layer, cell, cellX, cellY, localX, localY, sel, mode, eraseStroke, inBatch) {
    if (mode === DRAW_MODE.ERASE_ALL) {
      return this._applyGigaEraseAll(cell, localX, localY, layer,
        `${layer.id}:${cellY * ZX_SPECTRUM.GRID_COLS + cellX}`, eraseStroke, inBatch);
    }
    const slot = sel && sel.gigaSlot != null ? sel.gigaSlot : GIGA_SLOTS.INK_INK;
    const modeA = this._gigaPlaneMode(mode, GIGA_SLOTS.bitA(slot));
    const modeB = this._gigaPlaneMode(mode, GIGA_SLOTS.bitB(slot));
    const selB = sel ? {
      ...sel,
      ink: sel.inkB != null ? sel.inkB : sel.ink,
      paper: sel.paperB != null ? sel.paperB : sel.paper,
      bright: sel.brightB != null ? sel.brightB : sel.bright,
      flash: sel.flashB != null ? sel.flashB : sel.flash
    } : sel;

    const changedA = this._applyMode(layer, cell, cellX, cellY, localX, localY, sel, modeA,
      eraseStroke, inBatch);
    LayerManagerClass.swapCellPlanes(cell);
    let changedB;
    try {
      changedB = this._applyMode(layer, cell, cellX, cellY, localX, localY, selB, modeB,
        eraseStroke, inBatch);
    } finally {
      LayerManagerClass.swapCellPlanes(cell);
    }
    return changedA || changedB;
  }

  /**
   * Does this write only clear pixels and touch no colour - the primitive
   * ERASE, on every screen the cell has? In GigaScreen that is also Pixels
   * Only painting paper on both screens (slot 0), which
   * _applyGiga turns into ERASE on each plane: on an empty upper-layer cell
   * it has nothing to clear, and must not make the cell opaque either.
   * @private
   */
  _clearsOnly(cell, colorSelection, mode) {
    if (mode === DRAW_MODE.ERASE) return true;
    if (!cell.pixelsB) return false;
    const slot = colorSelection && colorSelection.gigaSlot != null
      ? colorSelection.gigaSlot : GIGA_SLOTS.INK_INK;
    return this._gigaPlaneMode(mode, GIGA_SLOTS.bitA(slot)) === DRAW_MODE.ERASE
      && this._gigaPlaneMode(mode, GIGA_SLOTS.bitB(slot)) === DRAW_MODE.ERASE;
  }

  /**
   * The single-screen mode a GigaScreen write applies to one screen, given
   * that screen's bit in the painted slot.
   * @private
   */
  _gigaPlaneMode(mode, bit) {
    switch (mode) {
      case DRAW_MODE.NORMAL: return bit ? DRAW_MODE.NORMAL : DRAW_MODE.NORMAL_ERASE;
      case DRAW_MODE.PIXEL_ONLY: return bit ? DRAW_MODE.PIXEL_ONLY : DRAW_MODE.ERASE;
      default: return mode;
    }
  }

  /**
   * The eraser tool on a GigaScreen cell: _applyEraseAll's rule over the whole
   * cell. The first pass clears the dot on both screens and keeps both colour
   * sets; a pass that finds the cell empty of ink on BOTH screens wipes both
   * colour sets and leaves an upper-layer cell see-through again.
   * @private
   */
  _applyGigaEraseAll(cell, localX, localY, layer, strokeKey, eraseStroke, inBatch) {
    let wipe = inBatch ? eraseStroke.get(strokeKey) : undefined;
    if (wipe === undefined) {
      wipe = cell.pixels.every(row => row === 0) && cell.pixelsB.every(row => row === 0);
      if (inBatch) eraseStroke.set(strokeKey, wipe);
    }

    const bitPosition = 7 - localX;
    cell.pixels[localY] &= ~(1 << bitPosition);
    cell.pixelsB[localY] &= ~(1 << bitPosition);

    if (!wipe) return true;

    const d = DEFAULT_CELL_ATTRS;
    cell.ink = cell.inkB = d.ink;
    cell.paper = cell.paperB = d.paper;
    cell.bright = cell.brightB = d.bright;
    cell.flash = cell.flashB = d.flash;
    cell.altered = !!(layer && layer.isBackground);
    return true;
  }

  /**
   * Resolve the transparent ("use existing") boxes into concrete colours.
   *
   * THE DEFINITION (the artist's, 2026-09-16): a transparent Ink or Paper
   * takes the cell's PRE-EXISTING value, and that value is what the page
   * SHOWS at that cell - the topmost visible layer that has its own value
   * there, even one ABOVE the layer being drawn on, else the background
   * (LayerManager.attrsShowing). Hidden layers do not count. It is copied at
   * the moment of the write and does not keep following the page afterwards.
   *
   * Bright and Flash have the same box (2026-10-08, ZX Paintbrush's BRIGHT 8 /
   * FLASH 8) and follow the same definition. In ULAplus the two bits are the
   * cell's CLUT and in ULANext its paper bank, so keeping them keeps those.
   *
   * Only the modes that write colours need it; the rest never read these
   * fields. The resolved selection carries the flags as false, so the _apply*
   * functions below simply write what they are given.
   * @returns {Object} colorSelection, resolved (the original when nothing is transparent)
   * @private
   */
  _resolveTransparent(layer, cellX, cellY, colorSelection, mode, shownStroke, inBatch) {
    if (!colorSelection) return colorSelection;
    if (!colorSelection.inkTransparent && !colorSelection.paperTransparent &&
        !colorSelection.brightTransparent && !colorSelection.flashTransparent) {
      return colorSelection;
    }
    if (mode !== DRAW_MODE.NORMAL && mode !== DRAW_MODE.NORMAL_ERASE &&
        mode !== DRAW_MODE.ATTRIBUTES_ONLY && mode !== DRAW_MODE.INK &&
        mode !== DRAW_MODE.PAPER && mode !== DRAW_MODE.XOR &&
        mode !== DRAW_MODE.XOR_PIXEL) {
      return colorSelection;
    }
    const shown = this._shownFor(layer, cellX, cellY, shownStroke, inBatch);
    const resolved = {
      ...colorSelection,
      ink: colorSelection.inkTransparent ? shown.ink : colorSelection.ink,
      paper: colorSelection.paperTransparent ? shown.paper : colorSelection.paper,
      bright: colorSelection.brightTransparent ? shown.bright : colorSelection.bright,
      flash: colorSelection.flashTransparent ? shown.flash : colorSelection.flash,
      inkTransparent: false,
      paperTransparent: false,
      brightTransparent: false,
      flashTransparent: false
    };
    // GigaScreen: "use existing" means each screen's own existing colour -
    // and its own bright and flash.
    if (ZX_SPECTRUM.SCREENS === 2) {
      const shownB = this._shownFor(layer, cellX, cellY, shownStroke, inBatch, 1);
      if (colorSelection.inkTransparent) resolved.inkB = shownB.ink;
      if (colorSelection.paperTransparent) resolved.paperB = shownB.paper;
      if (colorSelection.brightTransparent) resolved.brightB = shownB.bright;
      if (colorSelection.flashTransparent) resolved.flashB = shownB.flash;
    }
    return resolved;
  }

  /**
   * What ONE cell would look like after a set of writes, without touching the
   * document - the preview half of the gate.
   *
   * Runs the real `_applyToCell` against a copy of the cell, so a preview
   * cannot drift from what a commit does: same seeding, same transparent
   * resolution, same per-mode rules. Pair it with
   * LayerManager.previewCellColours to get the pixels a preview should paint.
   *
   * ERASE_ALL's "wipe or keep" memory is local to the call, so a simulation
   * never disturbs a live stroke.
   * @param {Layer} layer - the layer the write would land on
   * @param {number} cellX
   * @param {number} cellY
   * @param {Array<{localX: number, localY: number, mode: string, sel?: Object}>} writes
   *   - `sel` overrides colorSelection for that one write (an inversion's
   *   per-pixel GigaScreen blend)
   * @param {Object} colorSelection
   * @returns {Object|null} the modified COPY of the cell, or null out of bounds
   */
  simulateCell(layer, cellX, cellY, writes, colorSelection) {
    const src = layer && layer.getCell(cellX, cellY);
    if (!src) return null;

    const clone = {
      ink: src.ink, paper: src.paper, bright: src.bright, flash: src.flash,
      altered: src.altered,
      pixels: new Uint8Array(src.pixels)
    };
    if (src.indices) clone.indices = new Int16Array(src.indices);
    if (src.pixelsB) {
      clone.pixelsB = new Uint8Array(src.pixelsB);
      clone.inkB = src.inkB;
      clone.paperB = src.paperB;
      clone.brightB = src.brightB;
      clone.flashB = src.flashB;
    }

    const eraseStroke = new Map();
    const shownStroke = new Map();
    for (let i = 0; i < writes.length; i++) {
      const w = writes[i];
      this._applyToCell(layer, clone, cellX, cellY, w.localX, w.localY,
        w.sel || colorSelection, w.mode, eraseStroke, true, shownStroke);
    }
    return clone;
  }

  /**
   * Indexed-mode apply (Phase 13). Draw-mode semantics on per-pixel
   * palette indices:
   *   NORMAL / PIXEL_ONLY / INK - write the drawing index (an
   *     explicit `colorSelection.index` wins, else ColorManager's indexed
   *     ink; clipboard/stamp paths pass per-pixel indices through here)
   *   PAPER / NORMAL_ERASE — write the indexed paper index as a real value on
   *     the current layer. The right button paints paper, exactly as the
   *     classic path stamps cell.paper: it is not the same as declining to
   *     colour the pixel, so it must never fall through to the transparency
   *     index below (that silently reverted every right-click on an upper
   *     layer to "nothing was drawn here", the same as the eraser tool).
   *   ERASE / ERASE_ALL — the transparency index (−1) on upper layers, so the
   *     pixel inherits whatever the layer below shows; the indexed paper on
   *     the background (which has no layer below to inherit from)
   *   XOR / XOR_PIXEL — toggle: a pixel already at the drawing index erases,
   *     anything else takes the drawing index (the closest 1-bit-XOR
   *     analogue); the two differ only in the caller's stroke-dedup gate,
   *     never here
   *   ATTRIBUTES_ONLY — no-op (indexed cells have no attributes)
   * @returns {boolean} false when the mode is a no-op
   * @private
   */
  _applyIndexed(layer, cell, localX, localY, colorSelection, mode) {
    const pos = localY * ZX_SPECTRUM.CELL_WIDTH + localX;
    const maxIndex = ZX_SPECTRUM.PALETTE_SIZE - 1;
    const inkIdx = Helpers.clamp(
      colorSelection && colorSelection.index != null
        ? colorSelection.index
        : (window.ColorManager ? ColorManager.getIndexedInk() : 0),
      0, maxIndex);
    const paperIdx = Helpers.clamp(
      window.ColorManager ? ColorManager.getIndexedPaper() : 0, 0, maxIndex);
    const eraseIdx = layer.isBackground ? paperIdx : -1;

    switch (mode) {
      case DRAW_MODE.NORMAL:
      case DRAW_MODE.PIXEL_ONLY:
      case DRAW_MODE.INK:
        cell.indices[pos] = inkIdx;
        break;
      // Right button: a real, opaque write of the paper index on the current
      // layer - never the transparency index, which would silently make it
      // the eraser tool instead.
      case DRAW_MODE.PAPER:
      case DRAW_MODE.NORMAL_ERASE:
        cell.indices[pos] = paperIdx;
        break;
      // The primitive and the eraser tool: let the pixel inherit from below.
      case DRAW_MODE.ERASE:
      case DRAW_MODE.ERASE_ALL:
        cell.indices[pos] = eraseIdx;
        break;
      case DRAW_MODE.XOR:
      case DRAW_MODE.XOR_PIXEL:
        cell.indices[pos] = cell.indices[pos] === inkIdx ? eraseIdx : inkIdx;
        break;
      case DRAW_MODE.ATTRIBUTES_ONLY:
        return false;
      default:
        Logger.warn('PixelDrawRoutine', `Unknown draw mode: ${mode}`);
        return false;
    }

    cell.altered = true;
    return true;
  }

  /**
   * Apply normal draw — set the pixel to INK and paint the cell with BOTH the
   * selected INK and PAPER colours (the full CLUT selection). This is the
   * standard "draw with the current attributes" mode. The ink-transparent /
   * paper-transparent boxes still suppress their respective colour write, so
   * Normal + paper-transparent gives an ink-only mark and Normal +
   * ink-transparent a paper-only one.
   * @private
   */
  _applyNormalDraw(cell, localX, localY, colorSelection) {
    // Set pixel as INK (drawn)
    const bitPosition = 7 - localX;
    cell.pixels[localY] |= (1 << bitPosition);

    this._stampAttributes(cell, colorSelection);

    // Mark cell as altered (for layer compositing)
    cell.altered = true;

    // 2-color constraint is inherently enforced by the data structure:
    // - Each pixel is 1 bit (INK or PAPER)
    // - Cell stores only 2 colors (INK + PAPER)
    // - Bright flag applies to both colors equally
    // Therefore, impossible to have 3+ colors in one cell
  }

  /**
   * The cell's ink/paper/bright/flash from the attribute bar.
   *
   * Shared by every mode that colours a cell, so "what does drawing do to the
   * attributes" has ONE answer. All four fields are written; a transparent
   * ("use existing") Ink or Paper has already been resolved to the colour the
   * page shows there by _resolveTransparent, so this writes that. Bright and
   * flash are ALWAYS written, each as its own value.
   *
   * They used to be written only alongside a colour, on the argument that they
   * are bits of the same attribute byte. That never followed - the byte is
   * rewritten whole and can keep any part of it - and it made the Bright and
   * Flash toggles silently do nothing whenever both boxes were on "use
   * existing", which is exactly how Recolour leaves them (2026-09-15). The
   * only mode that leaves bright and flash alone is Pixels Only, which writes
   * no attributes at all. The XOR paste preview in SelectionService mirrors
   * this rule and must change with it.
   * @private
   */
  _stampAttributes(cell, colorSelection) {
    if (!colorSelection.inkTransparent) {
      cell.ink = colorSelection.ink;
    }
    if (!colorSelection.paperTransparent) {
      cell.paper = colorSelection.paper;
    }
    cell.bright = colorSelection.bright;
    cell.flash = colorSelection.flash;
  }

  /**
   * Right button: remove the ink, keep colouring the cell.
   *
   * The mirror of _applyNormalDraw and the reason it exists separately from
   * _applyErase: taking ink away is not the same as declining to colour the
   * cell. On the Spectrum the right button paints PAPER, and the cell still
   * takes the ink/paper/bright/flash you have selected - so a right-button
   * stroke over a differently-coloured area recolours it exactly as a
   * left-button stroke would, it just leaves no ink behind.
   * @private
   */
  _applyNormalErase(cell, localX, localY, colorSelection) {
    const bitPosition = 7 - localX;
    cell.pixels[localY] &= ~(1 << bitPosition);

    this._stampAttributes(cell, colorSelection);
    cell.altered = true;
  }

  /**
   * The eraser TOOL: dots first, colours only on a later pass.
   *
   * A stroke that reaches a cell with ink in it clears dots and touches none of
   * the four colours - not even when it takes the last dot. A stroke that
   * reaches a cell ALREADY empty of ink wipes them: ink, paper, bright and
   * flash go back to DEFAULT_CELL_ATTRS, and an upper-layer cell becomes
   * unaltered, which is what makes it transparent again.
   *
   * The artist asked for this (2026-09-15): erasing dots must not cost the
   * cell's colours, and wiping them is a separate, deliberate second pass. It
   * replaced a staged reset (paper and flash on contact, ink and bright with
   * the last dot), which recoloured cells the artist had only meant to clear.
   *
   * "Pass" is the BATCH, not the call. One drag crosses the same cell many
   * times, so the decision is made when the batch first reaches the cell and
   * held for the rest of it (_eraseStroke) - otherwise the stamp after the one
   * that took the last dot would wipe the colours in the same stroke. Outside
   * a batch every call is its own pass.
   * @param {string} strokeKey - layer + cell identity for the stroke memory
   * @param {Map} eraseStroke - the stroke memory (the live one, or a
   *   simulation's own)
   * @param {boolean} inBatch - true while a stroke is open
   * @private
   */
  _applyEraseAll(cell, localX, localY, layer, strokeKey, eraseStroke, inBatch) {
    let wipe = inBatch ? eraseStroke.get(strokeKey) : undefined;
    if (wipe === undefined) {
      wipe = cell.pixels.every(row => row === 0);
      if (inBatch) eraseStroke.set(strokeKey, wipe);
    }

    const bitPosition = 7 - localX;
    cell.pixels[localY] &= ~(1 << bitPosition);

    if (!wipe) return;

    cell.ink = DEFAULT_CELL_ATTRS.ink;
    cell.paper = DEFAULT_CELL_ATTRS.paper;
    cell.bright = DEFAULT_CELL_ATTRS.bright;
    cell.flash = DEFAULT_CELL_ATTRS.flash;
    // The background has nothing behind it, so it stays painted; an upper
    // layer goes back to showing what is underneath.
    cell.altered = !!(layer && layer.isBackground);
  }

  /**
   * Apply erase (clear the pixel, touch nothing else).
   *
   * The PRIMITIVE, not a user-facing mode. The selection and transform
   * services lift and move pixels with it and must not have attributes
   * rewritten underneath them, and Pixels Only uses it for its right button.
   * The right button in Normal wants _applyNormalErase; the eraser tool wants
   * _applyEraseAll.
   *
   * On an EMPTY upper-layer cell it never runs at all (_applyToCell returns
   * false): there is no pixel to clear, and marking the cell altered would
   * make a see-through square opaque black-on-white over the layers below.
   * @private
   */
  _applyErase(cell, localX, localY) {
    // Clear pixel (set to PAPER)
    const bitPosition = 7 - localX;
    cell.pixels[localY] &= ~(1 << bitPosition);

    // Mark cell as altered (for layer compositing)
    cell.altered = true;
  }

  /**
   * Apply attributes only (change colors, don't modify pixels) - the Recolour
   * attribute op, the attribute flood fill and the Attributes Only draw mode.
   *
   * The attributes follow _stampAttributes exactly - with both boxes on "use
   * existing" it changes bright and flash and nothing else.
   * @private
   */
  _applyAttributesOnly(cell, colorSelection) {
    this._stampAttributes(cell, colorSelection);

    // Mark cell as altered (for layer compositing)
    cell.altered = true;
  }

  /**
   * Pixels Only draw - set the pixel bit, never touch cell attributes. Its
   * right button is the ERASE primitive (resolveUserMode).
   * @private
   */
  _applyPixelOnly(cell, localX, localY) {
    cell.pixels[localY] |= (1 << (7 - localX));
    cell.altered = true;
  }

  /**
   * INK draw — replace ONLY the cell's INK colour with the CLUT selection, plus
   * apply the current BRIGHT and FLASH state. The pixel bits and the PAPER
   * colour are left untouched. The mirror image of PAPER draw below.
   * localX/localY unused — ink is a cell-wide attribute.
   * @private
   */
  _applyInkDraw(cell, localX, localY, colorSelection) {
    if (!colorSelection.inkTransparent) {
      cell.ink = colorSelection.ink;
    }
    // BRIGHT/FLASH are set/unset via the same CLUT mechanism as the colour.
    cell.bright = colorSelection.bright;
    cell.flash = colorSelection.flash;
    cell.altered = true;
  }

  /**
   * PAPER draw — replace ONLY the cell's PAPER colour with the CLUT selection,
   * plus apply the current BRIGHT and FLASH state. The pixel bits are untouched
   * (ink pixels stay ink) and the INK colour is left exactly as it was.
   * localX/localY unused — paper is a cell-wide attribute.
   * @private
   */
  _applyPaperDraw(cell, localX, localY, colorSelection) {
    if (!colorSelection.paperTransparent) {
      cell.paper = colorSelection.paper;
    }
    // BRIGHT/FLASH are set/unset via the same CLUT mechanism as the colour.
    cell.bright = colorSelection.bright;
    cell.flash = colorSelection.flash;
    cell.altered = true;
  }

  /**
   * XOR draw — toggle pixel bit (ArtStudio OVER mode). Also updates attributes.
   * Shared by DRAW_MODE.XOR (once-per-stroke, gated further up in draw()) and
   * DRAW_MODE.XOR_PIXEL (every write) — the toggle math is identical, only
   * how often this gets called differs.
   * @private
   */
  _applyXOR(cell, localX, localY, colorSelection) {
    const bitPosition = 7 - localX;
    cell.pixels[localY] ^= (1 << bitPosition);
    if (!(colorSelection && colorSelection.keepColours)) this._stampAttributes(cell, colorSelection);
    cell.altered = true;
  }

  /**
   * Emit modification event
   * @private
   */
  _emitModified(cells) {
    EventBus.emit(EVENTS.CANVAS_DIRTY, { cells });
    StateManager.markModified();
  }

  /**
   * What makes two pixels "the same colour" for a flood region - the fill
   * and the gradient's fill both compare this. Indexed modes compare the
   * palette index; GigaScreen compares the blend (slot), since the three
   * inked blends are three colours the artist can see; everything else is
   * ink or paper.
   * @param {Object} state - from getPixelState
   * @returns {number|boolean}
   */
  regionKey(state) {
    if (state.index !== undefined) return state.index;
    if (state.slot !== undefined) return state.slot;
    return state.isInk;
  }

  /**
   * The write that INVERTS one pixel of a layer - shared by Invert Selection
   * and a stamp's own XOR checkbox. Ink becomes paper (ERASE: the cell keeps
   * its colours) and paper becomes ink in the given colours. GigaScreen
   * inverts each screen on its own, so blend s becomes 3 - s and inverting
   * twice gives the picture back.
   * @param {Layer} layer
   * @param {number} pixelX
   * @param {number} pixelY
   * @param {Object} colorSelection
   * @returns {{mode: string, sel: Object}}
   */
  invertWrite(layer, pixelX, pixelY, colorSelection) {
    if (ZX_SPECTRUM.SCREENS === 2) {
      const target = GIGA_SLOTS.INK_INK - layer.getPixelSlot(pixelX, pixelY);
      return target === GIGA_SLOTS.PAPER_PAPER
        ? { mode: DRAW_MODE.ERASE, sel: colorSelection }
        : { mode: DRAW_MODE.NORMAL, sel: { ...colorSelection, gigaSlot: target } };
    }
    return {
      mode: layer.getPixelState(pixelX, pixelY) ? DRAW_MODE.ERASE : DRAW_MODE.NORMAL,
      sel: colorSelection
    };
  }

  /**
   * Get pixel state at coordinates
   *
   * @param {number} pixelX - X coordinate (0-255)
   * @param {number} pixelY - Y coordinate (0-191)
   * @param {Object} options - { layer }
   * @returns {Object|null} { isInk, cell } or null if out of bounds
   */
  getPixelState(pixelX, pixelY, options = {}) {
    if (!Validators.isValidPixelCoord(pixelX, pixelY)) {
      return null;
    }

    const layer = options.layer || LayerManager.getCurrentLayer();
    if (!layer) return null;

    const cellX = Math.floor(pixelX / ZX_SPECTRUM.CELL_WIDTH);
    const cellY = Math.floor(pixelY / ZX_SPECTRUM.CELL_HEIGHT);
    const localX = pixelX % ZX_SPECTRUM.CELL_WIDTH;
    const localY = pixelY % ZX_SPECTRUM.CELL_HEIGHT;

    const cell = layer.getCell(cellX, cellY);
    if (!cell) return null;

    // Indexed cells report the palette index; `isInk` = pixel is set
    // (non-transparent), so mask-based callers keep working.
    if (cell.indices) {
      const index = cell.indices[localY * ZX_SPECTRUM.CELL_WIDTH + localX];
      return {
        isInk: index >= 0,
        index,
        cell: { ink: cell.ink, paper: cell.paper, bright: cell.bright, flash: cell.flash },
        cellX,
        cellY
      };
    }

    const bitPosition = 7 - localX;
    const bitA = (cell.pixels[localY] >> bitPosition) & 1;

    // GigaScreen: a pixel is marked when either screen shows ink, and `slot`
    // says which of the cell's four blends it is; `cellB` is screen B's colours.
    if (cell.pixelsB) {
      const bitB = (cell.pixelsB[localY] >> bitPosition) & 1;
      return {
        isInk: !!(bitA || bitB),
        slot: bitA * 2 + bitB,
        cell: { ink: cell.ink, paper: cell.paper, bright: cell.bright, flash: cell.flash },
        cellB: { ink: cell.inkB, paper: cell.paperB, bright: cell.brightB, flash: cell.flashB },
        cellX,
        cellY
      };
    }

    return {
      isInk: !!bitA,
      cell: {
        ink: cell.ink,
        paper: cell.paper,
        bright: cell.bright,
        flash: cell.flash
      },
      cellX,
      cellY
    };
  }

  /**
   * Draw a horizontal line of pixels
   *
   * Optimized for horizontal line drawing within a single row.
   *
   * @param {number} y - Y coordinate
   * @param {number} x1 - Start X coordinate
   * @param {number} x2 - End X coordinate
   * @param {Object} colorSelection - Color selection
   * @param {string} mode - Draw mode
   * @param {Object} options - Options
   */
  drawHorizontalLine(y, x1, x2, colorSelection, mode = DRAW_MODE.NORMAL, options = {}) {
    const startX = Math.min(x1, x2);
    const endX = Math.max(x1, x2);

    for (let x = startX; x <= endX; x++) {
      this.draw(x, y, colorSelection, mode, options);
    }
  }

  /**
   * Draw a vertical line of pixels
   *
   * @param {number} x - X coordinate
   * @param {number} y1 - Start Y coordinate
   * @param {number} y2 - End Y coordinate
   * @param {Object} colorSelection - Color selection
   * @param {string} mode - Draw mode
   * @param {Object} options - Options
   */
  drawVerticalLine(x, y1, y2, colorSelection, mode = DRAW_MODE.NORMAL, options = {}) {
    const startY = Math.min(y1, y2);
    const endY = Math.max(y1, y2);

    for (let y = startY; y <= endY; y++) {
      this.draw(x, y, colorSelection, mode, options);
    }
  }

  /**
   * Fill a rectangular region
   *
   * @param {number} x - Start X
   * @param {number} y - Start Y
   * @param {number} width - Width
   * @param {number} height - Height
   * @param {Object} colorSelection - Color selection
   * @param {string} mode - Draw mode
   * @param {Object} options - Options
   */
  fillRect(x, y, width, height, colorSelection, mode = DRAW_MODE.NORMAL, options = {}) {
    const endX = x + width;
    const endY = y + height;

    for (let py = y; py < endY; py++) {
      for (let px = x; px < endX; px++) {
        this.draw(px, py, colorSelection, mode, options);
      }
    }
  }

  /**
   * Clear a cell (set all pixels to PAPER, reset attributes to defaults)
   * For non-background layers, this makes the cell unaltered (transparent)
   *
   * @param {number} cellX - Cell X coordinate (0-31)
   * @param {number} cellY - Cell Y coordinate (0-23)
   * @param {Object} options - Options
   */
  clearCell(cellX, cellY, options = {}) {
    if (!Validators.isValidCellCoord(cellX, cellY)) {
      return;
    }

    const layer = options.layer || LayerManager.getCurrentLayer();
    if (!layer || layer.locked) return;

    const cell = layer.getCell(cellX, cellY);
    if (!cell) return;

    // Undo capture happens at action boundaries; clearCell on its own does not
    // open one. Callers that want clearCell undoable must wrap in beginBatch.

    // Reset cell to defaults
    cell.ink = DEFAULT_CELL_ATTRS.ink;
    cell.paper = DEFAULT_CELL_ATTRS.paper;
    cell.bright = DEFAULT_CELL_ATTRS.bright;
    cell.flash = DEFAULT_CELL_ATTRS.flash;
    cell.pixels.fill(0);
    if (cell.indices) {
      cell.indices.fill(layer.isBackground
        ? Helpers.clamp(window.ColorManager ? ColorManager.getIndexedPaper() : 0,
            0, ZX_SPECTRUM.PALETTE_SIZE - 1)
        : -1);
    }

    // For non-background layers, make cell unaltered (transparent)
    // Background layer cells stay altered
    if (!layer.isBackground) {
      cell.altered = false;
    }

    // Re-render using layer composition
    LayerManager.renderCell(cellX, cellY);

    if (!this.isInBatch) {
      this._emitModified([{ cellX, cellY }]);
    } else {
      const key = cellY * ZX_SPECTRUM.GRID_COLS + cellX;
      if (!this.pendingChanges.has(key)) {
        this.pendingChanges.set(key, { cellX, cellY });
      }
    }
  }

  /**
   * Clear the entire canvas
   *
   * @param {Object} options - Options { layer, skipUndo }
   */
  clearAll(options = {}) {
    this.beginBatch();

    for (let cellY = 0; cellY < ZX_SPECTRUM.GRID_ROWS; cellY++) {
      for (let cellX = 0; cellX < ZX_SPECTRUM.GRID_COLS; cellX++) {
        this.clearCell(cellX, cellY, { ...options, skipUndo: true });
      }
    }

    this.endBatch();
  }

}

// Create singleton instance
const PixelDrawRoutineInstance = new PixelDrawRoutineClass();

// Export to global scope
window.PixelDrawRoutine = PixelDrawRoutineInstance;

Logger.debug('PixelDrawRoutine', 'Pixel draw routine loaded');

})(); // End IIFE
