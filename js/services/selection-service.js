'use strict';
(function() {

/**
 * Selection Service
 *
 * Manages rectangular selections on the canvas.
 * Supports copy, cut, paste, and delete operations.
 */

class SelectionServiceClass {
  constructor() {
    this.selection = null;
    this.clipboard = null;
    this.floatingPaste = null; // { pixels, width, height, x, y, colorSelection, floatingLayer }
    this._stampCounter = 0;
    // Stamp options — shared across all stamp interactions
    this.stampEraseMode = false;   // when true, left-click erases instead of stamps

    // XOR is a once-per-STROKE toggle, not once-per-call. Dragging a stamp
    // rubber-stamps stampAt() on every pointer move (input-handler), and where
    // consecutive positions overlap a pixel would be toggled twice and cancel —
    // the drag would erase its own trail. This set remembers which pixels the
    // current stamp DRAG has already XOR-toggled so each flips exactly once.
    // The stamp drag is one PixelDrawRoutine batch, so the batch boundary is
    // the stroke boundary: cleared whenever a batch opens.
    this._xorStampToggled = new Set();
    EventBus.on(EVENTS.PIXEL_BATCH_START, () => this._xorStampToggled.clear());

    // If the stamp layer is removed by ANY path (user delete, undo, etc.) and
    // it matches our live floatingPaste, drop the dangling reference.  The
    // snapshot-based UndoRedo handles all transform/paste history globally —
    // there is no longer a per-stamp local undo stack.
    EventBus.on(EVENTS.LAYER_DELETED, (data) => {
      if (this.floatingPaste &&
          this.floatingPaste.floatingLayer &&
          this.floatingPaste.floatingLayer.id === data.layerId) {
        this.floatingPaste = null;
      }
      this.refreshStampColor();
    });
    // Snap switched on (or its step changed) with a stamp in hand: it goes onto the grid at once, not at the next move.
    EventBus.on(EVENTS.GRID_SNAP_CHANGED, ({ snap }) => {
      if (snap && this.floatingPaste) this.placeFloatingPaste(this.floatingPaste.x, this.floatingPaste.y);
    });
    // The preview is the whole page as placing would leave it, so a layer
    // hidden, locked, moved, copied or merged under the stamp changes it too.
    for (const e of [EVENTS.LAYER_VISIBILITY, EVENTS.LAYER_ORDER, EVENTS.LAYER_CREATED, EVENTS.LAYER_DUPLICATED]) {
      EventBus.on(e, () => this.refreshStampColor());
    }

    // Live colour updates: when the user changes ink / paper / bright / flash
    // while a stamp preview is engaged, refresh the floating layer in place so
    // what the user sees matches what will be committed.
    const refreshColor = (sel) => this.refreshStampColor(sel);
    EventBus.on(EVENTS.COLOR_INK,    refreshColor);
    EventBus.on(EVENTS.COLOR_PAPER,  refreshColor);
    EventBus.on(EVENTS.COLOR_BRIGHT, refreshColor);
    EventBus.on(EVENTS.COLOR_FLASH,  refreshColor);
    // The draw mode and the layer a stamp commits INTO decide the preview just
    // as much as the colours do (Pixels Only, Ink Recolour and XOR each land
    // differently, and "use existing" reads the page under the target), so
    // both redraw it too - otherwise the stamp went on showing the picture a
    // different mode would have left.
    EventBus.on(EVENTS.DRAW_MODE_CHANGED, () => this.refreshStampColor());
    EventBus.on(EVENTS.INVERSE_CHANGED,   () => this.refreshStampColor());
    EventBus.on(EVENTS.LAYER_SELECTED,    () => this.refreshStampColor());
    // Mirror decides where its copies land, so the preview shows them as it changes.
    EventBus.on(EVENTS.SYMMETRY_CHANGED,  () => this.refreshStampColor());
    // Another animation frame is another page under the stamp.
    EventBus.on(EVENTS.ANIMATION_FRAME,   () => this.refreshStampColor());
  }

  /**
   * Update the active floating stamp's colour selection and redraw.
   * No-op when no stamp is engaged.
   * @param {Object} [sel] - colorSelection from the COLOR_* event (falls back to ColorManager)
   */
  refreshStampColor(sel) {
    const fp = this.floatingPaste;
    // (mid-undo the layer can be gone from the list a moment before the paste is)
    if (!fp || !LayerManager.layers.includes(fp.floatingLayer)) return;
    const next = sel && typeof sel === 'object'
      ? sel
      : (window.ColorManager ? ColorManager.getCurrentSelection() : null);
    if (!next) return;
    fp.colorSelection = { ...next };
    fp.floatingLayer.clear();
    LayerManager.composeToCanvas();
    this._drawFloatingLayer();
    LayerManager.flushPendingCompose();
    CanvasSystem.requestRender();
    EventBus.emit(EVENTS.CANVAS_RENDER);
  }

  /**
   * Capture the live floating paste state for an undo snapshot.
   * Returns null when no floating paste is active.
   *
   * Serialises the COMPLETE floating-paste object (every transform-source and
   * mode field), not just the visible mask. The floating layer itself is stored
   * by id and re-linked on restore. The mask (`pixels`) plus these fields are the
   * single source of truth — the floating layer's cells are a derived preview
   * that `restoreFloatingState` rebuilds, so they are never relied upon here.
   */
  captureFloatingState() {
    if (!this.floatingPaste) return null;
    const fp = this.floatingPaste;
    return {
      pixels: fp.pixels ? fp.pixels.map(r => [...r]) : null,
      width: fp.width,
      height: fp.height,
      x: fp.x,
      y: fp.y,
      colorSelection: { ...fp.colorSelection },
      layerId: fp.floatingLayer ? fp.floatingLayer.id : null,
      // Transform source + mode — required so transforms/scale/rotate and brush
      // mode survive an undo/redo round-trip.
      _srcPixels:  fp._srcPixels ? fp._srcPixels.map(r => [...r]) : null,
      _srcWidth:   fp._srcWidth,
      _srcHeight:  fp._srcHeight,
      _scaleX:     fp._scaleX,
      _scaleY:     fp._scaleY,
      _rotation:   fp._rotation,
      _warpEffect: fp._warpEffect,
      _isBrushStamp: fp._isBrushStamp,
      fontInfo:    fp.fontInfo ? { ...fp.fontInfo } : null,
      // Indexed-mode stamps (Phase 13): per-pixel palette indices
      indices:     fp.indices ? fp.indices.map(r => [...r]) : null,
      _srcIndices: fp._srcIndices ? fp._srcIndices.map(r => [...r]) : null,
      attrs:       fp.attrs ? [...fp.attrs] : null,
      attrGrid:    fp.attrGrid ? { ...fp.attrGrid } : null,
      opts:        this._copyStampOpts(fp.opts),
      clearMask:   fp.clearMask ? fp.clearMask.map(r => [...r]) : null,
      _srcClearMask: fp._srcClearMask ? fp._srcClearMask.map(r => [...r]) : null
    };
  }

  /** A copy of a stamp's settings (never shared with the live stamp). */
  _copyStampOpts(o) {
    if (!o) return null;
    const out = { ...o };
    if (o.showThrough) out.showThrough = { ...o.showThrough };
    return out;
  }

  /**
   * Restore floating paste state from an undo snapshot.
   * If `state` is null, clears any active floating paste.
   * If the referenced stamp layer no longer exists (e.g. snapshot is stale),
   * clears floating paste rather than holding a stale layer reference.
   *
   * Restores ALL floating-paste fields, then REBUILDS the floating layer's
   * preview from the mask (clear + recompose + redraw) rather than trusting
   * whatever cells `restoreAllLayersState` recreated. This makes the mask the
   * single source of truth and eliminates the frozen/stale preview pixels that
   * used to survive an undo/redo.
   */
  restoreFloatingState(state) {
    if (!state) {
      this.floatingPaste = null;
      return;
    }
    const layer = state.layerId != null ? LayerManager.getLayerById(state.layerId) : null;
    if (!layer) {
      this.floatingPaste = null;
      return;
    }
    this.floatingPaste = {
      pixels: state.pixels ? state.pixels.map(r => [...r]) : null,
      width: state.width,
      height: state.height,
      x: state.x,
      y: state.y,
      colorSelection: state.colorSelection,
      floatingLayer: layer,
      // Re-link transform source + mode, with sane fallbacks for older snapshots.
      _srcPixels:  state._srcPixels ? state._srcPixels.map(r => [...r])
                                    : (state.pixels ? state.pixels.map(r => [...r]) : null),
      _srcWidth:   state._srcWidth  != null ? state._srcWidth  : state.width,
      _srcHeight:  state._srcHeight != null ? state._srcHeight : state.height,
      _scaleX:     state._scaleX    != null ? state._scaleX    : 1,
      _scaleY:     state._scaleY    != null ? state._scaleY    : 1,
      _rotation:   state._rotation || 0,
      _warpEffect: state._warpEffect || 'none',
      _isBrushStamp: state._isBrushStamp,
      fontInfo:    state.fontInfo ? { ...state.fontInfo } : null,
      indices:     state.indices ? state.indices.map(r => [...r]) : null,
      _srcIndices: state._srcIndices ? state._srcIndices.map(r => [...r]) : null,
      attrs:       state.attrs ? [...state.attrs] : null,
      attrGrid:    state.attrGrid ? { ...state.attrGrid } : null,
      opts:        this._copyStampOpts(state.opts)
    };
    if (state.clearMask) this.floatingPaste.clearMask = state.clearMask.map(r => [...r]);
    if (state._srcClearMask) this.floatingPaste._srcClearMask = state._srcClearMask.map(r => [...r]);

    // Rebuild the derived preview from the mask. restoreAllLayersState may have
    // recreated the stamp layer with stale preview cells; clear them and redraw
    // from fp.pixels so what's on screen always matches the authoritative mask.
    if (layer.isStamp) {
      layer.clear();
      LayerManager.composeToCanvas();
      this._drawFloatingLayer();
      LayerManager.flushPendingCompose();
    }
  }

  /**
   * Set the current selection rectangle
   * @param {Object|null} rect - { x, y, width, height } in pixel coordinates, or null to clear
   */
  setSelection(rect) {
    if (rect) {
      this.selection = {
        x: Helpers.clamp(rect.x, 0, ZX_SPECTRUM.WIDTH - 1),
        y: Helpers.clamp(rect.y, 0, ZX_SPECTRUM.HEIGHT - 1),
        width: Math.max(1, rect.width),
        height: Math.max(1, rect.height),
        mask: rect.mask || null
      };

      // Clamp to canvas bounds
      if (this.selection.x + this.selection.width > ZX_SPECTRUM.WIDTH) {
        this.selection.width = ZX_SPECTRUM.WIDTH - this.selection.x;
      }
      if (this.selection.y + this.selection.height > ZX_SPECTRUM.HEIGHT) {
        this.selection.height = ZX_SPECTRUM.HEIGHT - this.selection.y;
      }

      // Ensure minimum 1x1 size after clamping
      if (this.selection.width < 1) this.selection.width = 1;
      if (this.selection.height < 1) this.selection.height = 1;
    } else {
      this.selection = null;
    }

    StateManager.setSection('selection', {
      active: !!this.selection,
      x: this.selection?.x || 0,
      y: this.selection?.y || 0,
      width: this.selection?.width || 0,
      height: this.selection?.height || 0
    });

    // Trigger overlay re-render for marching ants
    EventBus.emit(EVENTS.CANVAS_RENDER);
  }

  /**
   * Fit the selection to whole attribute cells (ZX Paintbrush's "Adjust selection to 8x8"; 8x4, 8x2 or 8x1 high in the
   * multicolor modes). The result covers every cell the old selection touched and is a plain rectangle: a freehand or
   * ellipse selection becomes its bounding cells.
   * @returns {boolean} true if the selection changed
   */
  snapToCells() {
    const s = this.selection;
    if (!s) return false;
    const cell = SnapGrid.sizeOf('cell');
    const r = SnapGrid.blockRect({ x: s.x, y: s.y }, { x: s.x + s.width - 1, y: s.y + s.height - 1 }, cell);
    const same = r.x === s.x && r.y === s.y && r.w === s.width && r.h === s.height && !s.mask;
    if (same) return false;
    this.setSelection({ x: r.x, y: r.y, width: r.w, height: r.h });
    return true;
  }

  /**
   * Get the current selection
   * @returns {Object|null} Selection rectangle or null
   */
  getSelection() {
    return this.selection;
  }

  /**
   * Check if there is an active selection
   * @returns {boolean}
   */
  hasSelection() {
    return this.selection !== null;
  }

  /**
   * Clear the current selection
   */
  clear() {
    this.selection = null;
    StateManager.set('selection.active', false);
    // Trigger overlay re-render to clear marching ants
    EventBus.emit(EVENTS.CANVAS_RENDER);
  }

  /**
   * Copy the selection to clipboard
   */
  copyToClipboard() {
    if (!this.selection) return;

    const layer = LayerManager.getCurrentLayer();
    if (!layer) return;

    const { x, y, width, height, mask } = this.selection;

    this.clipboard = {
      width,
      height,
      pixels: [],
      cells: [],
      // Where this was copied FROM. A separate Paste action can run an
      // arbitrary amount later — a right-click Copy, then a right-click
      // Paste, is two independent context-menu opens — and the selection
      // that was active at copy time is not guaranteed to still be there
      // (deselected by an unrelated click, another tool, etc). Every paste
      // call site falls back to THIS rather than to a live selection or a
      // hardcoded (0,0), so a paste can never land somewhere the artist
      // cannot see: it always reappears where it was copied from.
      originX: x,
      originY: y
    };

    // Indexed modes (Phase 13): also capture the per-pixel palette indices
    // (−1 = transparent/excluded) so paste and floating stamps reproduce
    // colours exactly; the boolean mask below stays derived for every
    // mask-based consumer.
    const indexed = ZX_SPECTRUM.PIXEL_DEPTH > 1;
    if (indexed) this.clipboard.indices = [];

    // Copy pixel states — mask-excluded pixels are treated as paper (false)
    for (let py = 0; py < height; py++) {
      const row = [];
      const idxRow = indexed ? [] : null;
      for (let px = 0; px < width; px++) {
        if (mask && !mask[py][px]) {
          row.push(false);
          if (idxRow) idxRow.push(-1);
          continue;
        }
        const pixelX = x + px;
        const pixelY = y + py;
        if (Validators.isValidPixelCoord(pixelX, pixelY)) {
          row.push(layer.getPixelState(pixelX, pixelY));
          if (idxRow) idxRow.push(layer.getPixelIndex(pixelX, pixelY));
        } else {
          row.push(false);
          if (idxRow) idxRow.push(-1);
        }
      }
      this.clipboard.pixels.push(row);
      if (idxRow) this.clipboard.indices.push(idxRow);
    }

    // Copy affected cells with their full data
    const startCell = ZX_COORDS.pixelToCell(x, y);
    const endCell   = ZX_COORDS.pixelToCell(x + width - 1, y + height - 1);

    for (let cy = startCell.y; cy <= endCell.y; cy++) {
      for (let cx = startCell.x; cx <= endCell.x; cx++) {
        const cell = layer.getCell(cx, cy);
        if (cell) {
          this.clipboard.cells.push({
            relX: cx - startCell.x,
            relY: cy - startCell.y,
            data: {
              ink: cell.ink,
              paper: cell.paper,
              bright: cell.bright,
              flash: cell.flash,
              pixels: new Uint8Array(cell.pixels)
            }
          });
        }
      }
    }

    // The colours of the cells the copy covered, so a paste can bring them back
    // ("Own attributes"). Only where one cell colour pair describes a cell: not in
    // GigaScreen (two screens), not in the indexed modes, not where cells have
    // no colours. A cell the lasso did not touch has none (null).
    if (ZX_SPECTRUM.SCREENS !== 2 && ZX_SPECTRUM.PIXEL_DEPTH === 1 &&
        ColorManager.hasCellAttributes && ColorManager.hasCellAttributes()) {
      const CW = ZX_SPECTRUM.CELL_WIDTH, CH = ZX_SPECTRUM.CELL_HEIGHT;
      const cols = endCell.x - startCell.x + 1;
      const rows = endCell.y - startCell.y + 1;
      const attrs = [];
      for (let cy = startCell.y; cy <= endCell.y; cy++) {
        for (let cx = startCell.x; cx <= endCell.x; cx++) {
          let covered = !mask;
          if (mask) {
            for (let ly = 0; ly < CH && !covered; ly++) {
              const row = mask[cy * CH + ly - y];
              if (!row) continue;
              for (let lx = 0; lx < CW; lx++) {
                if (row[cx * CW + lx - x]) { covered = true; break; }
              }
            }
          }
          if (!covered) { attrs.push(null); continue; }
          const a = LayerManager.attrsAsSeen(layer, cx, cy);
          attrs.push((a.ink & 7) | ((a.paper & 7) << 3) | (a.bright ? 0x40 : 0) | (a.flash ? 0x80 : 0));
        }
      }
      this.clipboard.attrs = attrs;
      this.clipboard.attrGrid = { cols, rows, cw: CW, ch: CH, ox: x - startCell.x * CW, oy: y - startCell.y * CH };
    }

    Logger.debug('SelectionService', `Copied ${width}x${height} selection`);
    this._persistClipboard();
  }

  /**
   * Persist the clipboard to Storage (fire-and-forget) so it survives a
   * reload — the ZXP-equivalent persistent clipboard. Cut goes through
   * copyToClipboard(), so both paths land here.
   * @private
   */
  _persistClipboard() {
    if (!window.ClipboardCodec || !window.Storage || !this.clipboard) return;
    const payload = ClipboardCodec.encode(this.clipboard);
    if (!payload) return;
    Promise.resolve(Storage.set('clipboard', payload, Storage.STORES.CLIPBOARD))
      .catch((e) => Logger.warn('SelectionService', `Clipboard persist failed: ${e.message}`));
  }

  /**
   * Restore the persisted clipboard at boot. Announces a render so the
   * Edit menu's paste enable-state is correct from the first frame.
   * @returns {Promise<boolean>} True if a clipboard was restored
   */
  async restorePersistedClipboard() {
    if (!window.ClipboardCodec || !window.Storage) return false;
    try {
      const payload = await Storage.get('clipboard', Storage.STORES.CLIPBOARD);
      if (!payload) return false;
      const decoded = ClipboardCodec.decode(payload);
      if (!decoded) return false;
      this.clipboard = decoded;
      Logger.info('SelectionService',
        `Restored ${decoded.width}x${decoded.height} clipboard from storage`);
      EventBus.emit(EVENTS.CANVAS_RENDER);
      return true;
    } catch (e) {
      Logger.warn('SelectionService', `Clipboard restore failed: ${e.message}`);
      return false;
    }
  }

  /**
   * Copy or cut the current selection into an immediately-usable floating
   * stamp. Cut and Copy are otherwise the SAME operation -- copy to
   * clipboard, drop a movable stamp back where the selection was, deselect
   * -- differing only in whether the source pixels are erased first. Every
   * entry point (the canvas context menu, Ctrl+C/Ctrl+X, the Edit menu) goes
   * through this single method so the two can never drift out of step with
   * each other again the way three separately hand-written copies of this
   * sequence once did (Copy's copy lacked the startFloatingPaste/clear steps
   * entirely, so it never produced anything to paste from).
   * @param {boolean} erase - true for Cut: erase the source after copying
   * @returns {boolean} true if a stamp was created
   */
  copyOrCut(erase) {
    if (!this.selection) return false;
    const sel = this.selection;
    this.copyToClipboard();
    if (erase) this.deleteSelection();
    this.startFloatingPaste(sel.x, sel.y);
    this.clear();
    return true;
  }

  /**
   * Paste from clipboard at the specified position
   * @param {number} targetX - Target X pixel coordinate
   * @param {number} targetY - Target Y pixel coordinate
   */
  pasteFromClipboard(targetX = 0, targetY = 0) {
    if (!this.clipboard || !this.clipboard.pixels) {
      Logger.warn('SelectionService', 'No clipboard data to paste');
      return;
    }

    const color = ColorManager.getCurrentSelection();

    PixelDrawRoutine.beginBatch();

    // Paste writes exactly the clipboard pixels — never symmetry-mirrored
    PixelDrawRoutine.suspendMirror(() => {
      const indices = ZX_SPECTRUM.PIXEL_DEPTH > 1 ? this.clipboard.indices : null;
      for (let py = 0; py < this.clipboard.height; py++) {
        const row = this.clipboard.pixels[py];
        if (!row) continue; // Skip corrupted rows

        for (let px = 0; px < this.clipboard.width; px++) {
          const isInk = row[px];
          const x = targetX + px;
          const y = targetY + py;

          if (Validators.isValidPixelCoord(x, y)) {
            if (isInk) {
              // Indexed clipboards paste their exact palette indices;
              // classic (or cross-mode mask) pastes use the current ink.
              const idx = indices && indices[py] ? indices[py][px] : null;
              PixelDrawRoutine.draw(x, y,
                idx != null && idx >= 0 ? { ...color, index: idx } : color,
                DRAW_MODE.NORMAL);
            }
          }
        }
      }
    });

    PixelDrawRoutine.endBatch();

    Logger.debug('SelectionService', `Pasted at (${targetX}, ${targetY})`);
  }

  /**
   * Delete the current selection (set to paper)
   */
  deleteSelection() {
    if (!this.selection) return;

    const color = ColorManager.getCurrentSelection();
    const { x, y, width, height, mask } = this.selection;

    PixelDrawRoutine.beginBatch();

    // Selection ops write exactly the selected pixels — never mirrored
    PixelDrawRoutine.suspendMirror(() => {
      for (let py = 0; py < height; py++) {
        for (let px = 0; px < width; px++) {
          if (mask && !mask[py][px]) continue;
          const pixelX = x + px;
          const pixelY = y + py;
          if (Validators.isValidPixelCoord(pixelX, pixelY)) {
            PixelDrawRoutine.draw(pixelX, pixelY, color, DRAW_MODE.ERASE);
          }
        }
      }
    });

    PixelDrawRoutine.endBatch();
  }

  /**
   * Fill the selection with the current ink color
   */
  fillSelection() {
    if (!this.selection) return;

    const color = ColorManager.getCurrentSelection();
    const { x, y, width, height, mask } = this.selection;

    PixelDrawRoutine.beginBatch();

    PixelDrawRoutine.suspendMirror(() => {
      for (let py = 0; py < height; py++) {
        for (let px = 0; px < width; px++) {
          if (mask && !mask[py][px]) continue;
          const pixelX = x + px;
          const pixelY = y + py;
          if (Validators.isValidPixelCoord(pixelX, pixelY)) {
            PixelDrawRoutine.draw(pixelX, pixelY, color, DRAW_MODE.NORMAL);
          }
        }
      }
    });

    PixelDrawRoutine.endBatch();
  }

  /**
   * Invert pixels within the selection.
   *
   * GigaScreen inverts each screen on its own, so a pixel's blend becomes its
   * complement (slot s -> 3 - s) and inverting twice gives the picture back.
   * The Paint slot plays no part: it used to decide what the paper pixels
   * became, so with Paper/Paper chosen an invert wiped the region.
   */
  invertSelection() {
    if (!this.selection) return;

    const layer = LayerManager.getCurrentLayer();
    if (!layer || layer.locked) return;

    const color = ColorManager.getCurrentSelection();
    const { x, y, width, height, mask } = this.selection;

    PixelDrawRoutine.beginBatch();

    PixelDrawRoutine.suspendMirror(() => {
      for (let py = 0; py < height; py++) {
        for (let px = 0; px < width; px++) {
          if (mask && !mask[py][px]) continue;
          const pixelX = x + px;
          const pixelY = y + py;
          if (!Validators.isValidPixelCoord(pixelX, pixelY)) continue;
          const w = PixelDrawRoutine.invertWrite(layer, pixelX, pixelY, color);
          PixelDrawRoutine.draw(pixelX, pixelY, w.sel, w.mode);
        }
      }
    });

    PixelDrawRoutine.endBatch();
  }

  // ─── Floating paste ───────────────────────────────────────────────────────

  /**
   * The stamp that is in the way of picture-wide commands, or null: one is
   * engaged while a stamp floats OR the current layer is a stamp layer. The
   * one answer behind Image > Attributes, the cell tools and Image > Dots
   * (they used to ask three slightly different questions).
   * @returns {?{layer: Object, floating: boolean, ownColours: boolean}}
   *   ownColours = the floating stamp places cell colours of its own, so a
   *   flip of its dots would leave them pointing at the wrong cells (flips,
   *   scale, rotate and warp are refused for it; a Pixels stamp that only
   *   carries copied colours loses them instead, see _dropStaleColours)
   */
  engagedStamp() {
    const fp = this.floatingPaste;
    if (fp) {
      return { layer: fp.floatingLayer || null, floating: true, ownColours: this.stampColoured(fp) };
    }
    const layer = window.LayerManager ? LayerManager.getCurrentLayer() : null;
    if (layer && layer.isStamp) {
      return { layer, floating: false, ownColours: !!layer.stamp && this.stampColoured(layer.stamp) };
    }
    return null;
  }

  /** True while a floating paste is in progress. */
  isFloating() {
    return this.floatingPaste !== null;
  }

  /**
   * Begin a floating paste from the clipboard.
   * Creates a temporary topmost layer; the user drags to position it before committing.
   * @param {number} x - Initial canvas X for the top-left of the pasted content
   * @param {number} y - Initial canvas Y
   */
  startFloatingPaste(x = 0, y = 0) {
    if (!this.clipboard || !this.clipboard.pixels) return;
    // The copied cells' attributes ride with the stamp. With Snap on it is whole cells that are being moved, so they start
    // switched ON (Own attributes) where this mode can place them; otherwise OFF (Pixels only), and Attributes > Own
    // attributes brings them back. Only the start is decided here: the choice made for a stamp in hand stands.
    const { attrs, attrGrid } = this.clipboard;
    const carried = attrs && attrGrid ? { attrs, attrGrid } : null;
    const own = !!carried && StateManager.getGridSnap() && this.stampColoursBlocked(carried) === null;
    this._createFloatingPaste(
      this.clipboard.pixels, this.clipboard.width, this.clipboard.height, x, y, 'Paste',
      null, 'none', carried ? { colours: own ? 'coloured' : 'pixels' } : null, null, null, carried
    );
    if (!this.floatingPaste) { this.pasteFromClipboard(x, y); return; } // fallback: max layers
    if (own) this.moveFloatingPaste(x, y);   // its cells on the picture's cells, wherever it was asked to start
    // Indexed clipboards float with their palette indices so the preview and
    // commit reproduce the copied colours (mask-only elsewhere).
    if (ZX_SPECTRUM.PIXEL_DEPTH > 1 && this.clipboard.indices) {
      this.floatingPaste.indices = this.clipboard.indices.map(r => [...r]);
      this.floatingPaste._srcIndices = this.clipboard.indices.map(r => [...r]);
      this.floatingPaste.floatingLayer.clear();
      LayerManager.composeToCanvas();
      this._drawFloatingLayer();
      LayerManager.flushPendingCompose();
      CanvasSystem.requestRender();
    }
  }

  /**
   * Begin a floating paste from an arbitrary pixel mask (e.g. text rasterization).
   * @param {boolean[][]} pixels - Row-major boolean mask
   * @param {number} width
   * @param {number} height
   * @param {number} x - Initial canvas X
   * @param {number} y - Initial canvas Y
   * @param {string} [label] - Undo label
   * @param {Object|null} [fontInfo] - Font parameters for text stamps (enables high-quality rescale)
   *   { text, fontFamily, fontSize, bold, italic }
   * @param {string} [warpEffect] - Initial warp effect name (or 'none')
   */
  startFloatingPasteFromMask(pixels, width, height, x = 0, y = 0, label = 'Place', fontInfo = null, warpEffect = 'none', opts = null, srcSize = null, clearMask = null, colours = null) {
    this._createFloatingPaste(pixels, width, height, x, y, label, fontInfo, warpEffect, opts, srcSize, clearMask, colours);
  }

  /**
   * @param {?{attrs: ?Array<?number>, attrGrid: ?Object, indices: ?number[][]}} [colours] - per-cell attributes the stamp
   *   starts with (text in a coloured CHX font, a picture from another program), or in an indexed mode its palette
   *   indices (such a picture); absent for every other stamp
   * @private
   */
  _createFloatingPaste(pixels, width, height, x, y, label, fontInfo = null, warpEffect = 'none', opts = null, srcSize = null, clearMask = null, colours = null) {
    if (this.floatingPaste) this.endFloatingPaste();

    UndoRedo.beginAction(label);
    const colorSelection = ColorManager.getCurrentSelection();

    // Skip names already taken: stamps now come back with a reopened
    // project, and the counter restarts at 0 with every session.
    let stampName;
    do {
      this._stampCounter++;
      stampName = Helpers.localizedMessage('stamp.defaultName', 'Stamp {n}', { n: this._stampCounter });
    } while (LayerManager.layers.some(l => l.name === stampName));
    const floatingLayer = LayerManager.createStampLayer(stampName);
    if (!floatingLayer) {
      UndoRedo.cancelAction();
      return;
    }

    // Engage the new stamp. setCurrentLayer leaves activeDrawLayerIndex
    // untouched for stamps, so the user's active drawing layer is preserved
    // as the commit target.
    LayerManager.setCurrentLayer(floatingLayer.index);

    // Build the initial display pixels (apply warp if specified)
    const displayPixels = (warpEffect && warpEffect !== 'none')
      ? this._applyWarpEffect(pixels, width, height, warpEffect)
      : pixels;
    const displayW = displayPixels[0] ? displayPixels[0].length : width;
    const displayH = displayPixels.length;

    this.floatingPaste = {
      pixels:    displayPixels,
      width:     displayW,
      height:    displayH,
      x, y,
      colorSelection,
      floatingLayer,
      // Source tracking for live transforms
      _srcPixels: pixels,
      // The size the stamp is SCALED from. A text stamp passes the bare letters' size here: its pixels already carry the
      // effects (shadow, outline), which a re-render applies again, so scaling from the larger size grew it on first touch.
      _srcWidth:  srcSize ? srcSize.w : width,
      _srcHeight: srcSize ? srcSize.h : height,
      _scaleX:    1,
      _scaleY:    1,
      _rotation:  0,
      _warpEffect: warpEffect || 'none',
      fontInfo:   fontInfo,         // null for clipboard pastes, set for text stamps
    };
    // Per-stamp settings the creator wants from the start (the Text tool's Background). Absent for every other stamp, so
    // default stamps, saved stamps and project bytes stay exactly as they were.
    const startOpts = LayerManager._readStampOpts(opts);
    if (startOpts) this.floatingPaste.opts = startOpts;
    if (colours && Array.isArray(colours.attrs) && colours.attrGrid) {
      this.floatingPaste.attrs = colours.attrs.slice();
      this.floatingPaste.attrGrid = { ...colours.attrGrid };
    }
    if (colours && colours.indices && ZX_SPECTRUM.PIXEL_DEPTH > 1) {
      this.floatingPaste.indices = colours.indices.map(r => [...r]);
      this.floatingPaste._srcIndices = colours.indices.map(r => [...r]);
    }
    // The dots this stamp CLEARS (a text stamp's opposite-dot shade / contour): absent unless there are some.
    if (clearMask && clearMask.some(row => row.some(Boolean))) {
      this.floatingPaste.clearMask = clearMask.map(r => [...r]);
      this.floatingPaste._srcClearMask = clearMask.map(r => [...r]);
    }

    this._drawFloatingLayer();
    LayerManager.flushPendingCompose();
    CanvasSystem.requestRender();
    EventBus.emit(EVENTS.CANVAS_RENDER);

    UndoRedo.endAction();
  }

  // ─── Live stamp transforms ─────────────────────────────────────────────────

  /**
   * A stamp set to Pixels keeps the colours it was copied with, so Colours >
   * Own colours can bring them back - until its shape changes in a way the
   * colour cells cannot follow (scale, free rotation, warp, flips, quarter
   * turns, outline). Then they are dropped: they would point at the wrong
   * dots. A stamp that places its own colours refuses those operations
   * instead (the caller checks stampColoured first).
   * @private
   */
  _dropStaleColours(fp) {
    if (!fp.attrs) return;
    fp.attrs = null;
    fp.attrGrid = null;
  }

  /**
   * Resample the stamp to a new scale. Re-rasterizes from font if fontInfo is available.
   * Does NOT create an undo entry — call beginAction/endAction around a drag sequence.
   * @param {number} sx - Scale X (1.0 = original size)
   * @param {number} sy - Scale Y (1.0 = original size)
   */
  setStampScale(sx, sy) {
    const fp = this.floatingPaste;
    if (!fp || this.stampColoured(fp)) return;
    this._dropStaleColours(fp);
    fp._scaleX = Math.max(0.1, sx);
    fp._scaleY = Math.max(0.1, sy);
    this._recomputeStampTransform();
  }

  /**
   * Rotate the stamp around its centre.
   * @param {number} degrees - Clockwise rotation in degrees
   */
  setStampRotation(degrees) {
    const fp = this.floatingPaste;
    if (!fp || this.stampColoured(fp)) return;
    this._dropStaleColours(fp);
    fp._rotation = degrees % 360;
    this._recomputeStampTransform();
  }

  /**
   * Apply a warp effect to the stamp.
   * @param {string} effect - Effect name ('none', 'arch-up', 'arch-down', 'wave', etc.)
   */
  setStampWarp(effect) {
    const fp = this.floatingPaste;
    if (!fp || this.stampColoured(fp)) return;
    this._dropStaleColours(fp);
    fp._warpEffect = effect || 'none';
    this._recomputeStampTransform();
  }

  /**
   * Update an active text stamp's font/text/warp settings and redraw.
   * Called by TextTool setters for live preview without creating extra undo entries.
   * @param {Object|null} fontInfo - { text, fontFamily, fontSize, bold, italic }
   * @param {string|null} warpEffect
   * @param {number} [targetW] - New source width (0 = keep current)
   * @param {number} [targetH] - New source height (0 = keep current)
   * @param {?Object} [optsPatch] - stamp settings to merge in (no undo entry)
   * @param {?{attrs: Array<?number>, attrGrid: Object}} [colours] - the per-cell attributes of text in a coloured font: given,
   *   they replace the stamp's; null drops them; left out, they stay. A stamp that then places them goes on the cell grid.
   */
  refreshTextStamp(fontInfo, warpEffect, targetW = 0, targetH = 0, optsPatch = null, colours = undefined) {
    const fp = this.floatingPaste;
    if (!fp) return;
    if (optsPatch) {
      // The Text tool's Background: merged into the stamp's settings with NO undo entry (a tool option is not an edit).
      const merged = { ...(fp.opts || {}), ...optsPatch };
      if (merged.clearDots === 'transparent') delete merged.clearDots;
      const clean = LayerManager._readStampOpts(merged);
      if (clean) fp.opts = clean; else delete fp.opts;
    }
    if (colours !== undefined) {
      fp.attrs = colours ? colours.attrs.slice() : null;
      fp.attrGrid = colours ? { ...colours.attrGrid } : null;
    }
    if (fontInfo != null)   fp.fontInfo    = { ...fontInfo };
    if (warpEffect != null) fp._warpEffect = warpEffect;
    if (targetW > 0) fp._srcWidth  = targetW;
    if (targetH > 0) fp._srcHeight = targetH;
    this._recomputeStampTransform();
    // re-anchored to the new size: back on the cell grid if it places its own attributes (moveFloatingPaste snaps)
    if (this.stampColoured(fp)) this.moveFloatingPaste(fp.x, fp.y);
  }

  /**
   * Recompute the stamp pixels from the source, applying warp -> scale -> rotation.
   * Updates fp.pixels/width/height and redraws the floating layer.
   * @private
   */
  _recomputeStampTransform() {
    const fp = this.floatingPaste;
    if (!fp) return;

    // Captured before Step "Update display pixels" below overwrites them —
    // the footprint being vacated, for _clearFloatingFootprint.
    const oldX = fp.x, oldY = fp.y, oldWidth = fp.width, oldHeight = fp.height;

    // ── Step 1: Obtain source pixels at the target scale ───────────────────
    let srcPixels, srcW, srcH;
    let rotationApplied = false;   // the vector path turns the glyph itself
    // Set where Step 1 scaled IN the coverage domain, so the rest of the chain
    // can carry on from it rather than thresholding and re-entering. The scale
    // is where most of the measured gain for pasted artwork lives - 0.720 to
    // 0.963 IoU on the bench's 165-case suite, dComp 7.39 to 2.50 - and
    // leaving it outside the domain gave that away.
    let srcCov = null;
    // A scale the domain has NOT applied yet: {mask, w, h, sx, sy}. Held back
    // rather than done eagerly so that, where nothing sits between the scale
    // and the rotation, the two can go into ONE inverse map instead of two.
    // Measured on the bench's live row: two maps score 0.853 on the artwork
    // suite where one scores 0.963, and that gap was invisible until the bench
    // learned to drive the real pipeline.
    let pendingScale = null;
    const targetW = Math.max(1, Math.round(fp._srcWidth  * fp._scaleX));
    const targetH = Math.max(1, Math.round(fp._srcHeight * fp._scaleY));

    if (fp.fontInfo) {
      // Re-rasterize the font at the new pixel size for maximum sharpness
      const fi = fp.fontInfo;
      const tool = window.ToolManager ? ToolManager.getTool(TOOLS.TEXT) : null;
      if (tool && tool.isBitmapFont(fi.fontFamily)) {
        // Glyph-byte fonts: ZX ROM and Phase 10 'zxfont:<name>' library fonts
        srcPixels = tool._buildTextMask(fi.text, fi.fontFamily, fi.bold, fi.italic, fi.layout, fi.align)?.pixels || fp._srcPixels;
        srcW = srcPixels[0]?.length || fp._srcWidth;
        srcH = srcPixels.length || fp._srcHeight;
        // Scale the bitmap mask IN the coverage domain. A glyph-byte font has
        // no finer form, so its own coverage map is exact and this is strictly
        // better than a nearest resample: 0.976 to 0.994 on the bench's glyph
        // suite.
        pendingScale = { mask: srcPixels, w: srcW, h: srcH,
                         sx: targetW / srcW, sy: targetH / srcH };
        srcPixels = null;
        srcW = targetW; srcH = targetH;
      } else if (tool && (fp._rotation || fi.direction)
                 && (!fp._warpEffect || fp._warpEffect === 'none')
                 && (!fi.layout || fi.layout === 'horizontal')
                 && !fi.mirrorH && !fi.mirrorV
                 && !fi.shadow && !fi.outline) {
        // Vector text turned by rotation alone: hand the angle to the font
        // engine rather than resampling its output. Measured 2026-08-29,
        // 'ZX SPECTRUM' at 16px turned 45 degrees - Californian FB went from
        // 11 connected pieces upright to 20 through the resampler, and stays
        // at 11 through this path.
        //
        // BOTH rotations compose into one. The text tool's `direction` and the
        // Transform slider are two controls that both say "rotate this text",
        // and serving only one of them would leave them disagreeing about
        // sharpness at the same angle - the objection that collapsed
        // SelectionService._rotateMask into MaskOps.rotate. With no warp
        // between them two rotations of a block compose exactly, and the guard
        // is what guarantees nothing sits between them.
        //
        // The guard stays narrow ON PURPOSE: every excluded field is a
        // mask-space effect MaskOps applies AFTER this point (Step 1b/2), so
        // serving them here would apply them in the wrong order and change
        // what they look like. Widening it further is a measured change, not a
        // tidy-up.
        //
        // `_warpEffect` defaults to the STRING 'none', not to null - testing it
        // for truthiness alone means this branch never fires at all.
        const totalDeg = (fp._rotation || 0) + (fi.direction || 0);
        const rad = totalDeg * Math.PI / 180;
        const cos = Math.abs(Math.cos(rad)), sin = Math.abs(Math.sin(rad));
        const box = {
          w: Math.max(1, Math.ceil(targetW * cos + targetH * sin)),
          h: Math.max(1, Math.ceil(targetW * sin + targetH * cos))
        };
        // GLYPH_COVERAGE, not the unbiased area cut - a letterform's
        // legibility rides on strokes thinner than a pixel.
        srcPixels = CoverageOps.toMask(
          tool._renderThrough(fi.text, fi.fontFamily, fi.fontSize * fp._scaleX,
            totalDeg, box, fi.align),
          CoverageOps.GLYPH_COVERAGE);
        srcW = box.w;
        srcH = box.h;
        rotationApplied = true;
      } else if (tool) {
        const mask = tool._rasterizeWithFont(
          fi.text, fi.fontFamily, fi.fontSize * fp._scaleX,
          fi.bold, fi.italic, fi.layout, fi.align
        );
        if (mask) {
          // Resample to the exact target box so system fonts stay visually consistent
          srcPixels = this._resampleMask(mask.pixels, mask.width, mask.height, targetW, targetH);
          srcW = targetW; srcH = targetH;
        } else { srcPixels = fp._srcPixels; srcW = fp._srcWidth; srcH = fp._srcHeight; }
      } else {
        pendingScale = { mask: fp._srcPixels, w: fp._srcWidth, h: fp._srcHeight,
                         sx: targetW / fp._srcWidth, sy: targetH / fp._srcHeight };
        srcPixels = null;
        srcW = targetW; srcH = targetH;
      }
    } else {
      // A plain paste: 1-bit artwork with no finer form, so its own coverage
      // map is exact and the scale belongs in the domain like everything else.
      pendingScale = { mask: fp._srcPixels, w: fp._srcWidth, h: fp._srcHeight,
                       sx: targetW / fp._srcWidth, sy: targetH / fp._srcHeight };
      srcPixels = null;
      srcW = targetW; srcH = targetH;
    }

    // ── Steps 1b to 3, in the coverage domain ─────────────────────────────
    //
    // Enter ONCE and leave ONCE. Every threshold taken between here and the
    // end is information destroyed before anything downstream can use it, and
    // that is not a theoretical worry: the finest possible resample of an
    // already-thresholded raster scores 0.311 against ground truth where the
    // crudest scores 0.309. The order is exactly what it was - the text
    // effects, then the tool's own direction, then the warp, then the slider's
    // rotation - because changing when a shadow or an arch happens changes
    // what it looks like.
    //
    // Scale is deliberately NOT composed into these maps even though
    // CoverageOps.transform can take both: the effects and the warp sit
    // between the scale and the rotation in this chain. Two maps with one
    // quantisation still beats three quantisations, which is where the
    // measured win comes from - warp alone goes from dComp 21.49 to 1.20.
    //
    // `rotationApplied` means the vector path already rasterised the glyph
    // turned, direction included. Its guard excludes every other field below,
    // so honouring it here drops the duplicate rotation and nothing else.
    const fInfo = fp.fontInfo;
    const wantsEffects = !!(fInfo && !rotationApplied &&
      (fInfo.mirrorH || fInfo.mirrorV || fInfo.shadow || fInfo.outline));
    const wantsDirection = !!(fInfo && fInfo.direction && !rotationApplied);
    const wantsWarp = !!(fp._warpEffect && fp._warpEffect !== 'none');
    const wantsSpin = fp._rotation !== 0 && !rotationApplied;
    let outClear = null;       // the stamp's clear dots after this pass (null: none)

    if (pendingScale || srcCov || wantsEffects || wantsDirection || wantsWarp || wantsSpin) {
      // Time the first pass of a gesture. One overrun is enough to decide -
      // re-timing every tick would spend the budget discovering it is out of
      // budget.
      const timing = this._gestureActive && !this._gestureCheap;
      const t0 = timing ? performance.now() : 0;
      const ss = this._coverageSS();

      let cov;
      // The coverage of the dots this stamp CLEARS (a text stamp's opposite-dot shade / contour), carried through the same
      // chain as the dots so the two stay registered; null for every stamp that has none.
      let ccov = null;
      let spinDone = false;
      if (pendingScale) {
        // COMPOSE where nothing sits between the scale and the rotation. The
        // effects, the tool's direction and the warp all belong between them
        // in this chain, so composing is only legal when none of them is in
        // play - but when it is legal it is one inverse map instead of two,
        // and the difference is 0.963 against 0.853 on the artwork suite.
        const compose = wantsSpin && !wantsEffects && !wantsDirection && !wantsWarp;
        const opts = { scaleX: pendingScale.sx, scaleY: pendingScale.sy };
        if (compose) opts.degrees = fp._rotation;
        const box = compose
          ? CoverageOps.boxFor(pendingScale.w, pendingScale.h, opts)
          : { w: srcW, h: srcH };
        cov = CoverageOps.transform(CoverageOps.fromMask(pendingScale.mask), opts, box, ss);
        if (!fInfo && fp._srcClearMask && fp._srcClearMask.length === pendingScale.h) {
          ccov = CoverageOps.transform(CoverageOps.fromMask(fp._srcClearMask), opts, box, ss);
        }
        spinDone = compose;
      } else {
        cov = srcCov || CoverageOps.fromMask(srcPixels);
      }
      if (wantsEffects) {
        const layers = CoverageOps.processLayers(cov, fInfo);
        cov = layers.set;
        ccov = layers.clear;
      }
      if (wantsDirection) {
        const box = CoverageOps.boxFor(cov.w, cov.h, { degrees: fInfo.direction });
        if (ccov) ccov = CoverageOps.transform(ccov, { degrees: fInfo.direction }, box, ss);
        cov = CoverageOps.transform(cov, { degrees: fInfo.direction }, box, ss);
      }
      if (wantsWarp) {
        if (ccov) ccov = CoverageOps.warp(ccov, fp._warpEffect, 0.5, ss);
        cov = CoverageOps.warp(cov, fp._warpEffect, 0.5, ss);
      }
      if (wantsSpin && !spinDone) {
        const box = CoverageOps.boxFor(cov.w, cov.h, { degrees: fp._rotation });
        if (ccov) ccov = CoverageOps.transform(ccov, { degrees: fp._rotation }, box, ss);
        cov = CoverageOps.transform(cov, { degrees: fp._rotation }, box, ss);
      }

      // toMaskToned, never plain toMask: a sparse dither field thresholds to
      // NOTHING, and on a two-colour cell dithering is the only way to fake a
      // grey - the pattern library's whole spine is a density ramp.
      //
      // At ss = 1 the map is binary, so there is no tone for the rule to put
      // back and the window scan would be pure cost - the cheap path takes the
      // plain threshold.
      const thr = (c) => (ss === 1 ? CoverageOps.toMask(c) : CoverageOps.toMaskToned(c));
      srcPixels = thr(cov);
      srcW = cov.w;
      srcH = cov.h;
      if (ccov) {
        // Where the two meet (resampling can make them) the set dot wins
        const cm = thr(ccov);
        let any = false;
        for (let r = 0; r < cm.length; r++) {
          for (let c = 0; c < cm[r].length; c++) {
            if (cm[r][c] && srcPixels[r][c]) cm[r][c] = false;
            else if (cm[r][c]) any = true;
          }
        }
        if (any) outClear = cm;
      }

      if (timing && performance.now() - t0 > CoverageOps.LIVE_BUDGET_MS) {
        this._gestureCheap = true;
      }
    }

    // ── Indexed stamps: keep the per-pixel indices through a plain scale;
    // warp/rotation are mask-space effects, so the stamp falls back to
    // mask + current ink there (documented Phase 13 limitation) ──────────
    if (fp._srcIndices) {
      if ((!fp._warpEffect || fp._warpEffect === 'none') && fp._rotation === 0) {
        fp.indices = this._resampleIndexGrid(
          fp._srcIndices, fp._srcWidth, fp._srcHeight, srcW, srcH);
      } else {
        fp.indices = null;
      }
    }

    // ── Update display pixels, preserving visual centre ───────────────────
    // (the anchor point: the middle for everything but text anchored elsewhere)
    const oa = this.anchorOffset(fp, fp.width, fp.height);
    const cx = fp.x + oa.x;
    const cy = fp.y + oa.y;
    fp.pixels = srcPixels;
    if (outClear) fp.clearMask = outClear; else delete fp.clearMask;
    fp.width  = srcW;
    fp.height = srcH;
    const na = this.anchorOffset(fp, srcW, srcH);
    fp.x = cx - na.x;
    fp.y = cy - na.y;

    this._clearFloatingFootprint(fp.floatingLayer, oldX, oldY, oldWidth, oldHeight);
    this._drawFloatingLayer();
    LayerManager.flushPendingCompose();
    CanvasSystem.requestRender();
    EventBus.emit(EVENTS.CANVAS_RENDER);
  }

  /**
   * Bracket a continuous gesture - a slider drag, a warp being scrubbed.
   *
   * Preview cheap, commit exact: the split the Transform panel's image-rotation
   * slider already uses. The FIRST coverage pass inside the bracket is timed,
   * and if it overruns `CoverageOps.LIVE_BUDGET_MS` the rest of the gesture
   * takes the nearest-neighbour path at ss = 1 - the same cost as before any of
   * this - with the exact pass taken once on release.
   *
   * Only a gesture degrades. Setting a value once, from a menu or a preset or a
   * restored document, has no bracket around it and always takes the exact
   * path however large the stamp is.
   */
  beginStampGesture() {
    this._gestureActive = true;
    this._gestureCheap = false;
  }

  /** Close the bracket, and recompute exactly if the gesture had gone cheap. */
  endStampGesture() {
    const wasCheap = this._gestureCheap;
    this._gestureActive = false;
    this._gestureCheap = false;
    if (wasCheap && this.floatingPaste) this._recomputeStampTransform();
  }

  /** Whether the current gesture has given up on the exact path. */
  isStampGestureCheap() {
    return !!this._gestureCheap;
  }

  /**
   * Subsamples for this pass: the full count normally, 1 once a gesture has
   * overrun its budget. At 1 the coverage map degenerates to nearest-
   * neighbour, which is exactly what the old boolean path cost.
   * @private
   */
  _coverageSS() {
    return this._gestureCheap ? 1 : CoverageOps.SUPERSAMPLE;
  }

  /**
   * Nearest-neighbor resample a bool[][] mask to new dimensions.
   * @private
   */
  _resampleMask(src, srcW, srcH, dstW, dstH) {
    return Array.from({ length: dstH }, (_, dy) =>
      Array.from({ length: dstW }, (_, dx) => {
        const sx = Math.min(srcW - 1, Math.floor(dx * srcW / dstW));
        const sy = Math.min(srcH - 1, Math.floor(dy * srcH / dstH));
        return src[sy] ? src[sy][sx] || false : false;
      })
    );
  }

  /**
   * Nearest-neighbor resample an index grid (numbers, −1 = transparent)
   * to new dimensions (indexed-mode stamps, Phase 13).
   * @private
   */
  _resampleIndexGrid(src, srcW, srcH, dstW, dstH) {
    return Array.from({ length: dstH }, (_, dy) =>
      Array.from({ length: dstW }, (_, dx) => {
        const sx = Math.min(srcW - 1, Math.floor(dx * srcW / dstW));
        const sy = Math.min(srcH - 1, Math.floor(dy * srcH / dstH));
        const v = src[sy] ? src[sy][sx] : -1;
        return v == null ? -1 : v;
      })
    );
  }

  /**
   * Rotate a bool[][] mask by an arbitrary angle.
   *
   * This is `MaskOps.rotate` and nothing else. It used to be its own
   * canvas implementation - fill a scratch canvas a pixel at a time, rotate
   * the context, `drawImage`, read the alpha back - which was a second
   * rotation living next to the text tool's, and the two could disagree
   * about the same word: the Transform slider at 45 degrees and the text
   * tool's Direction at 45 degrees are the same question and must give the
   * same answer. MaskOps is also pure, so unlike the canvas version it can
   * be Node-tested (tests/text-mask-ops.test.js).
   *
   * Quarter turns are now LOSSLESS here too - MaskOps takes the exact
   * transpose path for multiples of 90 where the canvas resampled.
   *
   * @param {boolean[][]} src
   * @param {number} srcW - unused; kept so the call site reads dimensionally
   * @param {number} srcH - unused
   * @param {number} degrees - clockwise
   * @returns {{ pixels: boolean[][], width: number, height: number }}
   * @private
   */
  _rotateMask(src, srcW, srcH, degrees) {
    const pixels = MaskOps.rotate(src, degrees);
    return { pixels, width: pixels[0] ? pixels[0].length : 0, height: pixels.length };
  }

  /**
   * Apply a warp effect to a bool[][] mask using inverse coordinate mapping.
   * @param {boolean[][]} src
   * @param {number} srcW
   * @param {number} srcH
   * @param {string} effect
   * @param {number} [intensity=0.5]
   * @returns {boolean[][]}
   * @private
   */
  _applyWarpEffect(src, srcW, srcH, effect, intensity = 0.5) {
    // Compute per-effect canvas expansion so content isn't clipped at boundaries.
    // expandTop/expandLeft shift the coordinate frame; mapping uses srcDy/srcDx.
    let outW = srcW, outH = srcH;
    let expandTop = 0, expandLeft = 0;

    const arcH    = Math.round(srcH * intensity * 0.8);
    const waveAmp = Math.round(srcH * intensity * 0.25);
    const flagAmp = Math.round(srcH * intensity * 0.2);
    const slantX  = Math.round(srcH * intensity * 0.7);

    switch (effect) {
      case 'arch-up':    expandTop   = arcH;   outH = srcH + arcH;   break;
      case 'arch-down':                         outH = srcH + arcH;   break;
      case 'wave':       expandTop   = waveAmp; outH = srcH + 2 * waveAmp; break;
      case 'flag':       expandTop   = flagAmp; outH = srcH + 2 * flagAmp; break;
      case 'slant-right':                        outW = srcW + slantX; break;
      case 'slant-left': expandLeft  = slantX;  outW = srcW + slantX; break;
    }

    const result = Array.from({ length: outH }, () => new Array(outW).fill(false));

    for (let dy = 0; dy < outH; dy++) {
      for (let dx = 0; dx < outW; dx++) {
        // Local coordinates in "source frame" (subtract expansion offsets)
        const srcDy = dy - expandTop;
        const srcDx = dx - expandLeft;
        // nx across full output width for consistent arch curvature
        const nx = dx / (outW - 1 || 1) - 0.5;
        const ny = dy / (outH - 1 || 1) - 0.5;
        let sx = srcDx, sy = srcDy;

        switch (effect) {
          case 'arch-up': {
            sy = srcDy + arcH * (1 - 4 * nx * nx);
            break;
          }
          case 'arch-down': {
            sy = srcDy - arcH * (1 - 4 * nx * nx);
            break;
          }
          case 'wave': {
            sy = srcDy + waveAmp * Math.sin(4 * Math.PI * dx / outW);
            break;
          }
          case 'flag': {
            sy = srcDy + flagAmp * Math.sin(2 * Math.PI * dx / outW);
            break;
          }
          case 'slant-right': {
            sx = srcDx - (srcH - 1 - srcDy) * intensity * 0.7;
            break;
          }
          case 'slant-left': {
            sx = srcDx + (srcH - 1 - srcDy) * intensity * 0.7;
            break;
          }
          case 'inflate': {
            const r = Math.sqrt(nx * nx + ny * ny);
            const factor = 1 + intensity * 1.5 * r * r;
            sx = (nx / factor + 0.5) * srcW;
            sy = (ny / factor + 0.5) * srcH;
            break;
          }
          case 'perspective-top': {
            const f = Math.max(0.1, 1 - intensity * (1 - dy / (outH - 1 || 1)));
            sx = (nx / f + 0.5) * srcW;
            sy = srcDy;
            break;
          }
          case 'perspective-bottom': {
            const f = Math.max(0.1, 1 - intensity * dy / (outH - 1 || 1));
            sx = (nx / f + 0.5) * srcW;
            sy = srcDy;
            break;
          }
        }

        const srcX = Math.round(sx);
        const srcY = Math.round(sy);
        if (srcX >= 0 && srcX < srcW && srcY >= 0 && srcY < srcH) {
          result[dy][dx] = src[srcY] ? src[srcY][srcX] || false : false;
        }
      }
    }
    return result;
  }

  /**
   * Clear only the cells a floating layer's footprint at (x, y, width,
   * height) could have touched, and defer their recompose.
   *
   * The bounded counterpart of `floatingLayer.clear()` (reinitialises the
   * WHOLE 32x24 grid, allocating fresh typed arrays for every cell) +
   * `LayerManager.composeToCanvas()` (recomposes every layer across all
   * 32x24 cells) — both of which used to run on every single pointer-move of
   * a stamp drag/scale/rotate/warp, regardless of how few cells a small
   * stamp actually occupies. Mirrors the cell-range math `_drawFloatingLayer`
   * already uses for the footprint it draws INTO; this is the same math for
   * the footprint being vacated.
   *
   * Safe to call with the stamp's old bounds and rely on `_drawFloatingLayer`
   * to repaint the new ones afterwards: any cell outside the CURRENT
   * footprint is always left in this cleared (unaltered, all-zero) state by
   * construction, so a cell newly entering the footprint on the next move is
   * guaranteed clean before `_drawFloatingLayer` ORs pixel bits into it.
   * @param {Object} floatingLayer
   * @param {number} x @param {number} y @param {number} width @param {number} height
   * @private
   */
  _clearFloatingFootprint(floatingLayer, x, y, width, height) {
    if (width <= 0 || height <= 0) return;
    const startCellX = Math.max(0, ZX_COORDS.pixelToCell(x, y).x);
    const startCellY = Math.max(0, ZX_COORDS.pixelToCell(x, y).y);
    const endCellX = Math.min(ZX_SPECTRUM.GRID_COLS - 1, ZX_COORDS.pixelToCell(x + width - 1, y).x);
    const endCellY = Math.min(ZX_SPECTRUM.GRID_ROWS - 1, ZX_COORDS.pixelToCell(x, y + height - 1).y);

    for (let cy = startCellY; cy <= endCellY; cy++) {
      for (let cx = startCellX; cx <= endCellX; cx++) {
        floatingLayer.clearCell(cx, cy);
        LayerManager.deferCellCompose(cx, cy);
      }
    }
  }

  /**
   * Reposition the floating paste to new canvas coordinates.
   * Clears the floating layer and redraws at the new offset.
   * @param {number} newX
   * @param {number} newY
   */
  moveFloatingPaste(newX, newY) {
    if (!this.floatingPaste) return;
    const fp = this.floatingPaste;

    this._clearFloatingFootprint(fp.floatingLayer, fp.x, fp.y, fp.width, fp.height);

    // A stamp that places its own colours carries one attribute PER CELL, not
    // per pixel — a non-cell-aligned drop would make one destination cell
    // straddle two source cells with two different attribute bytes, which has
    // no valid resolution (see spec §3, "Cell-grid alignment is load-bearing").
    // A stamp set to "Pixels" (or in a mode that cannot place colours) is free.
    if (this.stampColoured(fp)) {
      const g = this.stampAttrGrid(fp);
      newX = Math.floor((newX - g.ox) / g.cw) * g.cw + g.ox;
      newY = Math.floor((newY - g.oy) / g.ch) * g.ch + g.oy;
    }

    fp.x = newX;
    fp.y = newY;

    this._drawFloatingLayer();
    LayerManager.flushPendingCompose();
    CanvasSystem.requestRender();
    EventBus.emit(EVENTS.CANVAS_RENDER); // Refresh floating border
  }

  /**
   * The grid the floating stamp moves on now, or null where it moves freely: the snap step while Snap is on, and whole
   * attribute cells for a stamp that places its own attributes. The grid starts where the stamp's OWN cells do (ox, oy), so
   * a piece copied from the middle of a cell lands with its cells on the picture's cells, not with its corner on them.
   * @param {Object} fp - the floating paste
   * @returns {?{w:number,h:number,ox:number,oy:number}}
   * @private
   */
  _stampSnapGrid(fp) {
    const own = this.stampColoured(fp);
    const snap = StateManager.getGridSnap();
    if (!own && !snap) return null;
    const size = StateManager.getGridSnapSize();
    const step = SnapGrid.nudgeStep({ x: size.w, y: size.h }, { snap, wholeCells: own, pref: 1 });
    const cells = this.stampColoursBlocked(fp) === null ? this.stampAttrGrid(fp) : null;
    return { w: step.x, h: step.y, ox: cells ? cells.ox : 0, oy: cells ? cells.oy : 0 };
  }

  /** Put the floating stamp's corner at (x, y), or on the nearest line of its grid while Snap is on. */
  placeFloatingPaste(x, y) {
    if (!this.floatingPaste) return;
    const g = StateManager.getGridSnap() ? this._stampSnapGrid(this.floatingPaste) : null;
    if (g) this.moveFloatingPaste(SnapGrid.snapTo(x, g.w, g.ox), SnapGrid.snapTo(y, g.h, g.oy));
    else this.moveFloatingPaste(x, y);
  }

  /**
   * One step of the floating stamp, by an arrow key or the Shift pad: to the next line of its grid, or `distance` pixels
   * where it moves freely.
   * @param {number} dx - -1, 0 or 1
   * @param {number} dy - -1, 0 or 1
   * @param {number} distance
   */
  stepFloatingPaste(dx, dy, distance) {
    const fp = this.floatingPaste;
    if (!fp) return;
    const g = this._stampSnapGrid(fp);
    if (g) this.moveFloatingPaste(SnapGrid.next(fp.x, g.w, dx, g.ox), SnapGrid.next(fp.y, g.h, dy, g.oy));
    else this.moveFloatingPaste(fp.x + dx * distance, fp.y + dy * distance);
  }

  /**
   * End floating paste / component repositioning.
   * Saves current position back onto the component layer, clears drag state.
   * The layer persists until deleted via the layer panel.
   */
  endFloatingPaste() {
    if (!this.floatingPaste) return;
    const fp = this.floatingPaste;

    // Persist stamp position data on the layer for future tracking.
    // No undo capture here — `layer.stamp` is metadata for the stamp's
    // internal "where am I" memory and `_captureLayerState` already serialises
    // it.  Anything visual was committed in the paste/transform actions that
    // produced this state.
    if (fp.floatingLayer && fp.floatingLayer.isStamp) {
      fp.floatingLayer.stamp = {
        mask: fp.pixels,
        indices: fp.indices || null,
        attrs: fp.attrs || null,
        attrGrid: fp.attrGrid ? { ...fp.attrGrid } : null,
        opts: this._copyStampOpts(fp.opts),
        x: fp.x,
        y: fp.y,
        w: fp.width,
        h: fp.height,
        colorSelection: fp.colorSelection
      };
      if (fp.clearMask) fp.floatingLayer.stamp.clearMask = fp.clearMask.map(r => [...r]);

      // A disengaged stamp must not leave frozen pixels masking the canvas.
      // Clear the floating layer's cells and recompose so the region it was
      // covering is redrawn from the layers beneath. The `layer.stamp`
      // metadata above is preserved, so startComponentReposition can
      // re-engage the stamp later by redrawing from `layer.stamp.mask`.
      fp.floatingLayer.clear();
      LayerManager.composeToCanvas();
    }

    this.floatingPaste = null;

    // Hand the drawing layer back. A disengaged stamp is not a layer anybody
    // draws into - it was just emptied above - so leaving it CURRENT pointed
    // every later `LayerManager.getCurrentLayer()` read at an empty layer:
    // TransformService's four, and PixelDrawRoutine's own default target. The
    // artist's report was "transform with nothing selected stopped affecting
    // the picture", and the cause was three menus away from the symptom.
    //
    // This used to be each CALLER's job, and two of the four never did it -
    // the layer panel's Disengage button and its stamp-delete path restored,
    // `selection-tool.activate()` and the Enter-key path did not. So pressing
    // M for the selection tool after using a stamp, which is exactly what you
    // do to check that nothing is selected, was the way in. One question with
    // four answers, two of them wrong; it belongs here, where it is asked once.
    //
    // Only when the stamp being disengaged is the one we are STANDING on. The
    // layer panel selects the next stamp BEFORE calling
    // startComponentReposition, which disengages the previous one through
    // here - an unconditional restore would undo that selection and break
    // switching from one stamp to another.
    if (fp.floatingLayer && LayerManager.currentLayerIndex === fp.floatingLayer.index) {
      const drawIdx = LayerManager.activeDrawLayerIndex;
      if (drawIdx >= 1 && drawIdx < LayerManager.layers.length) {
        LayerManager.setCurrentLayer(drawIdx);
      }
    }

    EventBus.emit(EVENTS.CANVAS_RENDER);
  }

  /**
   * Cancel the active floating paste: remove the stamp layer without committing anything.
   */
  cancelFloatingPaste() {
    if (!this.floatingPaste) return;
    const fp = this.floatingPaste;
    this.floatingPaste = null;
    if (fp.floatingLayer) {
      LayerManager.removeLayer(fp.floatingLayer.index, false);
      // The page still shows the preview's cells until it is composed again
      // without them (as endFloatingPaste does after clearing them).
      LayerManager.composeToCanvas();
    }
    EventBus.emit(EVENTS.CANVAS_RENDER);
  }

  /**
   * Let go of whatever floats because the picture under it is about to change (another screen mode, a file opened).
   * A stamp picked up from the Stamps panel IS the saved stamp, and cancelling would delete it: it is put back in the
   * list. A fresh paste goes.
   */
  letGoOfFloating() {
    if (!this.floatingPaste) return;
    const layer = this.floatingPaste.floatingLayer;
    if (layer && layer.isStamp && layer.stamp) this.endFloatingPaste();
    else this.cancelFloatingPaste();
  }

  /**
   * Enter stamp-tracking mode for a stamp layer.
   * Loads the layer's stamp data into floatingPaste so the preview follows the cursor.
   * @param {Layer} layer - A layer with isStamp=true and stamp data
   */
  startComponentReposition(layer) {
    if (!layer || !layer.isStamp || !layer.stamp) return;
    if (this.floatingPaste) this.endFloatingPaste();

    layer.clear(); // Remove any frozen pixels before cursor-following begins

    const c = layer.stamp;
    this.floatingPaste = {
      pixels: c.mask,
      width:  c.w,
      height: c.h,
      x: c.x,
      y: c.y,
      colorSelection: c.colorSelection,
      floatingLayer: layer,
      _isBrushStamp: true,   // stamp is in brush mode (follows cursor, stamps ink)
      _srcPixels: c.mask,
      _srcWidth:  c.w,
      _srcHeight: c.h,
      _scaleX: 1, _scaleY: 1,
      _rotation: 0,
      _warpEffect: 'none',
      indices: c.indices || null,
      _srcIndices: c.indices ? c.indices.map(r => [...r]) : null,
      // A map-editor stamp's own per-cell colours (endFloatingPaste parks
      // them); without them a picked-up stamp drew in the current ink.
      attrs: c.attrs || null,
      attrGrid: c.attrGrid ? { ...c.attrGrid } : null,
      opts: this._copyStampOpts(c.opts),
    };
    if (c.clearMask) {
      this.floatingPaste.clearMask = c.clearMask.map(r => [...r]);
      this.floatingPaste._srcClearMask = c.clearMask.map(r => [...r]);
    }

    // Show the picked-up stamp where it was parked, before the pointer moves it.
    LayerManager.composeToCanvas();
    this._drawFloatingLayer();
    LayerManager.flushPendingCompose();
    CanvasSystem.requestRender();
    EventBus.emit(EVENTS.CANVAS_RENDER);
  }

  /**
   * Toggle the active stamp between brush mode (_isBrushStamp=true) and
   * floating mode (_isBrushStamp=false). Brush mode: stamp follows cursor and
   * paints ink. Floating mode: stamp is fixed; use handles to transform it.
   */
  toggleStampMode() {
    if (!this.floatingPaste || this.floatingPaste.floatingLayer?.isStamp !== true) return;
    const fp = this.floatingPaste;
    fp._isBrushStamp = !fp._isBrushStamp;
    EventBus.emit(EVENTS.CANVAS_RENDER);
  }

  /**
   * Set the stamp erase mode. When true, left-click in brush mode erases ink
   * rather than stamping it.
   * @param {boolean} v
   */
  setStampEraseMode(v) {
    this.stampEraseMode = !!v;
    EventBus.emit(EVENTS.CANVAS_RENDER);
  }

  /**
   * True when a stamp exists in floating (non-brush) mode.
   * @returns {boolean}
   */
  isStampFloating() {
    return !!(this.floatingPaste && this.floatingPaste._isBrushStamp === false);
  }

  /**
   * The pixel of a stamp's box that the pointer holds. Text stamps carry an anchor in their fontInfo (Text tool > Anchor);
   * every other stamp, and a text stamp whose anchor is Centre, is held by its middle - the rule since stamps began.
   * @param {Object} fp - the floating paste
   * @param {number} w @param {number} h - the box to measure (so a resize can ask about the new size)
   * @returns {{x:number,y:number}}
   */
  anchorOffset(fp, w, h) {
    const anchor = fp && fp.fontInfo ? fp.fontInfo.anchor : null;
    if (!anchor || anchor === 'center' || !window.MaskOps) return { x: Math.floor(w / 2), y: Math.floor(h / 2) };
    return MaskOps.anchorOffset(anchor, w, h);
  }

  /**
   * Move the stamp preview so it is centred on the given cursor position.
   * Called on every pointer-move when a stamp layer is active.
   * @param {number} cursorX
   * @param {number} cursorY
   */
  moveStampPreview(cursorX, cursorY) {
    if (!this.floatingPaste) return;
    const fp = this.floatingPaste;
    // No clamp — the stamp is allowed to extend off-canvas so its on-canvas pixels
    // can reach all four edges. Off-canvas pixels are dropped at draw time.
    const a = this.anchorOffset(fp, fp.width, fp.height);
    this.moveFloatingPaste(cursorX - a.x, cursorY - a.y);
  }

  /**
   * Transform the floating stamp mask in-memory (flip, rotate, shift, invert,
   * outline) and redraw. Preserves the stamp's visual centre after dimension
   * changes (e.g. 90° rotation). Shift operations move the stamp position by
   * `amount` pixels; the stamp may move off-canvas — off-canvas pixels are
   * silently dropped at draw time.
   *
   * Wraps the operation in a single UndoRedo action so that one Ctrl+Z reverses
   * the whole transform, and Ctrl+Shift+Z restores it.
   *
   * @param {string} type - 'flipH'|'flipV'|'rotate90CW'|'rotate90CCW'|'rotate180'|'shiftUp'|'shiftDown'|'shiftLeft'|'shiftRight'|'invert'|'outline'
   * @param {number} [amount=1] - Pixels to shift (only used for shift operations)
   * @param {number} [outlineGap=1] - Gap pixels for outline operation
   * @param {number} [outlineSize=1] - Thickness for outline operation
   */
  transformStamp(type, amount = 1, outlineGap = 1, outlineSize = 1) {
    if (!this.floatingPaste) return;
    const isShift = type === 'shiftLeft' || type === 'shiftRight'
      || type === 'shiftUp' || type === 'shiftDown';
    // A flip or a quarter turn carries the attribute cells along
    // (_flipAttrCells, _turnAttrCells). The other shape ops are undefined on a
    // per-cell grid: a stamp that places its own attributes refuses them; a
    // Pixels stamp that merely carries the copied ones loses them (see
    // _dropStaleColours).
    const own = this.stampColoured(this.floatingPaste);
    if (own && !isShift && !this.attrCellsCanFollow(this.floatingPaste, type)) return;
    UndoRedo.beginAction(`Stamp ${type}`);
    const fp = this.floatingPaste;
    if (!isShift && !own) this._dropStaleColours(fp);

    // Shift operations reposition the stamp — no pixel data transform needed.
    // No canvas clamp: the stamp may shift past the canvas edge.
    if (type === 'shiftLeft' || type === 'shiftRight' || type === 'shiftUp' || type === 'shiftDown') {
      const dx = type === 'shiftLeft' ? -1 : type === 'shiftRight' ? 1 : 0;
      const dy = type === 'shiftUp' ? -1 : type === 'shiftDown' ? 1 : 0;
      this.stepFloatingPaste(dx, dy, amount);
      UndoRedo.endAction();
      return;
    }

    const { pixels, width: w, height: h } = fp;
    // Captured before fp.x/fp.y are overwritten below — the footprint being
    // vacated, for _clearFloatingFootprint.
    const oldX = fp.x, oldY = fp.y;
    let newPixels, newW = w, newH = h;
    // Indexed stamps (Phase 13): the pure grid transforms apply identically
    // to the index grid; shape-changing mask ops (invert/outline) drop it.
    let newIndices = null;
    const grid = fp.indices;
    const gridOp = (fn) => (grid ? fn(grid) : null);

    switch (type) {
      case 'flipH':
        newPixels = pixels.map(row => [...row].reverse());
        newIndices = gridOp(g => g.map(row => [...row].reverse()));
        break;
      case 'flipV':
        newPixels = [...pixels].reverse();
        newIndices = gridOp(g => [...g].reverse());
        break;
      case 'rotate90CW':
        newW = h; newH = w;
        newPixels = Array.from({ length: newH }, (_, r) =>
          Array.from({ length: newW }, (_, c) => pixels[h - 1 - c][r])
        );
        newIndices = gridOp(g => Array.from({ length: newH }, (_, r) =>
          Array.from({ length: newW }, (_, c) => g[h - 1 - c][r])
        ));
        break;
      case 'rotate90CCW':
        newW = h; newH = w;
        newPixels = Array.from({ length: newH }, (_, r) =>
          Array.from({ length: newW }, (_, c) => pixels[c][w - 1 - r])
        );
        newIndices = gridOp(g => Array.from({ length: newH }, (_, r) =>
          Array.from({ length: newW }, (_, c) => g[c][w - 1 - r])
        ));
        break;
      case 'rotate180':
        newPixels = [...pixels].reverse().map(row => [...row].reverse());
        newIndices = gridOp(g => [...g].reverse().map(row => [...row].reverse()));
        break;
      case 'invert':
        newPixels = pixels.map(row => row.map(p => !p));
        break;
      case 'outline': {
        // Expand stamp bounds to accommodate gap + outline ring
        const pad = outlineGap + outlineSize;
        newW = w + 2 * pad;
        newH = h + 2 * pad;
        // Place original pixels centred in the expanded canvas (edges guaranteed empty)
        const expanded = Array.from({ length: newH }, (_, ry) =>
          Array.from({ length: newW }, (_, rx) => {
            const oy = ry - pad, ox = rx - pad;
            return oy >= 0 && oy < h && ox >= 0 && ox < w ? pixels[oy][ox] : false;
          })
        );
        // Exterior-only dilation: outline appears only on the outer boundary, not inside holes
        const exterior = TransformService.markExteriorBuffer(expanded, newH, newW);
        const inner    = TransformService.dilateExteriorBuffer(expanded, exterior, newH, newW, outlineGap);
        const outerRing = TransformService.dilateExteriorBuffer(inner, exterior, newH, newW, outlineSize);
        newPixels = expanded.map((row, ry) =>
          row.map((cell, rx) => cell || (outerRing[ry][rx] && !inner[ry][rx]))
        );
        break;
      }
      default:
        UndoRedo.cancelAction();
        return;
    }

    // A text stamp's clear dots (opposite-dot shade / contour) move with its dots through flips and quarter turns, grow
    // with Outline (the ring is drawn around what was there, over the clear dots too), and are dropped by Invert (its
    // set dots swap with everything else, so the shade has no meaning left).
    let newClear = null;
    const clr = fp.clearMask;
    if (clr) {
      const rev = (g) => g.map(row => [...row].reverse());
      switch (type) {
        case 'flipH': newClear = rev(clr); break;
        case 'flipV': newClear = [...clr].reverse(); break;
        case 'rotate180': newClear = [...clr].reverse().map(row => [...row].reverse()); break;
        case 'rotate90CW':
          newClear = Array.from({ length: newH }, (_, r) => Array.from({ length: newW }, (_, c) => clr[h - 1 - c][r])); break;
        case 'rotate90CCW':
          newClear = Array.from({ length: newH }, (_, r) => Array.from({ length: newW }, (_, c) => clr[c][w - 1 - r])); break;
        case 'outline': {
          const pad = outlineGap + outlineSize;
          newClear = Array.from({ length: newH }, (_, ry) => Array.from({ length: newW }, (_, rx) => {
            const oy = ry - pad, ox = rx - pad;
            return oy >= 0 && oy < h && ox >= 0 && ox < w && clr[oy][ox] && !newPixels[ry][rx];
          }));
          break;
        }
        default: newClear = null;
      }
    }

    const oa = this.anchorOffset(fp, w, h);
    const cx = fp.x + oa.x;
    const cy = fp.y + oa.y;
    fp.pixels = newPixels;
    if (newClear) fp.clearMask = newClear; else delete fp.clearMask;
    // Display grid only — _srcIndices stays the untransformed source, the
    // same contract fp.pixels/_srcPixels follow.
    fp.indices = newIndices;
    fp.width  = newW;
    fp.height = newH;
    // Preserve the visual centre after a transform — no canvas clamp, so the
    // stamp can stay where the user placed it even if partially off-canvas.
    const na = this.anchorOffset(fp, newW, newH);
    fp.x = cx - na.x;
    fp.y = cy - na.y;
    if (own && (type === 'flipH' || type === 'flipV')) this._flipAttrCells(fp, type);
    else if (own) this._turnAttrCells(fp, type, oldX, oldY);

    this._clearFloatingFootprint(fp.floatingLayer, oldX, oldY, w, h);
    this._drawFloatingLayer();
    LayerManager.flushPendingCompose();
    CanvasSystem.requestRender();
    EventBus.emit(EVENTS.CANVAS_RENDER);

    UndoRedo.endAction();
  }

  /**
   * Mirror a stamp's attribute cells to match its pixels, already mirrored. The
   * block of cells stays where it is on the picture. Where the pixels do not
   * fill it, the gap changes sides, so the stamp itself moves by the difference
   * and every pixel stays in the cell it belongs to. Twice is no change.
   * @private
   */
  _flipAttrCells(fp, type) {
    const g = this.stampAttrGrid(fp);
    const rows = Array.from({ length: g.rows }, (_, r) => fp.attrs.slice(r * g.cols, (r + 1) * g.cols));
    const next = { ...g };
    if (type === 'flipH') {
      rows.forEach((row) => row.reverse());
      next.ox = g.cols * g.cw - g.ox - fp.width;
      fp.x += next.ox - g.ox;
    } else {
      rows.reverse();
      next.oy = g.rows * g.ch - g.oy - fp.height;
      fp.y += next.oy - g.oy;
    }
    fp.attrs = rows.flat();
    fp.attrGrid = next;
  }

  /**
   * Turn a stamp's attribute cells by 90 degrees to match its pixels, already
   * turned. Square cells only (attrCellsCanFollow). The block of cells turns
   * about its middle, by whole cells, so it stays on the picture's cells; a turn
   * back, or four turns, is no change.
   * @param {Object} fp - with the turned pixels, width and height
   * @param {string} type - 'rotate90CW' | 'rotate90CCW'
   * @param {number} oldX @param {number} oldY - where the stamp was before the turn
   * @private
   */
  _turnAttrCells(fp, type, oldX, oldY) {
    // A stamp without a stored grid implies one by its size, which has just turned
    const g = fp.attrGrid || this.stampAttrGrid({ attrs: fp.attrs, w: fp.height, h: fp.width });
    const size = g.cw, cw90 = type === 'rotate90CW';
    const next = { cols: g.rows, rows: g.cols, cw: size, ch: size,
      ox: cw90 ? g.rows * size - g.oy - fp.width : g.oy,
      oy: cw90 ? g.ox : g.cols * size - g.ox - fp.height };
    fp.attrs = Array.from({ length: next.cols * next.rows }, (_, i) => {
      const r = Math.floor(i / next.cols), c = i % next.cols;
      return cw90 ? fp.attrs[(g.rows - 1 - c) * g.cols + r] : fp.attrs[c * g.cols + g.cols - 1 - r];
    });
    // Rounded towards zero, so a turn and the turn back move by the same cells
    const shift = Math.trunc((g.cols - g.rows) / 2) * size;
    fp.x = oldX - g.ox + shift + next.ox;
    fp.y = oldY - g.oy - shift + next.oy;
    fp.attrGrid = next;
  }

  /**
   * The one write plan for a classic (1-bit, attribute-cell) stamp. stampAt,
   * commitStamp and both previews all walk THIS, so the picture the preview
   * shows and the picture a placement leaves cannot drift apart.
   *
   * It calls `visit(px, py, sel, mode)` once per write, in drawing order;
   * the caller draws it (placement) or collects it (preview). Pixels outside
   * the picture are skipped here.
   *
   * Pixels stamp (the default): each set dot is written with the colour
   * selection in the resolved draw mode, or - if the stamp's own XOR box is on
   * - toggled against the target. With "clear dots overlap" the stamp's
   * clear dots are written too, as the opposite of the mode in force; the XOR
   * modes and the XOR box have no opposite, so they write nothing there.
   *
   * Coloured stamp: every cell takes its OWN ink, paper, bright and flash
   * (a null cell is a hole and writes nothing), ignoring the draw mode, the
   * colour rail and the XOR box. Set dots set the dot; clear dots recolour the
   * cell (all four colours, so a cell with no set dots still places its own
   * ink) and leave the dot alone, or - with overlap - clear the dot.
   * Inverse swaps which of the two clears the dot.
   *
   * A coloured stamp with option uncoloured: 'rail' (text in a coloured CHX
   * font) draws a null cell as a Pixels stamp would instead: that cell's
   * pixels with the attribute bar, in the draw mode in force.
   *
   * @param {Object} data - stamp data from getStampData
   * @param {Layer} stampLayer
   * @param {Layer} target - the layer the writes land on
   * @param {Function} visit - (px, py, sel, mode)
   * @param {?Set} [xorOnce] - when given, the stamp's XOR box toggles each
   *   pixel of the target at most once per stroke (stampAt passes its set)
   * @private
   */
  _forEachStampWrite(data, stampLayer, target, visit, xorOnce = null) {
    const { mask, x, y, w, h } = data;
    const opts = this.stampOptions(data);
    const overlap = opts.clearDots === 'overlap';
    const inverse = StateManager.getInverse();
    const CW = ZX_SPECTRUM.CELL_WIDTH;
    const CH = ZX_SPECTRUM.CELL_HEIGHT;

    // The Pixels stamp's write of one stamp pixel (px, py): every Pixels stamp, and the attribute-bar cells of a coloured
    // text stamp (uncoloured: 'rail').
    const color = ColorManager.getCurrentSelection();
    const mode = PixelDrawRoutine.resolveUserMode(true);
    const xorBox = !!stampLayer.xorMode;
    // The stamp's own clear dots (a text stamp's opposite-dot shade / contour) are written like Clear background, but
    // only where the stamp says so: the opposite of the mode in force, and nothing in the modes with no opposite.
    const cm = !overlap && data.clearMask && data.clearMask.length === h ? data.clearMask : null;
    const pixClearMode = (overlap || cm) ? this._overlapClearMode(mode, xorBox) : null;
    const pixelAt = (px, py, row) => {
      const cx = x + px, cy = y + py;
      if (row && row[px]) {
        if (!Validators.isValidPixelCoord(cx, cy)) return;
        if (xorBox) {
          if (xorOnce) {
            const key = target.id + ':' + (cy * ZX_SPECTRUM.WIDTH + cx);
            if (xorOnce.has(key)) return;
            xorOnce.add(key);
          }
          const inv = PixelDrawRoutine.invertWrite(target, cx, cy, color);
          visit(cx, cy, inv.sel, inv.mode);
        } else {
          visit(cx, cy, color, mode);
        }
      } else if (pixClearMode && (overlap || (cm[py] && cm[py][px])) && Validators.isValidPixelCoord(cx, cy)) {
        visit(cx, cy, color, pixClearMode);
      }
    };

    if (this.stampColoured(data)) {
      const rail = opts.uncoloured === 'rail';
      const g = this.stampAttrGrid(data);
      const setMode = inverse ? DRAW_MODE.NORMAL_ERASE : DRAW_MODE.NORMAL;
      const clearMode = overlap
        ? (inverse ? DRAW_MODE.NORMAL : DRAW_MODE.NORMAL_ERASE)
        : DRAW_MODE.ATTRIBUTES_ONLY;
      const st = opts.showThrough;
      const startCellX = Math.floor((x - g.ox) / CW);
      const startCellY = Math.floor((y - g.oy) / CH);
      const endCellX = Math.floor((x + w - 1) / CW);
      const endCellY = Math.floor((y + h - 1) / CH);
      for (let cy = startCellY; cy <= endCellY; cy++) {
        for (let cx = startCellX; cx <= endCellX; cx++) {
          const sc = cx - startCellX, sr = cy - startCellY;
          if (sc < 0 || sc >= g.cols || sr < 0 || sr >= g.rows) continue;
          const attr = data.attrs[sr * g.cols + sc];
          if (attr == null) {
            if (!rail) continue;
            for (let ly = 0; ly < CH; ly++) {
              const stampY = cy * CH + ly - y;
              if (stampY < 0 || stampY >= h) continue;
              for (let lx = 0; lx < CW; lx++) {
                const stampX = cx * CW + lx - x;
                if (stampX >= 0 && stampX < w) pixelAt(stampX, stampY, mask[stampY]);
              }
            }
            continue;
          }
          const sel = {
            ...this.unpackStampAttr(attr),
            inkTransparent: st.ink,
            paperTransparent: st.paper,
            brightTransparent: st.bright,
            flashTransparent: st.flash
          };
          for (let ly = 0; ly < CH; ly++) {
            const py = cy * CH + ly;
            const stampY = py - y;
            if (stampY < 0 || stampY >= h) continue;
            const row = mask[stampY];
            for (let lx = 0; lx < CW; lx++) {
              const px = cx * CW + lx;
              const stampX = px - x;
              if (stampX < 0 || stampX >= w) continue;
              if (!Validators.isValidPixelCoord(px, py)) continue;
              const own = !overlap && data.clearMask && data.clearMask[stampY] && data.clearMask[stampY][stampX];
              visit(px, py, sel, row && row[stampX] ? setMode : (own ? (inverse ? DRAW_MODE.NORMAL : DRAW_MODE.NORMAL_ERASE) : clearMode));
            }
          }
        }
      }
      return;
    }

    for (let py = 0; py < h; py++) {
      const row = mask[py];
      if (!row && !pixClearMode) continue;
      for (let px = 0; px < w; px++) pixelAt(px, py, row);
    }
  }

  /**
   * Stamp the stamp layer's ink shape onto the drawing layer below it.
   * TRANSPARENT mode — sets ink bits only, never changes cell colour attributes.
   * Caller is responsible for beginBatch / endBatch (for continuous brush-style painting).
   * @param {Layer} layer - A stamp layer
   */
  stampAt(layer) {
    if (!layer || !layer.isStamp) return;
    const data = this.getStampData(layer);
    if (!data) return;
    const targetLayer = this._findTargetBelow(layer);
    if (!targetLayer) return;

    const color = ColorManager.getCurrentSelection();
    // The top-bar draw-mode selector governs a stamp exactly like a brush
    // stroke — resolved once per call since a stamp write is a single
    // ink-placing action, never an erase.
    const mode = PixelDrawRoutine.resolveUserMode(true);

    // NORMAL stamps the WHOLE attribute, exactly as `_stampAttributes` does for
    // a brush stroke: the cell takes the ink, paper, bright and flash on the
    // attribute bar. It used to apply the selected ink but INHERIT the target
    // cell's paper and flash, so a stamp landed in a colour pair nobody chose -
    // half the artist's, half whatever happened to be underneath - and the
    // artist had no way to set the paper a stamp lands on. Three writers
    // disagreed about it too: the right button already stamped all four, and
    // the floating preview already showed the selected flash. A cell has one
    // ink and one paper on this hardware, so a stamp must pick a pair; the one
    // on the attribute bar is the only one the artist actually chose.

    // Stamp writes place exactly the stamp mask, with the drawing guide off. Mirror
    // stays on: with it, every stamp placed also lands as its mirror image, as a
    // brush stroke does (owner, 2026-10-26: every tool works with Mirror).
    PixelDrawRoutine.suspendClip(() => {
      // Indexed modes (Phase 13): paint the stamp's palette indices (or the
      // mask at the current indexed ink), routed through the same resolved
      // mode (Paper Recolour/XOR still mean something over an index grid).
      if (ZX_SPECTRUM.PIXEL_DEPTH > 1) {
        this._paintIndexedStamp(data, targetLayer, color, mode);
        return;
      }

      // Everything else walks the shared write plan: the stamp's own XOR box
      // toggles each pixel at most once per drag (_xorStampToggled guards the
      // overlap between successive rubber-stamp positions - see the
      // constructor), Pixels stamps write the plain current selection exactly
      // as BrushEngine does, Coloured stamps write each cell's own colours.
      this._forEachStampWrite(data, layer, targetLayer,
        (px, py, sel, m) => PixelDrawRoutine.draw(px, py, sel, m, { layer: targetLayer }),
        this._xorStampToggled);
    });
    this._showPlaced(layer);
  }

  /**
   * After a press has written (or erased) with the floating stamp, take its
   * preview off the page until it next moves: the canvas then shows the picture
   * as it now is. The preview answers "what would a NEW press here leave", which
   * mid-stroke is another picture - an XOR drag toggles each pixel once, and the
   * right button erases where the preview still showed the stamp's ink.
   * @private
   */
  _showPlaced(layer) {
    if (this.floatingPaste && this.floatingPaste.floatingLayer === layer) this._clearStalePreviewCells(new Map());
  }

  /**
   * Paint a stamp's pixels onto a target layer in an indexed mode: the
   * stamp's own palette indices when it has them, else the mask at the
   * current indexed ink. Shared by stampAt and commitStamp (Phase 13).
   * Caller wraps in suspendMirror + batch.
   * @param {Object} data - stamp data ({mask, indices, x, y, w, h})
   * @param {Layer} targetLayer
   * @param {Object} color - current colour selection
   * @param {string} [mode] - resolved DRAW_MODE (default NORMAL); routed
   *   through so Paper Recolour/XOR mean the same thing over an index grid
   *   that they mean over classic attribute cells (see _applyIndexed).
   * @private
   */
  _paintIndexedStamp(data, targetLayer, color, mode = DRAW_MODE.NORMAL) {
    this._forEachIndexedStampWrite(data, color, mode,
      (cx, cy, sel, m) => PixelDrawRoutine.draw(cx, cy, sel, m, { layer: targetLayer }));
  }

  /**
   * What "clear dots overlap" writes on a Pixels stamp's clear dots: the
   * opposite of the draw mode in force - Erase for Normal and Pixels Only,
   * set-the-dot for the right button and Inverse - or null where the mode has
   * no opposite (the XOR and recolour modes) or the stamp's own XOR box is on.
   * One answer for both write plans and for the panel's "this changes
   * nothing" hint.
   * @param {string} mode - the resolved DRAW_MODE
   * @param {boolean} xorBox
   * @returns {?string}
   */
  _overlapClearMode(mode, xorBox) {
    if (xorBox) return null;
    if (mode === DRAW_MODE.NORMAL || mode === DRAW_MODE.PIXEL_ONLY) return DRAW_MODE.ERASE;
    if (mode === DRAW_MODE.NORMAL_ERASE || mode === DRAW_MODE.ERASE) return DRAW_MODE.PIXEL_ONLY;
    return null;
  }

  /**
   * The write plan for an indexed stamp (see _forEachStampWrite for the
   * classic one): `visit(px, py, sel, mode)` per write. Set pixels are the
   * stamp's own indices (or the mask at the current ink) in the resolved mode.
   * With "clear dots overlap" the clear pixels inside the stamp's box are
   * written too, as the opposite of the mode in force - Erase for Normal and
   * Pixels Only, the ink for the right button / Inverse - and nothing for the
   * XOR and recolour modes, which have no opposite.
   * @private
   */
  _forEachIndexedStampWrite(data, color, mode, visit) {
    const { mask, indices, x, y, w, h } = data;
    const overlap = this.stampOptions(data).clearDots === 'overlap';
    const cm = !overlap && data.clearMask && data.clearMask.length === h ? data.clearMask : null;
    const clearMode = (overlap || cm) ? this._overlapClearMode(mode, false) : null;
    for (let py = 0; py < h; py++) {
      const maskRow = mask ? mask[py] : null;
      const idxRow = indices ? indices[py] : null;
      if (!maskRow && !idxRow && !clearMode) continue;
      for (let px = 0; px < w; px++) {
        const cx = x + px, cy = y + py;
        let idx = null, set = true;
        if (idxRow && idxRow[px] != null && idxRow[px] >= 0) idx = idxRow[px];
        else if (!idxRow && maskRow && maskRow[px]) idx = null; // mask -> current ink
        else set = false;
        if (!Validators.isValidPixelCoord(cx, cy)) continue;
        if (set) visit(cx, cy, idx != null ? { ...color, index: idx } : color, mode);
        else if (clearMode && (overlap || (cm[py] && cm[py][px]))) visit(cx, cy, color, clearMode);
      }
    }
  }

  /**
   * Erase the stamp layer's ink shape from the drawing layer below it.
   * Clears ink bits matching the stamp mask — colour attributes unchanged.
   * Caller is responsible for beginBatch / endBatch.
   * @param {Layer} layer - A stamp layer
   */
  eraseAt(layer) {
    if (!layer || !layer.isStamp) return;
    const data = this.getStampData(layer);
    if (!data) return;
    const { mask, x, y, w, h } = data;
    const targetLayer = this._findTargetBelow(layer);
    if (!targetLayer) return;

    const color = ColorManager.getCurrentSelection();
    // The rubber-stamp's right button is the erase counterpart of stampAt's
    // left button, so it resolves the SAME global draw-mode selector the
    // same way a brush's right button would (isInk=false).
    const mode = PixelDrawRoutine.resolveUserMode(false);
    // As stampAt: the guide is off, Mirror applies.
    PixelDrawRoutine.suspendClip(() => {
      for (let py = 0; py < h; py++) {
        const row = mask[py];
        if (!row) continue;
        for (let px = 0; px < w; px++) {
          if (row[px]) {
            const cx = x + px, cy = y + py;
            if (Validators.isValidPixelCoord(cx, cy)) {
              PixelDrawRoutine.draw(cx, cy, color, mode, { layer: targetLayer });
            }
          }
        }
      }
    });
    this._showPlaced(layer);
  }

  // ─── Stamp commit ───────────────────────────────────────────────────────

  /**
   * Commit a stamp layer's ink shape into a real drawing layer, then remove the
   * stamp layer. Mirrors stampAt's ink-only paint semantics (ink from the stamp's
   * colour selection, paper/flash inherited from the target cell or background,
   * bright from the stamp) and honours the stamp's XOR mode — but bakes onto an
   * explicitly resolved target layer rather than relying on _findTargetBelow.
   * @param {Layer} layer - A stamp layer (isStamp=true)
   * @param {Object} [opts]
   * @param {boolean} [opts.mirror=true] - false bakes the stamp alone whatever Mirror is set to
   *   (Flatten: a layer operation, not a stamp being put down)
   * @returns {boolean} true if committed, false if not a stamp / no data / no valid target
   */
  commitStamp(layer, { mirror = true } = {}) {
    if (!layer || !layer.isStamp) return false;

    // Capture stamp data FIRST, while floatingPaste is still set, so a live
    // (dragged) position is returned for the active stamp.
    const data = this.getStampData(layer);
    if (!data) return false;

    // Resolve the bake target using the SAME rule as brush-stamping
    // (_findTargetBelow): the user's explicitly-selected active drawing layer,
    // and only if it sits below the stamp and is unlocked. No topmost/auto
    // fallback (honours the project's explicit-layer-selection rule), so a
    // commit lands on exactly the layer a brush-stamp would have painted. If
    // there is no valid target we abort BEFORE any mutation — which is also why
    // removeLayer's "keep at least 2 layers" guard can never bite here.
    const target = this._findTargetBelow(layer);
    if (!target) return false;

    // If this stamp is the active floating one, tear down the floating state
    // WITHOUT saving metadata or leaving frozen pixels (the layer is about to be
    // deleted). Mirrors endFloatingPaste's state cleanup, minus the persist step.
    if (this.floatingPaste && this.floatingPaste.floatingLayer === layer) {
      this.floatingPaste = null;
    }

    UndoRedo.beginAction('Commit stamp');
    PixelDrawRoutine.beginBatch();
    this._writeStampInto(data, layer, target, mirror);
    PixelDrawRoutine.endBatch();

    LayerManager.removeLayer(layer.index, false);

    // Restore the current layer to a valid drawing layer after the stamp's removal.
    const drawIdx = LayerManager.activeDrawLayerIndex;
    if (drawIdx >= 1 && drawIdx < LayerManager.layers.length) {
      LayerManager.setCurrentLayer(drawIdx);
    }

    UndoRedo.endAction();

    LayerManager.composeToCanvas();
    EventBus.emit(EVENTS.LAYER_ORDER);
    EventBus.emit(EVENTS.CANVAS_RENDER);
    return true;
  }

  /**
   * Write a stamp's data into a drawing layer through the shared write plan: the colour selection and draw mode in force, the
   * stamp's own XOR box, Clear background, clear dots - the same walk the preview does. The caller opens the undo action and
   * the batch. The guide is off; with Mirror on the stamp's mirror image is written too, unless `mirror` is false.
   * @private
   */
  _writeStampInto(data, stampLayer, target, mirror = true) {
    const color = ColorManager.getCurrentSelection();
    // The top-bar draw-mode selector governs the commit exactly as it would a brush stroke laying down the same ink.
    const mode = PixelDrawRoutine.resolveUserMode(true);
    const hooks = mirror ? (fn) => PixelDrawRoutine.suspendClip(fn) : (fn) => PixelDrawRoutine.suspendMirror(fn);
    hooks(() => {
      // Indexed modes (Phase 13): bake the previewed indices/mask directly, through the same resolved mode as the classic branch.
      if (ZX_SPECTRUM.PIXEL_DEPTH > 1) {
        this._paintIndexedStamp(data, target, color, mode);
      } else {
        this._forEachStampWrite(data, stampLayer, target,
          (px, py, sel, m) => PixelDrawRoutine.draw(px, py, sel, m, { layer: target }));
      }
    });
  }

  /** The drawing layer a mask that is not a layer (Type on canvas) would be written to, or null (none selected, or locked). */
  activeWriteTarget() {
    const idx = LayerManager.activeDrawLayerIndex;
    const l = idx >= 1 ? LayerManager.layers[idx] : null;
    return l && !l.isStamp && !l.locked ? l : null;
  }

  /**
   * The writes a mask would make, as a list - the stamp write plan without a stamp layer, for a preview that is not a layer.
   * Mirror's copies are in it, in the order bakeMask's draw() calls make them.
   * @param {Object} data - { mask, indices?, clearMask?, opts?, x, y, w, h }
   * @param {?Layer} [target]
   * @returns {Array<{x:number,y:number,sel:Object,mode:number}>}
   */
  maskWritePlan(data, target = null) {
    const out = [];
    const tgt = target || this.activeWriteTarget();
    if (!tgt) return out;
    const plain = { xorMode: false };
    if (ZX_SPECTRUM.PIXEL_DEPTH > 1) {
      this._forEachIndexedStampWrite(data, ColorManager.getCurrentSelection(), PixelDrawRoutine.resolveUserMode(true),
        (x, y, sel, mode) => out.push({ x, y, sel, mode }));
    } else {
      this._forEachStampWrite(data, plain, tgt, (x, y, sel, mode) => out.push({ x, y, sel, mode }));
    }
    return PixelDrawRoutine.mirrorWritePlan(out);
  }

  /**
   * Draw a mask into the active drawing layer as ONE undo step, with no stamp layer in between (Type on canvas commits its
   * text this way). Same writes as placing the same mask as a stamp and committing it.
   * @param {Object} data - as maskWritePlan
   * @param {string} [label] - the undo label
   * @returns {boolean} false if there is no layer to write to (nothing was changed)
   */
  bakeMask(data, label = 'Text') {
    const target = this.activeWriteTarget();
    if (!target || !data) return false;
    UndoRedo.beginAction(label);
    PixelDrawRoutine.beginBatch();
    this._writeStampInto(data, { xorMode: false }, target);
    PixelDrawRoutine.endBatch();
    UndoRedo.endAction();
    LayerManager.composeToCanvas();
    EventBus.emit(EVENTS.CANVAS_RENDER);
    return true;
  }

  /**
   * Commit the currently active (floating) stamp, if any.
   * @returns {boolean} true if a stamp was committed, false otherwise
   */
  commitActiveStamp() {
    if (this.floatingPaste &&
        this.floatingPaste.floatingLayer &&
        this.floatingPaste.floatingLayer.isStamp) {
      return this.commitStamp(this.floatingPaste.floatingLayer);
    }
    return false;
  }

  /**
   * Commit every stamp layer in the stack into its resolved drawing layer.
   * Iterates top-down so each commitStamp removal leaves the remaining
   * (lower-index) layers' indices valid. Wrapped in a single undo action.
   * @param {Object} [options]
   * @param {boolean} [options.onlyVisible=false] - skip stamps hidden with
   *   their Show/hide switch (Flatten: a hidden layer stays out of the picture)
   * @returns {number} count of stamps successfully committed
   */
  commitAllStamps({ onlyVisible = false } = {}) {
    UndoRedo.beginAction('Commit all stamps');
    let count = 0;
    const startLen = LayerManager.layers.length;
    for (let i = startLen - 1; i >= 1; i--) {
      const layer = LayerManager.layers[i];
      if (layer && layer.isStamp && !(onlyVisible && layer.visible === false)) {
        // Baking a stack is a layer operation, not a stamp being put down: never mirrored.
        if (this.commitStamp(layer, { mirror: false })) count++;
      }
    }
    UndoRedo.endAction();
    return count;
  }

  /**
   * The stamp whose settings a command edits: the floating one, else the
   * current layer when it is a parked stamp, else null.
   * @param {Layer} [layer] - a specific stamp layer
   * @returns {?{layer: Layer, fp: ?Object}} fp = its floating paste, if it floats
   * @private
   */
  _settingsTarget(layer) {
    const fp = this.floatingPaste;
    if (fp && fp.floatingLayer && fp.floatingLayer.isStamp && (!layer || layer === fp.floatingLayer)) {
      return { layer: fp.floatingLayer, fp };
    }
    const l = layer || (window.LayerManager ? LayerManager.getCurrentLayer() : null);
    if (l && l.isStamp && l.stamp) return { layer: l, fp: null };
    return null;
  }

  /**
   * Change a stamp's settings: { colours, clearDots, showThrough:{ink,paper,bright,flash} }.
   * Anything not named stays; anything not allowed is ignored. Works on the
   * floating stamp or a parked one, is ONE undo step, and redraws the preview
   * (switching to coloured snaps the stamp to the cell grid again).
   * @param {Object} patch
   * @param {Layer} [layer]
   * @returns {boolean} whether a stamp was changed
   */
  setStampOptions(patch, layer) {
    const t = this._settingsTarget(layer);
    if (!t || !patch || typeof patch !== 'object') return false;
    const holder = t.fp || t.layer.stamp;
    const cur = holder.opts || {};
    const merged = { ...cur, ...patch };
    if (patch.showThrough || cur.showThrough) {
      merged.showThrough = { ...(cur.showThrough || {}), ...(patch.showThrough || {}) };
    }
    const clean = LayerManager._readStampOpts(merged);
    if (JSON.stringify(this.stampOptions({ attrs: holder.attrs, opts: clean })) ===
        JSON.stringify(this.stampOptions(holder))) return false;

    UndoRedo.beginAction('Stamp settings');
    // Replaced, never edited in place: undo snapshots and the layer's parked
    // copy must not see a half-changed object.
    if (t.fp) {
      t.fp.opts = clean;
      this.moveFloatingPaste(t.fp.x, t.fp.y);
    } else {
      const next = { ...t.layer.stamp, opts: clean };
      // Switching to Own colours puts the stamp on the cell grid, parked or not.
      if (this.stampColoured(next)) {
        const g = this.stampAttrGrid(next);
        next.x = Math.floor((next.x - g.ox) / g.cw) * g.cw + g.ox;
        next.y = Math.floor((next.y - g.oy) / g.ch) * g.ch + g.oy;
      }
      t.layer.stamp = next;
    }
    UndoRedo.endAction();
    EventBus.emit(EVENTS.STAMP_OPTIONS_CHANGED, { layer: t.layer });
    EventBus.emit(EVENTS.CANVAS_RENDER);
    return true;
  }

  /**
   * Whether Clear background would write anything with the draw mode in force (it does not in XOR, Ink only, Paper only).
   * @returns {boolean}
   */
  clearDotsHasEffect() {
    return this._overlapClearMode(PixelDrawRoutine.resolveUserMode(true), false) !== null;
  }

  /** One stamp colour byte as {ink, paper, bright, flash}. The one place the layout is written. */
  unpackStampAttr(a) {
    return { ink: a & 7, paper: (a >> 3) & 7, bright: (a & 0x40) !== 0, flash: (a & 0x80) !== 0 };
  }

  /** {ink, paper, bright, flash} as one stamp colour byte. */
  packStampAttr(c) {
    return (c.ink & 7) | ((c.paper & 7) << 3) | (c.bright ? 0x40 : 0) | (c.flash ? 0x80 : 0);
  }

  /**
   * Replace a stamp's cell colours (same length as before) as ONE undo step,
   * floating or parked, and redraw. The Image > Attributes commands use it.
   * @param {Array<?number>} attrs
   * @param {Layer} [layer]
   * @returns {boolean} false if nothing changed
   */
  setStampAttrs(attrs, layer) {
    const t = this._settingsTarget(layer);
    if (!t || !Array.isArray(attrs)) return false;
    const holder = t.fp || t.layer.stamp;
    if (!holder.attrs || holder.attrs.length !== attrs.length) return false;
    if (attrs.every((a, i) => a === holder.attrs[i])) return false;

    UndoRedo.beginAction('Stamp colours');
    if (t.fp) {
      t.fp.attrs = attrs.slice();
      this.moveFloatingPaste(t.fp.x, t.fp.y);
    } else {
      t.layer.stamp = { ...t.layer.stamp, attrs: attrs.slice() };
    }
    UndoRedo.endAction();
    EventBus.emit(EVENTS.CANVAS_RENDER);
    return true;
  }

  /**
   * What the stamp controls should show for a stamp, as plain data (no DOM),
   * so the rules can be tested in every screen mode and the panel only draws.
   *   colours   - the Colours choice: visible where the stamp holds colours and
   *               the mode has cell colours; enabled unless the stamp's cells
   *               are not the mode's size (geometry)
   *   showThrough - visible only while the stamp places its own colours; the
   *               parts are ink/paper/bright/flash, or ink/paper/clut in ULAplus
   *   clearDots - visible for every stamp; noEffect = Clear background would
   *               write nothing with the draw mode in force
   *   convert   - visible with Colours
   *   ownColours - the stamp places colours of its own right now
   * @param {Layer} layer - the stamp layer the panel shows
   * @returns {?Object} null if the layer has no stamp
   */
  stampControls(layer) {
    const d = layer ? this.getStampData(layer) : null;
    if (!d) return null;
    const o = this.stampOptions(d);
    const blocked = this.stampColoursBlocked(d);
    const own = blocked === null && o.colours === 'coloured';
    const hasColours = blocked === null || blocked === 'geometry';
    const clut = ACTIVE_SCREEN_MODE.paletteModel === 'ulaplus64';
    const st = o.showThrough;
    const parts = clut
      ? [{ key: 'ink', on: st.ink }, { key: 'paper', on: st.paper }, { key: 'clut', on: st.bright && st.flash }]
      : [{ key: 'ink', on: st.ink }, { key: 'paper', on: st.paper },
         { key: 'bright', on: st.bright }, { key: 'flash', on: st.flash }];
    const xorBox = !!layer.xorMode;
    let noEffect = false;
    if (o.clearDots === 'overlap' && !own) {
      const mode = PixelDrawRoutine.resolveUserMode(true);
      noEffect = this._overlapClearMode(mode, ZX_SPECTRUM.PIXEL_DEPTH > 1 ? false : xorBox) === null;
    }
    return {
      ownColours: own,
      colours: { visible: hasColours, enabled: blocked === null, geometry: blocked === 'geometry',
                 value: own ? 'coloured' : 'pixels' },
      showThrough: { visible: own, parts },
      clearDots: { visible: true, value: o.clearDots, noEffect },
      convert: { visible: hasColours }
    };
  }

  /**
   * Make a stamp that carries colours a plain Pixels stamp: its colours and
   * cell grid are dropped for good, its dots kept. ONE undo step.
   * @param {Layer} [layer]
   * @returns {boolean} whether anything changed (false if it had no colours)
   */
  convertStampToPixels(layer) {
    const t = this._settingsTarget(layer);
    if (!t) return false;
    const holder = t.fp || t.layer.stamp;
    if (!holder.attrs) return false;
    const opts = LayerManager._readStampOpts({ ...(holder.opts || {}), colours: 'pixels' });

    UndoRedo.beginAction('Stamp to pixels');
    if (t.fp) {
      t.fp.attrs = null;
      t.fp.attrGrid = null;
      t.fp.opts = opts;
      this.moveFloatingPaste(t.fp.x, t.fp.y);
    } else {
      t.layer.stamp = { ...t.layer.stamp, attrs: null, attrGrid: null, opts };
    }
    UndoRedo.endAction();
    EventBus.emit(EVENTS.CANVAS_RENDER);
    return true;
  }

  /**
   * A stamp's settings with every default filled in. `colours` is worked out
   * HERE, when read, because the Map Editor and the tests give a stamp its
   * attrs after it is created.
   * @param {?Object} data - stamp data from getStampData (or a floating paste)
   * @returns {{colours:string, showThrough:Object, clearDots:string, uncoloured:string}}
   */
  stampOptions(data) {
    const o = (data && data.opts) || {};
    const st = o.showThrough || {};
    return {
      colours: o.colours || (data && data.attrs ? 'coloured' : 'pixels'),
      showThrough: { ink: st.ink === true, paper: st.paper === true,
                     bright: st.bright === true, flash: st.flash === true },
      clearDots: o.clearDots || 'transparent',
      // 'rail' = cells with no attributes of their own are drawn with the attribute bar (coloured-font text), 'hole' = not at all
      uncoloured: o.uncoloured === 'rail' ? 'rail' : 'hole'
    };
  }

  /**
   * The stamp's cell grid: the stored one, or the default 8x8 grid the
   * stamp's width and height imply.
   * @param {?Object} data
   * @returns {?{cols, rows, cw, ch, ox, oy}} null if the stamp has no attrs
   */
  stampAttrGrid(data) {
    if (!data || !data.attrs) return null;
    if (data.attrGrid) return data.attrGrid;
    const w = data.w != null ? data.w : data.width;
    const h = data.h != null ? data.h : data.height;
    return { cols: Math.ceil(w / 8), rows: Math.ceil(h / 8), cw: 8, ch: 8, ox: 0, oy: 0 };
  }

  /**
   * True if the stamp places its own colours right now: its setting says
   * coloured, it has attrs, its cells are the same size as the live mode's
   * cells, and the mode has cell colours at all.
   * @param {?Object} data
   * @returns {boolean}
   */
  stampColoured(data) {
    return this.stampColoursBlocked(data) === null &&
      this.stampOptions(data).colours === 'coloured';
  }

  /**
   * True if a stamp's attribute cells can follow this change of shape: a flip
   * always, a quarter turn only where the cells are square (a turned 8x1 cell
   * would be 1x8, which no picture cell is). The service, the Transform panel
   * and the Image menu all ask here.
   * @param {?Object} data
   * @param {string} type - a transformStamp type
   * @returns {boolean}
   */
  attrCellsCanFollow(data, type) {
    if (type === 'flipH' || type === 'flipV') return true;
    const g = this.stampAttrGrid(data);
    return !!g && g.cw === g.ch && (type === 'rotate90CW' || type === 'rotate90CCW');
  }

  /**
   * Why a stamp that has colours cannot place them: null = it can,
   * 'noColours' = the stamp holds none, 'mode' = the screen mode has no
   * cell colours, 'geometry' = its cells are not this mode's size.
   * @param {?Object} data
   * @returns {?string}
   */
  stampColoursBlocked(data) {
    if (!data || !data.attrs) return 'noColours';
    if (!(window.ColorManager && ColorManager.hasCellAttributes && ColorManager.hasCellAttributes())) return 'mode';
    const g = this.stampAttrGrid(data);
    if (g.cw !== ZX_SPECTRUM.CELL_WIDTH || g.ch !== ZX_SPECTRUM.CELL_HEIGHT) return 'geometry';
    return null;
  }

  /**
   * A stamp's data: live from the floating paste while it is the one being
   * dragged, otherwise what it was parked with. The one place that choice is
   * made - stamping, committing and saving the project all read it here.
   * @param {Layer} layer
   * @returns {?{mask, indices, attrs, attrGrid, opts, x, y, w, h, colorSelection}}
   */
  getStampData(layer) {
    const fp = this.floatingPaste;
    if (fp && fp.floatingLayer === layer) {
      return { mask: fp.pixels, indices: fp.indices || null, attrs: fp.attrs || null,
               attrGrid: fp.attrGrid || null, opts: fp.opts || null,
               clearMask: fp.clearMask || null,
               x: fp.x, y: fp.y, w: fp.width, h: fp.height,
               colorSelection: fp.colorSelection };
    }
    if (layer.isStamp && layer.stamp) {
      return layer.stamp;
    }
    return null;
  }

  /** Return the draw target for any stamp operation: the user's active
   *  drawing layer from the Layers panel. ID-anchored — survives reorders
   *  and inserts. Stamps refuse to draw (return null) when no valid drawing
   *  layer is selected. Callers (stampAt / eraseAt / _drawFloatingLayer)
   *  handle null gracefully.
   *  @private */
  _findTargetBelow(stampLayer) {
    const layers = LayerManager.layers;
    const stampIdx = layers.indexOf(stampLayer);

    const drawIdx = LayerManager.activeDrawLayerIndex;
    if (drawIdx >= 1 && drawIdx < stampIdx) {
      const target = layers[drawIdx];
      if (target && !target.isStamp && !target.locked) return target;
    }

    return null;
  }

  /**
   * Draw the stamp onto the floating layer at its current offset.
   *
   * The preview must be the same picture the commit leaves, so it does not
   * reproduce the drawing rules: it SIMULATES the commit's own writes against
   * the layer the stamp would land on (PixelDrawRoutine.simulateCell, same
   * modes stampAt/commitStamp use), composites the stack with that simulated
   * cell substituted (LayerManager.previewCellData), and writes the result
   * into the stamp layer's cell, flagged `xorReplace` so the compositor takes
   * it whole. One path now covers Normal, Ink/Paper Recolour, Pixels Only, the
   * draw mode's XOR and the stamp's own XOR checkbox - they used to be three
   * hand-written previews, and they read "the colour already there" from the
   * target or else the BACKGROUND, skipping every layer in between.
   * @private
   */
  _drawFloatingLayer() {
    // Indexed modes (Phase 13): stamp cells carry palette indices - the
    // stamp's own indices when it was cut/copied in an indexed mode, else
    // the mask painted with the current indexed ink.
    if (ZX_SPECTRUM.PIXEL_DEPTH > 1) {
      this._drawFloatingLayerIndexed();
      return;
    }

    this._drawFloatingLayerClassic();
  }

  /**
   * The classic (1-bit, attribute-cell) stamp preview - see _drawFloatingLayer.
   *
   * The colour selection is read LIVE rather than from the captured
   * `fp.colorSelection`, because the commit reads it live: a re-engaged stamp
   * carried the colours it was created with and previewed something the bake
   * would not produce.
   * @private
   */
  _drawFloatingLayerClassic() {
    const { width, height, x, y, floatingLayer } = this.floatingPaste;
    const colorSelection = (window.ColorManager && ColorManager.getCurrentSelection)
      ? ColorManager.getCurrentSelection()
      : this.floatingPaste.colorSelection;
    const targetLayer = this._findTargetBelow(floatingLayer);
    // With no drawing layer below, a commit would refuse; the preview still
    // has to show something, so it simulates onto the stamp layer itself -
    // whose empty cells seed from the page exactly as a real cell would.
    const writeLayer = targetLayer || floatingLayer;
    const excludeLayer = targetLayer ? floatingLayer : null;

    const CW = ZX_SPECTRUM.CELL_WIDTH;
    const CH = ZX_SPECTRUM.CELL_HEIGHT;
    const startCellX = Math.max(0, ZX_COORDS.pixelToCell(x, y).x);
    const startCellY = Math.max(0, ZX_COORDS.pixelToCell(x, y).y);
    const endCellX = Math.min(ZX_SPECTRUM.GRID_COLS - 1, ZX_COORDS.pixelToCell(x + width - 1, y).x);
    const endCellY = Math.min(ZX_SPECTRUM.GRID_ROWS - 1, ZX_COORDS.pixelToCell(x, y + height - 1).y);

    // The writes the stamp would make, grouped by cell: the SAME plan the
    // placement walks (_forEachStampWrite), mirror copies included, so the
    // preview is the commit.
    const byCell = this._planByCell(this._mirroredStampPlan(floatingLayer, writeLayer));
    this._clearStalePreviewCells(byCell);

    // The stamp's own cells, and any cell only a mirror copy reaches.
    const cells = [];
    for (let cy = startCellY; cy <= endCellY; cy++) {
      for (let cx = startCellX; cx <= endCellX; cx++) cells.push(cy * ZX_SPECTRUM.GRID_COLS + cx);
    }
    for (const key of byCell.keys()) {
      const cx = key % ZX_SPECTRUM.GRID_COLS, cy = Math.floor(key / ZX_SPECTRUM.GRID_COLS);
      if (cx < startCellX || cx > endCellX || cy < startCellY || cy > endCellY) cells.push(key);
    }

    for (const key of cells) {
      const cx = key % ZX_SPECTRUM.GRID_COLS, cy = Math.floor(key / ZX_SPECTRUM.GRID_COLS);
      const fpCell = floatingLayer.getCell(cx, cy);
      if (!fpCell) continue;
      const writes = byCell.get(key) || [];

      if (writes.length === 0) {
        fpCell.xorReplace = false;
        continue;
      }

      const simulated = PixelDrawRoutine.simulateCell(
        writeLayer, cx, cy, writes, colorSelection);
      const composed = LayerManager.previewCellData(
        cx, cy, writeLayer, simulated, excludeLayer);

      fpCell.pixels.set(composed.pixels);
      fpCell.ink = composed.attrs.ink;
      fpCell.paper = composed.attrs.paper;
      fpCell.bright = composed.attrs.bright;
      fpCell.flash = composed.attrs.flash;
      // GigaScreen: the preview is the composite of BOTH screens
      if (fpCell.pixelsB && composed.pixelsB) {
        fpCell.pixelsB.set(composed.pixelsB);
        fpCell.inkB = composed.attrsB.ink;
        fpCell.paperB = composed.attrsB.paper;
        fpCell.brightB = composed.attrsB.bright;
        fpCell.flashB = composed.attrsB.flash;
      }
      fpCell.altered = true;
      // This cell IS the final composite for its position - never OR'd with
      // the layers below (LayerManager._composeCellData's xorReplace check).
      fpCell.xorReplace = true;
      LayerManager.deferCellCompose(cx, cy);
    }
  }

  /**
   * Indexed-mode stamp preview (Phase 13), the indexed half of the classic
   * one: walk the write plan the placement walks (_forEachIndexedStampWrite,
   * the plan _paintIndexedStamp draws), mirror copies included, simulate each
   * cell on the layer the stamp would land on, and write the composite of the
   * stack into the stamp layer's cell. It used to write each pixel's own new
   * index straight into the stamp layer, which shows the commit only where
   * the new index is a colour: where an XOR or Inverse write clears a pixel of
   * an upper layer to the transparency index, the stamp layer's -1 let the
   * pixel's OLD colour show through instead of the layer below it (8 pixels
   * of an XOR "HI" in Layer 2, found 2026-10-26). The composite has no such
   * hole, and Clear dots overlap and the stamp's clear dots come with it.
   * @private
   */
  _drawFloatingLayerIndexed() {
    const fp = this.floatingPaste;
    const floatingLayer = fp.floatingLayer;
    const color = ColorManager.getCurrentSelection();
    const mode = PixelDrawRoutine.resolveUserMode(true);
    const targetLayer = this._findTargetBelow(floatingLayer);
    const writeLayer = targetLayer || floatingLayer;
    const excludeLayer = targetLayer ? floatingLayer : null;
    const plan = [];
    this._forEachIndexedStampWrite(this.getStampData(floatingLayer), color, mode,
      (x, y, sel, m) => plan.push({ x, y, sel, mode: m }));
    const byCell = this._planByCell(PixelDrawRoutine.mirrorWritePlan(plan));
    this._clearStalePreviewCells(byCell);
    for (const [key, writes] of byCell) {
      const cx = key % ZX_SPECTRUM.GRID_COLS, cy = Math.floor(key / ZX_SPECTRUM.GRID_COLS);
      const fpCell = floatingLayer.getCell(cx, cy);
      if (!fpCell || !fpCell.indices) continue;
      const simulated = PixelDrawRoutine.simulateCell(writeLayer, cx, cy, writes, color);
      if (!simulated) continue;
      fpCell.indices.set(LayerManager.previewCellIndices(cx, cy, writeLayer, simulated, excludeLayer));
      fpCell.altered = true;
      LayerManager.deferCellCompose(cx, cy);
    }
  }

  /**
   * The classic stamp's write plan, as the commit will carry it out: _forEachStampWrite's writes with Mirror's copies
   * (PixelDrawRoutine.mirrorWritePlan), as _writeStampInto's draw() calls make them.
   * @private
   */
  _mirroredStampPlan(floatingLayer, writeLayer) {
    const plan = [];
    this._forEachStampWrite(this.getStampData(floatingLayer), floatingLayer, writeLayer,
      (x, y, sel, mode) => plan.push({ x, y, sel, mode }));
    return PixelDrawRoutine.mirrorWritePlan(plan);
  }

  /**
   * A write plan grouped by cell (key cy * GRID_COLS + cx) in the terms simulateCell takes, in plan order.
   * @private
   */
  _planByCell(plan) {
    const CW = ZX_SPECTRUM.CELL_WIDTH;
    const CH = ZX_SPECTRUM.CELL_HEIGHT;
    const byCell = new Map();
    for (const w of plan) {
      const key = Math.floor(w.y / CH) * ZX_SPECTRUM.GRID_COLS + Math.floor(w.x / CW);
      let list = byCell.get(key);
      if (!list) { list = []; byCell.set(key, list); }
      list.push({ localX: w.x % CW, localY: w.y % CH, mode: w.mode, sel: w.sel });
    }
    return byCell;
  }

  /**
   * Mirror copies land outside the stamp's own box, where clearing the box before a redraw (_clearFloatingFootprint)
   * never reaches: clear the cells the last preview drew and this one does not, so a copy left behind by a move, or by
   * Mirror going off, does not stay on the picture.
   * @param {Map<number, Array>} byCell - the cells this preview draws
   * @private
   */
  _clearStalePreviewCells(byCell) {
    const fp = this.floatingPaste;
    const last = fp._previewCells;
    if (last) {
      for (const key of last) {
        if (byCell.has(key)) continue;
        const cx = key % ZX_SPECTRUM.GRID_COLS, cy = Math.floor(key / ZX_SPECTRUM.GRID_COLS);
        const cell = fp.floatingLayer.getCell(cx, cy);
        if (!cell) continue;
        fp.floatingLayer.clearCell(cx, cy);
        cell.xorReplace = false;
        LayerManager.deferCellCompose(cx, cy);
      }
    }
    fp._previewCells = new Set(byCell.keys());
  }

  // ─── Clipboard ────────────────────────────────────────────────────────────

  /**
   * Check if clipboard has content
   * @returns {boolean}
   */
  hasClipboard() {
    return this.clipboard !== null;
  }

  /**
   * Get clipboard dimensions
   * @returns {Object|null} { width, height } or null
   */
  getClipboardSize() {
    if (!this.clipboard) return null;
    return {
      width: this.clipboard.width,
      height: this.clipboard.height
    };
  }

  /**
   * Select all (entire canvas)
   */
  selectAll() {
    this.setSelection({
      x: 0,
      y: 0,
      width: ZX_SPECTRUM.WIDTH,
      height: ZX_SPECTRUM.HEIGHT
    });
  }


  /**
   * Move selection by delta
   * @param {number} dx - Delta X
   * @param {number} dy - Delta Y
   */
  moveSelection(dx, dy) {
    if (!this.selection) return;

    const newX = Helpers.clamp(this.selection.x + dx, 0, ZX_SPECTRUM.WIDTH - this.selection.width);
    const newY = Helpers.clamp(this.selection.y + dy, 0, ZX_SPECTRUM.HEIGHT - this.selection.height);

    this.setSelection({
      x: newX,
      y: newY,
      width: this.selection.width,
      height: this.selection.height,
      mask: this.selection.mask
    });
  }
}

window.SelectionService = new SelectionServiceClass();

Logger.debug('SelectionService', 'Selection service loaded');

})(); // End IIFE
