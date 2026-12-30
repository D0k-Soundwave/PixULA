'use strict';
(function() {

/**
 * Eraser Tool
 *
 * Removes pixels by setting them to PAPER color.
 * Uses Bresenham line interpolation between points for smooth strokes.
 * Supports variable eraser size.
 */
class EraserToolClass extends ToolBase {
  get axisLockable() { return true; }

  get paintsOnContact() { return true; }

  /** Declarative options - rendered by OptionControls (contract in tool-base.js). */
  static optionsSchema = [
    { type: 'range', key: 'size', sizeKeys: true, i18n: 'opt.size', min: 1, max: 128, value: 8 },
    // Wiping: 'set' clears the dots AND gives the cell the colour rail's colours (ZX
    // Paintbrush's wiping tool); 'keep' is the eraser as it always was.
    { type: 'select', key: 'eraserColours', i18n: 'opt.eraserColours', value: 'keep',
      options: [
        { value: 'keep', i18n: 'ec.keep' },
        { value: 'set',  i18n: 'ec.set' }
      ],
      showIf: { cells: true } }
  ];

  constructor() {
    super(TOOLS.ERASER, 'Eraser');
    this.cursor = 'cell';
    this.size = 8;
    this._eraserColours = 'keep';
    this.lastPoint = null;
    // Pixels already cleared by the stroke in progress — see _eraseAt. Null
    // outside a stroke, so a single _eraseAt() call still writes its whole disc.
    this._strokePixels = null;
    // Where, and how big, the stroke's last disc was: the next one a pixel
    // away has only its leading edge left to clear.
    this._lastDisc = null;
  }

  /**
   * Handle pointer down - start erasing
   * @param {number} pixelX - X coordinate (0-255)
   * @param {number} pixelY - Y coordinate (0-191)
   * @param {PointerEvent} e - Pointer event
   */
  onPointerDown(pixelX, pixelY, e) {
    this.isDrawing = true;
    this.lastPoint = { x: pixelX, y: pixelY };
    // One byte per canvas pixel: a flat array lookup, where a Set of ints
    // hashed every one of a big disc's ~12,800 pixels at every step.
    this._strokePixels = new Uint8Array(ZX_SPECTRUM.WIDTH * ZX_SPECTRUM.HEIGHT);
    this._lastDisc = null;

    PixelDrawRoutine.beginBatch();

    this._eraseAt(pixelX, pixelY);
  }

  /**
   * Handle pointer move - continue erasing
   * @param {number} pixelX - X coordinate (0-255)
   * @param {number} pixelY - Y coordinate (0-191)
   * @param {PointerEvent} e - Pointer event
   */
  onPointerMove(pixelX, pixelY, e) {
    if (!this.isDrawing) return;

    // Draw line between last point and current point to fill gaps
    if (this.lastPoint) {
      const points = this.getLinePoints(
        this.lastPoint.x, this.lastPoint.y,
        pixelX, pixelY
      );

      for (let i = 0; i < points.length; i++) {
        this._eraseAt(points[i].x, points[i].y);
      }
    }

    this.lastPoint = { x: pixelX, y: pixelY };
  }

  /**
   * Handle pointer up - end erasing
   * @param {number} pixelX - X coordinate (0-255)
   * @param {number} pixelY - Y coordinate (0-191)
   * @param {PointerEvent} e - Pointer event
   */
  onPointerUp(pixelX, pixelY, e) {
    this.isDrawing = false;
    this.lastPoint = null;
    this._strokePixels = null;

    PixelDrawRoutine.endBatch();
  }

  /**
   * Handle pointer leave - cancel erasing
   * @param {PointerEvent} e - Pointer event
   */
  onPointerLeave(e) {
    if (this.isDrawing) {
      PixelDrawRoutine.endBatch();
    }
    this.isDrawing = false;
    this.lastPoint = null;
    this._strokePixels = null;
  }

  /**
   * Erase at position
   * @param {number} centerX - Center X coordinate
   * @param {number} centerY - Center Y coordinate
   * @private
   */
  _eraseAt(centerX, centerY) {
    const color = ColorManager.getCurrentSelection();
    const seen = this._strokePixels;
    const W = ZX_SPECTRUM.WIDTH, H = ZX_SPECTRUM.HEIGHT;

    // Same disc as the round brush — BrushShapes is the app's only definition
    // of "round", so an eraser of size N clears exactly what a brush of size N
    // would have painted.
    //
    // Erasing a pixel twice does nothing the first pass did not already do, so
    // within ONE stroke each pixel is cleared once. That is what makes the big
    // sizes usable: a drag stamps a disc at every interpolated point, and at
    // size 128 the disc is 12796 px, so a full-width drag issued 2.97M draw
    // calls. Clearing each pixel once bounds the stroke by the CANVAS instead
    // of by the disc area. Measured in Chrome over file://, 2026-08-05, one
    // full-width drag: size 32 29.5 -> 4.7 ms, size 128 455 -> 45.7 ms. The
    // resulting bitmap is byte-identical either way — the dedupe is an
    // optimisation, never a behaviour (pinned by tests/tool-footprint.test.js).
    // The bounds test is here rather than left to draw() for the same reason:
    // most of a 128 px disc hangs off a 256x192 canvas.
    //
    // One pixel on from the stroke's last disc, everything but the leading edge
    // was under that disc, so it is already cleared (or off the canvas): only
    // the edge is visited. Same pixels, same order.
    let offsets = BrushShapes.discOffsets(this.size);
    if (seen) {
      const last = this._lastDisc;
      if (last && last.size === this.size) {
        const stepX = centerX - last.x, stepY = centerY - last.y;
        if (stepX === 0 && stepY === 0) return;
        if (Math.abs(stepX) <= 1 && Math.abs(stepY) <= 1) {
          offsets = BrushShapes.discEdgeOffsets(this.size, stepX, stepY);
        }
      }
      this._lastDisc = { x: centerX, y: centerY, size: this.size };
    }
    const mode = this._eraseMode();
    for (const o of offsets) {
      const x = centerX + o.dx, y = centerY + o.dy;
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      if (seen) {
        const key = y * W + x;
        if (seen[key]) continue;
        seen[key] = 1;
      }
      // ERASE_ALL, not ERASE: a later stroke over a cell this one emptied
      // resets its attributes too, which the primitive never does. The right
      // mouse button is the one that clears ink while still colouring the
      // cell - see the DRAW_MODE block in constants.js.
      PixelDrawRoutine.draw(x, y, color, mode);
    }
  }

  /**
   * The mode this eraser writes. 'set' (wiping) gives the cell the rail's
   * colours through the right-button primitive, so Bright and Flash "use
   * existing" are honoured by the gate. Only where cells have colours: a
   * stored 'set' (a preset, or chosen before a mode switch) must not reach
   * the indexed modes, where it would write the paper index instead of the
   * see-through one.
   * @private
   */
  _eraseMode() {
    return this._eraserColours === 'set' && ColorManager.hasCellAttributes()
      ? DRAW_MODE.NORMAL_ERASE : DRAW_MODE.ERASE_ALL;
  }

  getEraserColours() { return this._eraserColours; }

  setEraserColours(value) { this._eraserColours = value === 'set' ? 'set' : 'keep'; }

  /**
   * Hover footprint — the same offsets _eraseAt walks, so the outline can never
   * promise a different set of pixels than the erase actually clears.
   * @param {number} pixelX - X coordinate
   * @param {number} pixelY - Y coordinate
   * @returns {Array<{x: number, y: number}>}
   */
  getFootprint(pixelX, pixelY) {
    return BrushShapes.discOffsets(this.size)
      .map(o => ({ x: pixelX + o.dx, y: pixelY + o.dy }));
  }

  /** The eraser writes its own mode whatever the draw-mode selector says. */
  markWrite() {
    return this._eraseMode();
  }

  /**
   * Set eraser size
   *
   * Up to 128: the eraser is the one tool routinely asked to clear a large
   * area, and every size 1..128 is a distinct disc (BrushShapes.disc's
   * quarter-pixel inset — verified strictly increasing, no duplicate masks).
   * The round brush stays at 32; nothing about the geometry stops it, but a
   * 128 px brush and a 128 px eraser are not the same request.
   *
   * Sizes flagged in BRUSH_SHAPE_OVERRIDES as producing a poor round shape
   * are skipped in favour of the nearest size that isn't - only meaningful
   * inside the curated 1..32 range, since nothing beyond it is excluded.
   *
   * @param {number} size - Eraser size (1-128)
   */
  setSize(size) {
    const clamped = clamp(size, 1, 128);
    this.size = clamped <= 32 ? BrushShapes.nearestAllowedSize(clamped, 32) : clamped;
    Logger.debug('EraserTool', `Size set to ${this.size}`);
  }

  /**
   * Get current eraser size
   * @returns {number}
   */
  getSize() {
    return this.size;
  }
}

// Expose to global scope
window.EraserTool = EraserToolClass;

Logger.debug('EraserTool', 'Eraser tool loaded');

})(); // End IIFE
