'use strict';
(function() {

/**
 * GIF Format Handler
 *
 * Import: a GIF goes through PNGFormat's import pipeline exactly like
 * jpg-format.js does — resize, per-cell quantization, dithering, and the
 * Import Conversion dialog. A still one is decoded by the browser; the frames
 * of an animated one come from GifReader (the browser gives only the first),
 * one of them as the picture or all of them as a screen animation.
 *
 * Export: a dependency-free GIF89a encoder — pure byte math (LZW, global
 * colour table sized to the ACTIVE mode's palette), Node-testable end to
 * end. The encoder is multi-frame capable; export() gives a static single
 * frame by default, and with { animated: true } emits a two-frame looping
 * GIF whose frames are the two FLASH phases (~320 ms each, the real ULA
 * flash rate of 16 frames at 50 Hz — fixed16 modes only; nothing flashes
 * in the other palette models).
 *
 * Frame sources: classic 8×8 fixed16 stays on SCRFormat.export() bytes
 * (pure, byte-testable — screenToIndices); every other mode decodes the
 * flattened document against the live palette (layerToIndices): the
 * multicolor cell heights, ULAplus' 64 registers, Timex hi-res' 2-colour
 * scheme and the Next rgb333 window (16 or 256 entries).
 */
class GIFFormatClass {
  constructor() {
    // One FLASH phase = 16 frames at 50 Hz = 320 ms = 32 centiseconds
    this.FLASH_DELAY_CS = 32;
    // GigaScreen alternates every hardware frame (20 ms); 2 cs is the
    // fastest delay GIF viewers honour — the flicker-blend preview seam
    this.GIGA_DELAY_CS = 2;
    // [A] Frames the palette of an animated import is made from, at most, evenly spread
    this.PALETTE_FRAMES = 32;
    // [P] A task longer than 50 ms is felt as a stutter (W3C Long Tasks): converting pauses for the page at least that often
    this.TASK_MS = 50;
    /** @private file bytes -> its GifReader, or null when it is a still picture */
    this._readers = new WeakMap();
  }

  /**
   * Initialize and register with FormatRegistry
   */
  initialize() {
    FormatRegistry.registerImport('gif', this);
    FormatRegistry.registerExport('gif', this);
    Logger.info('GIFFormat', 'Initialized');
  }

  /**
   * Parse GIF file (import).
   * @param {ArrayBuffer} buffer - File data
   * @param {Object} options - Import options (from the conversion dialog), and for an animated GIF `frames`: 'all' for a
   *   screen animation of every frame (named `name`), or a frame's index for that frame alone (the first when left out)
   * @returns {Promise<Object>} Result { success, error?, cancelled? }
   */
  async parse(buffer, options = {}) {
    const reader = options.frames === undefined ? null : this.framesOf(buffer);
    if (!reader) return PNGFormat.parse(buffer, options);
    if (options.frames === 'all') return this._importAll(reader, options);
    return PNGFormat.importImage(this.frameImage(reader, options.frames), options);
  }

  /**
   * The frames of an animated GIF.
   * @param {ArrayBuffer} buffer - any file's bytes
   * @returns {?GifReader} null for a still GIF, or a file that is no GIF
   */
  framesOf(buffer) {
    if (!this._readers.has(buffer)) {
      const reader = GifReader.read(buffer);
      this._readers.set(buffer, reader && reader.count > 1 ? reader : null);
    }
    return this._readers.get(buffer);
  }

  /** One frame as the import works on it. @returns {ImageData} */
  frameImage(reader, index) {
    return PNGFormat.sourceFromPixels(reader.frame(index), reader.width, reader.height);
  }

  /**
   * The frames an animation's one palette is made from (PNGFormat.paletteSheet): all of them, or PALETTE_FRAMES evenly
   * spread. Kept with the reader: the dialog asks again for every setting tried.
   * @param {GifReader} reader
   * @returns {ImageData[]}
   */
  paletteFrames(reader) {
    if (!reader.paletteFrames) {
      const n = Math.min(reader.count, this.PALETTE_FRAMES);
      reader.paletteFrames = Array.from({ length: n }, (_, k) =>
        this.frameImage(reader, n === 1 ? 0 : Math.round(k * (reader.count - 1) / (n - 1))));
    }
    return reader.paletteFrames;
  }

  /**
   * Every frame converted with the same options, then a screen animation of them on the current layer. Nothing in the
   * document changes until the last frame is ready, so Cancel leaves it as it was; the palette and the frames are one undo step.
   * @private
   */
  async _importAll(reader, options) {
    const ticks = reader.delayTicks();
    const progress = ImportDialog.progress(reader.count);
    const frames = [];
    try {
      await Helpers.wait(0);
      const sheet = PNGFormat.makesPalette() ? PNGFormat.paletteSheet(this.paletteFrames(reader), options) : null;
      const converter = PNGFormat.frameConverter(sheet, options);
      let rested = performance.now();
      for (let i = 0; i < reader.count; i++) {
        const cel = converter.convert(this.frameImage(reader, i));
        // A frame that comes out like the one before shares its cel, so it takes no room
        const last = frames[i - 1];
        frames.push({ delayTicks: ticks[i], cel: last && LayerManagerClass.packedGridsEqual(last.cel, cel) ? last.cel : cel });
        // Timers wait a second each in a hidden tab, and nobody is looking
        if (!document.hidden && performance.now() - rested > this.TASK_MS) {
          progress.show(i + 1);
          await Helpers.wait(0);
          rested = performance.now();
        }
        if (progress.cancelled) return { success: false, cancelled: true };
      }
      const layer = LayerManager.getCurrentLayer();
      if (!layer || layer.isStamp) {
        return { success: false, error: Helpers.localizedMessage('err.imageLoad', 'Failed to load the image') };
      }
      UndoRedoService.beginAction('Load GIF');
      converter.usePalette();
      AnimationService.createFromFrames({ layer, frames, name: options.name });
      UndoRedoService.endAction();
    } finally {
      progress.close();
    }
    Logger.info('GIFFormat', `Imported ${frames.length} frames as an animation`);
    EventBus.emit(EVENTS.FILE_IMPORT, { format: 'gif' });
    return { success: true };
  }

  /**
   * Export the current image as GIF bytes.
   * @param {Object} options - { animated: boolean } — when true and the
   *   screen contains FLASH cells, emits a two-frame looping flash animation;
   *   otherwise a static single-frame GIF. { rect } saves that part only.
   * @returns {Uint8Array} Complete GIF89a file
   */
  /**
   * The colour table for a fixed-palette picture: the standard colours as the person has set them
   * in Preferences (the GIF is an IMAGE, so it follows what they see). Falls back to ZX_PALETTE
   * where there is no ColorManager (the Node harness).
   * @returns {Array<Uint8Array|number[]>}
   * @private
   */
  _fixedPalette() {
    return (window.ColorManager && typeof ColorManager.getStandardColoursRGB === 'function')
      ? ColorManager.getStandardColoursRGB() : ZX_PALETTE_RGB;
  }

  /**
   * The picture shown, as palette indices per display phase: the two FLASH
   * phases (fixed16 with Flash cells), the two screens (two-screen modes), or
   * one still. What export() encodes, and what an animation's GIF strings
   * together frame by frame.
   * @returns {{palette: Array, kind: 'still'|'flash'|'giga', phases: Uint8Array[]}}
   */
  phases() {
    // Two-screen modes (GigaScreen, MultiGigaScreen, the hi-res pair): the
    // two screens ARE the animation - a fast two-frame loop approximates the
    // hardware flicker blend. FLASH phases are not layered on top. 8x8
    // GigaScreen keeps its byte-tested SCR path; the others decode each plane
    // of the flattened document against the live palette (the hi-res pair's
    // 4-entry [paperA, inkA, paperB, inkB] table).
    if ((ACTIVE_SCREEN_MODE.screens || 1) === 2) {
      // One flatten serves both frames: it composites every layer
      const flat = LayerManager.flattenVisible();
      if (ACTIVE_SCREEN_MODE === SCREEN_MODES.GIGASCREEN) {
        return { palette: this._fixedPalette(), kind: 'giga', phases: [
          this.screenToIndices(GigascreenFormat.subScreenBytes(0, flat), 0),
          this.screenToIndices(GigascreenFormat.subScreenBytes(1, flat), 0)
        ] };
      }
      return {
        palette: ACTIVE_SCREEN_MODE.paletteModel === 'fixed16' ? this._fixedPalette() : ColorManager.paletteRGB,
        kind: 'giga',
        phases: [this.layerToIndices(flat, 0, 0), this.layerToIndices(flat, 0, 1)]
      };
    }

    const model = ACTIVE_SCREEN_MODE.paletteModel;

    // Classic 8x8 fixed16: the byte-tested SCR path
    if (model === 'fixed16' && ZX_SPECTRUM.CELL_HEIGHT === 8) {
      const scr = SCRFormat.export();
      const phases = [this.screenToIndices(scr, 0)];
      if (this.screenHasFlash(scr)) phases.push(this.screenToIndices(scr, 1));
      return { palette: this._fixedPalette(), kind: phases.length > 1 ? 'flash' : 'still', phases };
    }

    // Every other mode: decode the flattened document against the LIVE
    // palette - the colour table IS the source mode's palette (multicolor
    // cell heights, ULAplus 64, timexMono 2, the rgb333 window 16/256).
    // FLASH only animates in fixed16 models; ULAplus reads the flash bit
    // as a CLUT bit and the rest never flash.
    const layer = LayerManager.flattenVisible();
    const palette = model === 'fixed16' ? this._fixedPalette() : ColorManager.paletteRGB;
    const phases = [this.layerToIndices(layer, 0)];
    if (model === 'fixed16' && this.layerHasFlash(layer)) phases.push(this.layerToIndices(layer, 1));
    return { palette, kind: phases.length > 1 ? 'flash' : 'still', phases };
  }

  export(options = {}) {
    const { palette, kind, phases: whole } = this.phases();
    const rect = options.rect || null;
    const phases = rect ? whole.map((p) => this.cropIndices(p, rect)) : whole;
    let frames;
    if (kind === 'giga') {
      // The 'animated' option is implied: the two screens loop at 2 cs.
      frames = phases.map(indices => ({ indices, delayCs: this.GIGA_DELAY_CS }));
    } else {
      frames = [{ indices: phases[0], delayCs: this.FLASH_DELAY_CS }];
      // A part without a flashing cell in it is a still
      if (options.animated && kind === 'flash' && phases[1].some((v, i) => v !== phases[0][i])) frames.push({ indices: phases[1], delayCs: this.FLASH_DELAY_CS });
    }
    const gif = this.encode({
      width: rect ? rect.width : ZX_SPECTRUM.WIDTH,
      height: rect ? rect.height : ZX_SPECTRUM.HEIGHT,
      palette,
      frames,
      loop: 0 // loop forever (only written for multi-frame output)
    });
    Logger.info('GIFFormat', `Exported ${kind} GIF (${gif.length} bytes, ${frames.length} frame(s), ${palette.length} colours)`);
    return gif;
  }

  /**
   * A rectangle cut out of a whole screen of palette indices.
   * @param {Uint8Array} indices
   * @param {{x:number,y:number,width:number,height:number}} rect - in pixels, on the screen
   * @returns {Uint8Array}
   */
  cropIndices(indices, { x, y, width, height }) {
    const W = ZX_SPECTRUM.WIDTH;
    const out = new Uint8Array(width * height);
    for (let r = 0; r < height; r++) out.set(indices.subarray((y + r) * W + x, (y + r) * W + x + width), r * width);
    return out;
  }

  /**
   * Export and trigger browser download (via the one FormatRegistry path). Flash flashes in the saved file, as it does on the canvas.
   * @param {string} filename - Filename
   * @param {Object} options - Export options
   */
  async exportAndDownload(filename = 'image.gif', options = {}, handle = null) {
    const name = filename.endsWith('.gif') ? filename : `${filename}.gif`;
    return FormatRegistry.download(this.export({ animated: true, ...options }), name, 'image/gif', handle);
  }

  // ── Screen decoding (pure byte math on SCR-format bytes) ─────────────────

  /**
   * Does any attribute cell have its FLASH bit set?
   * @param {Uint8Array} scr - SCR-format screen bytes
   * @returns {boolean}
   */
  screenHasFlash(scr) {
    const attrs = ZX_SPECTRUM.BITMAP_SIZE;
    for (let i = 0; i < ZX_SPECTRUM.ATTR_SIZE; i++) {
      if (scr[attrs + i] & 0x80) return true;
    }
    return false;
  }

  /**
   * Decode SCR bytes to one palette index (0-15) per pixel.
   * @param {Uint8Array} scr - SCR-format screen bytes (bitmap + attributes)
   * @param {number} flashPhase - 0 = normal, 1 = FLASH cells show swapped ink/paper
   * @returns {Uint8Array} width*height palette indices, row-major
   */
  screenToIndices(scr, flashPhase = 0) {
    const W = ZX_SPECTRUM.WIDTH;
    const H = ZX_SPECTRUM.HEIGHT;
    const CELL = ZX_SPECTRUM.CELL_SIZE;
    const COLS = ZX_SPECTRUM.GRID_COLS;
    const THIRD = ZX_SPECTRUM.BITMAP_SIZE / 3; // one interleaved screen third
    const out = new Uint8Array(W * H);

    const cellH = ZX_SPECTRUM.CELL_HEIGHT;
    for (let y = 0; y < H; y++) {
      // Interleaved ULA bitmap address for pixel row y
      const rowBase = ((y >> 6) * THIRD) + ((y & 7) * COLS * CELL) + (((y >> 3) & 7) * COLS);
      // One linear attribute row per cell row (cell height from the mode)
      const attrRow = ZX_SPECTRUM.BITMAP_SIZE + Math.floor(y / cellH) * COLS;

      for (let cx = 0; cx < COLS; cx++) {
        const bits = scr[rowBase + cx];
        const attr = scr[attrRow + cx];
        let ink = attr & 0x07;
        let paper = (attr >> 3) & 0x07;
        const bright = (attr >> 6) & 1;
        if (flashPhase === 1 && (attr & 0x80)) {
          const t = ink; ink = paper; paper = t;
        }
        const inkIdx = ink + bright * 8;
        const paperIdx = paper + bright * 8;

        const base = y * W + cx * CELL;
        for (let b = 0; b < CELL; b++) {
          out[base + b] = (bits & (0x80 >> b)) ? inkIdx : paperIdx;
        }
      }
    }
    return out;
  }

  // ── Document decoding (flattened layer -> palette indices) ────────────────

  /**
   * Decode a flattened layer to one ACTIVE-palette index per pixel. Works
   * in every palette model: fixed16 (any cell height), ulaplus64 (CLUT
   * indices via attrToIndices), timexMono (bit -> [paper, ink]) and the
   * indexed rgb333 modes (per-pixel cell indices; transparent resolves to
   * the default paper entry).
   * @param {Layer} layer - From LayerManager.flattenVisible()
   * @param {number} flashPhase - 0 = normal, 1 = fixed16 FLASH cells swap
   * @param {number} [plane=0] - two-screen modes: 1 decodes screen B
   * @returns {Uint8Array} width*height palette indices, row-major
   */
  layerToIndices(layer, flashPhase = 0, plane = 0) {
    const W = ZX_SPECTRUM.WIDTH;
    const cw = ZX_SPECTRUM.CELL_WIDTH;
    const ch = ZX_SPECTRUM.CELL_HEIGHT;
    const fixed16 = ACTIVE_SCREEN_MODE.paletteModel === 'fixed16';
    const indexed = ZX_SPECTRUM.PIXEL_DEPTH > 1;
    const out = new Uint8Array(W * ZX_SPECTRUM.HEIGHT);

    for (let cy = 0; cy < ZX_SPECTRUM.GRID_ROWS; cy++) {
      for (let cx = 0; cx < ZX_SPECTRUM.GRID_COLS; cx++) {
        const cell = layer.getCell(cx, cy);
        if (!cell) continue;
        const x0 = cx * cw;
        const y0 = cy * ch;

        if (indexed) {
          for (let ly = 0; ly < ch; ly++) {
            const rowBase = (y0 + ly) * W + x0;
            for (let lx = 0; lx < cw; lx++) {
              const idx = cell.indices ? cell.indices[ly * cw + lx] : -1;
              out[rowBase + lx] = idx >= 0 ? idx : NEXTRGB333.DEFAULT_PAPER;
            }
          }
          continue;
        }

        const b = plane === 1 && cell.pixelsB;
        const attrs = b ? LayerManagerClass.cellAttrs(cell, 1) : cell;
        const t = ColorManager.attrToIndices(attrs, plane);
        let inkIdx = t.ink;
        let paperIdx = t.paper;
        if (fixed16 && flashPhase === 1 && attrs.flash) {
          const s = inkIdx; inkIdx = paperIdx; paperIdx = s;
        }
        const planeBits = b ? cell.pixelsB : cell.pixels;
        for (let ly = 0; ly < ch; ly++) {
          const bits = planeBits[ly];
          const rowBase = (y0 + ly) * W + x0;
          for (let lx = 0; lx < cw; lx++) {
            out[rowBase + lx] = (bits & (0x80 >> lx)) ? inkIdx : paperIdx;
          }
        }
      }
    }
    return out;
  }

  /**
   * Does any cell of a flattened layer have its FLASH bit set?
   * @param {Layer} layer
   * @returns {boolean}
   */
  layerHasFlash(layer) {
    for (let cy = 0; cy < ZX_SPECTRUM.GRID_ROWS; cy++) {
      for (let cx = 0; cx < ZX_SPECTRUM.GRID_COLS; cx++) {
        const cell = layer.getCell(cx, cy);
        if (cell && cell.flash) return true;
      }
    }
    return false;
  }

  // ── GIF89a encoder (pure) ─────────────────────────────────────────────────

  /**
   * Encode indexed frames as a complete GIF89a file. Multi-frame input
   * produces a looping animation (NETSCAPE2.0 extension + per-frame graphic
   * control blocks); single-frame input produces a minimal static GIF.
   * @param {Object} spec
   * @param {number} spec.width
   * @param {number} spec.height
   * @param {Array<Uint8Array|number[]>} spec.palette - RGB triples (≤256
   *   entries; the colour table is the smallest power of two that holds
   *   them, so a 16-colour palette encodes byte-identically to before)
   * @param {Array<{indices: Uint8Array, delayCs?: number}>} spec.frames -
   *   width*height palette indices per frame; delayCs in 1/100 s (animation only)
   * @param {?number} [spec.loop] - Animation loop count, 0 = forever; null
   *   writes no loop block, so the animation plays once
   * @returns {Uint8Array}
   */
  encode({ width, height, palette, frames, loop = 0 }) {
    const bytes = [];
    const u16 = (v) => { bytes.push(v & 0xFF, (v >> 8) & 0xFF); };

    // Colour table size: the smallest power of two ≥ the palette length
    // (GIF stores log2(entries) − 1; minimum 2 entries). The LZW minimum
    // code size must be ≥ 2 even for 1-bit images (GIF89a spec).
    let colorBits = 1;
    while ((1 << colorBits) < palette.length) colorBits++;
    const tableEntries = 1 << colorBits;
    const minCodeSize = Math.max(2, colorBits);

    // Header
    for (const ch of 'GIF89a') bytes.push(ch.charCodeAt(0));

    // Logical screen descriptor: global colour table, 8-bit colour
    // resolution, 2^(colorBits) table entries
    u16(width);
    u16(height);
    bytes.push(0x80 | 0x70 | (colorBits - 1), 0x00, 0x00);

    // Global colour table
    for (let i = 0; i < tableEntries; i++) {
      const rgb = palette[i] || [0, 0, 0];
      bytes.push(rgb[0], rgb[1], rgb[2]);
    }

    const animated = frames.length > 1;

    if (animated && loop !== null) {
      // NETSCAPE2.0 application extension — loop count
      bytes.push(0x21, 0xFF, 0x0B);
      for (const ch of 'NETSCAPE2.0') bytes.push(ch.charCodeAt(0));
      bytes.push(0x03, 0x01);
      u16(loop);
      bytes.push(0x00);
    }

    for (const frame of frames) {
      if (animated) {
        // Graphic control extension: disposal = do not dispose, no transparency
        bytes.push(0x21, 0xF9, 0x04, 0x04);
        u16(frame.delayCs || this.FLASH_DELAY_CS);
        bytes.push(0x00, 0x00);
      }

      // Image descriptor at (0,0), no local colour table, not interlaced
      bytes.push(0x2C);
      u16(0);
      u16(0);
      u16(width);
      u16(height);
      bytes.push(0x00);

      // LZW-compressed indices in ≤255-byte sub-blocks
      bytes.push(minCodeSize);
      const lzw = this._lzwEncode(frame.indices, minCodeSize);
      for (let off = 0; off < lzw.length; off += 255) {
        const n = Math.min(255, lzw.length - off);
        bytes.push(n);
        for (let i = 0; i < n; i++) bytes.push(lzw[off + i]);
      }
      bytes.push(0x00); // block terminator
    }

    bytes.push(0x3B); // trailer
    return new Uint8Array(bytes);
  }

  /**
   * GIF-variant LZW compression (LSB-first variable-width codes, CLEAR
   * emitted up front and again whenever the 4096-entry table fills).
   * @param {Uint8Array|number[]} indices - Input symbols, each < 2^minCodeSize
   * @param {number} minCodeSize - Symbol width in bits (4 for 16 colours)
   * @returns {Uint8Array} Packed code stream (not yet sub-blocked)
   * @private
   */
  _lzwEncode(indices, minCodeSize) {
    const CLEAR = 1 << minCodeSize;
    const EOI = CLEAR + 1;
    const MAX_CODES = 4096;

    const out = [];
    let cur = 0;
    let curBits = 0;
    let codeSize = minCodeSize + 1;

    const emit = (code) => {
      cur |= code << curBits;
      curBits += codeSize;
      while (curBits >= 8) {
        out.push(cur & 0xFF);
        cur >>= 8;
        curBits -= 8;
      }
    };

    let dict = new Map();
    let next = EOI + 1;
    const reset = () => {
      dict = new Map();
      next = EOI + 1;
      codeSize = minCodeSize + 1;
    };

    emit(CLEAR);
    if (indices.length === 0) {
      emit(EOI);
    } else {
      let prefix = indices[0];
      for (let i = 1; i < indices.length; i++) {
        const k = indices[i];
        const key = (prefix << 8) | k;
        if (dict.has(key)) {
          prefix = dict.get(key);
          continue;
        }
        emit(prefix);
        if (next < MAX_CODES) {
          dict.set(key, next++);
          // The decoder registers each entry one code AFTER the encoder does,
          // so the width bump lands one entry later than the naive
          // next === 1<<codeSize check (the classic GIF off-by-one)
          if (next === (1 << codeSize) + 1 && codeSize < 12) codeSize++;
        } else {
          emit(CLEAR);
          reset();
        }
        prefix = k;
      }
      emit(prefix);
      emit(EOI);
    }

    if (curBits > 0) out.push(cur & 0xFF);
    return new Uint8Array(out);
  }
}

// Create singleton
window.GIFFormat = new GIFFormatClass();

Logger.debug('GIFFormat', 'GIF format handler loaded');

})(); // End IIFE
