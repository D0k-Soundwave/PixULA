'use strict';
(function() {

/**
 * Undo/Redo Manager — snapshot-based.
 *
 * Each entry is a complete snapshot of all drawing layers + the floating
 * paste state + the active selection (rectangle and shape mask), captured at the START of
 * the user-visible action. Undo restores that snapshot; redo restores the
 * snapshot taken at the moment undo was pressed.
 *
 * SIZE. Snapshots store each layer's grid as flat typed arrays rather than in
 * the live per-cell object shape, and an entry keeps only the layers its action
 * actually changed (see LayerManager.packAttributeData / dropUnchangedLayers).
 * Measured 2026-08-07: a one-layer stroke is 8,448 B at STANDARD_ULA and
 * 212,480 B at LAYER2_640, the largest mode. The history is bounded twice —
 * maxStates entries (Preferences > Undo steps, DEFAULT_UNDO_LIMIT to start)
 * and MAX_HISTORY_BYTES — because an action that
 * touches every layer costs 32x one that touches a single layer.
 *
 * Public API:
 *   beginAction(label)  — capture before-snapshot, open an action
 *   endAction()         — close action, push entry, clear redo stack
 *   cancelAction()      — discard the open action without pushing
 *   undo()              — restore previous state (silent no-op if stack empty)
 *   redo()              — restore next state (silent no-op if stack empty)
 *   canUndo()/canRedo() — boolean
 *   clear()             — drop all history
 *
 * Backward-compat shims (unchanged callsites in tools and services):
 *   beginBatch()/endBatch()  — alias for beginAction/endAction
 *   captureState(_)          — no-op (legacy cell-level hook)
 *   pushLayerCreate/pushLayerDelete/pushLayerMerge/pushEntry/push — no-op
 */

class UndoRedoManagerClass {
  constructor() {
    this.undoStack = [];
    this.redoStack = [];
    this.maxStates = ZX_SPECTRUM.DEFAULT_UNDO_LIMIT;
    this._actionDepth = 0;
    this._pendingBefore = null;
    this._pendingLabel = null;
  }

  /**
   * Read the stored depth (Preferences > Undo steps). Anything outside the
   * range is ignored and the default stays. Prunes after loading, in case
   * steps were made before the stored value arrived.
   * @returns {Promise<void>}
   */
  initialize() {
    Logger.info('UndoRedo', `Initialized with max ${this.maxStates} states`);
    return Promise.resolve(Storage.get('pref.undoLimit')).then(limit => {
      if (limit && Validators.isValidUndoLimit(limit)) {
        this.maxStates = limit;
        this._pruneStack();
        this._updateState();
      }
    }).catch((e) => Logger.warn('UndoRedo', `Undo limit not read: ${e && e.message}`));
  }

  // ─── Action API ──────────────────────────────────────────────────────────

  /**
   * Open an action and capture the before-snapshot.
   * Re-entrant calls increment depth and DO NOT take a fresh snapshot —
   * only the outermost call matters. Pair every beginAction with exactly
   * one endAction (or cancelAction).
   * @param {string} [label] - Optional human-readable label
   */
  beginAction(label = null) {
    if (this._actionDepth === 0) {
      this._pendingBefore = this._captureSnapshot();
      this._pendingLabel = label;
    }
    this._actionDepth++;
  }

  /**
   * Close the current action. Pushes a new entry to the undo stack and
   * clears the redo stack. No-op if state is identical to the before-snapshot.
   */
  endAction() {
    if (this._actionDepth === 0) {
      Logger.warn('UndoRedo', 'endAction called with no open action');
      return;
    }
    this._actionDepth--;
    if (this._actionDepth > 0) return; // nested; only outermost commits

    if (this._pendingBefore) {
      /*
       * Now - and only now - we know what the action touched, so the grids of
       * layers it left alone can go. beginAction runs before the action and
       * cannot know; a snapshot that kept every layer regardless cost 32x more
       * than a one-layer stroke needs (M, 2026-08-07: 6.5 MB against 212 KB at
       * LAYER2_640 with 32 layers).
       */
      this._dropUnchangedGrids(this._pendingBefore);

      this.undoStack.push({
        timestamp: Date.now(),
        label: this._pendingLabel,
        before: this._pendingBefore,
        shown: this._shownFrames()
      });
      this._pruneStack();
      this.redoStack = [];
    }
    this._pendingBefore = null;
    this._pendingLabel = null;
    this._updateState();
  }

  /**
   * Discard the current action without pushing an entry.
   * Use when an action begins but produces no change (e.g. tool drag with no movement).
   */
  cancelAction() {
    if (this._actionDepth === 0) return;
    this._actionDepth--;
    if (this._actionDepth > 0) return;
    this._pendingBefore = null;
    this._pendingLabel = null;
  }

  /**
   * Put the picture back as it was and discard the current action.
   *
   * cancelAction()'s sibling, and the difference matters: cancelAction drops
   * the HISTORY ENTRY and leaves the pixels where they are, which is right for
   * an action that turned out to change nothing. This one is for an action that
   * changed something it should never have been allowed to change — the palm
   * stroke the OS retracts with a pointercancel — where leaving the marks and
   * merely refusing to record them would be the worst of both: a mark on the
   * picture that Undo cannot reach.
   *
   * Nested calls behave as cancelAction does: only the outermost reverts,
   * because only the outermost holds the before-snapshot.
   *
   * @returns {boolean} true when the picture was actually rolled back
   */
  revertAction() {
    if (this._actionDepth === 0) return false;
    this._actionDepth--;
    if (this._actionDepth > 0) return false;

    const before = this._pendingBefore;
    this._pendingBefore = null;
    this._pendingLabel = null;
    if (!before) return false;

    this._restoreSnapshot(before);
    this._updateState();
    return true;
  }

  /**
   * The newest entry on the undo stack, or null. An IDENTITY token, not a
   * count: a caller asking "did my action land an entry" cannot use the stack
   * DEPTH, because endAction prunes (_pruneStack shifts the oldest off once the
   * limit is reached), so at a full stack a push leaves the length unchanged.
   * @returns {Object|null}
   */
  peekLast() {
    return this.undoStack.length ? this.undoStack[this.undoStack.length - 1] : null;
  }

  /**
   * Undo the newest entry and DELETE it — no redo counterpart.
   *
   * undo()'s sibling for a change that should never have been recorded at all:
   * the palm stroke the OS retracts. Plain undo() would push the palm's marks
   * onto the redo stack, so Redo would light up out of nowhere and Ctrl+Y would
   * re-apply exactly what the platform just decided was never intentional.
   * @returns {boolean} true when something was rolled back
   */
  revertLast() {
    if (this.undoStack.length === 0) return false;
    const entry = this.undoStack.pop();
    this._restoreSnapshot(entry.before);
    this._updateState();
    return true;
  }

  /**
   * Let an entry also put back the map elements (Edit > Find Map Element) as they were before it. Only the steps that replace the
   * picture carry them - opening a file, New Picture from Selection - because Accept and Delete of an element are not undo steps
   * (owner decision): an ordinary stroke must never bring back or take away an element. The list is shared, not copied: element
   * objects are never changed in place, and one picture's list is bounded by MapCodec.MAX_JSON_BYTES.
   * @param {Object} entry - the entry the step landed (peekLast() right after it)
   * @param {Object[]} list - MapService.elements as it was before the step
   */
  attachMapElements(entry, list) {
    if (!entry || entry !== this.peekLast() || !entry.before || !Array.isArray(list)) return;
    entry.before.mapElements = list.slice();
  }

  /** True if currently inside an open action. */
  isActionOpen() {
    return this._actionDepth > 0;
  }

  // ─── Undo / Redo ─────────────────────────────────────────────────────────

  /**
   * Undo the last action. Silent no-op if stack is empty —
   * never replays old state when there is nothing left to undo.
   */
  undo() {
    if (this.undoStack.length === 0) return;
    if (this._actionDepth > 0) {
      Logger.warn('UndoRedo', 'undo() called while an action is open — auto-cancelling');
      this.cancelAction();
    }

    const entry = this.undoStack.pop();
    // First show, in every animation, the frame the step was made on: the
    // entry keeps only the grids its action changed and trusts the live layers
    // for the rest, which holds only while that frame is live.
    if (window.AnimationService) AnimationService.alignTo(entry.before.animation, entry.shown);
    const currentSnapshot = this._captureSnapshot(entry.before);
    const counterpart = { timestamp: entry.timestamp, label: entry.label,
                          before: currentSnapshot };
    this.redoStack.push(counterpart);

    this._restoreSnapshot(entry.before);
    counterpart.shown = this._shownFrames();

    // Trim the counterpart AFTER the restore, which is the first moment we can
    // tell what this undo actually changed. Without it a redo entry is a full
    // snapshot of every layer however small the action was, so undoing a long
    // run of cheap one-layer strokes would convert a 106 MB undo stack into a
    // 3.4 GB redo stack (C, at LAYER2_640 with 32 layers) - and the budget in
    // _pruneStack never sees the redo side.
    this._dropUnchangedFrom(counterpart);

    this._updateState();
    EventBus.emit(EVENTS.HISTORY_UNDO);
  }

  /** The frame each animation shows as a step ends, for AnimationService.alignTo. @private */
  _shownFrames() {
    return window.AnimationService && AnimationService.shownFrames ? AnimationService.shownFrames() : null;
  }

  /**
   * Redo the last undone action. Silent no-op if redo stack is empty.
   */
  redo() {
    if (this.redoStack.length === 0) return;
    if (this._actionDepth > 0) {
      Logger.warn('UndoRedo', 'redo() called while an action is open — auto-cancelling');
      this.cancelAction();
    }

    const entry = this.redoStack.pop();
    if (window.AnimationService) AnimationService.alignTo(entry.before.animation, entry.shown);   // see undo()
    const currentSnapshot = this._captureSnapshot(entry.before);
    const counterpart = { timestamp: entry.timestamp, label: entry.label,
                          before: currentSnapshot };
    this.undoStack.push(counterpart);

    this._restoreSnapshot(entry.before);
    counterpart.shown = this._shownFrames();
    this._dropUnchangedFrom(counterpart);   // see undo(): same reason
    // The depth can be lowered while steps wait on the redo side (Preferences >
    // Undo steps), so a redo must hold the undo side to it as a new step does.
    this._pruneStack();
    this._updateState();
    EventBus.emit(EVENTS.HISTORY_REDO);
  }

  canUndo() { return this.undoStack.length > 0; }
  canRedo() { return this.redoStack.length > 0; }

  /** Drop all history. Called by file-new flows. */
  clear() {
    this.undoStack = [];
    this.redoStack = [];
    this._actionDepth = 0;
    this._pendingBefore = null;
    this._pendingLabel = null;
    this._updateState();
  }

  getUndoCount() { return this.undoStack.length; }
  getRedoCount() { return this.redoStack.length; }

  /** How many steps Undo keeps at most (the byte budget may keep fewer). */
  getMaxStates() { return this.maxStates; }

  /**
   * Set the undo depth (Preferences > Undo steps) and store it for the next
   * visit. Applies at once: a lower depth drops the oldest steps straight
   * away, not at the next action. Redo is left alone, as pruning always has.
   * @param {number} limit - whole number, ZX_SPECTRUM.MIN_UNDO_LIMIT..MAX_UNDO_LIMIT
   * @returns {Promise<boolean>} true once stored; false when refused or the
   *   write failed (the depth still applies for this session then)
   */
  setMaxStates(limit) {
    if (!Validators.isValidUndoLimit(limit)) return Promise.resolve(false);
    this.maxStates = limit;
    this._pruneStack();
    this._updateState();
    return Promise.resolve(Storage.set('pref.undoLimit', limit))
      .then(() => true)
      .catch((e) => {
        Logger.warn('UndoRedo', `Undo limit not stored: ${e && e.message}`);
        return false;
      });
  }

  // ─── Snapshot capture / restore ──────────────────────────────────────────

  /**
   * Capture the complete app state at this moment.
   * Since Phase 12a the snapshot also carries the active screen mode, the
   * ULAplus palette registers and the background layer's grid, so one Undo
   * across a mode switch restores the previous mode AND content. Phase 12b
   * added the Timex hi-res colour scheme (layer gigaScreen tags ride inside
   * the layer states).
   *
   * `restoring` is the snapshot about to be restored, when this is the
   * counterpart undo/redo pushes onto the opposite stack. A grid that
   * snapshot leaves out (null: the step never touched it) is one the restore
   * will not change either, so it is left out here too instead of packed
   * and compared only to be dropped: undo and redo in a 32-layer LAYER2_640
   * document took 70-80 ms doing that (measured 2026-09-28). A mode change
   * rebuilds every grid, so it always takes them all.
   * @param {?Object} [restoring]
   * @returns {Object} { screenModeId, ulaplusRegisters, timexHiresInk, background, layers, floatingPaste, selection }
   * @private
   */
  _captureSnapshot(restoring = null) {
    const snap = {
      screenModeId: window.ACTIVE_SCREEN_MODE ? ACTIVE_SCREEN_MODE.id : null,
      // Register files: null is a REAL state (pristine defaults) and must
      // restore as null, or an action that seeds a palette from pristine
      // (mode-switch seeding, a .pal import) survives its own undo.
      ulaplusRegisters: null,
      nextRegisters: null,
      paletteSlots: null,
      timexHiresInk: null,
      timexHiresInkB: null,
      background: null,
      layers: null,
      floatingPaste: null,
      selection: null
    };
    // Which palette slot is live (Batch 6 part 6A). References only: a stored slot file is never
    // changed in place, so sharing them costs nothing and cannot go stale.
    if (window.ColorManager && typeof ColorManager.getPaletteSlotState === 'function') {
      snap.paletteSlots = ColorManager.getPaletteSlotState();
    }
    if (window.ColorManager && ColorManager.ulaplusRegisters) {
      snap.ulaplusRegisters = Array.from(ColorManager.ulaplusRegisters);
    }
    // Phase 13: the Next RGB333 register file (document state in rgb333 modes)
    if (window.ColorManager && ColorManager.nextRegisters) {
      snap.nextRegisters = Array.from(ColorManager.nextRegisters);
    }
    if (window.ColorManager && typeof ColorManager.getTimexHiresInk === 'function') {
      snap.timexHiresInk = ColorManager.getTimexHiresInk();
    }
    // The hi-res pair's screen B scheme
    if (window.ColorManager && typeof ColorManager.getTimexHiresInkB === 'function') {
      snap.timexHiresInkB = ColorManager.getTimexHiresInkB();
    }
    if (window.LayerManager) {
      const partial = restoring && restoring.layers &&
        restoring.screenModeId === snap.screenModeId;
      const skip = partial
        ? new Set(restoring.layers.layers.filter(l => l.attributeData === null).map(l => l.id))
        : null;
      snap.layers = LayerManager.captureAllLayersState(skip);
      const bg = LayerManager.getBackgroundLayer();
      if (bg && !(partial && !restoring.background)) snap.background = bg.packAttributeData();
    }
    // The animations' structure: frames are immutable, so this is a copy of references.
    if (window.AnimationService) snap.animation = AnimationService.captureState();
    // The counterpart of a step that carries the map elements carries them too, so redo puts them back as undo found them
    if (restoring && restoring.mapElements && window.MapService) snap.mapElements = MapService.elements.slice();
    if (window.SelectionService) {
      if (typeof SelectionService.captureFloatingState === 'function') {
        snap.floatingPaste = SelectionService.captureFloatingState();
      }
      // The mask is what makes a freehand or ellipse selection that shape
      // rather than its bounding box, so it travels too, bit-packed.
      const sel = SelectionService.getSelection();
      snap.selection = sel ? {
        x: sel.x, y: sel.y, width: sel.width, height: sel.height,
        mask: UndoRedoManagerClass.packMask(sel.mask)
      } : null;
    }
    return snap;
  }

  /**
   * Restore the complete app state from a snapshot.
   * Mode first (raw, no conversion — the layer data that follows already
   * matches the snapshot's geometry), then palette, then content.
   * @private
   */
  _restoreSnapshot(snap) {
    if (!snap) return;
    if (snap.screenModeId && window.ScreenModeService
        && snap.screenModeId !== ACTIVE_SCREEN_MODE.id) {
      ScreenModeService.applyModeRaw(snap.screenModeId);
    }
    if (window.ColorManager && snap.paletteSlots
        && typeof ColorManager.setPaletteSlotState === 'function') {
      ColorManager.setPaletteSlotState(snap.paletteSlots);
    }
    if (window.ColorManager && 'ulaplusRegisters' in snap
        && typeof ColorManager.setUlaplusRegisters === 'function') {
      // null restores the pristine-defaults state (see _captureSnapshot)
      ColorManager.setUlaplusRegisters(snap.ulaplusRegisters);
    }
    if (window.ColorManager && 'nextRegisters' in snap
        && typeof ColorManager.setNextRegisters === 'function') {
      ColorManager.setNextRegisters(snap.nextRegisters);
    }
    if (window.ColorManager && snap.timexHiresInk !== null
        && snap.timexHiresInk !== undefined
        && typeof ColorManager.setTimexHiresInk === 'function') {
      ColorManager.setTimexHiresInk(snap.timexHiresInk);
    }
    if (window.ColorManager && snap.timexHiresInkB !== null
        && snap.timexHiresInkB !== undefined
        && typeof ColorManager.setTimexHiresInkB === 'function') {
      ColorManager.setTimexHiresInkB(snap.timexHiresInkB);
    }
    if (snap.layers && window.LayerManager) {
      // Background first — restoreAllLayersState ends with a full
      // recompose, which must already see the restored background.
      if (snap.background) {
        const bg = LayerManager.getBackgroundLayer();
        if (bg) bg.restoreAttributeData(snap.background);
      }
      LayerManager.restoreAllLayersState(snap.layers);
    }
    if (snap.animation && window.AnimationService) AnimationService.restoreState(snap.animation);
    if (snap.mapElements && window.MapService) MapService.restoreElements(snap.mapElements);
    if (window.SelectionService) {
      if (typeof SelectionService.restoreFloatingState === 'function') {
        SelectionService.restoreFloatingState(snap.floatingPaste);
      }
      // Set selection without triggering side effects beyond the canvas re-render
      if (snap.selection) {
        SelectionService.setSelection({
          ...snap.selection,
          mask: UndoRedoManagerClass.unpackMask(snap.selection.mask)
        });
      } else {
        SelectionService.clear();
      }
    }
    if (window.CanvasSystem) {
      if (typeof LayerManager.flushPendingCompose === 'function') {
        LayerManager.flushPendingCompose();
      }
      CanvasSystem.requestRender();
    }
  }

  /**
   * Prune the history on TWO limits: a count, and a byte budget.
   *
   * The count alone is the wrong lever, because entries are not the same size.
   * A stroke on one layer keeps one grid; an action that touches every layer -
   * a mode switch, a transform over a multi-layer selection - keeps them all.
   * [M] 2026-08-07 at LAYER2_640 with 32 layers: 212,480 B for the first,
   * 6,799,360 B for the second, a 32x spread. [C] So 500 entries is ~101 MB of
   * ordinary drawing but ~3.2 GB if every one of them were an all-layer action.
   *
   * The budget bounds that. Depth is what the artist asked for and is honoured
   * wherever it is affordable; the budget only bites on the pathological
   * sequence, and bites oldest-first, which is the end of the history nobody
   * reaches for.
   * @private
   */
  /**
   * Drop the grids in an entry that match the CURRENT document.
   *
   * The same trimming endAction does, applied to the counterpart entry undo
   * and redo push onto the opposite stack. Those are captured before the
   * restore, so they can only be trimmed after it - at which point "unchanged"
   * means "this step did not touch that layer", which is exactly what we want
   * to stop storing.
   * @private
   */
  _dropUnchangedFrom(entry) {
    if (!entry || !entry.before) return;
    this._dropUnchangedGrids(entry.before);
    // The cached size is stale once grids have gone
    delete entry._bytes;
  }

  /**
   * Leave out of a snapshot every grid the document still holds unchanged.
   *
   * Not when the step changed the screen mode: going back switches the mode
   * first, and that empties every grid, so there is no live layer left to
   * reuse however alike the two modes' cells are (Standard and ULAplus).
   *
   * The background is compared separately, because it is snapshotted outside
   * the layer list.
   * @private
   */
  _dropUnchangedGrids(before) {
    if (!window.LayerManager) return;
    if (before.screenModeId && before.screenModeId !== ACTIVE_SCREEN_MODE.id) return;

    LayerManager.dropUnchangedLayers(before.layers);

    const bg = LayerManager.getBackgroundLayer();
    if (bg && before.background && bg.matchesPacked(before.background)) before.background = null;
  }

  _pruneStack() {
    while (this.undoStack.length > this.maxStates) {
      this.undoStack.shift();
    }

    let total = 0;
    for (const entry of this.undoStack) total += UndoRedoManagerClass.entryBytes(entry);

    // Never drop below a usable history, however large single entries are:
    // a budget that could prune to nothing would make undo unreliable exactly
    // when the document is biggest.
    while (total > UndoRedoManagerClass.MAX_HISTORY_BYTES &&
           this.undoStack.length > UndoRedoManagerClass.MIN_HISTORY_ENTRIES) {
      total -= UndoRedoManagerClass.entryBytes(this.undoStack.shift());
    }
  }

  _updateState() {
    StateManager.setMultiple({
      'history.canUndo': this.canUndo(),
      'history.canRedo': this.canRedo(),
      'history.undoCount': this.undoStack.length,
      'history.redoCount': this.redoStack.length
    });
  }

  // ─── Backward-compat shims ───────────────────────────────────────────────
  // These exist so the rest of the codebase can keep using the old names
  // without churn. They all map onto the action API above (or no-op for
  // calls that the snapshot system makes redundant).

  beginBatch(label = null) { this.beginAction(label); }
  endBatch()                { this.endAction(); }

  /**
   * Legacy cell-level capture hook. The snapshot system makes this redundant —
   * undo state is captured at action boundaries, not per draw. Calls are
   * accepted but ignored.
   */
  captureState(_state) { /* no-op */ }

  /**
   * Legacy push hook used by I/O formats with `{type: 'layerReplace', ...}`.
   * Equivalent under the snapshot system: the caller should wrap its work
   * in beginAction/endAction. We accept the call but do nothing — the I/O
   * sites have been updated to use the action API directly.
   */
  push(_op) { /* no-op */ }
  pushEntry(_type, _data) { /* no-op */ }
  pushLayerCreate(_layerId, _createdIndex) { /* no-op */ }
  pushLayerDelete(_layerState, _deletedIndex) { /* no-op */ }
  pushLayerMerge(_before, _after) { /* no-op */ }
}

/**
 * How much memory the undo history may hold, across all entries.
 *
 * [C] 256 MB. The reference point is the largest document the app can make:
 * LAYER2_640 with 32 layers is 6,799,360 B if an action touches every one of
 * them (M, 2026-08-07), so the budget holds ~37 of those, or ~1,200 ordinary
 * one-layer strokes at that mode, or the full 500 many times over at any
 * classic mode (8,448 B an entry). It is a ceiling on the pathological case,
 * not a limit anyone drawing will meet.
 *
 * Chosen against what a browser tab can carry rather than what the artwork
 * needs: 256 MB is large enough to be invisible in normal work and small
 * enough that a tab holding it is not the reason a machine starts swapping.
 */
UndoRedoManagerClass.MAX_HISTORY_BYTES = 256 * 1024 * 1024;

/**
 * The floor the byte budget may never prune past.
 *
 * [A] Ten. A budget that could empty the history would make undo unreliable
 * exactly when the document is largest, which is when the artist most needs
 * it. Ten steps back is the least that still feels like an undo history.
 */
UndoRedoManagerClass.MIN_HISTORY_ENTRIES = 10;

/**
 * Roughly what an entry occupies, summed over its packed typed arrays.
 *
 * Counts the grids, which are the only part big enough to matter - the
 * scalars, names and register files are a few hundred bytes beside a
 * 212 KB layer. Cached on the entry: pruning walks the whole stack, and the
 * packed arrays never change once an entry is pushed.
 * @param {Object} entry
 * @returns {number}
 */
UndoRedoManagerClass.entryBytes = function(entry) {
    if (!entry) return 0;
    if (entry._bytes !== undefined) return entry._bytes;

    const gridBytes = (g) => {
        if (!g) return 0;
        let n = 0;
        for (const key of LayerManagerClass.PACKED_KEYS) {
            if (g[key]) n += g[key].byteLength;
        }
        return n;
    };

    let total = gridBytes(entry.before && entry.before.background);
    const selMask = entry.before && entry.before.selection && entry.before.selection.mask;
    if (selMask) total += selMask.bits.byteLength;
    const layers = entry.before && entry.before.layers && entry.before.layers.layers;
    if (Array.isArray(layers)) {
        for (const state of layers) total += gridBytes(state.attributeData);
    }

    entry._bytes = total;
    return total;
};

/**
 * Pack a selection's bool[][] mask to one bit per pixel for a snapshot.
 *
 * Packing rather than keeping the live array: the history must not share the
 * object the selection holds, and a bool[][] is one JS array slot per pixel
 * where this is a bit - 20,480 B at LAYER2_640's 640x256 [C: 640*256/8]. The
 * row and column counts are the MASK's own, not the selection's, because
 * setSelection clips width/height at the canvas edge and keeps the mask whole.
 * @param {boolean[][]|null} mask
 * @returns {{rows:number, cols:number, bits:Uint8Array}|null} null for a rectangle
 */
UndoRedoManagerClass.packMask = function(mask) {
    if (!mask || !mask.length) return null;
    const rows = mask.length;
    const cols = mask[0].length;
    const bits = new Uint8Array(Math.ceil(rows * cols / 8));
    let i = 0;
    for (let y = 0; y < rows; y++) {
        const row = mask[y];
        for (let x = 0; x < cols; x++, i++) {
            if (row[x]) bits[i >> 3] |= 0x80 >> (i & 7);
        }
    }
    return { rows, cols, bits };
};

/**
 * Rebuild a fresh bool[][] from a packMask() result.
 * @param {{rows:number, cols:number, bits:Uint8Array}|null} packed
 * @returns {boolean[][]|null}
 */
UndoRedoManagerClass.unpackMask = function(packed) {
    if (!packed) return null;
    const { rows, cols, bits } = packed;
    const mask = new Array(rows);
    let i = 0;
    for (let y = 0; y < rows; y++) {
        const row = new Array(cols);
        for (let x = 0; x < cols; x++, i++) row[x] = (bits[i >> 3] & (0x80 >> (i & 7))) !== 0;
        mask[y] = row;
    }
    return mask;
};

window.UndoRedo = new UndoRedoManagerClass();
window.UndoRedoService = window.UndoRedo; // Alias for I/O system

Logger.debug('UndoRedo', 'Snapshot-based undo/redo loaded');

})();
