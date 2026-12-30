'use strict';
(function() {

// 8×8 quantization block: the default of the legacy fixed16 cell-engine entry
// points. Imports read the ACTIVE screen mode's cell geometry at call time
// instead (Phase 12a).
const CS = 8;

/*
 * IMPORT_METHODS. The three conversions the Import dialog shows side by side,
 * defined ONCE here beside the code that implements them: the dialog renders
 * this list, quantizePreviewSet loops it, and the browser spec reads it rather
 * than restating the pairings a fourth time.
 *
 * They are shown side by side rather than offered in a dropdown because the
 * only way to choose between them is to look: measured on seven real
 * photographs (tools/palette-bench.js) each one WON a different metric and lost
 * the others, and no single number predicted which picture a person would
 * prefer.
 *
 *   sharp   the cell's two colours chosen from every pixel of the ORIGINAL it
 *           covers, not from the 64 already-averaged screen pixels. Best
 *           structure - edges and small detail survive. Best dSSIM of the three.
 *   smooth  dithered. Best average tone, and the best colour once you step
 *           back, at the price of visible noise up close.
 *   flat    no dither. Cleanest blocks, most poster-like.
 *
 * `dithering` is not a separate control any more: it IS the difference between
 * smooth and flat, and offering it twice let you pick combinations that
 * contradicted the method you had chosen.
 */
const IMPORT_METHODS = [
  { id: 'sharp',  method: 'detail',   dithering: 'none',
    i18n: 'import.methodSharp',  fallback: 'Sharp',
    hint: 'Samples every pixel of the original photo per cell instead of the 64 already-averaged screen pixels - keeps edges and small detail the other two lose' },
  { id: 'smooth', method: 'standard', dithering: 'floyd-steinberg',
    i18n: 'import.methodSmooth', fallback: 'Smooth',
    hint: 'Dithers the result - the best average tone and colour from a normal viewing distance, at the cost of visible noise up close' },
  { id: 'flat',   method: 'standard', dithering: 'none',
    i18n: 'import.methodFlat',   fallback: 'Flat',
    hint: 'No dithering - the cleanest blocks, with a more poster-like look' }
];

/** The picture files that open through the Import dialog, by extension. The one list: the file menu, the dialog and From picture read it. */
const PICTURE_TYPES = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp'
};

/** ZX_PALETTE_RGB as one flat [r,g,b, r,g,b, ...] array, for the hot loops. */
const ZX_RGB_FLAT = Float64Array.from(ZX_PALETTE_RGB.flatMap((c) => Array.from(c)));

/** Colour key -> its nearest colour in each bank, 3 bits each (_chooseCellPair). */
const NEAREST_ZX = new Map();

/**
 * How much more detail than the screen a loaded photo keeps, per direction
 * (see _loadImage). [A] 4 matches the 1024x768 photos the conversion methods
 * were measured on (tools/palette-bench.js, docs/bench-images) at Standard
 * ULA's 256x192, so the methods see what they were tuned on.
 */
const SOURCE_OVERSAMPLE = 4;

/** [A] An animation's one palette is made from at most this many screens of cells, taken evenly from its frames (paletteSheet). */
const SHEET_SCREENS = 4;

/**
 * PNG Format Handler
 *
 * Handles PNG import/export with:
 * - Import: Resize, quantize to the active mode's constraints, optional
 *   dithering. fixed16 modes use the classic per-cell same-bank 2-colour
 *   engine (cell geometry from the mode — 8×8 down to 8×1); ULAplus mode
 *   runs the Image2ULAplus-style pipeline: build a 64-register palette from
 *   the image (buildUlaplusPalette), then per cell pick the best CLUT and
 *   ink/paper pair from that CLUT's halves.
 * - Export: Standard PNG or scaled output (the composited canvas — works in
 *   every mode).
 */
class PNGFormatClass {
  constructor() {
    this.tempCanvas = null;
    this.tempCtx = null;
    /** The three side-by-side conversions — see IMPORT_METHODS above. */
    this.IMPORT_METHODS = IMPORT_METHODS;
    /** Extension -> MIME type of every picture file an import takes. */
    this.PICTURE_TYPES = PICTURE_TYPES;
    /** Reused per-cell full-resolution sample buffer — see _sampleCellHiRes. */
    this._hiResScratch = null;
  }

  /**
   * Initialize and register with FormatRegistry
   */
  initialize() {
    // Create offscreen canvas for processing
    this.tempCanvas = Helpers.createCanvas(ZX_SPECTRUM.WIDTH, ZX_SPECTRUM.HEIGHT);
    this.tempCtx = this.tempCanvas.getContext('2d', { willReadFrequently: true });
    this.tempCtx.imageSmoothingEnabled = false;

    FormatRegistry.registerImport('png', this);
    FormatRegistry.registerExport('png', this);
    Logger.info('PNGFormat', 'Initialized');
  }

  /**
   * Parse PNG file (import)
   * @param {ArrayBuffer} buffer - File data
   * @param {Object} options - Import options
   * @returns {Object} Result { success, error? }
   */
  async parse(buffer, options = {}) {
    // Sniff the real type so GIF/JPG/BMP buffers delegated here decode with an
    // honest MIME (browsers sniff image payloads anyway, but don't rely on it)
    const blob = new Blob([buffer], { type: this._sniffMime(buffer) });
    const imageData = await this._loadImage(blob);

    if (!imageData) {
      return { success: false, error: Helpers.localizedMessage('err.imageLoad', 'Failed to load the image') };
    }
    return this.importImage(imageData, options);
  }

  /**
   * Put a decoded picture on the current layer, with the Import dialog's options.
   * @param {ImageData} imageData
   * @param {Object} [options] - as parse()
   * @returns {{success:boolean}}
   */
  importImage(imageData, options = {}) {
    const {
      dithering = 'floyd-steinberg',
      scaling = 'fit',
      brightness = 0,
      contrast = 0,
      method = 'standard',
      placement = null
    } = options;

    // Pre-quantization adjustment (Import Conversion dialog options)
    if (brightness !== 0 || contrast !== 0) {
      imageData = this.applyBrightnessContrast(imageData, brightness, contrast);
    }

    // Scale to the screen resolution
    const scaled = this._scaleImage(imageData, scaling, undefined, undefined, placement);

    // Per-cell: choose the best same-bank ink/paper pair, then dither
    // the original RGB against those two colours. The Detail method also
    // hands down the unscaled image, so the colour choice sees real detail
    // rather than its 4x4 average.
    this._applyToLayer(scaled, dithering, method === 'detail' ? this._detailSource(imageData, scaling, placement) : null);

    Logger.info('PNGFormat', 'PNG imported successfully');
    EventBus.emit(EVENTS.FILE_IMPORT, { format: 'png' });

    return { success: true };
  }

  /**
   * Export to PNG
   * @param {Object} options - Export options
   * @returns {Promise<Blob>} PNG blob
   */
  async export(options = {}) {
    const scale = options.scale || 1;

    // Get current canvas image data; Save Selection As passes the part to keep (options.rect)
    let imageData = LayerManager.stillImageData();
    if (options.rect) imageData = Helpers.cropImageData(imageData, options.rect);
    const width = imageData.width * scale;
    const height = imageData.height * scale;

    const canvas = Helpers.createCanvas(width, height);
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    if (scale === 1) {
      ctx.putImageData(imageData, 0, 0);
    } else if (options.rect) {
      const part = Helpers.createCanvas(imageData.width, imageData.height);
      part.getContext('2d').putImageData(imageData, 0, 0);
      ctx.drawImage(part, 0, 0, width, height);
    } else {
      // Scale up using temp canvas
      this.tempCtx.putImageData(imageData, 0, 0);
      ctx.drawImage(this.tempCanvas, 0, 0, width, height);
    }

    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => blob ? resolve(blob) : reject(new Error('Failed to create PNG')),
        'image/png'
      );
    });
  }

  /**
   * Export and trigger download (via the one FormatRegistry path)
   * @param {string} filename - Filename
   * @param {Object} options - Export options
   */
  async exportAndDownload(filename = 'image.png', options = {}, handle = null) {
    const blob = await this.export(options);
    const name = filename.endsWith('.png') ? filename : `${filename}.png`;
    return FormatRegistry.download(blob, name, 'image/png', handle);
  }

  /**
   * Identify an image buffer by signature (PNG/JPEG/GIF/BMP; PNG as fallback).
   * @param {ArrayBuffer} buffer - Raw file bytes
   * @returns {string} MIME type
   * @private
   */
  _sniffMime(buffer) {
    const b = new Uint8Array(buffer.slice(0, 4));
    if (b[0] === 0xFF && b[1] === 0xD8) return 'image/jpeg';
    if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'image/gif'; // "GIF"
    if (b[0] === 0x42 && b[1] === 0x4D) return 'image/bmp'; // "BM"
    return 'image/png';
  }

  /**
   * Load image from blob. Decodes via a data URL (Helpers owns the FileReader),
   * so no object URLs are created outside the sanctioned owners.
   *
   * A photo larger than SOURCE_OVERSAMPLE times the screen in both directions
   * comes back shrunk to that (smoothly, keeping its shape). Nothing reads a
   * photo at more detail than that: the Sharp method looks at every source
   * pixel a cell covers, and at 4x that is still 16 per screen pixel. A
   * 12 MP phone photo was otherwise carried whole into every preview - 1.3
   * to 3.7 s per slider step (measured 2026-09-28). The import and its
   * preview both load through here, so the preview is still the result.
   * @param {Blob} blob - Image blob
   * @returns {Promise<ImageData>}
   * @private
   */
  async _loadImage(blob) {
    let dataUrl;
    try {
      dataUrl = await Helpers.readFileAsDataURL(blob);
    } catch {
      return null;
    }

    return new Promise((resolve) => {
      const img = new Image();

      img.onload = () => resolve(this._sourceImage(img, img.width, img.height));

      img.onerror = () => resolve(null);

      img.src = dataUrl;
    });
  }

  /**
   * A picture as the import works on it: as it is, or shrunk to SOURCE_OVERSAMPLE times the screen (see _loadImage).
   * @param {CanvasImageSource} drawable
   * @param {number} width
   * @param {number} height
   * @returns {ImageData}
   * @private
   */
  _sourceImage(drawable, width, height) {
    const f = Math.max(SOURCE_OVERSAMPLE * ZX_SPECTRUM.WIDTH / width, SOURCE_OVERSAMPLE * ZX_SPECTRUM.HEIGHT / height);
    const w = f < 1 ? Math.max(1, Math.round(width * f)) : width;
    const h = f < 1 ? Math.max(1, Math.round(height * f)) : height;
    const ctx = Helpers.createCanvas(w, h).getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(drawable, 0, 0, w, h);
    return ctx.getImageData(0, 0, w, h);
  }

  /**
   * Raw RGBA pixels (a GIF frame) as the import works on them, the same way a picture file is.
   * @param {Uint8ClampedArray} rgba - copied, not kept
   * @param {number} width
   * @param {number} height
   * @returns {ImageData}
   */
  sourceFromPixels(rgba, width, height) {
    const canvas = Helpers.createCanvas(width, height);
    canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rgba), width, height), 0, 0);
    return this._sourceImage(canvas, width, height);
  }

  /**
   * Scale image to the screen resolution
   * @param {ImageData} imageData - Source image
   * @param {string} mode - 'fit', 'stretch', or 'crop'
   * @param {number} [outW]
   * @param {number} [outH]
   * @param {?Object} [placement] - a Placement (scale, offset, rotation, flips) chosen in the Import dialog; when
   *   given it replaces `mode`, laid out in screen pixels and multiplied up to outW. What it leaves uncovered is ZX
   *   black, as Fit's bars are.
   * @param {?string} [backdrop] - the colour of what the picture leaves uncovered; null leaves it transparent (a stamp)
   * @returns {ImageData}
   * @private
   */
  _scaleImage(imageData, mode, outW = ZX_SPECTRUM.WIDTH, outH = ZX_SPECTRUM.HEIGHT, placement = null, backdrop = ZX_PALETTE[0]) {
    const canvas = Helpers.createCanvas(outW, outH);
    const ctx = canvas.getContext('2d');

    /*
     * Smooth when SHRINKING, sharp when enlarging.
     *
     * This was unconditionally off, which is right for blowing pixel art up -
     * you want the blocks - and badly wrong for bringing a photograph down.
     * Nearest-neighbour from 1024x768 to 256x192 keeps one pixel in sixteen
     * and discards the rest, so fine detail becomes aliased noise before the
     * quantizer has seen anything, and no amount of palette work recovers it.
     * Averaging is what a downscale is for.
     *
     * The test is the SOURCE size, not the mode: an image already at or below
     * the screen size is being enlarged or left alone, and those want the hard
     * edges.
     */
    // A placement says the size outright: smooth when it draws the picture
    // smaller than its own pixels.
    ctx.imageSmoothingEnabled = placement
      ? Math.abs(placement.scale) / 100 * (outW / ZX_SPECTRUM.WIDTH) < 1
      : imageData.width > ZX_SPECTRUM.WIDTH || imageData.height > ZX_SPECTRUM.HEIGHT;
    ctx.imageSmoothingQuality = 'high';

    // Create source canvas
    const srcCanvas = Helpers.createCanvas(imageData.width, imageData.height);
    const srcCtx = srcCanvas.getContext('2d');
    srcCtx.putImageData(imageData, 0, 0);

    const fillBackdrop = () => {
      if (!backdrop) return;
      ctx.fillStyle = backdrop;
      ctx.fillRect(0, 0, outW, outH);
    };
    if (placement) {
      fillBackdrop();
      Placement.draw(ctx, srcCanvas, imageData.width, imageData.height, placement, outW / ZX_SPECTRUM.WIDTH);
    } else if (mode === 'stretch') {
      ctx.drawImage(srcCanvas, 0, 0, outW, outH);
    } else if (mode === 'fit') {
      const scale = Math.min(
        outW / imageData.width,
        outH / imageData.height
      );
      const newWidth = imageData.width * scale;
      const newHeight = imageData.height * scale;
      const x = (outW - newWidth) / 2;
      const y = (outH - newHeight) / 2;

      // Letterbox in ZX black (palette index 0)
      fillBackdrop();
      ctx.drawImage(srcCanvas, x, y, newWidth, newHeight);
    } else { // crop
      const scale = Math.max(
        outW / imageData.width,
        outH / imageData.height
      );
      const newWidth = imageData.width * scale;
      const newHeight = imageData.height * scale;
      const x = (outW - newWidth) / 2;
      const y = (outH - newHeight) / 2;

      ctx.drawImage(srcCanvas, x, y, newWidth, newHeight);
    }

    return ctx.getImageData(0, 0, outW, outH);
  }

  /**
   * The original, laid out the way the Scaling choice lays it on the screen
   * but at a whole multiple of the screen size, for the Detail (Sharp) method.
   *
   * _sampleCellHiRes maps each screen cell straight onto its source in
   * proportion. Handed the raw original that is Stretch geometry whatever
   * Scaling says, so Sharp ignored Fit and Crop - in the preview and in the
   * import. Laid out here first, the proportional mapping is right for every
   * mode, letterbox bars included. The multiple is the original's own detail,
   * rounded up and capped at SOURCE_OVERSAMPLE, so no source pixel is lost.
   * @param {ImageData} imageData - the ORIGINAL decoded image
   * @param {string} mode - 'fit', 'stretch', or 'crop'
   * @param {?Object} [placement] - see _scaleImage
   * @param {?string} [backdrop] - see _scaleImage
   * @returns {ImageData}
   * @private
   */
  _detailSource(imageData, mode, placement = null, backdrop = ZX_PALETTE[0]) {
    const k = Helpers.clamp(Math.ceil(Math.max(imageData.width / ZX_SPECTRUM.WIDTH,
      imageData.height / ZX_SPECTRUM.HEIGHT)), 1, SOURCE_OVERSAMPLE);
    return this._scaleImage(imageData, mode, ZX_SPECTRUM.WIDTH * k, ZX_SPECTRUM.HEIGHT * k, placement, backdrop);
  }

  /**
   * One cell in a two-screen mode (GigaScreen, MultiGigaScreen, the hi-res
   * pair): its two attributes and both pixel planes, from GigaQuant. The
   * import and the preview both come through here, so the preview IS the
   * result. The hi-res pair has one scheme pair for the whole picture
   * (hiresPick); every other two-screen mode chooses per cell.
   * @returns {{pick:Object, result:Object}}
   * @private
   */
  _gigaCell(hiresPick, decideRGB, cellRGB, dithering, w, h, ox = 0, oy = 0) {
    const pick = hiresPick || GigaQuant.chooseCell(decideRGB);
    return { pick, result: GigaQuant.renderCell(cellRGB, pick, dithering, w, h, undefined, ox, oy) };
  }

  /**
   * Apply an RGB image to the current layer, one attribute cell at a time.
   * Cell geometry comes from the active mode; in ULAplus mode the image
   * first GENERATES the document's 64-register palette (Image2ULAplus
   * pipeline) inside the same undo action, so one Undo restores palette
   * and pixels together.
   * @param {ImageData} imageData - Scaled full-screen image
   * @param {string} dithering - 'none' or 'floyd-steinberg'
   * @param {ImageData} [source] - the ORIGINAL, unscaled image. When given,
   *   each cell's two colours are chosen from every source pixel it covers
   *   rather than from the 64 already-averaged screen pixels - the Detail
   *   method. See _sampleCellHiRes.
   * @private
   */
  _applyToLayer(imageData, dithering, source) {
    const layer = LayerManager.getCurrentLayer();
    if (!layer) return;

    // The palette is document state, set inside the undo action so one Ctrl+Z restores it with the picture.
    UndoRedoService.beginAction('Load PNG');
    const palette = this._makePalette(imageData);
    this._usePalette(palette);
    this._fillLayer(layer, imageData, dithering, source, palette);

    // Sync to AttributeSystem and render
    if (ZX_SPECTRUM.PIXEL_DEPTH <= 1) {
      for (let cellY = 0; cellY < ZX_SPECTRUM.GRID_ROWS; cellY++) {
        for (let cellX = 0; cellX < ZX_SPECTRUM.GRID_COLS; cellX++) {
          const cell = layer.getCell(cellX, cellY);
          if (cell) {
            AttributeSystem.setCell(cellX, cellY, cell);
          }
        }
      }
    }

    LayerManager.composeToCanvas();

    UndoRedoService.endAction();
  }

  /**
   * The colours an import brings with it, made from the picture where the mode has a palette of its own: the Next's
   * registers (median cut to the mode's window, 9-bit snap), ULAplus' 64, or the hi-res pair's two schemes. Nothing in
   * the document changes until _usePalette. The import and its preview both start here.
   * @param {ImageData|{width:number,height:number,data:Uint8ClampedArray}} image - the picture at screen size, or
   *   paletteSheet()'s cells of many
   * @returns {{nextRegs:?Uint16Array, nextRGB:?Array, ulaplusRegs:?Uint8Array, paletteRGBs:?Array, schemes:?Object, hiresPick:?Object}}
   * @private
   */
  _makePalette(image) {
    const made = { nextRegs: null, nextRGB: null, ulaplusRegs: null, paletteRGBs: null, schemes: null, hiresPick: null };
    if (ZX_SPECTRUM.PIXEL_DEPTH > 1) {
      made.nextRegs = PaletteOps.buildNextRegisters(image, ZX_SPECTRUM.PALETTE_SIZE);
      made.nextRGB = Array.from({ length: ZX_SPECTRUM.PALETTE_SIZE }, (_, i) => NEXTRGB333.registerToRGB(made.nextRegs[i]));
    } else if (ACTIVE_SCREEN_MODE.paletteModel === 'ulaplus64') {
      made.ulaplusRegs = this.buildUlaplusPalette(image);
      made.paletteRGBs = Array.from(made.ulaplusRegs, (r) => ULAPLUS.registerToRGB(r));
    } else if (ZX_SPECTRUM.SCREENS === 2 && ACTIVE_SCREEN_MODE.paletteModel === 'timexMono') {
      made.schemes = GigaQuant.chooseHiresSchemes(image);
      made.hiresPick = GigaQuant.hiresPick(made.schemes.inkA, made.schemes.inkB);
    }
    return made;
  }

  /** Make a palette from _makePalette the document's. @private */
  _usePalette(palette) {
    if (!window.ColorManager) return;
    if (palette.nextRegs) ColorManager.setNextRegisters(palette.nextRegs);
    if (palette.ulaplusRegs) ColorManager.setUlaplusRegisters(palette.ulaplusRegs);
    if (palette.schemes) {
      ColorManager.setTimexHiresInk(palette.schemes.inkA);
      ColorManager.setTimexHiresInkB(palette.schemes.inkB);
    }
  }

  /** Does an import make a palette for the whole document in this mode? */
  makesPalette() {
    return ZX_SPECTRUM.PIXEL_DEPTH > 1 || ACTIVE_SCREEN_MODE.paletteModel === 'ulaplus64' ||
      (ZX_SPECTRUM.SCREENS === 2 && ACTIVE_SCREEN_MODE.paletteModel === 'timexMono');
  }

  /**
   * One picture that stands for several, for _makePalette: 8x8 cells taken evenly from each picture as it will lie on the
   * screen, SHEET_SCREENS screens of them at most. An animation has one palette for all its frames.
   * @param {ImageData[]} images - decoded pictures
   * @param {Object} [options] - { scaling, placement, brightness, contrast }
   * @returns {{width:number,height:number,data:Uint8ClampedArray}}
   */
  paletteSheet(images, options = {}) {
    const { scaling = 'fit', placement = null, brightness = 0, contrast = 0 } = options;
    const W = ZX_SPECTRUM.WIDTH, cols = W >> 3, cells = cols * (ZX_SPECTRUM.HEIGHT >> 3);
    const every = Math.ceil(images.length / SHEET_SCREENS);
    const taken = [];
    images.forEach((image, n) => {
      const adjusted = (brightness || contrast) ? this.applyBrightnessContrast(image, brightness, contrast) : image;
      const data = this._scaleImage(adjusted, scaling, undefined, undefined, placement).data;
      for (let c = n % every; c < cells; c += every) taken.push([data, c]);
    });
    const rows = Math.ceil(taken.length / cols);
    const sheet = new Uint8ClampedArray(cols * rows * 64 * 4);
    for (let i = 0; i < cols * rows; i++) {
      const [data, c] = taken[i % taken.length];
      for (let y = 0; y < 8; y++) {
        const from = (((Math.floor(c / cols) * 8 + y) * W) + (c % cols) * 8) * 4;
        sheet.set(data.subarray(from, from + 32), ((Math.floor(i / cols) * 8 + y) * W + (i % cols) * 8) * 4);
      }
    }
    return { width: W, height: rows * 8, data: sheet };
  }

  /**
   * Convert an animation's frames, each as a whole-screen import would, with one palette for them all.
   * @param {?Object} sheet - paletteSheet() of the frames, where makesPalette()
   * @param {Object} [options] - as parse()
   * @returns {{usePalette: function(), convert: function(ImageData): Object}} convert gives a frame's packed grid (a cel)
   *   and leaves the document alone; usePalette makes the frames' palette the document's
   */
  frameConverter(sheet, options = {}) {
    const { dithering = 'floyd-steinberg', scaling = 'fit', method = 'standard', placement = null,
            brightness = 0, contrast = 0 } = options;
    const palette = sheet ? this._makePalette(sheet) : {};
    const layer = new Layer(0, '', false, -1);
    return {
      usePalette: () => this._usePalette(palette),
      convert: (image) => {
        const adjusted = (brightness || contrast) ? this.applyBrightnessContrast(image, brightness, contrast) : image;
        const scaled = this._scaleImage(adjusted, scaling, undefined, undefined, placement);
        this._fillLayer(layer, scaled, dithering, method === 'detail' ? this._detailSource(adjusted, scaling, placement) : null, palette);
        return layer.packAttributeData();
      }
    };
  }

  /**
   * Quantize a screen-sized picture into a layer's cells, every one of them.
   * @param {LayerClass} layer
   * @param {ImageData} imageData - Scaled full-screen image
   * @param {string} dithering
   * @param {?ImageData} source - see _applyToLayer
   * @param {Object} palette - from _makePalette
   * @private
   */
  _fillLayer(layer, imageData, dithering, source, palette) {
    // Indexed Next modes (Phase 13): no cell constraint - per-pixel nearest index with optional error diffusion
    if (ZX_SPECTRUM.PIXEL_DEPTH > 1) {
      const indices = this._quantizeIndices(imageData, dithering, palette.nextRGB);
      for (let y = 0; y < ZX_SPECTRUM.HEIGHT; y++) {
        for (let x = 0; x < ZX_SPECTRUM.WIDTH; x++) {
          layer.setPixelIndex(x, y, indices[y * ZX_SPECTRUM.WIDTH + x]);
        }
      }
      return;
    }

    const cw = ZX_SPECTRUM.CELL_WIDTH;
    const ch = ZX_SPECTRUM.CELL_HEIGHT;
    const twoScreens = ZX_SPECTRUM.SCREENS === 2;
    const { paletteRGBs, hiresPick } = palette;

    for (let cellY = 0; cellY < ZX_SPECTRUM.GRID_ROWS; cellY++) {
      for (let cellX = 0; cellX < ZX_SPECTRUM.GRID_COLS; cellX++) {
        const { cellRGB, decideRGB } =
          this._cellSamples(imageData, source, cellX, cellY, cw, ch);

        // Two-screen modes: four steady colours per cell, both screens
        // written (docs/design/specs/2026-09-26-gigascreen-photo-import-design.md)
        if (twoScreens) {
          const { pick, result } =
            this._gigaCell(hiresPick, decideRGB, cellRGB, dithering, cw, ch, cellX * cw, cellY * ch);
          layer.setCell(cellX, cellY, {
            ink: pick.a.ink, paper: pick.a.paper, bright: pick.a.bright, flash: false,
            pixels: result.pixelsA,
            inkB: pick.b.ink, paperB: pick.b.paper, brightB: pick.b.bright, flashB: false,
            pixelsB: result.pixelsB
          });
          continue;
        }

        let attrs, pixels;
        if (paletteRGBs) {
          const pick = this._chooseCellPairUlaplus(decideRGB, paletteRGBs);
          pixels = this._renderCellMask(cellRGB, pick, dithering, cw, ch, cellX * cw, cellY * ch);
          attrs = {
            ink: pick.inkSlot,
            paper: pick.paperSlot,
            bright: (pick.clut & 1) !== 0,
            flash: (pick.clut & 2) !== 0
          };
        } else {
          const pair = this._cellPair(decideRGB);
          pixels = this._renderCellMask(cellRGB, pair, dithering, cw, ch, cellX * cw, cellY * ch);
          attrs = {
            ink: pair.ink % 8,
            paper: pair.paper % 8,
            bright: pair.bright,
            flash: false
          };
        }

        layer.setCell(cellX, cellY, {
          ink: attrs.ink,
          paper: attrs.paper,
          bright: attrs.bright,
          flash: attrs.flash,
          pixels: pixels
        });
      }
    }
  }

  /**
   * Decode a raw image file buffer to RGBA (Import Conversion dialog seam).
   * @param {ArrayBuffer} buffer - File bytes (any image type the browser decodes)
   * @param {string} [mime] - MIME type hint
   * @returns {Promise<ImageData|null>}
   */
  async decodeToImageData(buffer, mime = 'image/png') {
    return this._loadImage(new Blob([buffer], { type: mime }));
  }

  /**
   * Brightness/contrast adjustment — pure pixel math (Node-tested).
   * brightness -100..100 maps to an additive shift of ±127; contrast
   * -100..100 uses the standard 259-based factor around the 128 midpoint.
   * Alpha is preserved. The input is not mutated.
   * @param {ImageData|{width:number,height:number,data:Uint8ClampedArray}} imageData
   * @param {number} brightness - -100..100 (0 = unchanged)
   * @param {number} contrast - -100..100 (0 = unchanged)
   * @returns {ImageData|{width:number,height:number,data:Uint8ClampedArray}}
   */
  applyBrightnessContrast(imageData, brightness = 0, contrast = 0) {
    const w = imageData.width, h = imageData.height;
    const src = imageData.data;
    const out = (typeof ImageData === 'function')
      ? new ImageData(w, h)
      : { width: w, height: h, data: new Uint8ClampedArray(src.length) };
    const dst = out.data;

    const shift = Helpers.clamp(brightness, -100, 100) * 127 / 100;
    const c = Helpers.clamp(contrast, -100, 100) * 255 / 100;
    const factor = (259 * (c + 255)) / (255 * (259 - c));

    for (let i = 0; i < src.length; i += 4) {
      dst[i]     = factor * (src[i]     + shift - 128) + 128;
      dst[i + 1] = factor * (src[i + 1] + shift - 128) + 128;
      dst[i + 2] = factor * (src[i + 2] + shift - 128) + 128;
      dst[i + 3] = src[i + 3];   // Uint8ClampedArray clamps the colour writes
    }
    return out;
  }

  /**
   * Quantize an RGBA image to the ZX screen exactly as parse() would apply
   * it, but return the result as full-screen RGBA instead of touching any
   * layer — the Import Conversion dialog renders this as its live preview.
   * Input already at screen size skips the (canvas-based) scaling step, so
   * this path is pure math end to end.
   * @param {ImageData|{width:number,height:number,data:Uint8ClampedArray}} imageData
   * @param {Object} [options] - { dithering, scaling, method, placement }
   * @returns {{width:number,height:number,data:Uint8ClampedArray}}
   */
  quantizeForPreview(imageData, options = {}) {
    const { dithering = 'floyd-steinberg', scaling = 'fit', method = 'standard', placement = null } = options;
    return this._quantizePrepared(this._preparePreview(imageData, scaling, placement),
      { method, dithering });
  }

  /**
   * Render EVERY conversion in IMPORT_METHODS from one decoded image — what
   * the Import dialog shows side by side.
   *
   * The downscale and the generated palette depend only on the source and the
   * scaling mode, not on the method, so they are computed ONCE and shared.
   * Looping quantizeForPreview instead re-scaled the whole photo and rebuilt
   * the palette three times per slider tick.
   * @param {ImageData|{width:number,height:number,data:Uint8ClampedArray}} imageData
   * @param {Object} [options] - { scaling, placement }
   * @returns {Array<{id:string,preview:{width:number,height:number,data:Uint8ClampedArray}}>}
   */
  quantizePreviewSet(imageData, options = {}) {
    const render = this.previewRenderer(imageData, options.scaling || 'fit', options.placement || null);
    return IMPORT_METHODS.map((m) => ({ id: m.id, preview: render(m.id) }));
  }

  /**
   * quantizePreviewSet one method at a time: the shared half is done once,
   * here, and the function returned renders any IMPORT_METHODS id from it.
   * The dialog renders the chosen method at once and the other two when a
   * slider rests, so a drag redraws one preview per frame, not three.
   * @param {ImageData|{width:number,height:number,data:Uint8ClampedArray}} imageData
   * @param {string} scaling
   * @param {?Object} [placement] - see _scaleImage
   * @param {boolean} [asStamp] - show the stamp a paste makes (stampFromImage), not a whole-screen import
   * @param {?Object} [sheet] - paletteSheet() of an animation's frames: the palette comes from them all, not this picture
   * @returns {function(string): {width:number,height:number,data:Uint8ClampedArray}}
   */
  previewRenderer(imageData, scaling, placement = null, asStamp = false, sheet = null) {
    const prepared = asStamp ? this._prepareStamp(imageData, scaling, placement)
      : this._preparePreview(imageData, scaling, placement, sheet);
    return (id, dithering) => {
      const spec = IMPORT_METHODS.find((m) => m.id === id);
      // The chosen Dither method drives Smooth and Sharp; Flat is "no dither" by definition. (The dialog hands Sharp a method only once one
      // was chosen, so Sharp as first shown is unchanged.)
      const chosen = dithering && id !== 'flat' ? { ...spec, dithering } : spec;
      return asStamp ? this._paintStamp(this._quantizeStamp(prepared, chosen)) : this._quantizePrepared(prepared, chosen);
    };
  }

  /**
   * The method-independent half of a preview: scale to the screen once and
   * generate whatever palette the mode wants from the result.
   * @returns {{scaled:Object, source:?Object, nextRGB:?Array, paletteRGBs:?Array}}
   * @private
   */
  _preparePreview(imageData, scaling, placement = null, sheet = null) {
    // A screen-sized picture needs no scaling, unless a placement moves it
    const scaled = (!placement && imageData.width === ZX_SPECTRUM.WIDTH &&
                    imageData.height === ZX_SPECTRUM.HEIGHT)
      ? imageData
      : this._scaleImage(imageData, scaling, undefined, undefined, placement);
    // The Detail method needs the full-resolution image for the per-cell
    // colour choice, laid out by the same Scaling as the screen copy
    const source = imageData !== scaled ? this._detailSource(imageData, scaling, placement) : null;

    // The palette the import would make, WITHOUT touching the document's
    const { nextRGB, paletteRGBs, hiresPick } = this._makePalette(sheet || scaled);
    return { scaled, source, nextRGB, paletteRGBs, giga: ZX_SPECTRUM.SCREENS === 2, hiresPick };
  }

  /**
   * The method-dependent half: quantize a prepared image under one conversion.
   * @param {Object} prepared - from _preparePreview
   * @param {Object} spec - { method, dithering } (an IMPORT_METHODS entry)
   * @private
   */
  _quantizePrepared(prepared, spec) {
    const { scaled, nextRGB, paletteRGBs } = prepared;
    const { dithering } = spec;
    const source = spec.method === 'detail' ? prepared.source : null;

    if (nextRGB) {
      const indices = this._quantizeIndices(scaled, dithering, nextRGB);
      const out = new Uint8ClampedArray(ZX_SPECTRUM.WIDTH * ZX_SPECTRUM.HEIGHT * 4);
      for (let i = 0; i < indices.length; i++) {
        const rgb = nextRGB[indices[i]];
        out[i * 4] = rgb[0]; out[i * 4 + 1] = rgb[1];
        out[i * 4 + 2] = rgb[2]; out[i * 4 + 3] = 255;
      }
      return { width: ZX_SPECTRUM.WIDTH, height: ZX_SPECTRUM.HEIGHT, data: out };
    }

    const cw = ZX_SPECTRUM.CELL_WIDTH;
    const ch = ZX_SPECTRUM.CELL_HEIGHT;
    const out = new Uint8ClampedArray(ZX_SPECTRUM.WIDTH * ZX_SPECTRUM.HEIGHT * 4);

    for (let cellY = 0; cellY < ZX_SPECTRUM.GRID_ROWS; cellY++) {
      for (let cellX = 0; cellX < ZX_SPECTRUM.GRID_COLS; cellX++) {
        // Same two samples as the import path, so the preview IS the result
        const { cellRGB, decideRGB } =
          this._cellSamples(scaled, source, cellX, cellY, cw, ch);

        // Two-screen modes: the Average blend of the cell's steady slots,
        // from the same _gigaCell the import writes with
        if (prepared.giga) {
          const { result } = this._gigaCell(prepared.hiresPick, decideRGB, cellRGB, dithering, cw, ch, cellX * cw, cellY * ch);
          const start = ZX_COORDS.cellToPixel(cellX, cellY);
          for (let dy = 0; dy < ch; dy++) {
            for (let dx = 0; dx < cw; dx++) {
              const rgb = result.slotRGB[result.slots[dy * cw + dx]];
              const o = ((start.y + dy) * ZX_SPECTRUM.WIDTH + (start.x + dx)) * 4;
              out[o] = rgb[0]; out[o + 1] = rgb[1]; out[o + 2] = rgb[2]; out[o + 3] = 255;
            }
          }
          continue;
        }

        let rows, inkRGB, paperRGB;
        if (paletteRGBs) {
          const pick = this._chooseCellPairUlaplus(decideRGB, paletteRGBs);
          rows = this._renderCellMask(cellRGB, pick, dithering, cw, ch, cellX * cw, cellY * ch);
          inkRGB = pick.inkRGB;
          paperRGB = pick.paperRGB;
        } else {
          const pair = this._cellPair(decideRGB);
          rows = this._renderCellMask(cellRGB, pair, dithering, cw, ch, cellX * cw, cellY * ch);
          // Which pixels are ink is decided against the hardware colours (so an import gives the
          // same bytes in every browser); the preview is PAINTED with the standard colours the
          // person has set in Preferences, so it matches the picture they will get.
          const shown = (i) => (window.ColorManager && ColorManager.getStandardColoursRGB
            ? ColorManager.getStandardColoursRGB()[i] : ZX_PALETTE_RGB[i]);
          inkRGB = shown(pair.ink);
          paperRGB = shown(pair.paper);
        }

        const start = ZX_COORDS.cellToPixel(cellX, cellY);
        for (let dy = 0; dy < ch; dy++) {
          for (let dx = 0; dx < cw; dx++) {
            const isInk = (rows[dy] >> (cw - 1 - dx)) & 1;
            const rgb = isInk ? inkRGB : paperRGB;
            const o = ((start.y + dy) * ZX_SPECTRUM.WIDTH + (start.x + dx)) * 4;
            out[o] = rgb[0]; out[o + 1] = rgb[1]; out[o + 2] = rgb[2]; out[o + 3] = 255;
          }
        }
      }
    }

    return { width: ZX_SPECTRUM.WIDTH, height: ZX_SPECTRUM.HEIGHT, data: out };
  }

  /**
   * Quantize a full-screen RGBA image to per-pixel palette indices for the
   * active indexed mode (Phase 13): nearest active-palette entry, with
   * Floyd–Steinberg error diffusion when requested. Pure math — shared by
   * the import apply and the Import dialog preview.
   * @param {ImageData|{width,height,data}} imageData - Screen-sized RGBA
   * @param {string} dithering - 'none' or 'floyd-steinberg'
   * @param {Array<number[]>} [paletteOverride] - Quantize against this RGB
   *   list instead of the document palette (preview path)
   * @returns {Int16Array} width*height palette indices
   */
  _quantizeIndices(imageData, dithering, paletteOverride = null) {
    const W = ZX_SPECTRUM.WIDTH, H = ZX_SPECTRUM.HEIGHT;
    const paletteRGB = paletteOverride ||
      Array.from({ length: ZX_SPECTRUM.PALETTE_SIZE }, (_, i) => ColorManager.getRGB(i));
    const n = paletteRGB.length;
    // Any Dither method (all 31 of ZX Paintbrush's) places each pixel between its two nearest palette colours, over the whole screen as
    // one block - Dither.paletteIndices. The importer's own Floyd-Steinberg diffusion (the default) is kept exactly as it was, and a name
    // that is no method falls back to it.
    if (this._isDitherMethod(dithering)) {
      const rgb = new Float32Array(W * H * 3);
      for (let i = 0; i < W * H; i++) {
        rgb[i * 3] = imageData.data[i * 4];
        rgb[i * 3 + 1] = imageData.data[i * 4 + 1];
        rgb[i * 3 + 2] = imageData.data[i * 4 + 2];
      }
      return Int16Array.from(Dither.paletteIndices(rgb, paletteRGB, dithering, W, H, 0, 0));
    }
    if (dithering !== 'none') dithering = 'floyd-steinberg';

    // Float working copy for error diffusion
    const work = new Float32Array(W * H * 3);
    for (let i = 0; i < W * H; i++) {
      work[i * 3] = imageData.data[i * 4];
      work[i * 3 + 1] = imageData.data[i * 4 + 1];
      work[i * 3 + 2] = imageData.data[i * 4 + 2];
    }

    const fs = dithering === 'floyd-steinberg';
    const out = new Int16Array(W * H);
    // The palette as one flat array, and - without dithering, where every
    // colour is a whole number - each colour's nearest entry remembered: a
    // screen repeats its colours, and a 256-entry search per pixel was most
    // of a Layer 2 import preview (measured 2026-09-28). Same arithmetic in
    // the same order, so the same entry wins.
    const P = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) {
      P[i * 3] = paletteRGB[i][0]; P[i * 3 + 1] = paletteRGB[i][1]; P[i * 3 + 2] = paletteRGB[i][2];
    }
    const memo = fs ? null : new Map();
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const p = (y * W + x) * 3;
        const r = work[p], g = work[p + 1], b = work[p + 2];
        const key = memo ? (r << 16) | (g << 8) | b : -1;
        let best = memo ? memo.get(key) : undefined;
        if (best === undefined) {
          best = 0;
          let bestD = Infinity;
          for (let i = 0, o = 0; i < n; i++, o += 3) {
            const d = (r - P[o]) * (r - P[o]) + (g - P[o + 1]) * (g - P[o + 1])
              + (b - P[o + 2]) * (b - P[o + 2]);
            if (d < bestD) { bestD = d; best = i; }
          }
          if (memo) memo.set(key, best);
        }
        out[y * W + x] = best;
        if (fs) {
          const pr = paletteRGB[best];
          const er = r - pr[0], eg = g - pr[1], eb = b - pr[2];
          const spread = (dx, dy, f) => {
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || nx >= W || ny >= H) return;
            const q = (ny * W + nx) * 3;
            work[q] += er * f; work[q + 1] += eg * f; work[q + 2] += eb * f;
          };
          spread(1, 0, 7 / 16); spread(-1, 1, 3 / 16);
          spread(0, 1, 5 / 16); spread(1, 1, 1 / 16);
        }
      }
    }
    return out;
  }

  // -- A picture as a stamp (a paste from another program) --------------------

  /**
   * An image blob converted into a stamp, with the Import dialog's options: the same conversions as parse(), but the
   * picture on the canvas is kept and the result floats over it.
   * @param {Blob} blob - Any image type the browser can decode
   * @param {Object} [options] - as parse()
   * @returns {Promise<Object|null|undefined>} see stampFromImage; undefined if it could not be read as a picture
   */
  async pictureStamp(blob, options = {}) {
    const imageData = await this._loadImage(blob);
    return imageData ? this.stampFromImage(imageData, options) : undefined;
  }

  /**
   * Convert an RGBA image into stamp data: the pixels, and the attribute of every cell it covers (or, in the indexed
   * modes, every pixel's palette index). A stamp joins the picture already there, so it is matched to the palette in
   * use - opening a picture makes a palette of its own instead.
   * @param {ImageData|{width:number,height:number,data:Uint8ClampedArray}} imageData
   * @param {Object} [options] - { dithering, scaling, method, placement, brightness, contrast }
   * @returns {?{mask:boolean[][], width:number, height:number, x:number, y:number, attrs:?Array<?number>,
   *   attrGrid:?Object, indices:?number[][], opts:Object}} null if no part of the picture is on the screen
   */
  stampFromImage(imageData, options = {}) {
    const { dithering = 'floyd-steinberg', scaling = 'fit', method = 'standard', placement = null,
            brightness = 0, contrast = 0 } = options;
    const adjusted = (brightness !== 0 || contrast !== 0)
      ? this.applyBrightnessContrast(imageData, brightness, contrast) : imageData;
    return this._quantizeStamp(this._prepareStamp(adjusted, scaling, placement), { method, dithering });
  }

  /**
   * The method-independent half of a stamp: the picture laid on an empty screen, and which pixels it covers.
   * @returns {{scaled:Object, covered:Uint8Array, source:?Object}}
   * @private
   */
  _prepareStamp(imageData, scaling, placement) {
    const asIs = !placement && imageData.width === ZX_SPECTRUM.WIDTH && imageData.height === ZX_SPECTRUM.HEIGHT;
    const { image, covered } = this._cutOut(asIs ? imageData
      : this._scaleImage(imageData, scaling, undefined, undefined, placement, null));
    const source = asIs ? null : this._cutOut(this._detailSource(imageData, scaling, placement, null)).image;
    return { scaled: image, covered, source };
  }

  /**
   * Split an image into solid and see-through pixels, at half transparent: a stamp pixel is there or it is not. The
   * see-through ones turn white, the usual paper.
   * @returns {{image:{width:number,height:number,data:Uint8ClampedArray}, covered:Uint8Array}}
   * @private
   */
  _cutOut(imageData) {
    const data = Uint8ClampedArray.from(imageData.data);
    const covered = new Uint8Array(data.length / 4);
    for (let i = 0, o = 0; i < covered.length; i++, o += 4) {
      if (data[o + 3] >= 128) covered[i] = 1;
      else data[o] = data[o + 1] = data[o + 2] = 255;
      data[o + 3] = 255;
    }
    return { image: { width: imageData.width, height: imageData.height, data }, covered };
  }

  /**
   * The method-dependent half: a prepared stamp quantized under one conversion. The cells are decided by the same parts
   * as an opened picture's. A cell the picture does not touch is a hole (null); in one it covers partly, the rest is paper.
   * @private
   */
  _quantizeStamp(prepared, spec) {
    const { scaled, covered } = prepared;
    const { dithering } = spec;
    const source = spec.method === 'detail' ? prepared.source : null;
    const W = ZX_SPECTRUM.WIDTH, H = ZX_SPECTRUM.HEIGHT;

    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (!covered[y * W + x]) continue;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        y1 = y;
      }
    }
    if (x1 < 0) return null;
    const width = x1 - x0 + 1, height = y1 - y0 + 1;
    const rowsOf = (fn) => Array.from({ length: height }, (_, y) =>
      Array.from({ length: width }, (_, x) => fn((y + y0) * W + x + x0)));
    const stamp = { width, height, x: x0, y: y0, mask: null, attrs: null, attrGrid: null, indices: null, opts: {} };

    if (ZX_SPECTRUM.PIXEL_DEPTH > 1) {
      const indices = this._quantizeIndices(scaled, dithering);
      stamp.mask = rowsOf((i) => covered[i] === 1);
      stamp.indices = rowsOf((i) => (covered[i] ? indices[i] : -1));
      return stamp;
    }

    // The picture covers what is under it; Transform > Paper pixels can let that show instead
    stamp.opts.clearDots = 'overlap';
    const cw = ZX_SPECTRUM.CELL_WIDTH, ch = ZX_SPECTRUM.CELL_HEIGHT;
    const paletteRGBs = ACTIVE_SCREEN_MODE.paletteModel === 'ulaplus64'
      ? Array.from(ColorManager.getUlaplusRegisters(), (r) => ULAPLUS.registerToRGB(r)) : null;
    const tones = ACTIVE_SCREEN_MODE.paletteModel === 'timexMono' ? this._hiresStampPair() : null;
    const cx0 = Math.floor(x0 / cw), cx1 = Math.floor(x1 / cw);
    const cy0 = Math.floor(y0 / ch), cy1 = Math.floor(y1 / ch);
    const bits = new Uint8Array(W * H);
    const attrs = [];
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        let count = 0;
        for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) count += covered[(cy * ch + y) * W + cx * cw + x];
        if (!count) { attrs.push(null); continue; }
        const { cellRGB, decideRGB } = this._cellSamples(scaled, source, cx, cy, cw, ch);
        const { attr, rows } = this._stampCell(decideRGB, cellRGB, dithering, cw, ch, cx * cw, cy * ch,
          { paletteRGBs, tones, whole: count === cw * ch });
        attrs.push(attr);
        for (let y = 0; y < ch; y++) {
          for (let x = 0; x < cw; x++) {
            const i = (cy * ch + y) * W + cx * cw + x;
            if (covered[i] && (rows[y] >> (cw - 1 - x)) & 1) bits[i] = 1;
          }
        }
      }
    }
    stamp.mask = rowsOf((i) => bits[i] === 1);
    // Timex hi-res has one colour pair for the whole screen: its stamps are pixels only
    if (!tones) {
      stamp.attrs = attrs;
      stamp.attrGrid = { cols: cx1 - cx0 + 1, rows: cy1 - cy0 + 1, cw, ch, ox: x0 - cx0 * cw, oy: y0 - cy0 * ch };
    }
    return stamp;
  }

  /**
   * One stamp cell: its attribute byte and its pixel rows.
   * @private
   */
  _stampCell(decideRGB, cellRGB, dithering, cw, ch, ox, oy, { paletteRGBs, tones, whole }) {
    let pick, attr = null;
    if (tones) {
      pick = tones;
    } else if (paletteRGBs) {
      pick = this._chooseCellPairUlaplus(decideRGB, paletteRGBs);
      attr = { ink: pick.inkSlot, paper: pick.paperSlot, bright: (pick.clut & 1) !== 0, flash: (pick.clut & 2) !== 0 };
    } else {
      let pair = this._chooseCellPair(decideRGB);
      // Where the picture ends inside the cell the rest is paper, so the lighter colour (see-through is white) is the paper
      if (!whole && this._luma(ZX_PALETTE_RGB[pair.ink]) > this._luma(ZX_PALETTE_RGB[pair.paper])) {
        pair = { ink: pair.paper, paper: pair.ink, bright: pair.bright };
      }
      pick = { inkRGB: ZX_PALETTE_RGB[pair.ink], paperRGB: ZX_PALETTE_RGB[pair.paper] };
      attr = { ink: pair.ink & 7, paper: pair.paper & 7, bright: pair.bright, flash: false };
    }
    let rows;
    if (pick.inkRGB.every((v, i) => v === pick.paperRGB[i])) {
      // One colour only: which pixels are ink is a free choice, so a dark cell is solid and a light one empty
      rows = new Uint8Array(ch).fill(this._luma(pick.inkRGB) < 128 ? (1 << cw) - 1 : 0);
    } else {
      rows = this._renderCellMask(cellRGB, pick, dithering, cw, ch, ox, oy);
    }
    return { attr: attr && SelectionService.packStampAttr(attr), rows };
  }

  /** Brightness of a colour as the eye weighs it, 0-255. @private */
  _luma(rgb) {
    return rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114;
  }

  /**
   * The two colours a Timex hi-res stamp has: the scheme in use. A stamp's pixel lands on both screens of the hi-res
   * pair, so there it is the two schemes' mix.
   * @private
   */
  _hiresStampPair() {
    const { ink, paper } = this._cellPair(null);
    const one = { inkRGB: ZX_PALETTE_RGB[ink], paperRGB: ZX_PALETTE_RGB[paper] };
    if (ZX_SPECTRUM.SCREENS !== 2) return one;
    const p = GigaQuant.hiresPick(ColorManager.getTimexHiresInk(), ColorManager.getTimexHiresInkB());
    const mix = (k) => GigaQuant.blend(GigaQuant.colourRGB(p.a[k], p.a.bright), GigaQuant.colourRGB(p.b[k], p.b.bright));
    const both = { inkRGB: mix('ink'), paperRGB: mix('paper') };
    // Opposite schemes mix to one and the same colour; the first screen's pair still tells ink from paper
    return both.inkRGB.every((v, i) => v === both.paperRGB[i]) ? one : both;
  }

  /**
   * Paint a stamp as full-screen RGBA, for the Import dialog's preview: the colours it will have on the canvas, and
   * nothing (alpha 0) where it places nothing.
   * @param {?Object} stamp - from _quantizeStamp
   * @private
   */
  _paintStamp(stamp) {
    const W = ZX_SPECTRUM.WIDTH, H = ZX_SPECTRUM.HEIGHT;
    const out = new Uint8ClampedArray(W * H * 4);
    const shown = (attr, isInk) => {
      const a = attr == null ? { ink: 0, paper: 0, bright: false, flash: false } : SelectionService.unpackStampAttr(attr);
      const of = (plane) => {
        const i = ColorManager.attrToIndices(a, plane);
        return ColorManager.getRGB(isInk ? i.ink : i.paper);
      };
      return ZX_SPECTRUM.SCREENS === 2 ? GigaQuant.blend(of(0), of(1)) : of(0);
    };
    const pairs = new Map();   // attribute byte -> its [paper, ink] colours
    for (let y = 0; stamp && y < stamp.height; y++) {
      for (let x = 0; x < stamp.width; x++) {
        let rgb;
        if (stamp.indices) {
          if (stamp.indices[y][x] < 0) continue;
          rgb = ColorManager.getRGB(stamp.indices[y][x]);
        } else {
          const g = stamp.attrGrid;
          const attr = g ? stamp.attrs[Math.floor((y + g.oy) / g.ch) * g.cols + Math.floor((x + g.ox) / g.cw)] : null;
          if (g && attr == null) continue;
          if (!pairs.has(attr)) pairs.set(attr, [shown(attr, false), shown(attr, true)]);
          rgb = pairs.get(attr)[stamp.mask[y][x] ? 1 : 0];
        }
        const o = ((stamp.y + y) * W + stamp.x + x) * 4;
        out[o] = rgb[0]; out[o + 1] = rgb[1]; out[o + 2] = rgb[2]; out[o + 3] = 255;
      }
    }
    return { width: W, height: H, data: out };
  }

  /**
   * The two RGB samples one cell is decided from, for either conversion —
   * shared by the import apply and the dialog preview so the preview cannot
   * drift from the result it is promising.
   *
   * Detail method (source given): decide the colours from the full-resolution
   * source and the mask from per-output-pixel means. Everything downstream is
   * unchanged - both samplers hand back the same flat RGB shape.
   * @param {ImageData} screen - the scaled, screen-sized image
   * @param {?ImageData} source - the ORIGINAL, or null for the standard method
   * @returns {{cellRGB: Float32Array, decideRGB: Float32Array}}
   * @private
   */
  _cellSamples(screen, source, cellX, cellY, w, h) {
    if (!source) {
      const cellRGB = this._extractCellRGB(screen, cellX, cellY, w, h);
      return { cellRGB, decideRGB: cellRGB };
    }
    const hiRes = this._sampleCellHiRes(source, cellX, cellY, w, h);
    return { cellRGB: hiRes.blocks, decideRGB: hiRes.full };
  }

  /**
   * Sample one cell from the FULL-RESOLUTION source instead of the scaled
   * screen, for the Detail conversion method.
   *
   * Scaling to 256x192 first averages a 4x4 block of a 1024x768 photo into a
   * single pixel BEFORE anything decides what colour the cell should be, so
   * fine bright detail is already grey by the time the quantizer sees it. Here
   * the cell's two colours are chosen from every source pixel the cell covers
   * - 768 of them for a 1024x768 photo rather than 64 - and only the MASK is
   * decided at screen resolution, from the mean of each output pixel's own
   * source block.
   *
   * Returns both samples because they answer different questions: `full` is
   * the evidence for "which two colours", `blocks` is the evidence for "which
   * of the two, here". Both are flat [r,g,b,...] so the existing pair choosers
   * and mask renderer take them unchanged - they are length-agnostic.
   *
   * `full` is a view on a REUSED scratch buffer, valid only until the next
   * call: at 12 MP a fresh allocation per cell churned ~137 MiB per render,
   * on the animation frame the slider drag runs on. Every consumer reads it
   * synchronously; anything that wants to keep it must copy it.
   *
   * @param {ImageData} source - the ORIGINAL decoded image
   * @param {number} cellX @param {number} cellY - cell position on the screen grid
   * @param {number} w @param {number} h - cell size in screen pixels
   * @returns {{full: Float32Array, blocks: Float32Array}}
   * @private
   */
  _sampleCellHiRes(source, cellX, cellY, w, h) {
    const sx = source.width / ZX_SPECTRUM.WIDTH;
    const sy = source.height / ZX_SPECTRUM.HEIGHT;
    const x0 = Math.floor(cellX * w * sx), x1 = Math.max(x0 + 1, Math.round((cellX + 1) * w * sx));
    const y0 = Math.floor(cellY * h * sy), y1 = Math.max(y0 + 1, Math.round((cellY + 1) * h * sy));

    const need = (x1 - x0) * (y1 - y0) * 3;
    if (!this._hiResScratch || this._hiResScratch.length < need) {
      this._hiResScratch = new Float32Array(need);
    }
    // Read once: `data` and `width` are getters on a real ImageData
    const data = source.data, sw = source.width, sh = source.height;
    const full = this._hiResScratch;
    let f = 0;
    for (let y = y0; y < y1 && y < sh; y++) {
      for (let x = x0; x < x1 && x < sw; x++) {
        const i = (y * sw + x) * 4;
        full[f++] = data[i];
        full[f++] = data[i + 1];
        full[f++] = data[i + 2];
      }
    }

    const blocks = new Float32Array(w * h * 3);
    const bw = (x1 - x0) / w, bh = (y1 - y0) / h;
    for (let py = 0; py < h; py++) {
      for (let px = 0; px < w; px++) {
        const bx0 = Math.floor(x0 + px * bw), bx1 = Math.max(bx0 + 1, Math.floor(x0 + (px + 1) * bw));
        const by0 = Math.floor(y0 + py * bh), by1 = Math.max(by0 + 1, Math.floor(y0 + (py + 1) * bh));
        let r = 0, g = 0, b = 0, n = 0;
        for (let y = by0; y < by1 && y < sh; y++) {
          for (let x = bx0; x < bx1 && x < sw; x++) {
            const i = (y * sw + x) * 4;
            r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
          }
        }
        const o = (py * w + px) * 3;
        blocks[o] = r / n; blocks[o + 1] = g / n; blocks[o + 2] = b / n;
      }
    }
    return { full: full.subarray(0, f), blocks };
  }

  /**
   * Copy one attribute cell's RGB values out of an ImageData
   * @param {ImageData} imageData - Full-screen source
   * @param {number} cellX - Cell column
   * @param {number} cellY - Cell row
   * @param {number} [w] - Cell width in px (default: the 8×8 block)
   * @param {number} [h] - Cell height in px
   * @returns {Float32Array} w*h x [r,g,b], row-major
   * @private
   */
  _extractCellRGB(imageData, cellX, cellY, w = CS, h = CS) {
    const out = new Float32Array(w * h * 3);
    const start = { x: cellX * w, y: cellY * h };

    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const src = ((start.y + dy) * imageData.width + (start.x + dx)) * 4;
        const dst = (dy * w + dx) * 3;
        out[dst] = imageData.data[src];
        out[dst + 1] = imageData.data[src + 1];
        out[dst + 2] = imageData.data[src + 2];
      }
    }
    return out;
  }

  /**
   * Perceptually weighted squared distance between an RGB pixel and a palette entry
   * @private
   */
  _dist2(r, g, b, rgb) {
    const dr = r - rgb[0];
    const dg = g - rgb[1];
    const db = b - rgb[2];
    return dr * dr * 0.299 + dg * dg * 0.587 + db * db * 0.114;
  }

  /**
   * Choose the best ink/paper pair for a cell. The ZX BRIGHT flag is
   * cell-wide, so both colours must come from the same bank: try bank 0
   * (colours 0-7) and bank 1 (8-15), score each candidate pair by total
   * error over the cell, keep the cheaper bank.
   * @param {Float32Array} cellRGB - From _extractCellRGB
   * @returns {{ink: number, paper: number, bright: boolean}} 0-15 palette indices
   * @private
   */
  _chooseCellPair(cellRGB) {
    // The same arithmetic as _dist2, in the same order, written out: this
    // runs 20 distances per source pixel - 120 million for a 12 MP photo -
    // and a call per distance was most of an import preview's time
    // (measured 2026-09-28). Both banks are counted in one pass; each keeps
    // its own tally and error sum, so the result is exactly the same.
    const P = ZX_RGB_FLAT;
    const pixelCount = cellRGB.length / 3;
    const counts = [[0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0]];

    // Nearest in-bank colour per pixel -> frequency count. A photo repeats
    // its colours and the palette is fixed, so both banks' answers for a
    // colour are remembered (whole-number colours only; bounded).
    if (NEAREST_ZX.size > 1 << 20) NEAREST_ZX.clear();
    for (let i = 0; i < pixelCount; i++) {
      const r = cellRGB[i * 3], g = cellRGB[i * 3 + 1], b = cellRGB[i * 3 + 2];
      const key = (r >= 0 && r < 256 && (r | 0) === r && g >= 0 && g < 256 && (g | 0) === g &&
                   b >= 0 && b < 256 && (b | 0) === b) ? (r << 16) | (g << 8) | b : -1;
      let packed = key >= 0 ? NEAREST_ZX.get(key) : undefined;
      if (packed === undefined) {
        packed = 0;
        for (let bank = 0; bank < 2; bank++) {
          let nearest = 0, nd = Infinity;
          for (let c = 0; c < 8; c++) {
            const o = (bank * 8 + c) * 3;
            const dr = r - P[o], dg = g - P[o + 1], db = b - P[o + 2];
            const d = dr * dr * 0.299 + dg * dg * 0.587 + db * db * 0.114;
            if (d < nd) { nd = d; nearest = c; }
          }
          packed |= nearest << (bank * 3);
        }
        if (key >= 0) NEAREST_ZX.set(key, packed);
      }
      counts[0][packed & 7]++;
      counts[1][packed >> 3]++;
    }

    const pairs = [false, true].map((bright) => {
      const base = bright ? 8 : 0;
      const sorted = counts[bright ? 1 : 0]
        .map((count, index) => ({ count, index }))
        .sort((a, b) => b.count - a.count);
      const paper = base + sorted[0].index;
      const ink = sorted[1].count > 0 ? base + sorted[1].index : paper;
      return { ink, paper, bright, err: 0 };
    });

    // Score each bank's final 2-colour pair against the cell
    for (let i = 0; i < pixelCount; i++) {
      const r = cellRGB[i * 3], g = cellRGB[i * 3 + 1], b = cellRGB[i * 3 + 2];
      for (const pair of pairs) {
        const oi = pair.ink * 3, op = pair.paper * 3;
        let dr = r - P[oi], dg = g - P[oi + 1], db = b - P[oi + 2];
        const di = dr * dr * 0.299 + dg * dg * 0.587 + db * db * 0.114;
        dr = r - P[op]; dg = g - P[op + 1]; db = b - P[op + 2];
        const dp = dr * dr * 0.299 + dg * dg * 0.587 + db * db * 0.114;
        pair.err += di < dp ? di : dp;
      }
    }

    // Bank 0 wins a tie, as it did when the banks were tried in turn
    const best = pairs[1].err < pairs[0].err ? pairs[1] : pairs[0];
    return { ink: best.ink, paper: best.paper, bright: best.bright };
  }

  /**
   * ULAplus cell pair — delegates to the shared PaletteOps picker (also
   * used by ScreenModeService for indexed -> ULAplus conversion).
   * @param {Float32Array} cellRGB - From _extractCellRGB
   * @param {Array<number[]>} paletteRGBs - 64 [r,g,b] entries
   * @returns {{clut:number, inkSlot:number, paperSlot:number,
   *            inkRGB:number[], paperRGB:number[]}}
   * @private
   */
  _chooseCellPairUlaplus(cellRGB, paletteRGBs) {
    return PaletteOps.chooseUlaplusCellPair(cellRGB, paletteRGBs);
  }

  /**
   * Render a cell's pixels against its chosen 2-colour pair.
   * Floyd-Steinberg error diffusion runs within the cell only (the pair
   * changes at every cell boundary, so cross-cell diffusion would smear
   * error into a different palette).
   * @param {Float32Array} cellRGB - From _extractCellRGB (not mutated)
   * @param {Object} pair - { ink, paper } 0-15 palette indices, OR a pick
   *   carrying explicit { inkRGB, paperRGB } triplets (the ULAplus path)
   * @param {string} dithering - 'none' or 'floyd-steinberg'
   * @param {number} [w] - Cell width in px (default: the 8×8 block)
   * @param {number} [h] - Cell height in px
   * @returns {Uint8Array} h ZX pixel rows, MSB = leftmost pixel
   * @private
   */
  _renderCellMask(cellRGB, pair, dithering, w = CS, h = CS, ox = 0, oy = 0) {
    const inkRGB = pair.inkRGB || ZX_PALETTE_RGB[pair.ink];
    const paperRGB = pair.paperRGB || ZX_PALETTE_RGB[pair.paper];
    if (this._isDitherMethod(dithering)) {
      // Any Dither method but the importer's own Floyd-Steinberg (kept exactly as it was): see Dither.paletteIndices.
      const same = inkRGB[0] === paperRGB[0] && inkRGB[1] === paperRGB[1] && inkRGB[2] === paperRGB[2];
      const idx = same ? null : Dither.paletteIndices(cellRGB, [inkRGB, paperRGB], dithering, w, h, ox, oy);
      const rows = new Uint8Array(h);
      for (let y = 0; y < h; y++) {
        let rowByte = 0;
        for (let x = 0; x < w; x++) if (!idx || idx[y * w + x] === 0) rowByte |= (1 << (w - 1 - x));
        rows[y] = rowByte;
      }
      return rows;
    }
    const buf = Float32Array.from(cellRGB);
    const pixels = new Uint8Array(h);
    const diffuse = dithering === 'floyd-steinberg';

    for (let y = 0; y < h; y++) {
      let rowByte = 0;
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 3;
        const r = Helpers.clamp(buf[i], 0, 255);
        const g = Helpers.clamp(buf[i + 1], 0, 255);
        const b = Helpers.clamp(buf[i + 2], 0, 255);

        const isInk = this._dist2(r, g, b, inkRGB) <= this._dist2(r, g, b, paperRGB);
        if (isInk) rowByte |= (1 << (w - 1 - x));

        if (diffuse) {
          const target = isInk ? inkRGB : paperRGB;
          const errR = r - target[0], errG = g - target[1], errB = b - target[2];
          this._diffuseInCell(buf, x + 1, y, errR, errG, errB, 7 / 16, w, h);
          this._diffuseInCell(buf, x - 1, y + 1, errR, errG, errB, 3 / 16, w, h);
          this._diffuseInCell(buf, x, y + 1, errR, errG, errB, 5 / 16, w, h);
          this._diffuseInCell(buf, x + 1, y + 1, errR, errG, errB, 1 / 16, w, h);
        }
      }
      pixels[y] = rowByte;
    }

    return pixels;
  }

  /**
   * The ink / paper pair a cell is drawn with. Everywhere but single-screen Timex hi-res that is the best pair for the
   * cell. Hi-res ignores cell attributes: every bit is drawn with the screen-wide scheme (ink n on paper n ^ 7, both
   * bright), so the dots must be decided against THAT pair or a cell whose majority colour sits on the scheme's ink
   * side comes out inverted. @private
   */
  _cellPair(decideRGB) {
    if (ACTIVE_SCREEN_MODE.paletteModel === 'timexMono') {
      const s = (window.ColorManager && ColorManager.getTimexHiresInk ? ColorManager.getTimexHiresInk() : 0) & 7;
      return { ink: 8 + s, paper: 8 + (s ^ 7), bright: true };
    }
    return this._chooseCellPair(decideRGB);
  }

  /**
   * A pattern tile (a fill) from a picture, as a size x size list of 0 / 1 with 1 = ink (the dark side), the same
   * convention as the pattern library. Pure: no canvas, so the tile is the same in every browser.
   *
   * The picture is box-averaged onto the tile (alpha laid over white paper), then brightness / contrast, then luma and
   * one Dither.apply. `scaling`: 'fit' shows the whole picture with paper around it, 'stretch' fills the tile with it,
   * 'crop' fills the tile from the middle square.
   * @param {{width:number,height:number,data:Uint8ClampedArray}} imageData
   * @param {{size?:number, dithering?:string, brightness?:number, contrast?:number, scaling?:string}} [options]
   * @returns {Uint8Array}
   */
  patternFromImage(imageData, options = {}) {
    const { size = 32, dithering = 'floyd-steinberg', brightness = 0, contrast = 0, scaling = 'crop' } = options;
    if (![8, 16, 32].includes(size)) throw new Error('patternFromImage: size must be 8, 16 or 32');
    const w = imageData.width, h = imageData.height;
    // The window of the picture the tile shows
    let wx = 0, wy = 0, ww = w, wh = h;
    if (scaling === 'crop') { const s = Math.min(w, h); wx = (w - s) / 2; wy = (h - s) / 2; ww = wh = s; }
    else if (scaling === 'fit') { const L = Math.max(w, h); wx = (w - L) / 2; wy = (h - L) / 2; ww = wh = L; }
    const tile = { width: size, height: size, data: new Uint8ClampedArray(size * size * 4) };
    const src = imageData.data;
    for (let dy = 0; dy < size; dy++) {
      const y0 = wy + dy * wh / size, y1 = wy + (dy + 1) * wh / size;
      for (let dx = 0; dx < size; dx++) {
        const x0 = wx + dx * ww / size, x1 = wx + (dx + 1) * ww / size;
        let r = 0, g = 0, b = 0, covered = 0;
        const iy0 = y0 > 0 ? Math.floor(y0) : 0, iy1 = y1 < h ? Math.ceil(y1) : h;
        const ix0 = x0 > 0 ? Math.floor(x0) : 0, ix1 = x1 < w ? Math.ceil(x1) : w;
        for (let sy = iy0; sy < iy1; sy++) {
          const wyv = (sy + 1 < y1 ? sy + 1 : y1) - (sy > y0 ? sy : y0);
          if (wyv <= 0) continue;
          for (let sx = ix0; sx < ix1; sx++) {
            const wxv = (sx + 1 < x1 ? sx + 1 : x1) - (sx > x0 ? sx : x0);
            if (wxv <= 0) continue;
            const o = (sy * w + sx) * 4, a = src[o + 3] / 255, wt = wxv * wyv;
            r += wt * (src[o] * a + 255 * (1 - a));
            g += wt * (src[o + 1] * a + 255 * (1 - a));
            b += wt * (src[o + 2] * a + 255 * (1 - a));
            covered += wt;
          }
        }
        const area = (x1 - x0) * (y1 - y0);
        const white = Math.max(0, area - covered) * 255;       // outside the picture: paper
        const o = (dy * size + dx) * 4;
        tile.data[o] = Math.round((r + white) / area);
        tile.data[o + 1] = Math.round((g + white) / area);
        tile.data[o + 2] = Math.round((b + white) / area);
        tile.data[o + 3] = 255;
      }
    }
    const adj = (brightness || contrast) ? this.applyBrightnessContrast(tile, brightness, contrast) : tile;
    const gray = new Float64Array(size * size);
    for (let i = 0; i < gray.length; i++) gray[i] = Dither.luma(adj.data[i * 4], adj.data[i * 4 + 1], adj.data[i * 4 + 2]);
    return Dither.apply(gray, size, size, dithering === 'none' ? 'threshold-50' : dithering);
  }

  /** True for a Dither method other than the importer's own Floyd-Steinberg and 'none'. @private */
  _isDitherMethod(dithering) {
    return !!dithering && dithering !== 'none' && dithering !== 'floyd-steinberg' &&
      !!window.Dither && !!Dither.get(dithering);
  }

  /**
   * Diffuse quantization error to a neighbour inside the attribute cell
   * @private
   */
  _diffuseInCell(buf, x, y, errR, errG, errB, factor, w = CS, h = CS) {
    if (x < 0 || x >= w || y < 0 || y >= h) return;
    const i = (y * w + x) * 3;
    buf[i] += errR * factor;
    buf[i + 1] += errG * factor;
    buf[i + 2] += errB * factor;
  }

  // ── Image2ULAplus-style palette generation (pure, Node-tested) ───────────

  /**
   * Build a 64-register ULAplus palette from an image — delegates to the
   * shared PaletteOps builder (Image2ULAplus-style pipeline; also used by
   * ScreenModeService when converting into ULAplus modes). Kept as a
   * public PNGFormat method for the Import dialog / preview callers.
   * @param {ImageData|{width:number,height:number,data:Uint8ClampedArray}} imageData
   * @returns {Uint8Array} 64 register bytes
   */
  buildUlaplusPalette(imageData) {
    return PaletteOps.buildUlaplusRegisters(imageData);
  }
}

// Create singleton
window.PNGFormat = new PNGFormatClass();

Logger.debug('PNGFormat', 'PNG format handler loaded');

})(); // End IIFE
