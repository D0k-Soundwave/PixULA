'use strict';
(function() {

/**
 * InputHandler — the universal input layer (docs/REFACTOR_PLAN.md §3).
 *
 * One Pointer-Events pipeline for mouse, touch and pressure pens, plus the
 * global keyboard map. Replaces the interim Phase-4 canvas-pointer-bridge.
 *
 * Input convention (do not change): the active tool's
 * onPointerDown/Move/Up/Leave are called DIRECTLY — ToolManager's
 * handlePointerUp clears isDrawing before delegating, which breaks the
 * gradient tool's two-phase flow. EVENTS.INPUT_POINTER_MOVE is emitted on
 * every move (cursor readout, text-tool stamp preview) and hover is forwarded
 * to tools implementing onPointerHover (gradient phase 2).
 *
 * Stroke integrity: setPointerCapture on pointerdown so strokes survive
 * leaving the canvas/iframe edge; getCoalescedEvents on pointermove feeds
 * every high-rate pen sample through the tools' existing Bresenham
 * interpolation; pointercancel is treated as stroke-end-with-commit.
 * Everything is feature-detected — a plain mouse is the always-works baseline.
 *
 * Pointer-type routing:
 *   pen      pressure flows to tools via the event (BrushEngine.mapPressure
 *            consumes it); tilt is recorded and handed to BrushEngine.setTilt
 *            where that hook exists; hover (buttons===0) shows a brush-outline
 *            preview via GridOverlay. Every control EXCEPT the tip is
 *            assignable in Preferences (barrel, second barrel, eraser tail ->
 *            any PEN_ACTIONS entry); js/utils/pen-map.js decodes which control
 *            was pressed and looks up its action, and _applyPenAction performs
 *            it. The tip always draws with the active tool.
 *   touch    one finger draws; two fingers pan (fact: EVENTS.INPUT_WHEEL_PAN —
 *            CanvasControls listens) + pinch-zoom around the gesture centroid
 *            (live CanvasSystem.setZoomPreview, committed snapped on release);
 *            long-press opens CanvasContextMenu. WHETHER a finger draws is
 *            decided by js/utils/touch-policy.js (pure, Node-tested) from three
 *            independent settings — see the touch-admission block below.
 *   mouse    unchanged: right-click is paper (tools read e.button/e.buttons)
 *            everywhere on the canvas, inside an active selection included;
 *            SHIFT+right-click opens the context menu in any tool, and a
 *            plain right-click opens it under the selection tool, which has
 *            no mark to make. Wheel pans and Ctrl+wheel zooms.
 *
 * Keyboard: the single-key tool map is GENERATED from TOOL_GROUPS (single
 * source with the rail and the shortcuts dialog — includes the 'shape'
 * umbrella id). The old app's transform hotkeys (H/V/R/I/O) are intentionally
 * NOT ported: they shadowed registry shortcuts (V=move, I=eyedropper).
 *
 * Special canvas modes (API relied on by components):
 *   enterAttrPaintMode/exitAttrPaintMode + _attrPaintMode  (clut-bar: Swap, Recolour, Copy colours,
 *                                                            Invert dots, Invert dots and colours)
 *   enterPatternCaptureMode                                 (pattern-panel)
 *   exitPatternCaptureMode                                  (transform-panel)
 * EVENTS.ATTR_PAINT_MODE announces the mode fact. Attribute paint mode is
 * STICKY: it is disarmed only by a new draw method (a tool choice or a
 * draw-mode change) or by clicking its own button off — a layer change,
 * Escape and transform actions all leave it armed. Pattern capture is
 * transient and exits on any of those.
 *
 * Touch admission (three layers, TOUCH_DEFAULTS + js/utils/touch-policy.js):
 *   1. no double touch — a touch arriving while a pen or mouse contact is down
 *      is the hand holding that device, not a second input device;
 *   2. the lockout window — touch ignored for `touchLockoutMs` after the last
 *      pen event (HOVER included: a pen approaching is the only warning that a
 *      palm is about to land) or mouse drag sample;
 *   3. the drawing switch — `touchDrawing` off leaves touch every navigation
 *      job (pan, pinch, long-press) and takes away only the mark.
 * A rejected contact does NOTHING — it does not fall through to panning,
 * because a palm that scrolls the canvas mid-stroke cannot be undone the way a
 * mark can. Layer 3 is the one reached without opening Preferences, from the
 * status-bar toggle, because it is the one changed mid-drawing;
 * setTouchDrawing() is its single writer and EVENTS.TOUCH_MODE_CHANGED the fact.
 *
 * Two things that are NOT touch-specific but exist for the same reason:
 * a pointerdown from a second pointer never takes over a stroke already in
 * flight (that is what let a palm both draw AND kill the pen stroke it landed
 * during), and a pointercancel on a TOUCH pointer REVERTS its stroke rather
 * than committing it — the OS retracting a contact is palm arbitration, and it
 * is better at that than any timer here.
 */
/** The undo-step name of a whole-cell tool's drag, by tool. */
const ATTR_PAINT_LABELS = Object.freeze({
  apply: 'Apply Attribute',
  swap: 'Swap INK/PAP',
  copy: 'Copy Attribute',
  invertDots: 'Invert Pixels',
  invertBoth: 'Invert Pixels and Attributes'
});

class InputHandlerClass {
  constructor() {
    this.canvas = null;       // main-canvas — coordinate reference
    this.inputTarget = null;  // iframe <body> — receives pointer/wheel events

    // Stroke state
    this.isDrawing = false;
    this.currentPointerId = null;
    // pointerType of the stroke in flight — TouchPolicy's activeContact, and
    // the thing that makes "is a pen down right now" answerable.
    this._strokePointerType = null;
    this.lastPoint = null;
    this.pressure = 1.0;
    this.tilt = { x: 0, y: 0 };
    this._strokeTool = null;  // per-stroke override (a pen control's action)
    this._penButtons = null;  // rewritten button mask for this stroke, or null
    this._penPanPending = false;       // a pen control asked for a pan drag
    this._contextMenuConsumed = false; // a pen control already spent this press

    // Keyboard state
    this.keysDown = new Set();
    this.modifiers = { shift: false, ctrl: false, alt: false, meta: false };
    this._toolShortcuts = this._buildToolShortcutMap();

    // Touch gesture state
    this.touches = new Map(); // touch pointers only
    this._gesture = { active: false, initialDistance: 0, initialZoom: 100, lastCentroid: null };

    // Palm rejection — timestamp of the most recent PRECISE input: any pen
    // event (hover included) or any mouse sample with a button down. A parked
    // mouse cursor is deliberately not precise input; see _notePreciseInput.
    // The window itself is TOUCH_DEFAULTS.lockoutMs, a live preference.
    this._lastPreciseTime = 0;
    // Once true, pressure sensitivity is permanently resolved (explicit
    // choice or already on) and _maybeAutoEnablePressure has nothing left
    // to decide — cached so the pen hover/move hot path stops re-reading
    // StateManager for it after the first resolution.
    this._pressureAutoDecided = false;
    // Set for the life of one touch when the policy said navigate: the pan
    // branch reads it instead of re-deciding, so one contact gets one verdict.
    this._touchNavigating = false;
    // A touch stroke the OS may yet retract (palm arbitration). Only touch,
    // because only touch gets arbitrated.
    this._touchStrokeRevocable = false;

    // Long-press (touch) -> context menu
    this._longPressTimer = null;
    this._longPressOrigin = null;
    // A finger that is down but not yet handed to the tool: { down, moves }
    this._heldTouch = null;
    this.LONG_PRESS_MS = 600;
    this.LONG_PRESS_SLOP_PX = 8;

    // Special modes
    this._stampMode = null;          // 'stamp' | 'erase' | null
    this._patternCaptureSize = 0;    // 0 = inactive
    this._attrPaintMode = null;      // 'apply' | 'swap' | 'copy' | 'invertDots' | 'invertBoth' | null
    this._attrPaintLastCell = null;  // the previous cell of this drag: the cell walk starts there
    this._attrPaintVisited = null;   // cells this drag already inverted or swapped (twice would undo it)
    this._attrCopy = null;           // Copy colours: { picked } once the press has tried to pick
    this._escapeToolReset = false;   // true while Escape resets to the brush

    // Panning
    this._panMode = false;           // space-bar pan
    // A drag-pan that is not the space bar: one finger under the pan-only
    // preference, or a pen control assigned the pan action.
    this._dragPanActive = false;
    this._lastPanClient = null;

    // Hover footprint outline (mouse + pen; touch never hovers)
    this._hoverOutlineShown = false;
    this._hoverOutlinePoint = null;
    this._hoverOutlineTool = null;   // tool id the outline was computed for
    // Where the pointer last hovered over the canvas, for repainting the
    // footprint in place when something other than a move changes it. Null
    // once the pointer has left.
    this._lastHoverPoint = null;
    // True while a footprintCursor tool's mark stands in for the pointer
    this._markCursorOn = false;
    // How that mark is shown: 'cursor' (the hardware brush cursor), 'canvas'
    // (drawn on the pointer canvas) or null
    this._markVia = null;
    // The pointer as _getCanvasPoint last saw it, unrounded: fractional
    // picture pixels plus canvas-frame client px - what seats the brush
    // cursor's grid on the canvas grid
    this._pointerAt = null;
  }

  /** Initialize: wait for the canvas iframe, then attach all listeners. */
  init() {
    // Suppress the OS context menu over the iframe even before srcdoc loads
    document.addEventListener('contextmenu', (e) => {
      const iframe = CanvasSystem.getIframe && CanvasSystem.getIframe();
      if (iframe && (e.target === iframe || iframe.contains(e.target))) {
        e.preventDefault();
      }
    }, true);

    this._attachKeyboardEvents(document);

    // The touch settings are seeded in app.js with every other preference —
    // this used to be the one place that did its own, and the inconsistency
    // was the reason it went on being missed.

    CanvasSystem.onReady(() => {
      this.canvas = CanvasSystem.getCanvasElement('main-canvas');
      const iframeDoc = CanvasSystem.getIframeDocument();
      if (!this.canvas || !iframeDoc || !iframeDoc.body) {
        Logger.error('InputHandler', 'Canvas iframe not available');
        return;
      }
      this.inputTarget = iframeDoc.body;

      this._attachPointerEvents();
      this._attachWheelEvents();
      this._keyboardDoc = iframeDoc;
      this._attachKeyboardEvents(iframeDoc); // keys while canvas has focus
      this._suppressIframeContextMenu(iframeDoc);
      this._closeMenusOnIframeInteraction(iframeDoc);
      this._preventDefaults();

      // Chromium re-navigates srcdoc iframes on file:// after the initial
      // load (the benign "unique security origins" fallback), replacing the
      // document — and with it the keydown listener attached above. Without a
      // re-bind, the fresh iframe body swallows Ctrl+Z/Y and the tool keys
      // whenever the canvas has focus. Re-attach on every subsequent load.
      const iframe = CanvasSystem.getIframe && CanvasSystem.getIframe();
      if (iframe) iframe.addEventListener('load', () => this._rebindIframeKeyboard());

      Logger.info('InputHandler', 'Initialized (universal input, Phase 5)');
    });

    // A deliberate new DRAW METHOD — a tool choice or a draw-mode change —
    // exits the special canvas modes. Attribute paint mode is otherwise
    // STICKY (see deactivateSpecialModes): a layer change, Escape or a
    // transform leaves it armed, so it drops only here or when its own
    // Swap/Recolour button is clicked off.
    EventBus.on(EVENTS.TOOL_SELECTED,  () => {
      if (!this._escapeToolReset) this.deactivateSpecialModes();
      this._clearHoverOutline();
      // Deferred: ToolRail writes the new tool's cursor from its own
      // TOOL_SELECTED listener, and a brush's hidden pointer has to land
      // after that write, not before it.
      queueMicrotask(() => this._repaintHover());
    });
    EventBus.on(EVENTS.DRAW_MODE_CHANGED, () => {
      this.deactivateSpecialModes();
      this._repaintHover();
    });
    // Inverse changes what each button leaves, so the hover mark (which shows
    // the colour a click would paint) is redrawn. It does not leave a cell
    // operation: Swap and Recolour ignore the buttons' meaning.
    EventBus.on(EVENTS.INVERSE_CHANGED, () => this._repaintHover());
    // A whole-cell tool the new screen mode does not have must not stay armed
    // out of sight (its button is hidden there).
    EventBus.on(EVENTS.SCREEN_MODE_CHANGED, () => {
      if (this._attrPaintMode && !ColorManager.cellToolAvailable(this._attrPaintMode)) {
        this.exitAttrPaintMode();
      }
    });
    EventBus.on(EVENTS.LAYER_SELECTED, () => {
      this.exitPatternCaptureMode();
      this._repaintHover();
    });

    // Anything that changes the footprint, or the colour of the size-1 dot,
    // under a pointer that never moved: an option (size, brush type,
    // thickness...), a colour control, the palette, the screen mode. Repaint in
    // place instead of waiting for a mouse move.
    for (const channel of [EVENTS.TOOL_OPTIONS, EVENTS.COLOR_INK, EVENTS.COLOR_PAPER,
      EVENTS.COLOR_BRIGHT, EVENTS.COLOR_FLASH, EVENTS.PALETTE_CHANGED,
      EVENTS.SCREEN_MODE_CHANGED]) {
      EventBus.on(channel, () => this._repaintHover());
    }
  }

  // ── Special canvas modes ──────────────────────────────────────────────────

  /**
   * Enter attribute paint mode: clicking/dragging applies the chosen
   * attribute operation cell-by-cell without touching pixel bits.
   * @param {'apply'|'swap'|'copy'|'invertDots'|'invertBoth'} mode
   */
  enterAttrPaintMode(mode) {
    this._attrPaintMode = mode;
    this._attrPaintLastCell = null;
    this._attrPaintVisited = null;
    this._attrCopy = null;
    // The tool's own footprint outline is not the mark of a cell tool.
    this._clearHoverOutline();
    EventBus.emit(EVENTS.ATTR_PAINT_MODE, { mode });
  }

  /** Exit attribute paint mode and return to normal tool behaviour. */
  exitAttrPaintMode() {
    this._attrPaintMode = null;
    this._attrPaintLastCell = null;
    this._attrPaintVisited = null;
    this._attrCopy = null;
    EventBus.emit(EVENTS.ATTR_PAINT_MODE, { mode: null });
  }

  /**
   * Enter pattern capture mode: hovering previews a fixed-size area,
   * left-click captures it to the Mine pattern library, right-click exits.
   * @param {number} size - Capture area in pixels (8, 16, or 32)
   */
  enterPatternCaptureMode(size) {
    this._patternCaptureSize = size;
    // Through _clearHoverOutline so a hidden brush pointer comes back: capture
    // draws its own preview and never reaches the hover code that would.
    this._clearHoverOutline();
    if (window.GridOverlay) GridOverlay.clearFunctionPreview();
  }

  /** @private */
  _exitPatternCaptureMode() {
    this._patternCaptureSize = 0;
    if (window.GridOverlay) GridOverlay.clearFunctionPreview();
  }

  /**
   * Exit all special canvas modes (attr paint, pattern capture).
   *
   * Reserved for a deliberate new DRAW METHOD — a tool choice or a draw-mode
   * change. Attribute paint mode is sticky by design: everything else that
   * merely happens to touch the canvas (layer change, Escape, a transform)
   * must call exitPatternCaptureMode() instead so the armed Swap/Recolour
   * operation survives.
   */
  deactivateSpecialModes() {
    if (this._attrPaintMode) this.exitAttrPaintMode();
    this.exitPatternCaptureMode();
  }

  /**
   * Exit pattern capture only, leaving any armed attribute operation intact.
   * @see deactivateSpecialModes for why attribute paint mode is sticky.
   */
  exitPatternCaptureMode() {
    if (this._patternCaptureSize > 0) this._exitPatternCaptureMode();
  }

  /**
   * Apply the active whole-cell tool to the cell under the point - and to every
   * cell between the previous event's cell and this one, because a fast drag
   * jumps several cells between two pointer events. Cells outside the picture
   * restart the walk.
   * @param {{x: number, y: number}} point
   * @private
   */
  _applyAttrPaintAtPoint(point) {
    const cell = ZX_COORDS.pixelToCell(point.x, point.y);
    if (!Validators.isValidCellCoord(cell.x, cell.y)) {
      this._attrPaintLastCell = null;
      return;
    }
    const prev = this._attrPaintLastCell;
    if (prev && prev.x === cell.x && prev.y === cell.y) return;
    this._attrPaintLastCell = cell;

    let cells = [cell];
    if (prev) {
      cells = [];
      ToolBase.forEachLinePoint(prev.x, prev.y, cell.x, cell.y, (x, y) => {
        if (x !== prev.x || y !== prev.y) cells.push({ x, y });
      });
    }
    for (const c of cells) this._applyAttrPaintToCell(c);
    CanvasSystem.requestRender();
  }

  /**
   * One cell of a whole-cell tool, and - with Mirror on - its mirror cells, each
   * of which gets the same operation on its own content. The cell work is
   * TransformService's (public methods that open no batch: this drag's batch is
   * the only one, so one drag is one undo step).
   * @private
   */
  _applyAttrPaintToCell(cell) {
    const layer = LayerManager.getCurrentLayer();
    if (!layer || layer.locked) return;
    const mode = this._attrPaintMode;

    // Copy colours: the first cell of the drag only picks; a press outside the
    // picture picks nothing, and then the drag paints nothing.
    if (mode === 'copy' && !this._attrCopy) {
      this._attrCopy = { picked: TransformService.pickCellColours(cell.x, cell.y) };
      return;
    }

    for (const c of [cell, ...PixelDrawRoutine.getMirrorCells(cell.x, cell.y)]) {
      // Swapping or inverting a cell twice in one drag would put it back - and a
      // drag that crosses the mirror line reaches cells it has already mirrored.
      if (mode === 'swap' || mode === 'invertDots' || mode === 'invertBoth') {
        const key = c.x + ',' + c.y;
        if (!this._attrPaintVisited) this._attrPaintVisited = new Set();
        if (this._attrPaintVisited.has(key)) continue;
        this._attrPaintVisited.add(key);
      }
      if (mode === 'copy') { if (this._attrCopy.picked) TransformService.paintCellColours(c.x, c.y, this._attrCopy.picked); }
      else if (mode === 'invertDots') TransformService.invertCellDots(c.x, c.y);
      else if (mode === 'invertBoth') TransformService.invertCellDotsAndColours(c.x, c.y);
      else if (mode === 'swap') TransformService.swapCellColours(c.x, c.y);
      else if (mode === 'apply') TransformService.recolourCell(c.x, c.y);
    }
  }

  /** @private */
  _executePatternCapture(point) {
    const size = this._patternCaptureSize;
    // Exit synchronously before any async work so no later click is captured
    this._exitPatternCaptureMode();

    const x = clamp(point.x, 0, ZX_SPECTRUM.WIDTH  - size);
    const y = clamp(point.y, 0, ZX_SPECTRUM.HEIGHT - size);
    const bitmap = new Uint8Array(size * size);
    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const state = PixelDrawRoutine.getPixelState(x + px, y + py);
        bitmap[py * size + px] = (state && state.isInk) ? 1 : 0;
      }
    }

    if (!window.PatternService) return;
    const name = `cap-${Date.now().toString(36).slice(-6)}`;
    const patternObj = { name, userDefined: true, width: size, height: size, bitmap };

    PatternService.savePatternData(name, size, bitmap)
      .then(async (saved) => {
        // A capture that could not be filed must not become the active
        // pattern: the artist would be drawing with something the library
        // does not have, and would lose it at the next reload.
        if (!saved) return;
        await PatternService.setCurrentPattern(patternObj);
        ToolManager.getTool(TOOLS.BRUSH).takeUpPattern();
      });
  }

  // ── Pointer pipeline ──────────────────────────────────────────────────────

  /** @private */
  _attachPointerEvents() {
    const target = this.inputTarget;

    target.addEventListener('pointerdown',   (e) => this._onPointerDown(e));
    target.addEventListener('pointermove',   (e) => this._onPointerMove(e));
    target.addEventListener('pointerup',     (e) => this._onPointerUp(e));
    // pointercancel means the system took the pointer away. For a pen or a
    // mouse that is an OS gesture interrupting real work, so the stroke so far
    // is kept (end-with-commit). For a TOUCH pointer it is palm arbitration —
    // the platform deciding the contact was never intentional — and Windows Ink
    // and iPadOS are better at that judgement than any timer in this file, so
    // the stroke is rolled back instead. Committing it was the old behaviour
    // and is exactly the mark the artist is complaining about.
    target.addEventListener('pointercancel', (e) => {
      if (e.pointerType === 'touch') this._revokeTouchStroke(e);
      else this._onPointerUp(e);
    });

    target.addEventListener('pointerleave', (e) => {
      this._lastHoverPoint = null;
      EventBus.emit(EVENTS.INPUT_POINTER_LEAVE, { pointerType: e.pointerType });
      if (this._patternCaptureSize > 0) {
        if (window.GridOverlay) GridOverlay.clearFunctionPreview();
        return;
      }
      if (this.isDrawing) {
        // Without capture (older engines) a stroke can leave the surface —
        // commit it. With capture held, leave only fires after up.
        this._onPointerUp(e);
        return;
      }
      this._clearHoverOutline();
      const tool = ToolManager.getCurrentTool();
      if (tool) tool.onPointerLeave(e);
    });

    // Right-click is a drawing action (paper) for every drawing tool, over the
    // whole canvas — an active selection does not carve a hole in the tool the
    // artist is holding (that read as the right button being broken, and with
    // the drawing guide set to 'inside' it broke exactly the region being
    // worked in). The canvas menu is reached by SHIFT+right-click in any tool
    // (no pointer path binds Shift to the right button, so the combination is
    // free everywhere), by a plain right-click under the SELECTION tool, whose
    // right button has no mark to make, and by long-press on touch.
    // contextmenu fires after pointerup, so one right-click = one action.
    target.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (!window.CanvasContextMenu) return;
      // A pen barrel press reports button 2 and has already run as a stroke
      // (eyedropper) — it must not also raise the menu.
      if (this._contextMenuConsumed) { this._contextMenuConsumed = false; return; }
      if (this._rightClickOpensMenu(e.shiftKey)) {
        this._showCanvasContextMenu(e.clientX, e.clientY);
      }
    }, true);
  }

  /**
   * Does a right click ASK FOR THE MENU, rather than make a mark?
   *
   * One predicate, because it is one question, and it used to be answered in
   * two places that could disagree - and did. `_onPointerDown` knew that an
   * engaged stamp means the right button draws; the `contextmenu` handler
   * never learned it, so erasing with a stamp under the selection tool both
   * rubbed out and opened a cut/copy/paste menu on top of the work.
   *
   * The three answers, in order of precedence:
   *
   *   Shift is an EXPLICIT request and outranks everything - it is the
   *   documented way to reach the menu from any tool, and without it a stamp
   *   session would have no route to Paste at all.
   *
   *   A FLOATING stamp means the right button is a tool: it erases with the
   *   stamp, so nothing is being asked for. Keyed on `isFloating()` and not on
   *   the current layer's `isStamp` flag, which stays true for a stamp layer
   *   that has been disengaged - that layer is not being drawn with, and a
   *   right click over it is a question again.
   *
   *   Otherwise only the SELECTION tool defers, because its right button has
   *   no mark to make. Every other tool draws with it.
   *
   * @param {boolean} shiftKey
   * @returns {boolean} true when the click is a request for the menu
   * @private
   */
  _rightClickOpensMenu(shiftKey) {
    if (shiftKey) return true;
    if (window.SelectionService && SelectionService.isFloating()) return false;
    const tool = ToolManager.getCurrentTool();
    return !!(tool && tool.id === TOOLS.SELECTION);
  }

  /**
   * Suppress the OS right-click menu across the canvas iframe (both phases,
   * inner document and outer <iframe> element — engines differ on the target).
   * @param {Document} iframeDoc
   * @private
   */
  _suppressIframeContextMenu(iframeDoc) {
    const prevent = (e) => e.preventDefault();
    iframeDoc.addEventListener('contextmenu', prevent, true);
    iframeDoc.addEventListener('contextmenu', prevent);
    const outer = CanvasSystem.getIframe && CanvasSystem.getIframe();
    if (outer) {
      outer.addEventListener('contextmenu', prevent, true);
      outer.addEventListener('contextmenu', prevent);
    }
  }

  /**
   * Close any open menu-bar dropdown, and any open CanvasContextMenu (the
   * canvas edit menu, or PanelSection's panel reorder menu), the moment a
   * pointer goes down on the canvas. Both components' own click-outside
   * handlers live on the top document and never see this: the iframe is a
   * separate document, and it covers most of the screen, so without this a
   * menu only closed on a second click or Escape.
   * @param {Document} iframeDoc
   * @private
   */
  _closeMenusOnIframeInteraction(iframeDoc) {
    iframeDoc.addEventListener('pointerdown', () => {
      if (window.MenuSystem) MenuSystem.closeAllMenus();
      if (window.CanvasContextMenu) CanvasContextMenu.hide();
    }, true);
  }

  /** @private */
  _onPointerDown(e) {
    this._notePreciseInput(e);

    // Nothing is drawn while an animation plays (a press pauses it) or an export steps through its frames.
    if (window.AnimationService && AnimationService.isBusy()) {
      e.preventDefault();
      AnimationService.pause();
      return;
    }

    // ── Touch admission (js/utils/touch-policy.js) ──
    // Decided FIRST, before any bookkeeping: a rejected contact must not even
    // reach this.touches, or two palm contacts would start a pinch.
    this._touchNavigating = false;
    if (e.pointerType === 'touch') {
      const verdict = TouchPolicy.decide(this._touchState());
      if (verdict === TouchPolicy.IGNORE) return;
      this._touchNavigating = (verdict === TouchPolicy.NAVIGATE);
    }

    // ── One stroke at a time, part 1: everything that is not touch ──
    // The main guard is below, after the two-finger gesture gets its exception.
    // This half has to run FIRST because the special canvas modes underneath it
    // return before ever reaching that point — attribute paint sets isDrawing
    // and currentPointerId of its own, so without this a second pen or mouse
    // press took over an attribute drag exactly as it used to take over a
    // stroke. Touch is excluded here and judged below.
    if (e.pointerType !== 'touch' && this._isForeignPointer(e)) return;

    // ── Pattern capture mode — before any state mutation ──
    if (this._patternCaptureSize > 0) {
      if (e.button === 0) {
        this._executePatternCapture(this._getCanvasPoint(e, false));
      } else if (e.button === 2) {
        this._exitPatternCaptureMode();
      }
      return;
    }

    // ── Touch bookkeeping: second finger starts the pan/pinch gesture ──
    // Before the cell tools, which return below: with one of them in hand two
    // fingers used to paint instead of moving the picture (2026-12-30).
    if (e.pointerType === 'touch') {
      this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: false });
      if (this.touches.size === 2) {
        this._cancelLongPress();
        this._heldTouch = null; // never reached the tool: nothing to take back
        this._endFirstFinger(e);
        this._beginGesture();
        return;
      }
    }

    // ── Attribute paint mode ──
    if (this._attrPaintMode) {
      if (e.button === 2) {
        this.exitAttrPaintMode();
        return;
      }
      // A stamp floating, or a locked layer: say so instead of doing nothing (or, as
      // Swap and Recolour once did, writing into the stamp's preview cells).
      const blocked = TransformService.cellToolBlocked(this._attrPaintMode);
      if (blocked === 'stamp' || blocked === 'locked') {
        const text = blocked === 'stamp'
          ? Helpers.localizedMessage('menu.image.attrStamp', 'Finish or cancel the stamp first.')
          : Helpers.localizedMessage('menu.image.attrLocked', 'This layer is locked.');
        EventBus.emit(EVENTS.STATUS_NOTICE, { text });
        return;
      }
      this._capturePointer(e);
      this.isDrawing = true;
      this.currentPointerId = e.pointerId;
      // An attribute drag is a stroke like any other as far as touch admission
      // is concerned: without this, activeContact read null for its whole
      // duration and layer 1 protected nothing while the artist recoloured.
      this._strokePointerType = e.pointerType;
      this._touchStrokeRevocable = e.pointerType === 'touch';
      this._attrPaintLastCell = null;
      this._attrPaintVisited = new Set();
      this._attrCopy = null;
      PixelDrawRoutine.beginBatch(ATTR_PAINT_LABELS[this._attrPaintMode] || 'Cell tool');
      const point = this._getCanvasPoint(e, false);
      // Copy colours pressed outside the picture: the press picked nothing, so
      // the drag must not take the first cell it enters as the pick.
      if (this._attrPaintMode === 'copy') {
        const cell = ZX_COORDS.pixelToCell(point.x, point.y);
        if (!Validators.isValidCellCoord(cell.x, cell.y)) this._attrCopy = { picked: null };
      }
      this._applyAttrPaintAtPoint(point);
      return;
    }

    // ── One stroke at a time, part 2: touch ──
    // The two-finger gesture is unaffected: it returned above, before this.
    if (this._isForeignPointer(e)) return;
    if (this._holdTouch(e)) return;

    // ── Pen routing: whatever the owner assigned to the control they pressed ──
    // The bit decoding and the assignment lookup are pure (js/utils/pen-map.js,
    // Node-tested); this block only performs the result. The tip is never
    // assignable — it draws with the active tool, because it is the one contact
    // drawing needs (a tip binding would fight the brush's Build up option and
    // precise work at high zoom, where the whole gesture happens inside a few
    // screen pixels).
    this._strokeTool = null;
    this._penButtons = null;
    this._contextMenuConsumed = false;
    if (e.pointerType === 'pen') {
      const control = PenMap.controlFromEvent(e);
      if (control && control !== PEN_CONTROLS.TIP.id) {
        // A pen control is spent on its assignment: it never also runs the
        // active tool, and never trails an OS context menu into the app.
        this._contextMenuConsumed = true;
        const action = PenMap.actionFor(control, this.getPenConfig());
        if (!this._applyPenAction(action, e)) return;
      }
    }

    // ── Alt held: this press takes the colours under the pointer, and the tool in hand stays ──
    this._altPicking = !this._strokeTool && this._altPicks(e);
    if (this._altPicking) {
      this._strokeTool = ToolManager.getTool(TOOLS.EYEDROPPER);
      this._penButtons = PEN_CONTROLS.TIP.bit | (e.button === 2 ? PEN_CONTROLS.BARREL.bit : 0);
    }

    // ── Right-click context-menu gate (mouse) ──
    // Where the click asks for the menu, start no stroke and let the
    // contextmenu event (which fires after up) open it. `_rightClickOpensMenu`
    // is the single answer both this and that handler use - they used to
    // decide it separately and could disagree. Every other right-click draws,
    // wherever the pointer is, selection or not.
    if (e.pointerType !== 'pen' && e.button === 2 && !this._altPicking && window.CanvasContextMenu) {
      if (this._rightClickOpensMenu(e.shiftKey)) return;
    }

    this._capturePointer(e);
    this.isDrawing = true;
    this.currentPointerId = e.pointerId;
    this._strokePointerType = e.pointerType;
    // Only a touch that is actually MARKING can be revoked; a navigating one
    // has nothing to roll back and must not reach the undo stack at all.
    this._touchStrokeRevocable = (e.pointerType === 'touch' && !this._touchNavigating);
    this.pressure = (typeof e.pressure === 'number' && e.pressure > 0) ? e.pressure : 1.0;
    this._updateTilt(e);

    let point = this._getCanvasPoint(e);
    this.lastPoint = point;
    // A brush's mark IS its pointer, so it stays up through the stroke (it is
    // redrawn once the tool has written, below); every other press takes the
    // hover outline down, as it always did.
    const markTool = this._strokeTool || ToolManager.getCurrentTool();
    const marking = this._marksStroke(e, markTool);
    if (!marking) this._clearHoverOutline();

    // Long-press -> context menu (touch only; cancelled by movement/up/gesture)
    if (e.pointerType === 'touch') this._startLongPress(e);

    // ── Panning: space-bar pan (any pointer) / navigating touch / pen button ──
    if (this._panMode || this._penPanPending || this._touchNavigating) {
      this._dragPanActive = (this._penPanPending || this._touchNavigating) && !this._panMode;
      this._penPanPending = false;
      this._lastPanClient = { x: e.clientX, y: e.clientY };
      return;
    }

    // ── Stamp interaction: LMB/tip stamps ink, RMB/eraser-end erases ──
    // A pen control assigned the eyedropper is the exception: the owner asked
    // that button for a colour, so it picks one instead of stamping.
    const penPickup = this._strokeTool && this._strokeTool.id === TOOLS.EYEDROPPER;
    if (!penPickup && this._beginStampInteraction(this._toolEvent(e), point)) return;

    // ── Delegate to the (possibly rerouted) tool — DIRECT call ──
    const tool = this._strokeTool || ToolManager.getCurrentTool();
    AxisLock.endStroke();
    if (tool && tool.axisLockable) {
      point = AxisLock.projectAbout(tool.axisAnchor(), point);
      AxisLock.beginStroke(point);
      point = AxisLock.project(point);
    }
    if (tool) tool.onPointerDown(point.x, point.y, this._toolEvent(e));
    if (marking) this._drawToolFootprint(point, markTool, { force: true, live: true });
  }

  /**
   * Whether a press or hover with these keys picks a colour instead of using
   * the tool in hand: Alt alone (Ctrl+Alt is AltGr), not while moving about
   * the picture, and not with the eyedropper itself, where Alt has its own use.
   * @private
   */
  _altPicks(e) {
    return e.altKey && !e.ctrlKey && !e.shiftKey && !e.metaKey && e.pointerType !== 'touch' && !this._panMode &&
      ![TOOLS.EYEDROPPER, TOOLS.ZOOM, TOOLS.MOVE].includes(StateManager.getCurrentTool());
  }

  /**
   * Perform a pen control's assigned action.
   *
   * @param {string} action - PEN_ACTIONS id
   * @param {PointerEvent} e
   * @returns {boolean} true to carry on into the stroke pipeline, false when
   *          the gesture is already complete (one-shot actions and 'none')
   * @private
   */
  _applyPenAction(action, e) {
    const A = PEN_ACTIONS;
    switch (action) {
      // Drawing actions: the tool runs, but the button mask it reads is
      // rewritten, because a tool decides ink-or-paper from the SECONDARY bit
      // and the control that was actually pressed may be a different one.
      case A.INK.id:
        this._penButtons = PEN_CONTROLS.TIP.bit;
        return true;
      case A.PAPER.id:
        this._penButtons = PEN_CONTROLS.TIP.bit | PEN_CONTROLS.BARREL.bit;
        return true;
      case A.EYEDROPPER.id:
        // Pick INK — the plain meaning of "eyedropper". (Paper-picking is the
        // eyedropper's right-button behaviour, so it needs the barrel bit.)
        this._strokeTool = ToolManager.getTool(TOOLS.EYEDROPPER);
        this._penButtons = PEN_CONTROLS.TIP.bit;
        return true;
      case A.EYEDROPPER_PAPER.id:
        this._strokeTool = ToolManager.getTool(TOOLS.EYEDROPPER);
        this._penButtons = PEN_CONTROLS.TIP.bit | PEN_CONTROLS.BARREL.bit;
        return true;
      case A.ERASER.id:
        // Keep the eraser bit in the mask: downstream "is this an erase
        // gesture?" tests (the stamp path) read it directly.
        this._strokeTool = ToolManager.getTool(TOOLS.ERASER);
        this._penButtons = PEN_CONTROLS.TIP.bit | PEN_CONTROLS.ERASER.bit;
        return true;
      case A.PAN.id:
        this._penPanPending = true;
        return true;

      // One-shot actions: nothing is drawn and no stroke begins.
      case A.MENU.id:
        this._showCanvasContextMenu(e.clientX, e.clientY);
        return false;
      case A.UNDO.id:
        ToolManager.undo();
        return false;
      case A.REDO.id:
        UndoRedo.redo();
        return false;
      case A.SWAP_COLORS.id:
        ColorManager.swapColors();
        return false;
      case A.PREV_TOOL.id: {
        const previous = StateManager.get('tool.previous');
        if (previous) ToolManager.selectTool(previous);
        return false;
      }
      default:
        return false; // 'none' — the control is deliberately inert
    }
  }

  /**
   * The event a tool should see. Identical to the real one unless a pen
   * control's action rewrote the button mask, in which case the tool reads the
   * rewritten `buttons`/`button` and everything else passes through untouched
   * (native methods are bound to the real event so calling them still works).
   * @private
   */
  _toolEvent(e) {
    if (this._penButtons === null) return e;
    const buttons = this._penButtons;
    const altPicking = this._altPicking;
    return new Proxy(e, {
      get(target, prop) {
        if (prop === 'buttons') return buttons;
        if (prop === 'button') return (buttons & PEN_CONTROLS.BARREL.bit) ? 2 : 0;
        // Alt only chose the eyedropper; to the eyedropper itself it means "both colours"
        if (prop === 'altKey' && altPicking) return false;
        const value = target[prop];
        return typeof value === 'function' ? value.bind(target) : value;
      }
    });
  }

  /**
   * The live pen configuration: which profile, and what each control does.
   * Read at CALL time so a Preferences change takes effect on the next press
   * with no wiring in between.
   * @returns {{profile: string, custom: Object, actions: Object}}
   */
  getPenConfig() {
    return {
      profile: StateManager.get('pen.profile') || PEN_PROFILES.generic.id,
      custom: StateManager.get('pen.custom') || {},
      actions: StateManager.get('pen.actions') || {}
    };
  }

  /** @private */
  _onPointerMove(e) {
    this._notePreciseInput(e);

    const point = this._getCanvasPoint(e);
    EventBus.emit(EVENTS.INPUT_POINTER_MOVE, {
      x: point.x,
      y: point.y,
      pressure: (typeof e.pressure === 'number' && e.pressure > 0) ? e.pressure : 1.0,
      pointerType: e.pointerType,
      buttons: e.buttons
    });

    // Touch tracking + two-finger gesture
    const touch = this.touches.get(e.pointerId);
    if (touch) {
      touch.x = e.clientX;
      touch.y = e.clientY;
      if (Math.hypot(touch.x - touch.x0, touch.y - touch.y0) > this.LONG_PRESS_SLOP_PX) touch.moved = true;
    }
    if (this._gesture.active) {
      if (this.touches.size >= 2) this._handleGesture();
      return;
    }

    if (this._heldTouch && e.pointerId === this._heldTouch.down.pointerId) {
      this._heldTouch.moves.push(e);
      if (touch && touch.moved) {
        this._cancelLongPress();
        this._releaseHeldTouch();
      }
      return;
    }

    // Long-press slop: real movement means it's a stroke, not a press
    if (this._longPressTimer && this._longPressOrigin) {
      const dx = e.clientX - this._longPressOrigin.clientX;
      const dy = e.clientY - this._longPressOrigin.clientY;
      if ((dx * dx + dy * dy) > this.LONG_PRESS_SLOP_PX * this.LONG_PRESS_SLOP_PX) {
        this._cancelLongPress();
      }
    }

    // Floating stamp preview follows the cursor (a press that is stamping
    // places it below, sample by sample)
    if (!this._stampMode && SelectionService.isFloating()) {
      const current = LayerManager.getCurrentLayer();
      if (current && current.isStamp) {
        this._placeStamp(e, point);
      }
    }

    // Pattern capture hover preview (independent of draw state)
    if (this._patternCaptureSize > 0) {
      const size = this._patternCaptureSize;
      const cx = clamp(point.x, 0, ZX_SPECTRUM.WIDTH  - size);
      const cy = clamp(point.y, 0, ZX_SPECTRUM.HEIGHT - size);
      if (window.GridOverlay) GridOverlay.drawSelectionPreview(cx, cy, size, size);
      return;
    }

    if (!this.isDrawing || e.pointerId !== this.currentPointerId) {
      if (!this.isDrawing) this._handleHover(point, e);
      return;
    }

    // Attribute paint drag
    if (this._attrPaintMode) {
      this._applyAttrPaintAtPoint(this._getCanvasPoint(e, false));
      return;
    }

    // Space-bar / one-finger panning
    if (this._panMode || this._dragPanActive) {
      if (this._lastPanClient) {
        CanvasSystem.pan(e.clientX - this._lastPanClient.x,
                         e.clientY - this._lastPanClient.y);
      }
      this._lastPanClient = { x: e.clientX, y: e.clientY };
      return;
    }

    this.pressure = (typeof e.pressure === 'number' && e.pressure > 0) ? e.pressure : 1.0;
    this._updateTilt(e);

    // Stamp continuous painting/erasing
    if (this._stampMode) {
      const current = LayerManager.getCurrentLayer();
      const stamp = (current && current.isStamp) ? current : null;
      if (stamp) {
        const events = this._samplesOf(e);
        for (let i = 0; i < events.length; i++) {
          const cp = this._getCanvasPoint(events[i]);
          this._placeStamp(events[i], cp);
          if (this._stampMode === 'erase') {
            SelectionService.eraseAt(stamp);
          } else {
            SelectionService.stampAt(stamp);
          }
        }
        CanvasSystem.requestRender();
        return;
      }
    }

    // Coalesced samples straight into the tool (RAF deferral adds a frame of
    // lag); each event carries its own pressure for the brush engine.
    const events = this._samplesOf(e);
    const tool = this._strokeTool || ToolManager.getCurrentTool();
    if (!tool) return;

    // A preview-only tool sees just where the pointer ended up (see
    // ToolBase.coalescesPointerMoves); every other tool gets every sample.
    const first = tool.coalescesPointerMoves ? events.length - 1 : 0;
    for (let i = first; i < events.length; i++) {
      const sample = events[i];
      let samplePoint = this._getCanvasPoint(sample);
      if (tool.axisLockable) samplePoint = AxisLock.project(samplePoint);

      // Skip samples that stayed on the same canvas pixel (common at high zoom)
      if (this.lastPoint &&
          samplePoint.x === this.lastPoint.x &&
          samplePoint.y === this.lastPoint.y) {
        continue;
      }

      tool.onPointerMove(samplePoint.x, samplePoint.y, this._toolEvent(sample));
      this.lastPoint = samplePoint;
    }

    // The brush's mark is its pointer, so it follows the stroke - drawn once
    // per event, after the samples, showing what was just painted.
    if (this.lastPoint && this._marksStroke(e, tool)) {
      this._drawToolFootprint(this.lastPoint, tool, { force: true, live: true });
    }
  }

  /** Shared by pointerup and pointercancel (stroke-end-with-commit). @private */
  _onPointerUp(e) {
    if (this._heldTouch && e.pointerId === this._heldTouch.down.pointerId) {
      this._cancelLongPress();
      this._releaseHeldTouch();
    }

    // Before the stroke state is cleared: a mouse RELEASE reports buttons 0,
    // and it is still the end of a drag the lockout window should cover.
    this._notePreciseInput(e);

    if (this.inputTarget.hasPointerCapture && this.inputTarget.hasPointerCapture(e.pointerId)) {
      this.inputTarget.releasePointerCapture(e.pointerId);
    }

    this.touches.delete(e.pointerId);
    if (this._gesture.active && this.touches.size < 2) this._endGesture();
    this._cancelLongPress();

    if (!this.isDrawing || e.pointerId !== this.currentPointerId) return;
    this.isDrawing = false;
    this.currentPointerId = null;
    this._strokePointerType = null;
    this._touchStrokeRevocable = false;
    this._touchNavigating = false;

    let point = this._getCanvasPoint(e);
    const lockedTool = this._strokeTool || ToolManager.getCurrentTool();
    if (lockedTool && lockedTool.axisLockable) point = AxisLock.project(point);
    AxisLock.endStroke();

    // Close the stamp batch opened in pointerdown; the tool never saw this
    // stroke (pointerdown returned before delegation), so don't notify it.
    if (this._stampMode) {
      PixelDrawRoutine.endBatch();
      this._stampMode = null;
      this._strokeTool = null;
      this.lastPoint = null;
      return;
    }

    if (this._attrPaintMode) {
      PixelDrawRoutine.endBatch();
      this._attrPaintLastCell = null;
      this._attrPaintVisited = null;
      this._attrCopy = null;
      this._strokeTool = null;
      this.lastPoint = null;
      return;
    }

    if (this._panMode || this._dragPanActive) {
      this._dragPanActive = false;
      this._strokeTool = null;
      this._lastPanClient = null;
      this.lastPoint = null;
      return;
    }

    const tool = this._strokeTool || ToolManager.getCurrentTool();
    const toolEvent = this._toolEvent(e);
    this._strokeTool = null;
    this._penButtons = null;
    if (tool) tool.onPointerUp(point.x, point.y, toolEvent);

    // Back to hovering: the size-1 dot switches from "what was just painted"
    // to "what a click here would paint" without waiting for a move. A mark
    // that was not up (touch, another tool) stays as it was.
    if (this._hoverOutlineShown && e.pointerType !== 'touch' && this.lastPoint) {
      this._lastHoverPoint = { x: this.lastPoint.x, y: this.lastPoint.y, eraser: false };
      this._repaintHover();
    }

    this.lastPoint = null;
  }

  /**
   * Is this press a DIFFERENT pointer from the stroke already in flight — the
   * palm landing during someone else's stroke?
   *
   * A second pointer never takes over a stroke in progress. Before this guard,
   * a palm landing mid-stroke overwrote currentPointerId, which both let the
   * palm draw AND orphaned the stroke it landed during (that stroke's later
   * moves no longer matched the id and were dropped) — so the mark that
   * appeared was a line from the pen to the palm.
   *
   * The one exception is not a timer, it is a fact about the hardware: a mouse
   * and a pen can each have only ONE contact at a time, so a fresh press of the
   * SAME kind proves the held pointer is gone. Without that, a stroke whose
   * pointer vanished without a lift — possible only when setPointerCapture
   * failed, which _capturePointer deliberately tolerates — would leave the
   * canvas undrawable until a reload, since every pen or touch contact gets a
   * new id and could never match the stale one. The takeover used to recover
   * from that by accident. A palm is still blocked, because a palm is 'touch'
   * and the stroke it is interrupting is not.
   * @private
   */
  _isForeignPointer(e) {
    if (!this.isDrawing || this.currentPointerId === null) return false;
    if (e.pointerId === this.currentPointerId) return false;
    if (e.pointerType === this._strokePointerType && e.pointerType !== 'touch') {
      Logger.warn('InputHandler',
        `Stale ${e.pointerType} stroke (pointer ${this.currentPointerId} never lifted) — releasing`);
      this._endActiveStroke(e);
      return false;
    }
    return true;
  }

  /**
   * The pointer samples a move carries: the high-rate coalesced ones where the
   * engine has them, otherwise the event itself.
   *
   * The empty-list fallback is not theoretical. getCoalescedEvents() returns []
   * for any UNTRUSTED event, so a synthetic pointermove — every one the browser
   * test suite dispatches — drove exactly zero samples into the tool, and a
   * stroke made of moves drew nothing at all. Real hardware always yields at
   * least one sample, so nothing changes in production; what changes is that
   * the pipeline can be tested end to end without a hand.
   * @private
   */
  _samplesOf(e) {
    if (typeof e.getCoalescedEvents !== 'function') return [e];
    const samples = e.getCoalescedEvents();
    return (samples && samples.length) ? samples : [e];
  }

  /** setPointerCapture, feature-detected. @private */
  _capturePointer(e) {
    if (this.inputTarget.setPointerCapture) {
      try {
        this.inputTarget.setPointerCapture(e.pointerId);
      } catch (err) {
        // Pointer already gone (e.g. cancelled) — stroke continues uncaptured
      }
    }
  }

  /**
   * Keep a finger's press back from a tool that acts on the press itself,
   * until it is known not to be the first of two (ToolBase.paintsOnContact).
   * It goes to the tool, with every move since, once the finger has moved or
   * lifted; a second finger or a long press drops it.
   * @returns {boolean} true when the press is held and nothing else may see it
   * @private
   */
  _holdTouch(e) {
    if (e.pointerType !== 'touch' || this._releasingHeld || this._panMode || this._touchNavigating) return false;
    const layer = LayerManager.getCurrentLayer();
    const tool = ToolManager.getCurrentTool();
    if (tool && tool.paintsOnContact && !(layer && layer.isStamp)) return false;
    this._heldTouch = { down: e, moves: [] };
    this._capturePointer(e);
    this._startLongPress(e);
    return true;
  }

  /** Give a held press to the tool, then the moves it made while waiting. @private */
  _releaseHeldTouch() {
    const held = this._heldTouch;
    this._heldTouch = null;
    this._releasingHeld = true;
    try {
      this._onPointerDown(held.down);
    } finally {
      this._releasingHeld = false;
    }
    this._cancelLongPress(); // its wait is over, whatever the press just started
    for (const move of held.moves) this._onPointerMove(move);
  }

  /**
   * A second finger has landed, or a long press has opened the menu: what
   * becomes of what the first finger did? A
   * finger that has travelled was drawing, and its stroke is kept. One that
   * has not was the first of two fingers put down to move the picture, and
   * whatever it marked on landing is taken back: every pan and pinch used to
   * leave a dot, or with the Fill tool a filled area (2026-12-30).
   * @private
   */
  _endFirstFinger(e) {
    const id = this.currentPointerId;
    const first = this.touches.get(id);
    if (!this.isDrawing || !first || first.moved || !this._touchStrokeRevocable) {
      this._endActiveStroke(e);
      return;
    }
    this._revokeTouchStroke({
      pointerId: id, pointerType: 'touch', clientX: first.x, clientY: first.y,
      button: 0, buttons: 0, pressure: 0
    });
    this.touches.set(id, first); // the stroke is over, the finger is still down
  }

  /**
   * End the active stroke as if the pointer lifted at its last position
   * (palm arbitration / second-finger gesture start). Commit, don't discard.
   * @private
   */
  _endActiveStroke(e) {
    if (!this.isDrawing) return;
    const synth = {
      pointerId: this.currentPointerId,
      pointerType: e.pointerType,
      clientX: e.clientX,
      clientY: e.clientY,
      button: 0,
      buttons: 0,
      pressure: 0
    };
    // Route through the normal up path using the real last canvas point
    if (this.currentPointerId !== null &&
        this.inputTarget.hasPointerCapture &&
        this.inputTarget.hasPointerCapture(this.currentPointerId)) {
      this.inputTarget.releasePointerCapture(this.currentPointerId);
    }
    this.isDrawing = false;
    this.currentPointerId = null;
    this._strokePointerType = null;
    this._touchStrokeRevocable = false;

    if (this._stampMode) {
      PixelDrawRoutine.endBatch();
      this._stampMode = null;
    } else if (this._attrPaintMode) {
      PixelDrawRoutine.endBatch();
      this._attrPaintLastCell = null;
      this._attrPaintVisited = null;
      this._attrCopy = null;
    } else if (!this._panMode && !this._dragPanActive) {
      const tool = this._strokeTool || ToolManager.getCurrentTool();
      this._strokeTool = null;
      if (tool && this.lastPoint) {
        tool.onPointerUp(this.lastPoint.x, this.lastPoint.y, synth);
      }
    }
    this._strokeTool = null;
    this._dragPanActive = false;
    this._lastPanClient = null;
    this.lastPoint = null;
  }

  /**
   * Stamp-layer interaction: when the focused layer is a stamp, a click
   * stamps (tip/LMB) or erases (RMB / pen eraser end) instead of drawing.
   * @returns {boolean} True if the event was consumed
   * @private
   */
  _beginStampInteraction(e, point) {
    const current = LayerManager.getCurrentLayer();
    const stamp = (current && current.isStamp) ? current : null;
    if (!stamp) return false;

    // Re-engage floating tracking for THIS stamp (undo/redo can detach it)
    const fp = SelectionService.floatingPaste;
    if (!fp || fp.floatingLayer !== stamp) {
      SelectionService.startComponentReposition(stamp);
    }

    this._placeStamp(e, point);
    PixelDrawRoutine.beginBatch();
    const erase = e.button === 2 || (e.buttons & 32) !== 0;
    if (erase) {
      SelectionService.eraseAt(stamp);
      this._stampMode = 'erase';
    } else {
      SelectionService.stampAt(stamp);
      this._stampMode = 'stamp';
    }
    CanvasSystem.requestRender();
    return true;
  }

  // ── Hover ─────────────────────────────────────────────────────────────────

  /** @private */
  _handleHover(point, e) {
    const tool = ToolManager.getCurrentTool();
    if (!tool) return;

    if (e.buttons === 0 && typeof tool.onPointerHover === 'function') {
      if (tool.axisLockable) point = AxisLock.projectAbout(tool.axisAnchor(), point);
      tool.onPointerHover(point.x, point.y, e);
    }

    // Hover footprint: every tool that has one, on every device that hovers.
    //
    // `buttons === 0` is the real gate — touch pointers only fire pointermove
    // while in contact, so touch is excluded by it and needs no test of its own.
    // Mouse and pen both hover, and both get the outline.
    //
    // The exception is a pen held eraser-first: it is about to erase, not to
    // draw, so the outline must describe the ERASER (see _hoverEraser) and the
    // control's own bit is allowed to be set while it does.
    //
    // A tool that owns the function-preview canvas itself opts out by returning
    // null from getFootprint() (gradient phase 2, bezier handle editing); the
    // two special canvas modes below own it too.
    const eraser = this._hoverEraser(e);
    if ((e.buttons === 0 || eraser) && !this._attrPaintMode && this._patternCaptureSize === 0) {
      this._lastHoverPoint = { x: point.x, y: point.y, eraser: !!eraser };
      this._drawToolFootprint(point, eraser || (this._altPicks(e) ? ToolManager.getTool(TOOLS.EYEDROPPER) : tool));
    } else {
      this._lastHoverPoint = null;
      this._clearHoverOutline();
    }
  }

  /**
   * Redraw the footprint where the pointer last hovered - for the changes
   * that alter it without a move (an option, a colour, the palette, the tool).
   * @private
   */
  _repaintHover() {
    const last = this._lastHoverPoint;
    if (!last || this.isDrawing) return;
    if (this._attrPaintMode || this._patternCaptureSize > 0) return;
    const tool = last.eraser ? ToolManager.getTool(TOOLS.ERASER) : ToolManager.getCurrentTool();
    if (!tool) return;
    this._drawToolFootprint(last, tool, { force: true });
  }

  /**
   * Does this tool's footprint stand in for the pointer right now? Not while
   * the focused layer is a stamp: a click there places the stamp, whose own
   * preview follows the pointer, so the brush is not what is about to happen.
   * @private
   */
  _footprintIsPointer(tool) {
    if (!tool || tool.footprintCursor !== true) return false;
    const current = LayerManager.getCurrentLayer();
    return !(current && current.isStamp);
  }

  /**
   * Will this press be a stroke whose tool keeps its mark up while drawing?
   * Touch never does (a finger covers it, and touch has no pointer to hide),
   * and neither does a press that pans.
   * @private
   */
  _marksStroke(e, tool) {
    if (e.pointerType === 'touch') return false;
    if (this._panMode || this._penPanPending || this._touchNavigating) return false;
    return this._footprintIsPointer(tool);
  }

  /** Is (x, y) a pixel of the picture, rather than the grey around it? @private */
  _onPicture(point) {
    return point.x >= 0 && point.y >= 0 &&
           point.x < ZX_SPECTRUM.WIDTH && point.y < ZX_SPECTRUM.HEIGHT;
  }

  /**
   * The system pointer while a tool's mark stands in for it but is drawn on
   * the pointer canvas (the fallback where the hardware brush cursor cannot
   * be used): hidden, so there is one mark on screen and not two. Off the
   * picture the current tool gets its own cursor back. Only ever undoes what
   * it did, so the move and zoom tools' self-managed cursors are left alone.
   * @private
   */
  _setMarkCursor(on) {
    if (on) {
      // Written every time rather than only on a change: ToolRail rewrites
      // the cursor on a tool switch, and a cached "already set" would then
      // leave the tool's own cursor showing under the mark.
      CanvasSystem.setCanvasCursor('none');
      this._markCursorOn = true;
      return;
    }
    if (!this._markCursorOn) return;
    this._markCursorOn = false;
    const tool = ToolManager.getCurrentTool();
    CanvasSystem.setCanvasCursor(tool ? tool.cursor : 'default');
  }

  /**
   * The eraser, when a HOVERING pen is carrying a control that would erase —
   * the inverted tail, or any barrel the owner assigned the Eraser action.
   * Null for every other pointer and every other assignment.
   *
   * A press on that control clears the app eraser's disc at the size set in
   * Tool Options (_applyPenAction routes the stroke to the eraser tool
   * instance), so what the hover promises has to be that same disc: outlining
   * the active brush's single pixel and then clearing 128 of them is the app
   * lying about what it is about to do.
   *
   * Whether a tail is visible BEFORE contact is the driver's call — Windows Ink
   * only raises the eraser flag on contact, and on that hardware this returns
   * null throughout the hover and nothing changes. Where the bit does arrive
   * (a barrel button held while hovering always reports its bit), the outline
   * is the erase.
   * @private
   */
  _hoverEraser(e) {
    if (e.pointerType !== 'pen') return null;
    const control = PenMap.controlFromEvent(e);
    if (!control || control === PEN_CONTROLS.TIP.id) return null;
    if (PenMap.actionFor(control, this.getPenConfig()) !== PEN_ACTIONS.ERASER.id) return null;
    return ToolManager.getTool(TOOLS.ERASER) || null;
  }

  /**
   * Ask the active tool for the pixels it would touch here and outline them.
   * Redraws only when the canvas pixel under the cursor changes, or when the
   * tool or one of its options changed (EVENTS.TOOL_SELECTED / TOOL_OPTIONS
   * both invalidate the memo) — so a stationary cursor costs nothing.
   *
   * For a footprintCursor tool (every tool that marks the picture) the mark
   * IS the pointer: over the picture it becomes the system cursor image
   * (GridOverlay.brushCursor), one brush pixel per canvas pixel at the
   * current zoom, each pixel in the colour from PixelDrawRoutine.markColours,
   * moved by the operating system with no app lag. Where Chrome would refuse
   * that image (over 128 DIP, or crossing the window edge) the same mark is
   * drawn on the pointer canvas with the system cursor hidden.
   *
   * @param {{x: number, y: number}} point
   * @param {Object} tool
   * @param {Object} [opts]
   * @param {boolean} [opts.force] - redraw even if the memo matches
   * @param {boolean} [opts.live] - mid-stroke: the mark shows what the page
   *   shows now, not what a fresh click would paint
   * @private
   */
  _drawToolFootprint(point, tool, { force = false, live = false } = {}) {
    if (!window.GridOverlay) return;

    if (!force && this._hoverOutlinePoint &&
        this._hoverOutlinePoint.x === point.x &&
        this._hoverOutlinePoint.y === point.y &&
        this._hoverOutlineTool === tool.id) {
      if (this._markVia !== 'cursor') return;
      // Same canvas pixel, so the image is unchanged - but the hotspot must
      // follow the pointer inside the pixel, or the image's grid slides off
      // the canvas grid. If it no longer fits, redraw below as the fallback.
      const value = GridOverlay.moveBrushCursor(this._pointerAt);
      if (value) {
        CanvasSystem.setCanvasCursor(value);
        return;
      }
    }

    const pixels = (typeof tool.getFootprint === 'function')
      ? tool.getFootprint(point.x, point.y)
      : null;
    const isPointer = this._footprintIsPointer(tool);

    // A single-pixel footprint is not worth drawing as an OUTLINE: it would
    // sit exactly under the cursor that already points at it, so it reads as
    // flicker rather than information. Only a real blast radius earns the ink.
    // The gate is here, not in the tools — getFootprint() stays truthful about
    // what the tool touches (fill and the eyedropper DO touch one pixel), and
    // rendering is the renderer's call. A tool whose mark replaces the pointer
    // is the exception: with the crosshair gone, its single pixel is the only
    // thing left saying where the pointer is.
    if (!pixels || pixels.length === 0 || (pixels.length === 1 && !isPointer)) {
      this._clearHoverOutline();
      return;
    }

    this._hoverOutlinePoint = { x: point.x, y: point.y };
    this._hoverOutlineTool = tool.id;
    // Each pixel of the mark in the colour it will be left in (or, for the
    // eyedropper, the colour it will take) - PixelDrawRoutine.markColours.
    const colourAt = PixelDrawRoutine.markColours(tool, pixels, { live, centre: point });
    const onPicture = isPointer && this._onPicture(point);
    const cursor = onPicture
      ? GridOverlay.brushCursor(pixels, colourAt, this._pointerAt)
      : null;
    if (cursor) {
      CanvasSystem.setCanvasCursor(cursor);
      this._markCursorOn = true;
      this._markVia = 'cursor';
    } else {
      GridOverlay.drawFootprintOutline(pixels, colourAt);
      this._markVia = 'canvas';
      this._setMarkCursor(onPicture);
    }
    this._hoverOutlineShown = true;
  }

  /** @private */
  _clearHoverOutline() {
    this._hoverOutlinePoint = null;
    this._hoverOutlineTool = null;
    this._markVia = null;
    this._setMarkCursor(false);
    if (!this._hoverOutlineShown) return;
    this._hoverOutlineShown = false;
    // The pointer layer only - a tool's own preview is not ours to clear
    // (it was, while the two shared a canvas).
    if (window.GridOverlay) GridOverlay.clearPointerOverlay();
  }

  // ── Two-finger pan + pinch zoom ───────────────────────────────────────────

  /** @private */
  _beginGesture() {
    const pts = Array.from(this.touches.values());
    const dx = pts[1].x - pts[0].x;
    const dy = pts[1].y - pts[0].y;
    this._gesture = {
      active: true,
      initialDistance: Math.hypot(dx, dy),
      initialZoom: StateManager.getZoom() || 100,
      lastCentroid: { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 },
      previewing: false,
      anchor: null
    };
  }

  /** @private */
  _endGesture() {
    // Fingers lifted: the live preview commits, snapped to a whole level
    if (this._gesture.previewing) CanvasSystem.commitZoomPreview();
    this._gesture = {
      active: false, initialDistance: 0, initialZoom: 100,
      lastCentroid: null, previewing: false, anchor: null
    };
  }

  /** @private */
  _handleGesture() {
    const pts = Array.from(this.touches.values());
    const centroid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
    const distance = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);

    // Pan: the canvas follows the centroid (fact consumed by CanvasControls,
    // which calls CanvasSystem.pan(-deltaX, -deltaY))
    const last = this._gesture.lastCentroid;
    if (last) {
      const dx = centroid.x - last.x;
      const dy = centroid.y - last.y;
      if (dx !== 0 || dy !== 0) {
        EventBus.emit(EVENTS.INPUT_WHEEL_PAN, { deltaX: -dx, deltaY: -dy });
      }
    }
    this._gesture.lastCentroid = centroid;

    // Pinch: live CSS preview around the anchor pixel (CanvasSystem), so the
    // gesture feels continuous; the zoom itself commits snapped to a whole
    // level when the fingers lift (_endGesture) — integer-scaled rendering
    // without a stepped gesture.
    const scale = this._gesture.initialDistance > 0 ? distance / this._gesture.initialDistance : 1;
    const newZoom = clamp(this._gesture.initialZoom * scale, ZOOM_CONFIG.MIN, ZOOM_CONFIG.MAX);
    if (!this._gesture.previewing) {
      if (Math.abs(newZoom - this._gesture.initialZoom) < 1) return; // dead zone
      // Anchor: the canvas pixel under the centroid when the pinch engages
      this._gesture.anchor =
          this._getCanvasPoint({ clientX: centroid.x, clientY: centroid.y }, false);
      this._gesture.previewing = true;
    }
    CanvasSystem.setZoomPreview(newZoom, this._gesture.anchor.x, this._gesture.anchor.y);
  }

  // ── Touch admission ───────────────────────────────────────────────────────

  /**
   * Note that a PRECISE pointer was just used, which is what the lockout window
   * measures from.
   *
   * A pen counts always, hover included — a pen approaching the glass is the
   * only advance warning that a palm is about to land, and it is why the window
   * catches a palm arriving BEFORE the tip touches down.
   *
   * A mouse counts only while it is dragging (or ending a drag). Counting a
   * hovering mouse would mean a cursor parked anywhere over the canvas silently
   * disabled touch drawing for as long as it sat there, which is a mode nobody
   * chose and nothing announces.
   * @private
   */
  _notePreciseInput(e) {
    if (e.pointerType === 'pen') {
      this._lastPreciseTime = Date.now();
      this._maybeAutoEnablePressure();
      return;
    }
    if (e.pointerType === 'mouse' &&
        (e.buttons !== 0 || this._strokePointerType === 'mouse')) {
      this._lastPreciseTime = Date.now();
    }
  }

  /**
   * The first time this session sees a real pen, and nobody has ever
   * explicitly chosen a Pressure Sensitivity preference (Preferences > Pen —
   * saved just now or in a past session), turn it on. An explicit choice,
   * either way, always wins and this never fires again once one exists —
   * `pressureSensitivityExplicit` is set both when a saved preference is
   * loaded at boot and the moment Preferences is saved, so this can't
   * override a choice made earlier in the same session either.
   * @private
   */
  _maybeAutoEnablePressure() {
    if (this._pressureAutoDecided) return;
    if (StateManager.get('pressureSensitivityExplicit') === true ||
        StateManager.get('pressureSensitivity') === true) {
      this._pressureAutoDecided = true;
      return;
    }
    StateManager.set('pressureSensitivity', true);
    this._pressureAutoDecided = true;
  }

  /**
   * The live inputs to TouchPolicy.decide(). Read at CALL time — a cached copy
   * would go stale the moment a preference changed mid-session.
   * @private
   */
  _touchState() {
    return {
      touchDrawing: StateManager.get('touchDrawing') !== false,
      blockWhileContact: StateManager.get('touchBlockWhileContact') !== false,
      lockoutMs: TouchPolicy.normalizeLockout(StateManager.get('touchLockoutMs')),
      lastPreciseTime: this._lastPreciseTime,
      now: Date.now(),
      activeContact: this.isDrawing ? this._strokePointerType : null
    };
  }

  /**
   * A touch that was never meant to draw: the system took the pointer away
   * (palm arbitration, see the pointercancel listener) or it was the first of
   * two fingers (_endFirstFinger). Roll the stroke back, do not commit it.
   * @private
   */
  _revokeTouchStroke(e) {
    if (this._heldTouch && e.pointerId === this._heldTouch.down.pointerId) this._heldTouch = null;
    const wasOurs = this.isDrawing && e.pointerId === this.currentPointerId &&
                    this._touchStrokeRevocable;
    if (!wasOurs || !window.UndoRedo) {
      this._onPointerUp(e);
      return;
    }

    // End the stroke through the normal path first, so the tool, the stamp
    // batch and the pan state all close properly. A tool that finishes its
    // shape on pointerup would otherwise be left mid-gesture with its marks
    // pulled out from under it.
    const topBefore = UndoRedo.peekLast();
    this._onPointerUp(e);

    // Roll back only what THIS stroke wrote, and only if it wrote anything: a
    // stroke that marked nothing closes its action without pushing, and a bare
    // undo() there would throw away the artist's PREVIOUS action instead.
    //
    // The test is entry IDENTITY, not stack depth. endAction prunes, so once
    // the history is at its limit a push shifts the oldest entry off and the
    // COUNT is unchanged — a depth test would silently stop rolling palms back
    // after 500 actions, which is both the worst possible failure here and one
    // no test would ever reach.
    if (UndoRedo.isActionOpen()) {
      UndoRedo.revertAction();
    } else {
      const topAfter = UndoRedo.peekLast();
      if (!topAfter || topAfter === topBefore) return;
      UndoRedo.revertLast();
    }
    Logger.debug('InputHandler', 'Touch stroke revoked');
  }

  /**
   * Whether a finger leaves marks. The single writer of the setting — the
   * status-bar toggle and the Preferences checkbox both come through here, so
   * the two cannot drift and there is one place the fact is announced from.
   * @param {boolean} on
   */
  setTouchDrawing(on) {
    const value = on !== false;
    StateManager.set('touchDrawing', value);
    // Its own Storage key, like gridSnap and symmetryMode: it is toggled from
    // outside the Preferences dialog, and the dialog writes `preferences` as
    // one whole object, which would clobber it.
    if (window.Storage) Storage.set('touchDrawing', value).catch(() => {});
    EventBus.emit(EVENTS.TOUCH_MODE_CHANGED, { drawing: value });
  }

  /** @returns {boolean} whether a finger currently leaves marks */
  getTouchDrawing() {
    return StateManager.get('touchDrawing') !== false;
  }

  // ── Long-press (touch) -> context menu ────────────────────────────────────

  /** @private */
  _startLongPress(e) {
    this._cancelLongPress();
    this._longPressOrigin = { clientX: e.clientX, clientY: e.clientY };
    const pointerId = e.pointerId;
    this._longPressTimer = setTimeout(() => {
      this._longPressTimer = null;
      const held = this._heldTouch;
      if (!this._gesture.active && held && held.down.pointerId === pointerId) {
        this._heldTouch = null; // the tool never saw it: only the menu opens
        this._showCanvasContextMenu(held.down.clientX, held.down.clientY);
        return;
      }
      if (!this._gesture.active && (this.isDrawing || this._dragPanActive) &&
          this.currentPointerId === pointerId) {
        // The finger has been still for the whole window: it asks for the
        // menu, so the dot it left on landing is taken back.
        // (Ending it clears _longPressOrigin.)
        const { clientX, clientY } = this._longPressOrigin;
        this._endFirstFinger({ pointerType: 'touch', clientX, clientY });
        this._showCanvasContextMenu(clientX, clientY);
      }
    }, this.LONG_PRESS_MS);
  }

  /** @private */
  _cancelLongPress() {
    if (this._longPressTimer) {
      clearTimeout(this._longPressTimer);
      this._longPressTimer = null;
    }
    this._longPressOrigin = null;
  }

  // ── Canvas context menu ───────────────────────────────────────────────────

  /**
   * Show the selection context menu. Coordinates are iframe-local client
   * coords; converted to main-window coords for CanvasContextMenu.
   * @private
   */
  _showCanvasContextMenu(clientX, clientY) {
    if (!window.CanvasContextMenu) return;
    const iframe = CanvasSystem.getIframe && CanvasSystem.getIframe();
    const iRect = iframe ? iframe.getBoundingClientRect() : { left: 0, top: 0 };
    const screenX = iRect.left + clientX;
    const screenY = iRect.top  + clientY;

    const hasSel  = SelectionService.hasSelection();
    const hasClip = SelectionService.hasClipboard();
    // Rebuilt on every open, so labels always reflect the current locale
    const t = (k, fallback) => {
      if (window.I18n && typeof I18n.t === 'function') {
        const v = I18n.t(k);
        if (v && v !== k) return v;
      }
      return fallback;
    };

    CanvasContextMenu.show(screenX, screenY, [
      {
        label: t('menu.edit.cut', 'Cut'),
        disabled: !hasSel,
        action: () => SelectionService.copyOrCut(true)
      },
      {
        label: t('menu.edit.copy', 'Copy'),
        disabled: !hasSel,
        action: () => SelectionService.copyOrCut(false)
      },
      {
        label: t('menu.edit.paste', 'Paste'),
        disabled: !hasClip &&
          !(navigator.clipboard && typeof navigator.clipboard.read === 'function'),
        action: () => {
          if (hasClip) {
            const clip = SelectionService.clipboard;
            SelectionService.startFloatingPaste(clip.originX || 0, clip.originY || 0);
            SelectionService.clear();
          } else if (window.FileManager) {
            FileManager.pasteFromSystemClipboard();
          }
        }
      },
      { separator: true },
      {
        label: t('menu.edit.delete', 'Delete'),
        disabled: !hasSel,
        action: () => {
          SelectionService.deleteSelection();
          SelectionService.clear();
          CanvasSystem.requestRender();
        }
      },
      ...(hasSel ? this._selectionItems(t, screenX, screenY) : []),
      { separator: true },
      {
        label: t('menu.edit.selectAll', 'Select All'),
        action: () => { SelectionService.selectAll(); CanvasSystem.requestRender(); }
      },
      {
        label: t('menu.edit.deselect', 'Deselect'),
        disabled: !hasSel,
        action: () => { SelectionService.clear(); CanvasSystem.requestRender(); }
      }
    ]);
  }

  /** What can be done to the selection, in the canvas menu - the same commands the Image and File menus run. @private */
  _selectionItems(t, screenX, screenY) {
    const all = MenuSystem.listCommands();
    const item = (action) => {
      const c = all.find(x => x.action === action);
      // "Change..." says little outside its submenu, so it brings the submenu's name
      const within = c.path.split(' > ').slice(1);
      return { label: [...within, c.label].join(': '), disabled: c.disabled, action: () => MenuSystem.runCommand(c) };
    };
    const formats = MenuSystem.listCommands('export-selection').filter(c => !c.disabled);
    return [
      { separator: true },
      ...['image:flipH', 'image:flipV', 'image:rotate90cw', 'image:rotate90ccw', 'image:invert', 'image:attrChange'].map(item),
      { separator: true },
      {
        // The formats that can take this selection, in the same place, last-used first
        label: t('menu.file.exportSelection', 'Save Selection As') + '...',
        disabled: formats.length === 0,
        action: () => CanvasContextMenu.show(screenX, screenY,
          formats.map(c => ({ label: c.label, action: () => MenuSystem.runCommand(c) })))
      }
    ];
  }

  // ── Coordinates ───────────────────────────────────────────────────────────

  /**
   * Convert an iframe-local pointer event to canvas pixel coordinates.
   * The canvas rect is scaled by the zoom transform, so divide it back out.
   * @param {{clientX: number, clientY: number}} e
   * @param {boolean} [snap=true] - honour the grid-snap preference
   * @returns {{x: number, y: number}}
   * @private
   */
  _getCanvasPoint(e, snap = true) {
    if (!this.canvas) return { x: 0, y: 0 };
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: 0, y: 0 };
    // Measure the scale from the rect itself: correct under DPR-snapped
    // zoom (CanvasSystem.getScale ≠ zoom/100) and the pinch preview.
    const scaleX = rect.width  / ZX_SPECTRUM.WIDTH;
    const scaleY = rect.height / ZX_SPECTRUM.HEIGHT;

    const fx = (e.clientX - rect.left) / scaleX;
    const fy = (e.clientY - rect.top) / scaleY;
    this._pointerAt = { fx, fy, clientX: e.clientX, clientY: e.clientY };
    let px = Math.floor(fx);
    let py = Math.floor(fy);

    if (snap && StateManager.getGridSnap() && this._snapContextActive()) {
      const step = StateManager.getGridSnapSize();
      px = SnapGrid.snap(px, step.w);
      py = SnapGrid.snap(py, step.h);
    }
    return { x: px, y: py };
  }

  /** The pixel really under the pointer at its last event, whatever Snap made of it, or null before the first. */
  pointerPixel() {
    const p = this._pointerAt;
    return p ? { x: Math.floor(p.fx), y: Math.floor(p.fy) } : null;
  }

  /**
   * Grid snap applies to PLACEMENT operations only — selection marquees,
   * shape drags, text/paste stamp positioning — never to freehand strokes
   * (brush/eraser/fill/spray keep pixel accuracy regardless of the toggle).
   * @returns {boolean}
   * @private
   */
  _snapContextActive() {
    if (window.SelectionService && SelectionService.isFloating()) return true;
    const tool = window.ToolManager && ToolManager.getCurrentTool();
    if (!tool) return false;
    if (tool.snapsPointer === false) return false;
    return tool.id === TOOLS.SELECTION ||
           tool.id === TOOLS.RECTANGLE || // ShapeTool base — all shape variants
           tool.id === TOOLS.BEZIER ||    // anchor/handle placement
           tool.id === TOOLS.FIGURE ||    // figure points
           tool.id === TOOLS.TEXT;
  }

  /**
   * Put the floating stamp where the pointer is. Without Snap the stamp is centred on the pointer. With Snap on, the
   * stamp itself snaps, not the pointer (a stamp centred on a snapped point would sit half a step off the grid: an 8x8
   * stamp at x = 8k - 4). `point` is the pointer already snapped by _getCanvasPoint.
   * @private
   */
  _placeStamp(e, point) {
    const fp = SelectionService.floatingPaste;
    if (fp && StateManager.getGridSnap() && this._snapContextActive()) {
      const raw = this._getCanvasPoint(e, false);
      const a = SelectionService.anchorOffset(fp, fp.width, fp.height);
      SelectionService.placeFloatingPaste(raw.x - a.x, raw.y - a.y);
      return;
    }
    SelectionService.moveStampPreview(point.x, point.y);
  }

  /** Record pen tilt; hand it to the brush engine where the hook exists. @private */
  _updateTilt(e) {
    if (typeof e.tiltX !== 'number') return;
    this.tilt = { x: e.tiltX || 0, y: e.tiltY || 0 };
    if (window.BrushEngine && typeof BrushEngine.setTilt === 'function') {
      BrushEngine.setTilt(this.tilt.x, this.tilt.y);
    }
  }

  // ── Wheel ─────────────────────────────────────────────────────────────────

  /** @private */
  _attachWheelEvents() {
    this.inputTarget.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const point = this._getCanvasPoint(e, false);
        // delta carries the deltaY sign: positive (wheel down) = zoom out
        EventBus.emit(EVENTS.INPUT_WHEEL_ZOOM, { delta: e.deltaY, x: point.x, y: point.y });
      } else {
        EventBus.emit(EVENTS.INPUT_WHEEL_PAN, { deltaX: e.deltaX, deltaY: e.deltaY });
      }
    }, { passive: false });
  }

  // ── Keyboard ──────────────────────────────────────────────────────────────

  /**
   * Single-key tool shortcuts, GENERATED from the TOOL_GROUPS registry —
   * the same source that renders the rail and the shortcuts dialog. Includes
   * the 'shape' umbrella id (ToolManager routes it onto ShapeTool).
   * @returns {Map<string, string>} lowercase key -> tool id
   * @private
   */
  _buildToolShortcutMap() {
    const map = new Map();
    for (const group of TOOL_GROUPS) {
      for (const meta of group.tools) {
        if (meta.shortcut) map.set(meta.shortcut.toLowerCase(), meta.id);
      }
    }
    return map;
  }

  /**
   * Re-attach keyboard shortcuts to the CURRENT live iframe document after a
   * srcdoc re-navigation (see the load hook in init). Idempotent per document:
   * it binds only when the live document differs from the one already bound,
   * so a load event that returns the same document is a no-op. Pointer /
   * wheel / rendering are deliberately untouched.
   * @private
   */
  _rebindIframeKeyboard() {
    const iframe = CanvasSystem.getIframe && CanvasSystem.getIframe();
    if (!iframe) return;
    let doc = null;
    try {
      doc = iframe.contentDocument || (iframe.contentWindow && iframe.contentWindow.document);
    } catch (e) {
      doc = null;
    }
    if (!doc || doc === this._keyboardDoc) return;
    this._keyboardDoc = doc;
    this._attachKeyboardEvents(doc);
    Logger.debug('InputHandler', 'Re-bound keyboard to re-navigated iframe document');
  }

  /** @private */
  _attachKeyboardEvents(doc) {
    doc.addEventListener('keydown', (e) => {
      // Type on canvas keeps the focus in a hidden text field, which switches every shortcut off - except the file commands,
      // which would otherwise open the browser's own Save page / Open file.
      if (e.target && e.target.dataset && e.target.dataset.canvasText && (e.ctrlKey || e.metaKey) &&
          ['s', 'o'].includes(String(e.key).toLowerCase())) {
        this.keysDown.add(e.key);
        this._updateModifiers(e);
        this._handleKeyboardShortcut(e);
        return;
      }
      if (this._isTypingTarget(e.target)) return;
      // An export is stepping through the frames: a key that changes the frame or the picture would land in the file.
      if (window.AnimationService && AnimationService.isBusy() && !AnimationService.isPlaying()) {
        e.preventDefault();
        return;
      }
      this.keysDown.add(e.key);
      this._updateModifiers(e);
      // Alt picks colours over the picture; letting go of it must not open the browser's own menu
      if (e.key === 'Alt' && !this._isTypingTarget(e.target)) e.preventDefault();
      // Bare X / Y: hold to lock a stroke to an axis. X's colour swap moved to the key coming up (a tap).
      if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && AxisLock.keyDown(e.key, e.repeat)) {
        e.preventDefault();
        return;
      }
      this._handleKeyboardShortcut(e);
    });

    doc.addEventListener('keyup', (e) => {
      this.keysDown.delete(e.key);
      this._updateModifiers(e);
      if (AxisLock.keyUp(e.key) === 'tap' && e.key.toLowerCase() === 'x' && !this._isTypingTarget(e.target)) {
        ColorManager.swapColors();
      }
      if (e.key === ' ' && this._panMode) {
        this._panMode = false;
        this._lastPanClient = null;
        EventBus.emit(EVENTS.SHORTCUT_PAN_MODE, { active: false });
      }
    });

    // Focus usually sits inside the canvas iframe while drawing, and leaving the browser from there blurs the
    // IFRAME window, not the main one: the held X / Y must let go on either, or a key released elsewhere locks every
    // later stroke. Also when the tab is hidden.
    if (doc.defaultView) {
      doc.defaultView.addEventListener('blur', () => {
        setTimeout(() => { if (!document.hasFocus()) AxisLock.reset(); }, 0);
      });
    }
    doc.addEventListener('visibilitychange', () => { if (doc.hidden) AxisLock.reset(); });

    // Only attach the blur reset once (init calls this per document)
    if (doc === document) {
      window.addEventListener('blur', () => {
        // The main window also "blurs" when focus moves INTO the canvas
        // iframe (e.g. select a zoom level, then space+drag to pan) — that
        // is an in-app focus move, not the user leaving. document.hasFocus()
        // stays true while focus is anywhere in our frame tree, so defer one
        // tick and only reset when the user genuinely left the window.
        setTimeout(() => {
          if (document.hasFocus()) return;
          this.keysDown.clear();
          AxisLock.reset();
          this.modifiers = { shift: false, ctrl: false, alt: false, meta: false };
          if (this._panMode) {
            this._panMode = false;
            EventBus.emit(EVENTS.SHORTCUT_PAN_MODE, { active: false });
          }
        }, 0);
      });
    }
  }

  /** Keys typed into inputs/textareas/selects/dialogs are never shortcuts. @private */
  _isTypingTarget(target) {
    return !!(target && target.closest &&
      target.closest('input, textarea, select, dialog, [contenteditable="true"]'));
  }

  /** @private */
  _updateModifiers(e) {
    this.modifiers.shift = e.shiftKey;
    this.modifiers.ctrl = e.ctrlKey;
    this.modifiers.alt = e.altKey;
    this.modifiers.meta = e.metaKey;
  }

  /**
   * Universal Escape — cancels everything in progress and returns to the
   * brush tool ready to draw. Works from any state.
   * @private
   */
  _handleEscape(e) {
    e.preventDefault();

    // An open menu is all Escape closes: the selection and the tool stay.
    // (Pressed over the picture; the menus' own handlers see it elsewhere.)
    if (window.CanvasContextMenu && CanvasContextMenu.isOpen()) { CanvasContextMenu.hide(); return; }
    if (window.MenuSystem && MenuSystem.isMenuOpen()) { MenuSystem.closeAllMenus(); return; }

    // A selection being dragged goes back to where it was, still selected.
    const moving = ToolManager.getCurrentTool();
    if (moving && typeof moving.cancelMove === 'function' && moving.cancelMove()) {
      this._endActiveStroke({ pointerType: this._strokePointerType });
      return;
    }

    // Escape pauses a playing animation and does nothing else.
    if (window.AnimationService && AnimationService.isPlaying()) {
      AnimationService.pause();
      return;
    }

    // 0. A tool holding an unfinished figure drops it BEFORE the tool is switched below
    //    (switching tools commits a pending figure).
    const held = window.ToolManager && ToolManager.getCurrentTool();
    if (held && typeof held.cancelPending === 'function') held.cancelPending();
    // An open Find Map Element, or the outlines Show left on the picture, go away too
    if (window.MapElementsPanel) MapElementsPanel.dismiss();

    // 1. End any in-progress stroke (close open batches so undo stays sound)
    if (this.isDrawing) {
      if (this.currentPointerId !== null &&
          this.inputTarget && this.inputTarget.hasPointerCapture &&
          this.inputTarget.hasPointerCapture(this.currentPointerId)) {
        this.inputTarget.releasePointerCapture(this.currentPointerId);
      }
      if (PixelDrawRoutine.isInBatch) PixelDrawRoutine.endBatch();
      this.isDrawing = false;
      this.currentPointerId = null;
      this.lastPoint = null;
      this._stampMode = null;
      this._strokeTool = null;
      this.touches.clear();
      this._endGesture();
      this._cancelLongPress();
    }

    // 2. Cancel floating paste / stamp placement
    if (SelectionService.isFloating()) {
      SelectionService.cancelFloatingPaste();
      this._stampMode = null;
    }

    // 3. Exit pattern capture. An armed attribute operation is STICKY and
    //    survives Escape — only a new draw method or clicking its own
    //    Swap/Recolour button off disarms it.
    this.exitPatternCaptureMode();

    // 4. Clear any active selection marquee
    if (SelectionService.hasSelection()) {
      SelectionService.clear();
    }

    // 5. Back to the brush, ready to draw. Flagged so the TOOL_SELECTED
    //    handler reads this as an incidental reset rather than a deliberate
    //    new draw method, and leaves the armed attribute operation alone.
    this._escapeToolReset = true;
    try {
      ToolManager.selectTool(TOOLS.BRUSH);
    } finally {
      this._escapeToolReset = false;
    }
    CanvasSystem.requestRender();
  }

  /**
   * Arrow-key nudge. Floating stamp -> reposition; active selection -> shift
   * its contents (wrap, matching the old app's arrow behaviour). Step comes
   * from the nudgeStep preference; with grid snap on it becomes one cell so
   * nudged placement stays cell-aligned. No stamp and no selection -> arrows
   * stay free.
   * @param {KeyboardEvent} e
   * @param {string} key - lowercased e.key ('arrowup' … 'arrowright')
   * @private
   */
  _handleArrowNudge(e, key) {
    const dir = {
      arrowup:    { dx: 0,  dy: -1, name: 'up' },
      arrowdown:  { dx: 0,  dy: 1,  name: 'down' },
      arrowleft:  { dx: -1, dy: 0,  name: 'left' },
      arrowright: { dx: 1,  dy: 0,  name: 'right' }
    }[key];
    if (!dir) return;

    const prefStep = clamp(parseInt(StateManager.get('nudgeStep'), 10) || 1, 1, 32);
    // The Transform panel's Move choice decides what a selection's arrow moves
    // (owner decision, batch 2B2). Dots and colours and Colours only step one
    // whole cell, as the pad does. Snap-nudge also steps one cell - per axis,
    // since cells are not square in the multicolor modes (8 wide x 1/2/4 tall).
    const move = (window.TransformPanel && TransformPanel.shiftMove)
        ? TransformPanel.shiftMove() : { content: 'both', locked: false };
    const snap = StateManager.getGridSnap();
    // Snap on: the arrows step by the snap step (Cell, 16x16, Screen or the custom one). A selection's content that
    // carries its colours only moves in whole cells, so the step is rounded to cells (at least one).
    const snapSize = StateManager.getGridSnapSize();
    const snapStep = { x: snapSize.w, y: snapSize.h };
    const content = SnapGrid.nudgeStep(snapStep, { snap, wholeCells: move.locked, pref: prefStep });
    const stepX = content.x;
    const stepY = content.y;
    // A floating stamp and the gradient's endpoint are not content moves: the Move choice does not apply to them (it is
    // greyed out while a stamp floats), so they keep the nudge distance, or the snap step under snap.
    const free = SnapGrid.nudgeStep(snapStep, { snap, wholeCells: false, pref: prefStep });
    const fineX = free.x;
    const fineY = free.y;
    const step = dir.dx !== 0 ? fineX : fineY;

    // Gradient tool, phase 2 (axis drag locked in): arrows nudge the axis
    // endpoint at the same step used everywhere else, rather than moving a
    // stamp or a selection - neither exists yet at this point in the
    // gesture. Checked first since phase 2 doesn't normally coexist with a
    // floating stamp or an active selection.
    const activeTool = ToolManager.getCurrentTool();
    if (activeTool && activeTool.id === TOOLS.GRADIENT && activeTool._phase === 'gradient' && activeTool.endPoint) {
      e.preventDefault();
      activeTool.endPoint = { x: activeTool.endPoint.x + dir.dx * step, y: activeTool.endPoint.y + dir.dy * step };
      activeTool._updatePreview();
      return;
    }

    if (SelectionService.isFloating()) {
      e.preventDefault();
      SelectionService.stepFloatingPaste(dir.dx, dir.dy, prefStep);
      return;
    }

    // A pending figure (Figure, Shape kept editable, Bezier) moves before the selection does: people draw figures
    // inside a drawing-guide selection, and the arrows must move the figure, not the pixels under it. One pixel, or
    // one cell under grid snap; Shift moves a whole cell (CELL_WIDTH across, CELL_HEIGHT down).
    if (activeTool && typeof activeTool.nudgePending === 'function' && !e.ctrlKey && !e.altKey && !e.metaKey) {
      const cx = e.shiftKey ? ZX_SPECTRUM.CELL_WIDTH : snap ? snapStep.x : 1;
      const cy = e.shiftKey ? ZX_SPECTRUM.CELL_HEIGHT : snap ? snapStep.y : 1;
      if (activeTool.nudgePending(dir.dx * cx, dir.dy * cy) === true) {
        e.preventDefault();
        return;
      }
    }

    if (SelectionService.hasSelection()) {
      e.preventDefault();
      TransformService.shift(dir.name, { x: stepX, y: stepY }, true, move.content);
      CanvasSystem.requestRender();
    }
  }

  /** @private */
  _handleKeyboardShortcut(e) {
    const key = e.key.toLowerCase();
    const ctrl = e.ctrlKey || e.metaKey;

    if (key === 'escape') {
      this._handleEscape(e);
      return;
    }

    // F1 — keyboard shortcuts dialog
    if (e.key === 'F1') {
      e.preventDefault();
      if (window.MenuSystem && typeof MenuSystem.showShortcuts === 'function') {
        MenuSystem.showShortcuts();
      }
      return;
    }

    // Animation keys (Aseprite's): , and . step a frame, Enter plays and
    // pauses. Enter still commits a floating stamp first (below), and the keys
    // do nothing without an open animation.
    if (!ctrl && !e.altKey && window.AnimationService && AnimationService.getOpen()) {
      if (key === ',' || key === '.') {
        e.preventDefault();
        AnimationService.pause();
        if (key === ',') AnimationService.previous(); else AnimationService.next();
        return;
      }
      if (key === 'enter' && !SelectionService.isFloating()) {
        e.preventDefault();
        AnimationService.togglePlay();
        return;
      }
    }

    // Enter commits the floating paste/stamp
    if (key === 'enter' && SelectionService.isFloating()) {
      e.preventDefault();
      const fp = SelectionService.floatingPaste;
      if (fp && fp.floatingLayer && fp.floatingLayer.isStamp) {
        SelectionService.commitActiveStamp();
      } else {
        SelectionService.endFloatingPaste();
      }
      this._stampMode = null;
      return;
    }

    // ULAplus CLUT keys: Ctrl+Shift+1 to 4. Matched on e.code and tested before every branch that
    // looks at e.key (Shift+1 is '+' on some layouts, which would zoom). !altKey keeps AltGr
    // (Ctrl+Alt on Windows) out. Always claimed, so the browser never sees the chord.
    if (ctrl && e.shiftKey && !e.altKey) {
      const clutIndex = CLUT_SHORTCUTS.codes.indexOf(e.code);
      if (clutIndex >= 0) {
        e.preventDefault();
        if (ACTIVE_SCREEN_MODE.paletteModel === 'ulaplus64') {
          ColorManager.setClut(clutIndex);
        } else {
          EventBus.emit(EVENTS.STATUS_NOTICE, { text: Helpers.localizedMessage('help.clutKeysUlaplusOnly',
            'The CLUT keys work in the ULAplus modes only.') });
        }
        return;
      }
    }

    // Ctrl+F finds repeated map elements (ZX Paintbrush's key). Claimed, so the browser's own find does not open over the picture; it always answers, with a reason when it cannot start.
    if (ctrl && key === 'f' && !e.shiftKey && !e.altKey) { e.preventDefault(); if (window.MapElementsPanel) MapElementsPanel.startFind(); return; }

    // Ctrl+K opens the Find box: every menu command by name
    if (ctrl && key === 'k' && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      if (!this.isDrawing && window.FindDialog) FindDialog.open();
      return;
    }

    // Shift+M switches the map elements between numbered boxes and their own pictures (ZX Paintbrush uses M, which is the Selection tool here)
    if (!ctrl && e.shiftKey && !e.altKey && key === 'm') { e.preventDefault(); if (window.MapElementOverlay) MapElementOverlay.togglePictures(); return; }

    // ── Ctrl combos ──
    if (ctrl && key === 'z' && !e.shiftKey) { e.preventDefault(); ToolManager.undo(); return; }
    if (ctrl && (key === 'y' || (key === 'z' && e.shiftKey))) { e.preventDefault(); UndoRedo.redo(); return; }
    if (ctrl && key === 's') {
      e.preventDefault();
      if (e.shiftKey) FileManager.saveAs(); else FileManager.save();
      return;
    }
    if (ctrl && key === 'o') { e.preventDefault(); FileManager.openFile(); return; }
    // Ctrl+Shift+N is New LAYER (the Layer menu's label). `key` is lowercased,
    // so this has to be tested before plain Ctrl+N: without the Shift check
    // Ctrl+Shift+N ran New File and offered to discard the artwork. Chrome,
    // Edge and Safari keep both chords for their own new-window commands, so
    // neither is what the menus show - Shift+N and Alt+N below are - but where
    // a browser does pass them through they must still do the right thing.
    if (ctrl && e.shiftKey && key === 'n') { e.preventDefault(); LayerManager.addLayer(); return; }
    if (ctrl && key === 'n') { e.preventDefault(); FileManager.newFile(); return; }
    if (ctrl && !e.shiftKey && !e.altKey && key === 'e') {
      e.preventDefault();
      LayerManager.mergeDown(LayerManager.currentLayerIndex);
      return;
    }
    if (ctrl && key === 'a') {
      e.preventDefault();
      SelectionService.selectAll();
      CanvasSystem.requestRender();
      return;
    }
    if (ctrl && key === 'd') {
      e.preventDefault();
      SelectionService.clear();
      CanvasSystem.requestRender();
      return;
    }
    if (ctrl && key === 'c') {
      e.preventDefault();
      SelectionService.copyOrCut(false);
      return;
    }
    // Paste: internal clipboard first; otherwise leave the keydown
    // unprevented so the native 'paste' event fires and FileManager can
    // rip a system-clipboard image into a floating stamp (QW1).
    if (ctrl && key === 'v') {
      if (SelectionService.hasClipboard()) {
        e.preventDefault();
        const clip = SelectionService.clipboard;
        SelectionService.startFloatingPaste(clip.originX || 0, clip.originY || 0);
        SelectionService.clear();
      }
      return;
    }
    if (ctrl && key === 'x') {
      e.preventDefault();
      SelectionService.copyOrCut(true);
      return;
    }

    // Preset recall: Alt+1..Alt+9 load the first nine slots. Alt+0 is NOT one
    // of them — it keeps meaning "zoom to actual size", the way it always has.
    //
    // Alt rather than Ctrl because Chrome and Firefox reserve Ctrl+digit for
    // tab switching and a page cannot intercept it; and rather than a bare
    // digit because 1-8 already set the ink colour (below). An empty slot does
    // nothing — see PresetService.applyByDigit.
    if (e.altKey && !ctrl && !e.shiftKey) {
      const presetDigit = e.code && e.code.match(/^Digit([1-9])$/);
      if (presetDigit) {
        e.preventDefault();
        PresetService.applyByDigit(presetDigit[1]);
        return;
      }
      // Alt+N - New. Not Ctrl+N: every mainstream browser keeps that for a
      // new window and never hands it to the page. On a Mac, Option+N is a
      // dead key (the tilde accent), so its `key` is 'Dead'; the physical key
      // is matched only in that case, so a non-QWERTY layout's own N still
      // wins everywhere else.
      if (key === 'n' || (key === 'dead' && e.code === 'KeyN')) {
        e.preventDefault();
        FileManager.newFile();
        return;
      }
    }

    // NOTE: this sits ABOVE every unmodified-key shortcut on purpose — an Alt
    // chord must be resolved before any bare key, or a bare-key branch that
    // ignores altKey swallows it. That is exactly what the '0' zoom shortcut
    // below did to Alt+0 while it was a preset key (found by
    // tests/browser/presets.spec.js).

    // ── Arrow keys: nudge the floating stamp / shift the selection ──
    // Phase 5 deliberately left the arrows unbound; they now nudge at the
    // configurable step (pref.nudgeStep), or one attribute cell with grid
    // snap on, whenever a stamp is floating or a selection is active.
    // The active tool may claim Enter / Backspace first (a pending figure). Ahead of the
    // selection's Delete below: people draw figures inside a drawing-guide selection.
    if (!ctrl && !e.altKey && (key === 'enter' || key === 'backspace')) {
      const active = window.ToolManager && ToolManager.getCurrentTool();
      if (active && typeof active.handleKey === 'function' && active.handleKey(e.key, e) === true) {
        e.preventDefault();
        return;
      }
    }

    if (key.startsWith('arrow')) {
      this._handleArrowNudge(e, key);
      return;
    }

    if (key === 'delete' || key === 'backspace') {
      if (SelectionService.hasSelection()) {
        e.preventDefault();
        SelectionService.deleteSelection();
        CanvasSystem.requestRender();
      }
      return;
    }

    // ── Zoom: + / − step, 0 = actual size (Ctrl+0 also) ──
    if (key === '+' || key === '=') {
      this._stepZoom(1);
      return;
    }
    if (key === '-') {
      this._stepZoom(-1);
      return;
    }
    if (key === '0') {
      if (ctrl) e.preventDefault();
      CanvasSystem.setZoom(ZOOM_CONFIG.MIN);
      return;
    }

    // [ and ]: brush, eraser or line size (SIZE_SHORTCUTS). By the character first - AltGr types it on some layouts,
    // which arrives as Ctrl+Alt - then by the key's place, for layouts with a letter there. Held keys keep stepping.
    const sizeKey = SIZE_SHORTCUTS.steps.find(s => s.key === e.key) ||
      (!ctrl && !e.shiftKey && !e.altKey && SIZE_SHORTCUTS.steps.find(s => s.code === e.code));
    if (sizeKey && ctrl === e.altKey) {
      e.preventDefault();
      if (!this.isDrawing && window.OptionControls) OptionControls.stepSize(sizeKey.dir);
      return;
    }

    // Space engages pan mode (drag to scroll)
    if (key === ' ' && !this.isDrawing) {
      e.preventDefault();
      if (!this._panMode) {
        this._panMode = true;
        EventBus.emit(EVENTS.SHORTCUT_PAN_MODE, { active: true });
      }
      return;
    }

    // Grid snap toggle (Shift+S)
    if (!ctrl && e.shiftKey && !e.altKey && key === 's') {
      e.preventDefault();
      StateManager.setGridSnap(!StateManager.getGridSnap());
      return;
    }

    // Show Grid (Shift+G). Bare G is the Fill tool's key, which the View
    // menu used to claim for the grid as well.
    if (!ctrl && e.shiftKey && !e.altKey && key === 'g') {
      e.preventDefault();
      if (window.GridOverlay) GridOverlay.toggle();
      return;
    }

    // New Layer (Shift+N), the key Aseprite uses for the same command.
    if (!ctrl && e.shiftKey && !e.altKey && key === 'n') {
      e.preventDefault();
      LayerManager.addLayer();
      return;
    }

    // Inverse (MODE_SHORTCUTS, Shift+I). Not while a stroke is in progress: the
    // buttons would change meaning under the pointer.
    if (!ctrl && e.shiftKey && !e.altKey) {
      const mode = MODE_SHORTCUTS.find((s) => s.key === key);
      if (mode) {
        e.preventDefault();
        if (!this.isDrawing) StateManager.setInverse(!StateManager.getInverse());
        return;
      }
    }

    // Shift+C: Edit > Clone Last Figure (bare C is the Bezier tool). Nothing while a stroke is under way.
    if (!ctrl && e.shiftKey && !e.altKey && key === 'c') {
      e.preventDefault();
      if (!this.isDrawing && window.FigureHistory) FigureHistory.cloneLast();
      return;
    }

    // Bright, Flash and "use existing" (COLOUR_SHORTCUTS). Toggling a value
    // also turns its "use existing" off, in ColorManager - the key means "set
    // it", exactly as clicking the rail's toggle does.
    if (!ctrl && e.shiftKey && !e.altKey) {
      const shortcut = COLOUR_SHORTCUTS.find((s) => s.key === key);
      if (shortcut) {
        e.preventDefault();
        if (shortcut.id === 'toggleBright') ColorManager.setBright(!ColorManager.getBright());
        else if (shortcut.id === 'toggleFlash') ColorManager.setFlash(!ColorManager.getFlash());
        else ColorManager.keepAllAttributes();
        return;
      }
    }

    // ── Tool shortcuts — generated from TOOL_GROUPS ──
    if (!ctrl && !e.shiftKey && !e.altKey) {
      const toolId = this._toolShortcuts.get(key);
      if (toolId) {
        ToolManager.selectTool(toolId);
        return;
      }
      // Swap ink/paper is bare X coming UP (see the keyup handler): X held is the axis lock.
    }

    // Colour keys: 1–8 set INK, Shift+1–8 set PAPER
    if (!ctrl && !e.altKey) {
      const digitMatch = e.code && e.code.match(/^Digit([1-8])$/);
      if (digitMatch) {
        e.preventDefault();
        const colorIndex = parseInt(digitMatch[1], 10) - 1;
        if (e.shiftKey) ColorManager.setPaper(colorIndex);
        else ColorManager.setInk(colorIndex);
        return;
      }
    }

    // Fact for anything listening to raw key input
    EventBus.emit(EVENTS.INPUT_KEY_DOWN, {
      key: e.key,
      code: e.code,
      modifiers: { ...this.modifiers }
    });
  }

  /** Keyboard zoom step (no UI dependency — commands go down). @private */
  _stepZoom(direction) {
    const zoom = StateManager.getZoom() || ZOOM_CONFIG.DEFAULT;
    CanvasSystem.setZoom(ZOOM_CONFIG.step(zoom, direction));
  }

  // ── Browser default suppression ──────────────────────────────────────────

  /** @private */
  _preventDefaults() {
    const target = this.inputTarget;

    // The browser must never steal a stroke for scrolling/selection/drag
    target.addEventListener('touchstart', (e) => {
      if (e.touches.length === 1) e.preventDefault();
    }, { passive: false });
    target.addEventListener('dragstart', (e) => e.preventDefault());

    target.style.touchAction = 'none';
    target.style.userSelect = 'none';
    target.style.webkitUserSelect = 'none';
  }

  // ── Public state accessors ────────────────────────────────────────────────

  /** @returns {boolean} True if the given key is currently pressed */
  isKeyDown(key) {
    return this.keysDown.has(key);
  }

  /** @returns {{shift: boolean, ctrl: boolean, alt: boolean, meta: boolean}} */
  getModifiers() {
    return { ...this.modifiers };
  }

  /** @returns {number} Current stylus pressure (0.0–1.0; 1.0 for mouse) */
  getPressure() {
    return this.pressure;
  }

  /** @returns {{x: number, y: number}} Last reported pen tilt in degrees */
  getTilt() {
    return { ...this.tilt };
  }

  /** @returns {boolean} */
  getIsDrawing() {
    return this.isDrawing;
  }
}

window.InputHandler = new InputHandlerClass();

Logger.debug('InputHandler', 'Input handler loaded');

})(); // End IIFE
