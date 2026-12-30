'use strict';
(function() {

/**
 * SelectionMover - drag what is selected to another place, straight on the drawing layer, as one undo step.
 *
 * There is no floating copy and no preview: every step puts the layer back as it was before the move and writes the content
 * at its new place, so what is on screen is what will be saved.
 *
 * What travels is the Transform panel's Move choice, the one the arrow keys use:
 *   'both'    - pixels and cell attributes, in whole cells. A cell with a paper of its own lands whole, paper included.
 *   'dots'    - ink pixels only, one pixel at a time; every cell keeps its attributes.
 *   'colours' - cell attributes only, in whole cells; the pixels stay.
 * Modes without cell attributes move by the pixel; in the palette modes each pixel takes its colour with it.
 * Where the content is see-through (an empty cell or pixel of an upper layer) the picture underneath stays.
 *
 * A second drag of the same selection carries on from the first: the picture the content was resting on comes back.
 */
class SelectionMoverClass {
  constructor() {
    this._move = null;   // the move in progress
    this._last = null;   // the finished one, for a second drag of the same selection
  }

  isMoving() { return !!this._move; }

  /** Whether the selection can be dragged: there is one, and the current layer can be drawn on. */
  canMove() {
    const layer = LayerManager.getCurrentLayer();
    return SelectionService.hasSelection() && !!layer && !layer.locked && !layer.isStamp && !SelectionService.isFloating();
  }

  /**
   * Start a move. Nothing changes until moveTo().
   * @param {string} [content='both'] - 'both', 'dots' or 'colours'
   * @returns {boolean} false if there is nothing that can move
   */
  begin(content = 'both') {
    if (this._move || !this.canMove()) return false;
    const layer = LayerManager.getCurrentLayer();
    const sel = SelectionService.getSelection();
    const cells = ColorManager.hasCellAttributes();
    const useContent = cells ? content : 'both';
    const prev = this._last;
    this._last = null;
    if (prev && prev.selection === sel && prev.layerId === layer.id && prev.content === useContent &&
        this._sameGrid(prev.result, layer.attributeData)) {
      this._move = { ...prev, layer, fromX: prev.dx, fromY: prev.dy };
    } else {
      const area = { x: sel.x, y: sel.y, width: sel.width, height: sel.height };
      this._move = {
        layer, layerId: layer.id, content: useContent, wholeCells: cells && useContent !== 'dots',
        area, mask: sel.mask, base: layer.cloneAttributeData(), cells: this._cellsUnder(area, sel.mask),
        lifted: this._lift(layer, area, sel.mask), dx: 0, dy: 0, fromX: 0, fromY: 0
      };
    }
    this._move.startSelection = { ...sel };
    this._move.touched = null;
    PixelDrawRoutine.beginBatch('Move selection');
    return true;
  }

  /**
   * Put the content (dx, dy) pixels from where this drag started. Rounded to whole cells where attributes travel, and held so
   * that part of the content stays on the picture.
   * @returns {boolean} whether it went to a new place
   */
  moveTo(dx, dy) {
    const m = this._move;
    if (!m) return false;
    let x = m.fromX + dx, y = m.fromY + dy;
    // the distance moves in steps, as the arrow keys do, so the selection's cells stay on cells wherever it began
    const size = StateManager.getGridSnapSize();
    const by = SnapGrid.nudgeStep({ x: size.w, y: size.h }, { snap: StateManager.getGridSnap(), wholeCells: m.wholeCells, pref: 1 });
    const step = { w: by.x, h: by.y };
    x = this._hold(SnapGrid.snap(x, step.w), step.w, m.area.x, m.area.width, ZX_SPECTRUM.WIDTH);
    y = this._hold(SnapGrid.snap(y, step.h), step.h, m.area.y, m.area.height, ZX_SPECTRUM.HEIGHT);
    if (x === m.dx && y === m.dy) return false;
    m.dx = x; m.dy = y;
    this._draw();
    this._showSelection();
    return true;
  }

  /** Finish: one undo step, or none if the content came back to where the drag started. @returns {boolean} moved */
  end() {
    const m = this._move;
    if (!m) return false;
    if (m.dx === m.fromX && m.dy === m.fromY) { this.cancel(); return false; }
    this._move = null;
    PixelDrawRoutine.endBatch();
    this._last = { ...m, layer: null, selection: SelectionService.getSelection(), result: m.layer.cloneAttributeData() };
    return true;
  }

  /** Put the picture and the selection back as they were when this drag started. */
  cancel() {
    const m = this._move;
    if (!m) return;
    if (m.dx !== m.fromX || m.dy !== m.fromY) {
      m.dx = m.fromX; m.dy = m.fromY;
      this._draw();
    }
    this._move = null;
    PixelDrawRoutine.discardBatch();
    SelectionService.setSelection(m.startSelection);
  }

  /** The largest whole number of steps that still leaves a step's worth of the content on the picture. @private */
  _hold(v, step, pos, size, limit) {
    const lo = Math.ceil((1 - pos - size) / step) * step;
    const hi = Math.floor((limit - 1 - pos) / step) * step;
    return Helpers.clamp(v, lo, hi);
  }

  /** The cells the selection touches (a masked one: only where the mask is on). @private */
  _cellsUnder(area, mask) {
    const CW = ZX_SPECTRUM.CELL_WIDTH, CH = ZX_SPECTRUM.CELL_HEIGHT;
    const seen = new Set(), out = [];
    for (let py = 0; py < area.height; py++) {
      for (let px = 0; px < area.width; px++) {
        if (mask && !mask[py][px]) continue;
        const cx = Math.floor((area.x + px) / CW), cy = Math.floor((area.y + py) / CH);
        const key = cy * ZX_SPECTRUM.GRID_COLS + cx;
        if (!seen.has(key)) { seen.add(key); out.push({ cx, cy }); }
      }
    }
    return out;
  }

  /**
   * What the selection holds, read once: each pixel's value (palette index, two-screen blend, or ink/paper), null where the
   * mask is off or the layer is see-through; and the attributes of the cells it touches.
   * @private
   */
  _lift(layer, area, mask) {
    const indexed = ZX_SPECTRUM.PIXEL_DEPTH > 1, giga = ZX_SPECTRUM.SCREENS === 2;
    const pixels = [];
    for (let py = 0; py < area.height; py++) {
      const row = [];
      for (let px = 0; px < area.width; px++) {
        const x = area.x + px, y = area.y + py;
        if (mask && !mask[py][px]) { row.push(null); continue; }
        if (indexed) { const i = layer.getPixelIndex(x, y); row.push(i >= 0 ? i : null); continue; }
        const c = ZX_COORDS.pixelToCell(x, y);
        if (!layer.isCellAltered(c.x, c.y)) { row.push(null); continue; }
        row.push(giga ? layer.getPixelSlot(x, y) : (layer.getPixelState(x, y) ? 1 : 0));
      }
      pixels.push(row);
    }
    const attrs = new Map();
    if (!indexed) {
      for (const { cx, cy } of this._cellsUnder(area, mask)) {
        if (layer.isCellAltered(cx, cy)) attrs.set(cy * ZX_SPECTRUM.GRID_COLS + cx, TransformService.readCellAttrs(layer, cx, cy));
      }
    }
    return { pixels, attrs };
  }

  /** Write the picture for the current offset: the layer as it was, the content taken out, the content put down. @private */
  _draw() {
    const m = this._move;
    this._restoreBase();
    if (m.dx !== 0 || m.dy !== 0) {
      PixelDrawRoutine.suspendClip(() => PixelDrawRoutine.suspendMirror(() => {
        if (m.content !== 'colours') this._takeOut();
        if (m.wholeCells) this._putAttrs();
        if (m.content !== 'colours') this._putPixels();
      }));
    }
    CanvasSystem.requestRender();
  }

  /** The cells this move can have changed go back to what they were. @private */
  _restoreBase() {
    const m = this._move, cols = ZX_SPECTRUM.GRID_COLS;
    const dirty = new Set(m.touched || []);
    // carrying on from an earlier drag: its cells are not in `touched`
    if (!m.touched) this._addTargetCells(dirty, m.fromX, m.fromY);
    for (const { cx, cy } of m.cells) dirty.add(cy * cols + cx);
    for (const key of dirty) {
      const cx = key % cols, cy = Math.floor(key / cols);
      m.layer.setCell(cx, cy, m.base[cy][cx]);
      PixelDrawRoutine.noteCellChanged(cx, cy);
    }
    m.touched = new Set();
    this._addTargetCells(m.touched, m.dx, m.dy);
  }

  /** Every cell the content's box covers at an offset. @private */
  _addTargetCells(set, dx, dy) {
    const { area } = this._move;
    const cw = ZX_SPECTRUM.CELL_WIDTH, ch = ZX_SPECTRUM.CELL_HEIGHT, cols = ZX_SPECTRUM.GRID_COLS;
    const x0 = Math.max(0, Math.floor((area.x + dx) / cw));
    const y0 = Math.max(0, Math.floor((area.y + dy) / ch));
    const x1 = Math.min(cols - 1, Math.floor((area.x + dx + area.width - 1) / cw));
    const y1 = Math.min(ZX_SPECTRUM.GRID_ROWS - 1, Math.floor((area.y + dy + area.height - 1) / ch));
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) set.add(cy * cols + cx);
  }

  /** The place the content left: its pixels become paper (or see-through), as Cut leaves them. @private */
  _takeOut() {
    const { area, lifted } = this._move;
    const sel = ColorManager.getCurrentSelection();
    const indexed = ZX_SPECTRUM.PIXEL_DEPTH > 1;
    lifted.pixels.forEach((row, py) => row.forEach((v, px) => {
      if (indexed ? v !== null : v) PixelDrawRoutine.draw(area.x + px, area.y + py, sel, DRAW_MODE.ERASE);
    }));
  }

  /** @private */
  _putAttrs() {
    const { layer, lifted, dx, dy } = this._move;
    const ox = dx / ZX_SPECTRUM.CELL_WIDTH, oy = dy / ZX_SPECTRUM.CELL_HEIGHT;
    for (const [key, attrs] of lifted.attrs) {
      const cx = key % ZX_SPECTRUM.GRID_COLS + ox, cy = Math.floor(key / ZX_SPECTRUM.GRID_COLS) + oy;
      if (Validators.isValidCellCoord(cx, cy)) TransformService.writeCellAttrs(layer, cx, cy, attrs);
    }
  }

  /** @private */
  _putPixels() {
    const { area, lifted, dx, dy, wholeCells } = this._move;
    const sel = ColorManager.getCurrentSelection();
    const indexed = ZX_SPECTRUM.PIXEL_DEPTH > 1, giga = ZX_SPECTRUM.SCREENS === 2;
    lifted.pixels.forEach((row, py) => row.forEach((v, px) => {
      if (v === null) return;
      const x = area.x + px + dx, y = area.y + py + dy;
      if (!Validators.isValidPixelCoord(x, y)) return;
      if (indexed) PixelDrawRoutine.draw(x, y, { ...sel, index: v }, DRAW_MODE.NORMAL);
      else if (v) PixelDrawRoutine.draw(x, y, giga ? { ...sel, gigaSlot: v } : sel, DRAW_MODE.PIXEL_ONLY);
      else if (wholeCells) PixelDrawRoutine.draw(x, y, sel, DRAW_MODE.ERASE);
    }));
  }

  /** The marquee goes with the content, cut off at the picture's edge. @private */
  _showSelection() {
    const { area, mask, dx, dy } = this._move;
    const x = area.x + dx, y = area.y + dy;
    const x0 = Math.max(0, x), y0 = Math.max(0, y);
    const x1 = Math.min(ZX_SPECTRUM.WIDTH, x + area.width), y1 = Math.min(ZX_SPECTRUM.HEIGHT, y + area.height);
    SelectionService.setSelection({
      x: x0, y: y0, width: x1 - x0, height: y1 - y0,
      mask: mask ? mask.slice(y0 - y, y1 - y).map(r => r.slice(x0 - x, x1 - x)) : null
    });
  }

  /** Two grids hold the same picture. @private */
  _sameGrid(a, b) {
    const same = (p, q) => {
      if (!p || !q) return !p && !q;
      if (p.length !== q.length) return false;
      for (let i = 0; i < p.length; i++) if (p[i] !== q[i]) return false;
      return true;
    };
    if (a.length !== b.length || a[0].length !== b[0].length) return false;
    const fields = ['altered', 'ink', 'paper', 'bright', 'flash', 'inkB', 'paperB', 'brightB', 'flashB'];
    return a.every((row, y) => row.every((c, x) => {
      const d = b[y][x];
      return fields.every(f => c[f] === d[f]) && same(c.pixels, d.pixels) && same(c.indices, d.indices) &&
        same(c.pixelsB, d.pixelsB);
    }));
  }
}

window.SelectionMover = new SelectionMoverClass();

Logger.debug('SelectionMover', 'Selection mover loaded');

})(); // End IIFE
