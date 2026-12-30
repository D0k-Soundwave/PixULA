'use strict';
(function() {

/**
 * File Manager
 *
 * Unified interface for file operations:
 * - New file
 * - Open file (auto-detect format)
 * - Save/Save As
 * - Export to various formats
 * - Unsaved changes tracking
 */
class FileManagerClass {
  constructor() {
    this.currentFilename = null;
    this.hasUnsavedChanges = false;
    // The handle from the last successful native Save/Save As - lets a
    // repeat Ctrl+S write straight back to it with NO dialog at all, the
    // same way any desktop app's Save behaves after the first Save As.
    // Session-only: never persisted, so a reload always asks once again.
    this._fileHandle = null;
    this._boundHandlers = {};
    this._pasting = false;   // a pasted picture is being read or its options are open
  }

  /**
   * Initialize file manager
   */
  initialize() {
    // Initialize format handlers
    FormatRegistry.initialize();
    SCRFormat.initialize();
    MulticolorFormat.initialize();
    TimexFormat.initialize();
    GigascreenFormat.initialize();
    CtileFormat.initialize();
    PNGFormat.initialize();
    JPGFormat.initialize();
    BMPFormat.initialize();
    GIFFormat.initialize();
    ZEDFormat.initialize();
    SEVFormat.initialize();
    TAPFormat.initialize();
    SNAFormat.initialize();
    TZXFormat.initialize();
    DevFormat.initialize();
    MapFormat.initialize();
    ZXMFormat.initialize();
    FontFormat.initialize();
    NXIFormat.initialize();
    NextPaletteFormat.initialize();
    SpriteFormat.initialize();
    PresetFormat.initialize();

    // Track canvas modifications
    this._boundHandlers.onModified = this._onCanvasModified.bind(this);
    EventBus.on(EVENTS.CANVAS_DIRTY, this._boundHandlers.onModified);
    EventBus.on(EVENTS.PIXEL_BATCH_END, this._boundHandlers.onModified);

    // Handle keyboard shortcuts
    EventBus.on(EVENTS.SHORTCUT_NEW, () => this.newFile());
    EventBus.on(EVENTS.SHORTCUT_OPEN, () => this.openFile());
    EventBus.on(EVENTS.SHORTCUT_SAVE, () => this.save());

    this._initSystemPaste();

    Logger.info('FileManager', 'Initialized');
  }

  // ── System clipboard paste (Phase 7 QW1) ──────────────────────────────────

  /**
   * Listen for native 'paste' events on the app window AND the canvas
   * iframe's window (keyboard focus usually lives there). The paste event
   * carries the clipboard payload with no permission prompt — it works on
   * file:// — but only fires for a real user paste gesture that was not
   * default-prevented, so InputHandler deliberately lets Ctrl+V fall
   * through when the internal clipboard is empty.
   * @private
   */
  _initSystemPaste() {
    const onPaste = (e) => {
      // Text fields keep their normal paste behaviour
      if (e.target && e.target.closest &&
          e.target.closest('input, textarea, [contenteditable="true"]')) return;
      // Internal clipboard wins (InputHandler normally intercepts Ctrl+V
      // before this fires; this guard covers e.g. the browser's Edit menu)
      if (SelectionService.hasClipboard()) return;

      const items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      for (const item of items) {
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          e.preventDefault();
          this._importImageBlobAsStamp(item.getAsFile());
          return;
        }
      }
    };

    window.addEventListener('paste', onPaste);
    CanvasSystem.onReady(() => {
      const doc = CanvasSystem.getIframeDocument();
      if (doc && doc.defaultView) doc.defaultView.addEventListener('paste', onPaste);
    });
  }

  /**
   * Async system-clipboard read for pastes with no keyboard gesture
   * (menu Edit>Paste, context menu). Feature-detected: requires
   * navigator.clipboard.read(), which prompts for the clipboard-read
   * permission — on file:// some browsers deny it outright, which lands
   * in the catch below; the Ctrl+V paste-event path is the reliable one.
   * @returns {Promise<boolean>} True if an image was pasted
   */
  async pasteFromSystemClipboard() {
    if (!navigator.clipboard || typeof navigator.clipboard.read !== 'function') {
      Logger.warn('FileManager', 'navigator.clipboard.read not available');
      return false;
    }
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imageType = item.types.find(t => t.startsWith('image/'));
        if (imageType) {
          const blob = await item.getType(imageType);
          return await this._importImageBlobAsStamp(blob);
        }
      }
      Logger.info('FileManager', 'No image on the system clipboard');
    } catch (error) {
      // Permission denied (common on file://) or empty/unreadable clipboard
      Logger.warn('FileManager', `System clipboard read failed: ${error.message}`);
    }
    return false;
  }

  /**
   * A picture from another program: the Import dialog, then a stamp in its own colours that floats over the picture
   * already there (opening a file replaces it instead).
   * @param {Blob} blob
   * @returns {Promise<boolean>} true if a stamp was made
   * @private
   */
  async _importImageBlobAsStamp(blob) {
    // One at a time: a second Ctrl+V while the options are open would wait behind them
    if (!blob || this._pasting || Dialog.isOpen('import-conversion')) return false;
    this._pasting = true;
    try {
      return await this._pastePicture(blob);
    } finally {
      this._pasting = false;
    }
  }

  /** The paste itself; see _importImageBlobAsStamp. @private */
  async _pastePicture(blob) {
    const sel = SelectionService.hasSelection() ? SelectionService.getSelection() : null;
    const options = await ImportDialog.show(await blob.arrayBuffer(), blob.type, { x: sel ? sel.x : 0, y: sel ? sel.y : 0 });
    if (options === null) return false;

    const stamp = await PNGFormat.pictureStamp(blob, options);
    if (!stamp) {
      EventBus.emit(EVENTS.FILE_ERROR, { message: stamp === undefined
        ? this._t('msg.pasteFailed', 'Could not read an image from the clipboard.')
        : this._t('msg.pasteNothing', 'No part of the picture is on the screen, so nothing was pasted.') });
      return false;
    }

    SelectionService.startFloatingPasteFromMask(
      stamp.mask, stamp.width, stamp.height, stamp.x, stamp.y, 'Paste', null, 'none', stamp.opts, null, null, stamp
    );
    if (!SelectionService.isFloating()) {
      EventBus.emit(EVENTS.FILE_ERROR, { message: this._t('msg.layerLimit', 'Maximum layer limit reached') });
      return false;
    }
    SelectionService.clear();
    CanvasSystem.requestRender();
    Logger.info('FileManager', `System clipboard image pasted (${stamp.width}x${stamp.height})`);
    return true;
  }

  /**
   * Translate a key with a fallback for the phases before I18n is ported.
   * @param {string} key - i18n key
   * @param {string} fallback - English fallback text
   * @param {Object} [params] - Interpolation params
   * @returns {string}
   * @private
   */
  _t(key, fallback, params) {
    return window.I18n ? I18n.t(key, params) : fallback;
  }

  /**
   * Map elements (Edit > Find Map Element) belong to the picture they were found in. Before the picture is replaced, ask whether they can be
   * abandoned (ZX Paintbrush does the same); the caller clears them only once the replacement has really happened.
   * Before the picture is replaced: ONE question covering unsaved work and the map elements (never two in a row), clearing nothing.
   * @returns {Promise<boolean>} true to go ahead
   */
  async _confirmReplace() {
    const n = window.MapService ? MapService.elements.length : 0;
    if (this.hasUnsavedChanges && n) {
      return confirm(Helpers.localizedPlural('plural.confirmDiscardWithElements', n,
        'one: You have unsaved changes, and this picture has {n} map element. Discard them all? | other: You have unsaved changes, and this picture has {n} map elements. Discard them all?'));
    }
    if (this.hasUnsavedChanges) return this._confirmDiscard();
    return this._askDropElements();
  }

  /** Ask whether the picture's map elements can be abandoned, WITHOUT clearing them (a cancelled or failed Open must lose nothing). @returns {boolean} */
  _askDropElements() {
    const n = window.MapService ? MapService.elements.length : 0;
    if (!n) return true;
    return confirm(Helpers.localizedPlural('plural.confirmDropElements', n,
      'one: This picture has {n} map element. Abandon it? | other: This picture has {n} map elements. Abandon them?'));
  }

  /**
   * Create a new file
   * @returns {Promise<boolean>} True if new file created
   */
  async newFile() {
    if (!(await this._confirmReplace())) return false;
    if (window.MapService) MapService.clearElements();

    // New always produces a blank canvas with no further prompts, mirroring a
    // fresh page reload — Paper White, Ink Black. WHITE_PAPER is the
    // conventional non-bright white background.
    const WHITE_PAPER = 7;

    // Switch to the artist's preferred default screen mode (Preferences >
    // New document screen type) FIRST, so every reset step below builds at
    // the right geometry. applyModeRaw is the conversion-free restore path —
    // correct here since a blank canvas has no content to preserve.
    if (window.ScreenModeService && window.StateManager) {
      const defaultMode = StateManager.get('defaultScreenMode');
      if (defaultMode) ScreenModeService.applyModeRaw(defaultMode);
    }

    // The selection and a paste still in hand belong to the old picture
    if (window.SelectionService) {
      SelectionService.cancelFloatingPaste();
      SelectionService.clear();
    }

    // Reset layers
    LayerManager.reset();

    // Clear attribute system
    AttributeSystem.clearAll();

    // Reset colors to defaults (black ink, white paper).
    if (window.ColorManager) {
      ColorManager.reset();
    }

    // Apply the white background to the document (also syncs the ink/paper selection
    // and recomposes the canvas).
    LayerManager.setBackgroundColor(WHITE_PAPER);

    // Repaint immediately — do not wait for the next user interaction.
    if (window.CanvasSystem) {
      CanvasSystem.markAllDirty();
    }

    // Reset file state
    this.currentFilename = null;
    this.hasUnsavedChanges = false;
    this._fileHandle = null;

    // A new document has no history: undoing into the old one restored a partial snapshot onto the reset stack.
    if (window.UndoRedo) UndoRedo.clear();

    EventBus.emit(EVENTS.FILE_NEW);
    // Refresh the layer panel and any order-dependent UI (the reset rebuilt the stack).
    EventBus.emit(EVENTS.LAYER_ORDER);
    Logger.info('FileManager', 'New file created (Paper White, Ink Black)');

    return true;
  }

  /**
   * Fit the selection to whole attribute cells, telling the person when that changed it (ZX Paintbrush's "Adjust selection
   * to 8x8 pixels"; 8x4, 8x2 or 8x1 high in the multicolor modes).
   * @returns {boolean} true if the selection changed
   */
  fitSelectionToCells() {
    if (!window.SelectionService || !SelectionService.hasSelection()) return false;
    const changed = SelectionService.snapToCells();
    if (changed) {
      const s = SelectionService.getSelection();
      EventBus.emit(EVENTS.STATUS_NOTICE, { text: Helpers.localizedMessage('msg.selectionSnapped',
        'Selection fitted to whole cells: {w} x {h}.', { w: s.width, h: s.height }) });
    }
    return changed;
  }

  /**
   * Make the selection the whole picture (Edit > New Picture from Selection). The selection is first fitted to whole
   * cells. The screen mode stays; every layer is kept and cropped to the block, moved to the top left, and the rest is
   * empty (the background Paper White, as File > New leaves it). It asks first, and one Ctrl+Z gives the old picture back.
   * @returns {Promise<boolean>} true if the picture was replaced
   */
  async newFromSelection() {
    if (!window.SelectionService || !SelectionService.hasSelection() || SelectionService.isFloating()) return false;
    // Ask FIRST: answering No must leave everything as it was (a waiting figure included), not already drawn
    const ok = confirm(this._t('msg.confirmNewFromSelection',
      'Make the selection the whole picture? You can undo it with Ctrl+Z.'));
    if (!ok) return false;
    // ask, but clear only once the crop has worked (a refused crop must lose nothing)
    if (!this._askDropElements()) return false;
    if (window.ToolManager) ToolManager.commitPending();
    this.fitSelectionToCells();
    const sel = SelectionService.getSelection();
    if (!sel) return false;

    const cw = ZX_SPECTRUM.CELL_WIDTH, ch = ZX_SPECTRUM.CELL_HEIGHT;
    const elementsBefore = window.MapService ? MapService.elements.slice() : [];
    UndoRedo.beginAction('New picture from selection');
    const done = LayerManager.cropToCells(sel.x / cw, sel.y / ch, sel.width / cw, sel.height / ch);
    SelectionService.clear();
    UndoRedo.endAction();
    if (!done) return false;
    if (window.MapService) MapService.clearElements();
    UndoRedo.attachMapElements(UndoRedo.peekLast(), elementsBefore);   // Ctrl+Z puts them back with the picture

    this.currentFilename = null;
    this._fileHandle = null;
    this.hasUnsavedChanges = true;
    if (window.StateManager) StateManager.markModified();
    EventBus.emit(EVENTS.FILE_NEW);
    EventBus.emit(EVENTS.LAYER_ORDER);
    Logger.info('FileManager', 'New picture from selection');
    return true;
  }

  /**
   * Open a file (auto-detect format)
   * @returns {Promise<boolean>} True if file opened successfully
   */
  async openFile() {
    // The discard guard lives in loadFile, not here: it belongs at the point
    // the document is actually overwritten, which is the one place that knows
    // WHICH file was chosen — and so the one place that can tell an artwork
    // from an import that leaves the artwork alone (a .zxpreset).
    const input = document.createElement('input');
    input.type = 'file';
    input.name = 'open-file';
    input.accept = FormatRegistry.getImportAcceptString();

    return new Promise((resolve) => {
      input.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) {
          resolve(false);
          return;
        }

        const success = await this.loadFile(file);
        resolve(success);
      });

      // Handle cancel
      input.addEventListener('cancel', () => resolve(false));

      input.click();
    });
  }

  /**
   * Open a file, but only accept .pixula project files — File > Load
   * Project..., picked out from the universal Load (openFile) for the
   * artist who specifically wants their own project files, not any
   * importable format. `accept` restricts the OS picker; the extension
   * check below covers a picker that lets the filter be overridden.
   * @returns {Promise<boolean>} True if the project loaded successfully
   */
  async loadProjectFile() {
    const input = document.createElement('input');
    input.type = 'file';
    input.name = 'open-file';
    input.accept = '.pixula';

    return new Promise((resolve) => {
      input.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) {
          resolve(false);
          return;
        }
        if (FormatRegistry.getExtension(file.name) !== 'pixula') {
          Logger.warn('FileManager', `Not a project file: ${file.name}`);
          EventBus.emit(EVENTS.FILE_ERROR, { message: Helpers.localizedMessage('err.notProjectFile',
              'That is not a .pixula project file.') });
          resolve(false);
          return;
        }

        const success = await this.loadFile(file);
        resolve(success);
      });

      input.addEventListener('cancel', () => resolve(false));

      input.click();
    });
  }

  /**
   * Load a file
   *
   * Not every registered import replaces the artwork. A handler declaring
   * `importsDocument = false` (the .zxpreset one) files its contents somewhere
   * of its own, so opening it must neither ask to discard unsaved changes nor
   * afterwards claim to BE the open document — that combination silently
   * cleared the dirty flag and pointed Save at a filename that could not hold
   * a picture.
   * @param {File} file - File to load
   * @returns {Promise<boolean>} True if loaded successfully
   */
  async loadFile(file) {
    const extension = FormatRegistry.getExtension(file.name);
    const handler = FormatRegistry.getImportHandler(extension);

    if (!handler) {
      Logger.warn('FileManager', `Unsupported format: .${extension}`);
      EventBus.emit(EVENTS.FILE_ERROR, { message: Helpers.localizedMessage('err.unsupportedFormat',
          'Unsupported file format: .{ext}', { ext: extension }) });
      return false;
    }

    // A handler may decide from the bytes (a tape that holds only a ULAplus palette does not
    // replace the document); the others decide from a flag.
    let preRead = null;
    let replacesDocument = handler.importsDocument !== false;
    if (typeof handler.importsDocumentFor === 'function') {
      try {
        preRead = await file.arrayBuffer();
        replacesDocument = handler.importsDocumentFor(preRead);
      } catch (error) {
        Logger.warn('FileManager', `Could not read ${file.name}: ${error.message}`);
      }
    }

    // Ask now, clear only once the file has really been read: cancelling the import dialog or a broken file must lose nothing
    if (replacesDocument && !(await this._confirmReplace())) return false;

    try {
      const buffer = preRead || await file.arrayBuffer();

      // Picture files (PNG/JPG/GIF/BMP) go through the conversion dialog first (Phase 8):
      // live quantized preview + brightness/contrast/scaling/dither options.
      // Cancel aborts the import; OK passes the options to the same parse().
      let parseOptions = {};
      if (window.ImportDialog && PNGFormat.PICTURE_TYPES[extension]) {
        parseOptions = await ImportDialog.show(buffer, extension);
        if (parseOptions === null) {
          Logger.info('FileManager', 'Import cancelled in the conversion dialog');
          return false;
        }
        parseOptions.name = file.name.replace(/\.[^.]+$/, '');   // what an animated GIF's animation is called
      }

      const before = this._pictureBefore();
      const read = () => handler.parse(buffer, parseOptions);
      const result = await (replacesDocument ? this._readOverFloating(read) : read());

      if (result.cancelled) return false;
      if (!result.success) {
        Logger.warn('FileManager', result.error);
        EventBus.emit(EVENTS.FILE_ERROR, { message: result.error });
        return false;
      }

      if (replacesDocument) {
        this._pictureReplaced(before, { bringsElements: !!handler.importsElements, project: extension === 'pixula' });
      }

      if (!replacesDocument) {
        // Nothing about the artwork changed, so nothing about its file state
        // may change either. The handler announced its own import.
        Logger.info('FileManager', `Imported (not the document): ${file.name}`);
        return true;
      }

      this.currentFilename = file.name;
      this.hasUnsavedChanges = false;
      // The open picker (a plain <input type=file>) gives a File, never a
      // handle - a stale handle from a PREVIOUS save must not silently
      // catch this newly-opened document's next Ctrl+S and overwrite the
      // wrong file on disk.
      this._fileHandle = null;

      this._addToRecent(file.name);
      EventBus.emit(EVENTS.FILE_OPEN, { filename: file.name });
      Logger.info('FileManager', `Opened: ${file.name}`);

      return true;
    } catch (error) {
      this._logFailure('Load failed', error);
      EventBus.emit(EVENTS.FILE_ERROR, { message: Helpers.localizedMessage('err.loadFailed',
          'Failed to load file: {reason}', { reason: error.message }) });
      return false;
    }
  }

  /**
   * Log what stopped a load or a save. The person is told either way (EVENTS.FILE_ERROR), so a format or a file saying no - a
   * plain Error with a sentence for them - is only a warning; anything else (a TypeError, the disk refusing the write) is a
   * fault and goes to the console.
   * @param {string} what
   * @param {Error} error
   * @private
   */
  _logFailure(what, error) {
    const text = `${what}: ${error && error.message}`;
    if (error && error.name === 'Error') Logger.warn('FileManager', text);
    else Logger.error('FileManager', text, error);
  }

  /**
   * What a picture replacement has to know about the picture it replaces: the last undo step and the map elements, so the step
   * the replacement lands can put the old elements back on Ctrl+Z (owner decision 2026-10-18).
   * @returns {{step: *, elements: Object[]}}
   * @private
   */
  _pictureBefore() {
    return {
      step: window.UndoRedo ? UndoRedo.peekLast() : null,
      elements: window.MapService ? MapService.elements.slice() : []
    };
  }

  /**
   * Read a new picture while a paste or stamp is in hand. Importers write to the current layer, which is then the stamp's own
   * preview - placing or cancelling the stamp lost the picture. So it is let go of first, as part of the same undo step, and
   * picked up again if the file turns out not to be readable.
   * @param {function(): (Object|Promise<Object>)} read - returns { success, cancelled, error }
   * @returns {Promise<Object>} what read returned
   * @private
   */
  async _readOverFloating(read) {
    if (!window.SelectionService || !SelectionService.isFloating()) return read();
    UndoRedo.beginAction('Open');
    let opened = false;
    try {
      SelectionService.letGoOfFloating();
      const result = await read();
      opened = !!result && !!result.success && !result.cancelled;
      return result;
    } finally {
      // A project starts its own history, which has closed the step already
      if (UndoRedo.isActionOpen()) { if (opened) UndoRedo.endAction(); else UndoRedo.revertAction(); }
    }
  }

  /**
   * The picture has been replaced: the old picture's selection goes, and the layer it was put on is shown if it was hidden
   * (Ctrl+Z hides it again). Its map elements go (unless the new picture brings its own: .zxm, project), the old list rides
   * on the undo step the replacement landed, and a picture that is not a project opens on palette slot 1 with slots 2-4 copies
   * of its palette (a project restores its own in App._loadProjectData).
   * @param {{step: *, elements: Object[]}} before - from _pictureBefore()
   * @param {{bringsElements?: boolean, project?: boolean}} [opts]
   * @private
   */
  _pictureReplaced(before, opts = {}) {
    if (window.SelectionService) SelectionService.clear();
    const layer = opts.project ? null : LayerManager.getCurrentLayer();
    if (layer && !layer.visible) LayerManager.setLayerVisibility(layer.index, true);
    if (window.MapService && !opts.bringsElements) MapService.clearElements();
    if (window.UndoRedo && UndoRedo.peekLast() !== before.step) UndoRedo.attachMapElements(UndoRedo.peekLast(), before.elements);
    if (!opts.project && window.ColorManager) ColorManager.resetPaletteSlots();
  }

  /**
   * Replace the picture from somewhere other than a file of its own (File > Tape Blocks > Load), by File > Open's rules: ask
   * first (unsaved work, map elements), and once the load has worked drop the old elements (Ctrl+Z brings them back with the
   * old picture). The new picture is not a file of its own, so it has no name: Ctrl+S must not write it over the old picture's
   * file, and it counts as unsaved work.
   * @param {function(): (Object|Promise<Object>)} load - loads the picture; returns { success, error }
   * @returns {Promise<boolean>} true if the picture was replaced
   */
  async replacePicture(load) {
    if (!(await this._confirmReplace())) return false;
    const before = this._pictureBefore();
    let result;
    try {
      result = await this._readOverFloating(load);
    } catch (error) {
      result = { success: false, error: Helpers.localizedMessage('err.loadFailed', 'Failed to load file: {reason}', { reason: error.message }) };
    }
    if (!result || !result.success) {
      const message = (result && result.error) || Helpers.localizedMessage('err.loadFailed', 'Failed to load file: {reason}', { reason: '' });
      Logger.warn('FileManager', message);
      EventBus.emit(EVENTS.FILE_ERROR, { message });
      return false;
    }
    this._pictureReplaced(before);
    this.currentFilename = null;
    this._fileHandle = null;
    this.hasUnsavedChanges = true;
    if (window.StateManager) StateManager.markModified();
    EventBus.emit(EVENTS.FILE_OPEN, { filename: null });
    if (window.CanvasSystem) CanvasSystem.requestRender();
    return true;
  }

  /**
   * Save current file (or Save As if no current file) - silent when a
   * handle is already open (repeat Ctrl+S), matching any desktop app.
   * @returns {Promise<boolean>} True if saved successfully
   */
  async save() {
    if (window.ToolManager) ToolManager.commitPending();   // a figure still being edited is part of the picture
    if (this._fileHandle) {
      return this._writeProjectToHandle(this._fileHandle);
    }
    if (!this.currentFilename) {
      return this.saveAs();
    }
    return this.saveToFile(this.currentFilename);
  }

  /**
   * Save As - a real native Save dialog, not a hand-rolled one.
   *
   * `showSaveFilePicker()` IS the artist's consent (a native OS dialog they
   * drove themselves), so this needs no separate permission step - and
   * unlike the old flow, it asks exactly once: `SaveDialog` used to prompt
   * for a filename and then `FormatRegistry.download()` would ALSO open a
   * native picker for the same information, which is why this bypasses
   * both and writes straight to the handle the artist just chose.
   *
   * Default to `.pixula`, the only format that keeps the document. It was
   * `image.scr`, which is 6,912 bytes of one composited screen - so
   * accepting the default on a 32-layer picture silently discarded 31 of
   * them. The artist can still retype a different extension in the native
   * dialog - that lands on `saveToFile()`'s existing ext-aware path (still
   * a native picker inside `FormatRegistry.download()`, just one more step
   * for the rare case, rather than complicating the common one).
   * @returns {Promise<boolean>} True if saved successfully
   */
  async saveAs() {
    if (window.ToolManager) ToolManager.commitPending();
    const defaultName = this.currentFilename || 'image.pixula';

    if (typeof window.showSaveFilePicker !== 'function') {
      return this._saveAsLegacy(defaultName);
    }

    let handle;
    try {
      handle = await window.showSaveFilePicker({
        suggestedName: defaultName,
        types: [{ description: 'PixULA Project', accept: { 'application/gzip': ['.pixula'] } }]
      });
    } catch (error) {
      if (error && error.name === 'AbortError') return false;
      Logger.warn('FileManager', 'showSaveFilePicker failed; falling back', error);
      return this._saveAsLegacy(defaultName);
    }

    if (FormatRegistry.getExtension(handle.name) !== 'pixula') {
      // The artist retyped a picture extension in the native dialog. That
      // dialog has ALREADY created the file at the location they chose, so
      // the handle is handed straight to saveToFile: without it the format
      // handler opened a SECOND picker for information already given, and
      // cancelling that one left an empty file behind at the first location.
      return this.saveToFile(handle.name, handle);
    }
    return this._writeProjectToHandle(handle);
  }

  /**
   * The pre-File-System-Access-API path: a text-field dialog for the name,
   * then `saveToFile()`'s existing download route. Only reached when
   * `showSaveFilePicker` is unavailable (Firefox, Safari) or itself failed
   * for a reason other than the artist cancelling.
   * @private
   */
  async _saveAsLegacy(defaultName) {
    const filename = await SaveDialog.show(defaultName);
    if (!filename) return false;
    return this.saveToFile(filename);
  }

  /**
   * Write the live document straight to an already-chosen handle - the
   * fast path for both a fresh `.pixula` Save As and every repeat Ctrl+S
   * after it. No dialog, no `FormatRegistry.download()` detour (that owns
   * its OWN native-picker call, which would be a second, redundant prompt
   * here).
   * @private
   */
  async _writeProjectToHandle(handle) {
    try {
      const bytes = await ProjectFormat.export();
      const writable = await handle.createWritable();
      await writable.write(bytes instanceof Blob ? bytes : new Blob([bytes]));
      await writable.close();

      this._fileHandle = handle;
      this.currentFilename = handle.name;
      this.hasUnsavedChanges = false;
      this._addToRecent(handle.name);
      EventBus.emit(EVENTS.FILE_SAVE, { filename: handle.name });
      Logger.info('FileManager', `Saved: ${handle.name}`);
      return true;
    } catch (error) {
      this._logFailure('Save failed', error);
      EventBus.emit(EVENTS.FILE_ERROR, { message: Helpers.localizedMessage('err.saveFailed',
          'Failed to save: {reason}', { reason: error.message }) });
      return false;
    }
  }

  /**
   * Save to specific filename
   *
   * A handler that returns an explicit `false` REFUSED the save, and the
   * document must stay dirty: clearing the flag after writing nothing loses
   * the work silently, taking the beforeunload warning with it. Handlers that
   * return nothing (most of them) succeeded or threw.
   * @param {string} filename - Target filename
   * @param {?FileSystemFileHandle} [handle] - a location the caller has
   *   already had the artist choose; passed through to the handler so it
   *   writes there rather than opening a picker of its own.
   * @returns {Promise<boolean>} True if saved successfully
   */
  async saveToFile(filename, handle = null) {
    const extension = FormatRegistry.getExtension(filename);

    if (!extension) {
      // Default to SCR if no extension
      filename += '.scr';
    }

    const ext = FormatRegistry.getExtension(filename);
    const handler = FormatRegistry.getExportHandler(ext);

    if (!handler) {
      Logger.warn('FileManager', `Unsupported export format: .${ext}`);
      EventBus.emit(EVENTS.FILE_ERROR, { message: Helpers.localizedMessage('err.cannotSaveAs',
          'Cannot save as .{ext}', { ext }) });
      return false;
    }

    try {
      const written = await handler.exportAndDownload(filename, {}, handle);
      if (written === false) {
        Logger.warn('FileManager', `Handler refused to save: ${filename}`);
        return false;
      }

      this.currentFilename = filename;
      this.hasUnsavedChanges = false;
      // This path has no live handle to reuse (a blob download, or a
      // format-specific adapter that opened its own picker) - a stale
      // handle from an EARLIER .pixula save must not catch this file's
      // next Ctrl+S.
      this._fileHandle = null;

      this._addToRecent(filename);
      EventBus.emit(EVENTS.FILE_SAVE, { filename });
      Logger.info('FileManager', `Saved: ${filename}`);

      return true;
    } catch (error) {
      this._logFailure('Save failed', error);
      EventBus.emit(EVENTS.FILE_ERROR, { message: Helpers.localizedMessage('err.saveFailed',
          'Failed to save: {reason}', { reason: error.message }) });
      return false;
    }
  }

  /**
   * Add a filename to the recent files list (max 10 entries, newest first).
   * @param {string} filename
   * @private
   */
  async _addToRecent(filename) {
    try {
      const MAX = 10;
      const records = await Storage.getAll(Storage.STORES.RECENT_FILES) || [];
      // Remove duplicates, prepend new entry
      const filtered = records.filter(r => r.filename !== filename);
      filtered.unshift({ filename, timestamp: Date.now(), id: filename });
      if (filtered.length > MAX) filtered.length = MAX;
      // Overwrite the whole list
      await Storage.clear(Storage.STORES.RECENT_FILES);
      for (const entry of filtered) {
        await Storage.set(entry.filename, entry, Storage.STORES.RECENT_FILES);
      }
    } catch (e) {
      // Non-fatal — recent files is a convenience feature
    }
  }

  /**
   * Get recent files list (newest first).
   * @returns {Promise<Array<{filename: string, timestamp: number}>>}
   */
  async getRecentFiles() {
    try {
      const records = await Storage.getAll(Storage.STORES.RECENT_FILES) || [];
      return records.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    } catch (e) {
      return [];
    }
  }

  /**
   * Open a file, using filename as a hint (shown in a confirm before opening the picker).
   * The browser File API requires user gesture; we cannot re-open by path programmatically.
   * @param {string} filename
   */
  async openFileByName(filename) {
    const msg = this._t('msg.confirmReopen', `Re-open "${filename}"? The file picker will ask you to select it.`, { name: filename });
    if (!confirm(msg)) return;
    await this.openFile();
  }

  /**
   * Export to specific format
   * @param {string} format - Target format extension
   * @param {Object} options - Export options
   * @returns {boolean} True if exported successfully
   */
  async exportAs(format, options = {}) {
    if (window.ToolManager) ToolManager.commitPending();
    const handler = FormatRegistry.getExportHandler(format);

    if (!handler) {
      Logger.warn('FileManager', `Unsupported export format: .${format}`);
      return false;
    }

    const baseName = this.currentFilename
      ? this.currentFilename.replace(/\.[^.]+$/, '')
      : 'image';

    const filename = `${baseName}.${format}`;

    try {
      const written = await handler.exportAndDownload(filename, options);
      return written !== false;
    } catch (error) {
      this._logFailure('Export failed', error);
      EventBus.emit(EVENTS.FILE_ERROR, { message: error.message });
      return false;
    }
  }

  /**
   * The selection as a plain rectangle (a freehand or ellipse selection is its bounding box), or null.
   * @returns {?{x:number,y:number,width:number,height:number}}
   */
  selectionRect() {
    const s = window.SelectionService ? SelectionService.getSelection() : null;
    return s ? { x: s.x, y: s.y, width: s.width, height: s.height } : null;
  }

  /**
   * Save the selection in a format (File > Save Selection As). The format's rule decides: pictures take any rectangle,
   * cell formats and ColorTiles take the selection fitted to whole cells / 16x16 tiles (said in the status bar), screen
   * dumps only the whole screen. Nothing is written if the format cannot take it.
   * @param {string} format - extension
   * @returns {Promise<boolean>}
   */
  async exportSelectionAs(format) {
    if (window.ToolManager) ToolManager.commitPending();
    const handler = FormatRegistry.getExportHandler(format);
    if (!handler) return false;
    const fit = FormatRegistry.selectionFit(format, this.selectionRect());
    if (!fit.ok) {
      const key = { none: 'export.sel.none', mode: 'export.sel.mode', layout: 'export.sel.layout',
        screenOnly: 'export.sel.screenOnly', notPicture: 'export.sel.notPicture' }[fit.reason];
      EventBus.emit(EVENTS.FILE_ERROR, { message: this._t(key, 'This part cannot be saved in that format.',
        { w: ZX_SPECTRUM.WIDTH, h: ZX_SPECTRUM.HEIGHT }) });
      return false;
    }
    if (fit.snapped) {
      SelectionService.setSelection(fit.rect);
      EventBus.emit(EVENTS.STATUS_NOTICE, { text: Helpers.localizedMessage('msg.selectionSnapped',
        'Selection fitted to whole cells: {w} x {h}.', { w: fit.rect.width, h: fit.rect.height }) });
    }
    const baseName = this.currentFilename ? this.currentFilename.replace(/\.[^.]+$/, '') : 'image';
    try {
      const written = await handler.exportAndDownload(`${baseName}-selection.${format}`, fit.rect ? { rect: fit.rect } : {});
      return written !== false;
    } catch (error) {
      this._logFailure('Selection export failed', error);
      EventBus.emit(EVENTS.FILE_ERROR, { message: error.message });
      return false;
    }
  }

  /**
   * Check if there are unsaved changes
   * @returns {boolean}
   */
  hasChanges() {
    return this.hasUnsavedChanges;
  }

  /**
   * Get current filename
   * @returns {string|null}
   */
  getFilename() {
    return this.currentFilename;
  }

  /**
   * Mark document as modified
   */
  markModified() {
    this.hasUnsavedChanges = true;
  }

  /**
   * Mark document as saved (no modifications)
   */
  markSaved() {
    this.hasUnsavedChanges = false;
  }

  /**
   * Handle canvas modification event
   * @private
   */
  _onCanvasModified() {
    this.hasUnsavedChanges = true;
  }

  /**
   * Confirm discarding unsaved changes
   * @returns {Promise<boolean>} True if user confirms
   * @private
   */
  async _confirmDiscard() {
    return confirm(this._t('msg.confirmDiscard', 'You have unsaved changes. Discard them?'));
  }
}

// Create singleton
window.FileManager = new FileManagerClass();

Logger.debug('FileManager', 'File manager loaded');

})(); // End IIFE
