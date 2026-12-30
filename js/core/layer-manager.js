/**
 * Layer Manager
 *
 * Implements multi-layer system with composition for ZX Spectrum-compliant drawing.
 * Each layer has its own attribute grid; the grid geometry (GRID_COLS ×
 * GRID_ROWS cells of CELL_WIDTH × CELL_HEIGHT pixels) is a LIVE read of the
 * active screen mode — 32×24 8×8 cells in standard ULA, down to 32×192 8×1
 * cells in multicolor mode. Cell pixel rows are one byte each (attrCellW is
 * 8 in every classic mode), so cell.pixels.length === CELL_HEIGHT.
 */

'use strict';

(function() {

/**
 * Layer class - represents a single drawing layer
 *
 * Layer system:
 * - Layer 0 (background): Has default paper color (white), all cells are "altered"
 * - Layer 1+: Cells start as "unaltered" (transparent)
 * - When a cell is drawn, it becomes "altered" with the palette colors
 * - Compositing: Ink pixels stack (OR), attributes come from topmost altered cell
 */
/*
 * GigaScreen's second screen lives IN the cell, beside the first (2026-09-23):
 * `pixelsB` plus `inkB`/`paperB`/`brightB`/`flashB`, allocated only while the
 * active mode has two screens - the same way `indices` exists only in indexed
 * modes. One layer stack holds both screens; there are no per-layer sub-screen
 * tags any more.
 *
 * `swapCellPlanes` exchanges the two planes in place. The draw gate uses it to
 * run the classic per-mode rules on plane B without a second copy of every
 * rule; it is its own inverse, so a caller swaps, works and swaps back.
 */
function swapCellPlanes(cell) {
  let t = cell.pixels; cell.pixels = cell.pixelsB; cell.pixelsB = t;
  t = cell.ink; cell.ink = cell.inkB; cell.inkB = t;
  t = cell.paper; cell.paper = cell.paperB; cell.paperB = t;
  t = cell.bright; cell.bright = cell.brightB; cell.brightB = t;
  t = cell.flash; cell.flash = cell.flashB; cell.flashB = t;
}

/** Give a cell a plane B that mirrors plane A (a solid, unchanged picture). */
function mirrorPlaneB(cell, cellH) {
  cell.pixelsB = cell.pixels ? new Uint8Array(cell.pixels) : new Uint8Array(cellH);
  cell.inkB = cell.ink;
  cell.paperB = cell.paper;
  cell.brightB = cell.bright;
  cell.flashB = cell.flash;
}

/** Field names of each GigaScreen plane, for code that reads either one. */
const PLANE_KEYS_A = Object.freeze({ pixels: 'pixels', ink: 'ink', paper: 'paper', bright: 'bright', flash: 'flash' });
const PLANE_KEYS_B = Object.freeze({ pixels: 'pixelsB', ink: 'inkB', paper: 'paperB', bright: 'brightB', flash: 'flashB' });

/** Drop a cell's plane B (leaving GigaScreen, or a grid without one). */
function dropPlaneB(cell) {
  delete cell.pixelsB;
  delete cell.inkB;
  delete cell.paperB;
  delete cell.brightB;
  delete cell.flashB;
}

/**
 * A new layer's name, in the language the app is showing: 'Layer 3',
 * 'Ebene 3'. It is only a starting name - once given, it is the layer's own
 * and is saved with the document as it stands. (The background layer is
 * never listed in the Layers panel, so its internal name stays English.)
 * @param {number} n - the number shown after the word
 * @returns {string}
 */
function defaultLayerName(n) {
  return (typeof Helpers !== 'undefined' && Helpers.localizedMessage)
    ? Helpers.localizedMessage('layer.defaultName', 'Layer {n}', { n })
    : `Layer ${n}`;
}

class LayerClass {
  /**
   * Create a new layer
   * @param {number} index - Layer index in stack
   * @param {string} [name] - Optional layer name
   * @param {boolean} [isBackground] - True if this is the background layer (layer 0)
   * @param {number} [id] - Optional layer ID (assigned by LayerManager)
   */
  constructor(index, name = null, isBackground = false, id = null) {
    this.id = id; // Stable unique ID (assigned by LayerManager)
    this.index = index;
    this.name = name || (isBackground ? 'Background' : defaultLayerName(index));
    this.visible = true;
    this.opacity = 100;
    this.locked = isBackground; // Background layer is locked by default
    this.isBackground = isBackground;
    this.isStamp = false; // Stamp layers are repositionable brush-stamp objects
    this.xorMode = false; // When true, stamp commit/preview XORs against target layer below

    // Stamp data — only set when isStamp = true
    // { mask: bool[][], x, y, w, h, colorSelection }
    this.stamp = null;

    // Each layer has its own attribute grid (geometry from the active mode)
    this.attributeData = [];
    this._initializeAttributeData();
  }

  /**
   * Initialize the attribute grid at the active mode's geometry
   * Background layer: all cells altered with default paper (white)
   * Other layers: all cells unaltered (transparent)
   *
   * Indexed modes (pixelDepth > 1, Phase 13): cells carry per-pixel palette
   * indices instead of a 1-bit row bitmask — `indices` is an
   * Int16Array(cellW*cellH), −1 = transparent (upper layers) and the
   * default paper index on the background. The classic attr fields stay at
   * their defaults for structural compatibility but carry no meaning.
   * @private
   */
  _initializeAttributeData() {
    const cellH = ZX_SPECTRUM.CELL_HEIGHT;
    const cellW = ZX_SPECTRUM.CELL_WIDTH;
    const indexed = ZX_SPECTRUM.PIXEL_DEPTH > 1;
    const giga = ZX_SPECTRUM.SCREENS === 2;
    this.attributeData = [];
    for (let y = 0; y < ZX_SPECTRUM.GRID_ROWS; y++) {
      const row = [];
      for (let x = 0; x < ZX_SPECTRUM.GRID_COLS; x++) {
        const cell = {
          ink: DEFAULT_CELL_ATTRS.ink,
          paper: DEFAULT_CELL_ATTRS.paper,
          bright: DEFAULT_CELL_ATTRS.bright,
          flash: DEFAULT_CELL_ATTRS.flash,
          pixels: new Uint8Array(cellH),
          altered: this.isBackground  // Background cells are always "altered"
        };
        if (indexed) {
          cell.indices = new Int16Array(cellW * cellH)
            .fill(this.isBackground ? NEXTRGB333.DEFAULT_PAPER : -1);
        }
        if (giga) mirrorPlaneB(cell, cellH);
        row.push(cell);
      }
      this.attributeData.push(row);
    }
  }

  /**
   * Get a cell's data
   * @param {number} cellX - Cell X coordinate (0-31)
   * @param {number} cellY - Cell Y coordinate (0-23)
   * @returns {Object|null} Cell data or null if out of bounds
   */
  getCell(cellX, cellY) {
    if (!Validators.isValidCellCoord(cellX, cellY)) return null;
    return this.attributeData[cellY][cellX];
  }

  /**
   * Check if a cell has been altered (drawn on)
   * @param {number} cellX - Cell X coordinate (0-31)
   * @param {number} cellY - Cell Y coordinate (0-23)
   * @returns {boolean} True if cell is altered
   */
  isCellAltered(cellX, cellY) {
    const cell = this.getCell(cellX, cellY);
    return cell ? cell.altered : false;
  }

  /**
   * Set a cell's data and mark it as altered
   * @param {number} cellX - Cell X coordinate (0-31)
   * @param {number} cellY - Cell Y coordinate (0-23)
   * @param {Object} data - Cell data to merge
   */
  setCell(cellX, cellY, data) {
    if (!Validators.isValidCellCoord(cellX, cellY)) return;
    const cell = this.attributeData[cellY][cellX];
    if (data.ink !== undefined) cell.ink = data.ink;
    if (data.paper !== undefined) cell.paper = data.paper;
    if (data.bright !== undefined) cell.bright = data.bright;
    if (data.flash !== undefined) cell.flash = data.flash;
    if (data.pixels) cell.pixels = new Uint8Array(data.pixels);
    if (data.indices) cell.indices = Int16Array.from(data.indices);
    if (data.inkB !== undefined) cell.inkB = data.inkB;
    if (data.paperB !== undefined) cell.paperB = data.paperB;
    if (data.brightB !== undefined) cell.brightB = data.brightB;
    if (data.flashB !== undefined) cell.flashB = data.flashB;
    if (data.pixelsB) cell.pixelsB = new Uint8Array(data.pixelsB);
    if (data.altered !== undefined) {
      cell.altered = data.altered;
    } else {
      // Setting cell data marks it as altered (unless explicitly set to false)
      cell.altered = true;
    }
  }

  /**
   * Mark a cell as altered without changing its data
   * @param {number} cellX - Cell X coordinate (0-31)
   * @param {number} cellY - Cell Y coordinate (0-23)
   */
  markCellAltered(cellX, cellY) {
    const cell = this.getCell(cellX, cellY);
    if (cell) cell.altered = true;
  }

  /**
   * Clear a cell back to unaltered state (transparent)
   * @param {number} cellX - Cell X coordinate (0-31)
   * @param {number} cellY - Cell Y coordinate (0-23)
   */
  clearCell(cellX, cellY) {
    if (this.isBackground) return; // Cannot clear background cells
    const cell = this.getCell(cellX, cellY);
    if (cell) {
      cell.ink = DEFAULT_CELL_ATTRS.ink;
      cell.paper = DEFAULT_CELL_ATTRS.paper;
      cell.bright = DEFAULT_CELL_ATTRS.bright;
      cell.flash = DEFAULT_CELL_ATTRS.flash;
      cell.pixels = new Uint8Array(ZX_SPECTRUM.CELL_HEIGHT);
      if (cell.indices) cell.indices.fill(-1);
      if (cell.pixelsB) mirrorPlaneB(cell, ZX_SPECTRUM.CELL_HEIGHT);
      cell.altered = false;
    }
  }

  /**
   * Get the pixel state (ink or paper) at a specific coordinate
   * @param {number} pixelX - Pixel X coordinate (0-255)
   * @param {number} pixelY - Pixel Y coordinate (0-191)
   * @returns {boolean} True if pixel is INK, false if PAPER
   */
  getPixelState(pixelX, pixelY) {
    const cellX = Math.floor(pixelX / ZX_SPECTRUM.CELL_WIDTH);
    const cellY = Math.floor(pixelY / ZX_SPECTRUM.CELL_HEIGHT);
    const localX = pixelX % ZX_SPECTRUM.CELL_WIDTH;
    const localY = pixelY % ZX_SPECTRUM.CELL_HEIGHT;

    const cell = this.getCell(cellX, cellY);
    if (!cell) return false;

    if (cell.indices) {
      // Indexed cell: "ink" = any set (non-transparent) index
      return cell.indices[localY * ZX_SPECTRUM.CELL_WIDTH + localX] >= 0;
    }
    const bitPosition = 7 - localX;
    // GigaScreen: a pixel is marked when either screen shows ink there, so
    // every mask-based consumer (selection, fill, transforms) sees it.
    if (cell.pixelsB && ((cell.pixelsB[localY] >> bitPosition) & 1)) return true;
    return (cell.pixels[localY] >> bitPosition) & 1 ? true : false;
  }

  /**
   * GigaScreen: which of the cell's four blends a pixel shows (GIGA_SLOTS),
   * `bitA * 2 + bitB`. A single-screen cell answers 3 for ink and 0 for paper,
   * which is the same colour on both screens.
   * @param {number} pixelX
   * @param {number} pixelY
   * @returns {number} 0..3
   */
  getPixelSlot(pixelX, pixelY) {
    const cell = this.getCell(
      Math.floor(pixelX / ZX_SPECTRUM.CELL_WIDTH),
      Math.floor(pixelY / ZX_SPECTRUM.CELL_HEIGHT));
    if (!cell) return GIGA_SLOTS.PAPER_PAPER;
    const localY = pixelY % ZX_SPECTRUM.CELL_HEIGHT;
    const bitPosition = 7 - (pixelX % ZX_SPECTRUM.CELL_WIDTH);
    const a = (cell.pixels[localY] >> bitPosition) & 1;
    const b = cell.pixelsB ? (cell.pixelsB[localY] >> bitPosition) & 1 : a;
    return a * 2 + b;
  }

  /**
   * The palette index at a pixel in an indexed-mode layer (Phase 13).
   * @param {number} pixelX
   * @param {number} pixelY
   * @returns {number} Palette index, or −1 for transparent / out of bounds / classic cells
   */
  getPixelIndex(pixelX, pixelY) {
    const cell = this.getCell(
      Math.floor(pixelX / ZX_SPECTRUM.CELL_WIDTH),
      Math.floor(pixelY / ZX_SPECTRUM.CELL_HEIGHT));
    if (!cell || !cell.indices) return -1;
    return cell.indices[
      (pixelY % ZX_SPECTRUM.CELL_HEIGHT) * ZX_SPECTRUM.CELL_WIDTH
        + (pixelX % ZX_SPECTRUM.CELL_WIDTH)];
  }

  /**
   * Write the palette index at a pixel in an indexed-mode layer and mark
   * the cell altered (bulk-path counterpart of setPixelState; io/ codecs
   * and services use it inside their documented bulk exceptions).
   * @param {number} pixelX
   * @param {number} pixelY
   * @param {number} index - Palette index, −1 = transparent
   */
  setPixelIndex(pixelX, pixelY, index) {
    const cell = this.getCell(
      Math.floor(pixelX / ZX_SPECTRUM.CELL_WIDTH),
      Math.floor(pixelY / ZX_SPECTRUM.CELL_HEIGHT));
    if (!cell || !cell.indices) return;
    cell.indices[
      (pixelY % ZX_SPECTRUM.CELL_HEIGHT) * ZX_SPECTRUM.CELL_WIDTH
        + (pixelX % ZX_SPECTRUM.CELL_WIDTH)] = index;
    cell.altered = true;
  }

  /**
   * Set a pixel state (ink or paper) and mark cell as altered
   * @param {number} pixelX - Pixel X coordinate (0-255)
   * @param {number} pixelY - Pixel Y coordinate (0-191)
   * @param {boolean} isInk - True for INK, false for PAPER
   */
  setPixelState(pixelX, pixelY, isInk) {
    const cellX = Math.floor(pixelX / ZX_SPECTRUM.CELL_WIDTH);
    const cellY = Math.floor(pixelY / ZX_SPECTRUM.CELL_HEIGHT);
    const localX = pixelX % ZX_SPECTRUM.CELL_WIDTH;
    const localY = pixelY % ZX_SPECTRUM.CELL_HEIGHT;

    const cell = this.getCell(cellX, cellY);
    if (!cell) return;

    const bitPosition = 7 - localX;
    if (isInk) {
      cell.pixels[localY] |= (1 << bitPosition);
      if (cell.pixelsB) cell.pixelsB[localY] |= (1 << bitPosition);
    } else {
      cell.pixels[localY] &= ~(1 << bitPosition);
      if (cell.pixelsB) cell.pixelsB[localY] &= ~(1 << bitPosition);
    }
    // Mark cell as altered when pixels are changed
    cell.altered = true;
  }

  /**
   * Clear the layer to default state
   */
  clear() {
    this._initializeAttributeData();
  }

  /**
   * Clone this layer's attribute data (for undo/redo)
   * @returns {Array} Deep copy of attribute data
   */
  cloneAttributeData() {
    const clone = [];
    for (let y = 0; y < ZX_SPECTRUM.GRID_ROWS; y++) {
      const row = [];
      for (let x = 0; x < ZX_SPECTRUM.GRID_COLS; x++) {
        const cell = this.attributeData[y][x];
        const copy = {
          ink: cell.ink,
          paper: cell.paper,
          bright: cell.bright,
          flash: cell.flash,
          pixels: new Uint8Array(cell.pixels),
          altered: cell.altered
        };
        if (cell.indices) copy.indices = new Int16Array(cell.indices);
        if (cell.pixelsB) {
          copy.pixelsB = new Uint8Array(cell.pixelsB);
          copy.inkB = cell.inkB;
          copy.paperB = cell.paperB;
          copy.brightB = cell.brightB;
          copy.flashB = cell.flashB;
        }
        row.push(copy);
      }
      clone.push(row);
    }
    return clone;
  }

  /**
   * Restore attribute data from a snapshot
   * Directly copies all cell properties for reliable restoration
   * @param {Array} data - Attribute data to restore
   */
  /**
   * The grid as flat typed arrays, for an UNDO SNAPSHOT.
   *
   * `cloneAttributeData()` reproduces the live shape: one object per cell, each
   * wrapping its own `Uint8Array(cellH)` and, in indexed modes, its own
   * `Int16Array`. That shape is right for drawing - every consumer in the app
   * reads cells that way - and wrong for storing fifty copies of, because the
   * wrappers cost more than the pixels. At LAYER2_640 a layer is 2,560 cell
   * objects and 5,120 typed-array wrappers to hold 82 KB of picture (M,
   * 2026-08-07: 1.63 MB serialized per layer).
   *
   * This is the same information in six flat arrays, so a snapshot costs about
   * what the picture costs. Nothing else in the app sees this form: the live
   * model is unchanged, and `unpackAttributeData` puts it back exactly.
   *
   * Indices carry -1 for transparent, which does not fit a byte alongside
   * 0..255, so transparency travels as its own bitmask rather than widening
   * every index to 16 bits for the sake of one sentinel.
   * @param {?{cx:number, cy:number, cw:number, ch:number}} [rect] - a block of cells; the whole grid when omitted
   * @returns {Object} packed grid
   */
  packAttributeData(rect = null) {
    // A block of cells (an animation frame's window) packs in exactly the same
    // form; `ox`/`oy` record where it came from and are written only then, so
    // a whole-grid pack is byte for byte what it always was.
    const ox = rect ? rect.cx : 0, oy = rect ? rect.cy : 0;
    const rows = rect ? rect.ch : ZX_SPECTRUM.GRID_ROWS, cols = rect ? rect.cw : ZX_SPECTRUM.GRID_COLS;
    const cells = rows * cols;
    const cellH = ZX_SPECTRUM.CELL_HEIGHT;

    const probe = this.attributeData[oy] && this.attributeData[oy][ox];
    const tile = probe && probe.indices ? probe.indices.length : 0;
    // GigaScreen's plane B packs beside plane A in the same form.
    const giga = !!(probe && probe.pixelsB);

    const packed = {
      packed: true,
      rows, cols, cellH, tile,
      ink: new Uint8Array(cells),
      paper: new Uint8Array(cells),
      /*
       * bit 0 bright, bit 1 flash, bit 2 altered, bit 3 attributes DEFINED.
       *
       * That last bit exists because a cell's ink/paper/bright/flash can be
       * `undefined` rather than a value, and a Uint8Array cannot hold the
       * difference - it would store 0 and hand back black ink. A snapshot has
       * to return the document as it was, not as it should have been: silently
       * repairing state on undo is a behaviour change hiding inside a memory
       * optimisation. Found 2026-08-07 by a round-trip check.
       */
      flags: new Uint8Array(cells),
      pixels: new Uint8Array(cells * cellH),
      indices: tile ? new Uint8Array(cells * tile) : null,
      transparent: tile ? new Uint8Array(Math.ceil(cells * tile / 8)) : null,
      inkB: giga ? new Uint8Array(cells) : null,
      paperB: giga ? new Uint8Array(cells) : null,
      flagsB: giga ? new Uint8Array(cells) : null,
      pixelsB: giga ? new Uint8Array(cells * cellH) : null
    };
    if (rect) { packed.ox = ox; packed.oy = oy; }

    let c = 0;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++, c++) {
        const cell = this.attributeData[y + oy][x + ox];
        const defined = cell.ink !== undefined;
        if (defined) {
          packed.ink[c] = cell.ink;
          packed.paper[c] = cell.paper;
        }
        packed.flags[c] = (cell.bright ? 1 : 0) | (cell.flash ? 2 : 0) |
                          (cell.altered ? 4 : 0) | (defined ? 8 : 0);
        packed.pixels.set(cell.pixels, c * cellH);

        if (giga && cell.pixelsB) {
          const definedB = cell.inkB !== undefined;
          if (definedB) {
            packed.inkB[c] = cell.inkB;
            packed.paperB[c] = cell.paperB;
          }
          packed.flagsB[c] = (cell.brightB ? 1 : 0) | (cell.flashB ? 2 : 0) |
                             (definedB ? 8 : 0);
          packed.pixelsB.set(cell.pixelsB, c * cellH);
        }

        if (!tile || !cell.indices) continue;
        const base = c * tile;
        for (let i = 0; i < tile; i++) {
          const v = cell.indices[i];
          if (v < 0) {
            const bit = base + i;
            packed.transparent[bit >> 3] |= 1 << (bit & 7);
          } else {
            packed.indices[base + i] = v;
          }
        }
      }
    }
    return packed;
  }

  /**
   * Does the live grid hold exactly what `p` recorded - the same answer as
   * packing it again and comparing (packedGridsEqual), without building the
   * copy, and stopping at the first difference. Every step asks this of every
   * layer, and with many layers at 640 wide the copies were most of its cost.
   * @param {Object} p - a whole-grid pack from packAttributeData
   * @returns {boolean} false too when the geometry differs
   */
  matchesPacked(p) {
    if (!p || !p.packed || p.ox || p.oy) return false;
    const rows = ZX_SPECTRUM.GRID_ROWS, cols = ZX_SPECTRUM.GRID_COLS, cellH = ZX_SPECTRUM.CELL_HEIGHT;
    const probe = this.attributeData[0] && this.attributeData[0][0];
    const tile = probe && probe.indices ? probe.indices.length : 0;
    const giga = !!(probe && probe.pixelsB);
    if (p.rows !== rows || p.cols !== cols || p.cellH !== cellH || p.tile !== tile || !!p.pixelsB !== giga) return false;

    for (let y = 0, c = 0; y < rows; y++) {
      const line = this.attributeData[y];
      for (let x = 0; x < cols; x++, c++) {
        const cell = line[x];
        const defined = cell.ink !== undefined;
        if (p.flags[c] !== ((cell.bright ? 1 : 0) | (cell.flash ? 2 : 0) |
                            (cell.altered ? 4 : 0) | (defined ? 8 : 0))) return false;
        if (defined && (p.ink[c] !== cell.ink || p.paper[c] !== cell.paper)) return false;
        const at = c * cellH;
        for (let i = 0; i < cellH; i++) if (p.pixels[at + i] !== cell.pixels[i]) return false;

        if (giga) {
          const definedB = cell.inkB !== undefined;
          if (p.flagsB[c] !== ((cell.brightB ? 1 : 0) | (cell.flashB ? 2 : 0) | (definedB ? 8 : 0))) return false;
          if (definedB && (p.inkB[c] !== cell.inkB || p.paperB[c] !== cell.paperB)) return false;
          for (let i = 0; i < cellH; i++) if (p.pixelsB[at + i] !== cell.pixelsB[i]) return false;
        }

        if (!tile) continue;
        const base = c * tile, indices = cell.indices;
        for (let i = 0; i < tile; i++) {
          const bit = base + i;
          const was = (p.transparent[bit >> 3] >> (bit & 7)) & 1 ? -1 : p.indices[bit];
          if (was !== indices[i]) return false;
        }
      }
    }
    return true;
  }

  /**
   * Put a packed grid back into the live cell objects.
   * The grid already exists at the right geometry (applyModeRaw rebuilds it
   * before a cross-mode restore), so this fills rather than allocates.
   * @param {Object} p - output of packAttributeData
   */
  unpackAttributeData(p) {
    if (!p || !p.packed) return;
    // A block packed with a rect goes back where it came from.
    const ox = p.ox || 0, oy = p.oy || 0;
    const rows = Math.min(p.rows, ZX_SPECTRUM.GRID_ROWS - oy);
    const cols = Math.min(p.cols, ZX_SPECTRUM.GRID_COLS - ox);
    const cellH = p.cellH;

    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const c = y * p.cols + x;
        const cell = this.attributeData[y + oy] && this.attributeData[y + oy][x + ox];
        if (!cell) continue;

        const flags = p.flags[c];
        if (flags & 8) {
          cell.ink = p.ink[c];
          cell.paper = p.paper[c];
          cell.bright = (flags & 1) !== 0;
          cell.flash = (flags & 2) !== 0;
        } else {
          cell.ink = undefined;
          cell.paper = undefined;
          cell.bright = undefined;
          cell.flash = undefined;
        }
        cell.altered = (flags & 4) !== 0;

        cell.pixels = p.pixels.slice(c * cellH, c * cellH + cellH);

        if (p.pixelsB && cell.pixelsB) {
          const fB = p.flagsB[c];
          if (fB & 8) {
            cell.inkB = p.inkB[c];
            cell.paperB = p.paperB[c];
            cell.brightB = (fB & 1) !== 0;
            cell.flashB = (fB & 2) !== 0;
          } else {
            cell.inkB = undefined;
            cell.paperB = undefined;
            cell.brightB = undefined;
            cell.flashB = undefined;
          }
          cell.pixelsB = p.pixelsB.slice(c * cellH, c * cellH + cellH);
        } else if (cell.pixelsB) {
          // A single-screen snapshot restored into a GigaScreen grid: both
          // screens show what the snapshot showed.
          mirrorPlaneB(cell, cellH);
        }

        if (p.tile && cell.indices) {
          const base = c * p.tile;
          for (let i = 0; i < p.tile && i < cell.indices.length; i++) {
            const bit = base + i;
            cell.indices[i] = (p.transparent[bit >> 3] & (1 << (bit & 7)))
              ? -1 : p.indices[base + i];
          }
        } else if (cell.indices) {
          // A classic-mode snapshot restored into an indexed grid: the mode
          // switch has already re-seeded it, so clear rather than guess.
          cell.indices.fill(this.isBackground ? NEXTRGB333.DEFAULT_PAPER : -1);
        }
      }
    }
  }

  restoreAttributeData(data) {
    // Snapshots arrive packed; duplicate/flatten still pass the live array form
    if (data && data.packed) { this.unpackAttributeData(data); return; }
    if (!data || !Array.isArray(data)) return;
    for (let y = 0; y < ZX_SPECTRUM.GRID_ROWS; y++) {
      if (!data[y]) continue;
      for (let x = 0; x < ZX_SPECTRUM.GRID_COLS; x++) {
        const source = data[y][x];
        if (!source) continue;

        const cell = this.attributeData[y][x];
        // Direct property copy - no conditional checks
        cell.ink = source.ink;
        cell.paper = source.paper;
        cell.bright = source.bright;
        cell.flash = source.flash;
        cell.altered = source.altered;

        // Ensure pixels are properly copied as Uint8Array
        if (source.pixels) {
          if (source.pixels instanceof Uint8Array) {
            cell.pixels = new Uint8Array(source.pixels);
          } else if (Array.isArray(source.pixels) || source.pixels.length !== undefined) {
            // Handle if pixels was converted to regular array
            cell.pixels = new Uint8Array(source.pixels);
          } else {
            cell.pixels = new Uint8Array(ZX_SPECTRUM.CELL_HEIGHT);
          }
        } else {
          cell.pixels = new Uint8Array(ZX_SPECTRUM.CELL_HEIGHT);
        }

        // Indexed-mode cells (Phase 13): restore the per-pixel index grid.
        // A snapshot from an indexed mode always carries `indices`; one from
        // a classic mode never does — mismatches only occur mid-restore of a
        // cross-mode snapshot, where applyModeRaw re-initialises the grid
        // first, so simply dropping a stale field either way is correct.
        if (source.indices && source.indices.length !== undefined) {
          cell.indices = Int16Array.from(source.indices);
        } else if (cell.indices) {
          cell.indices.fill(this.isBackground ? NEXTRGB333.DEFAULT_PAPER : -1);
        }

        // GigaScreen plane B. A source without one shows the same picture on
        // both screens.
        if (cell.pixelsB) {
          if (source.pixelsB && source.pixelsB.length !== undefined) {
            cell.pixelsB = new Uint8Array(source.pixelsB);
            cell.inkB = source.inkB;
            cell.paperB = source.paperB;
            cell.brightB = source.brightB;
            cell.flashB = source.flashB;
          } else {
            mirrorPlaneB(cell, ZX_SPECTRUM.CELL_HEIGHT);
          }
        }
      }
    }
  }
}

/**
 * LayerManager class - manages the layer stack
 * Implements Krita/GIMP-style selection:
 * - Single "active" layer for drawing (currentLayerIndex)
 * - Multi-selection for batch operations (selectedLayers Set)
 * - Shift+click for range selection
 * - Ctrl+click for toggle selection
 */
class LayerManagerClass {
  constructor() {
    this.layers = [];
    // `currentLayerIndex` is the focused layer — can be a stamp. Drives stamp
    // engagement in input-handler and the `.current` highlight in the UI.
    this.currentLayerIndex = 0;
    // `activeDrawLayerIndex` is the regular drawing layer that the brush draws
    // into and that stamps commit pixels to. Never points at a stamp or the
    // background. Updated only when the user clicks a drawing layer.
    this.activeDrawLayerIndex = 0;
    this.maxLayers = ZX_SPECTRUM.MAX_LAYERS;
    // Multi-selection for batch operations (Set of layer indices)
    this.selectedLayers = new Set();
    // Last clicked layer for Shift+click range selection
    this.lastClickedIndex = 0;
    // Stable layer ID system for undo/redo
    this._nextLayerId = 1;
    this._layerIdMap = new Map(); // id -> layer
    // Cells queued for composition on the next RAF render pass
    this._pendingComposeCells = new Set();
    // Reusable per-cell workspace for composeCellToCanvas — see the comment
    // at its collection loop for why the entries are pooled rather than
    // allocated fresh. Never handed to anything that outlives the call.
    this._composeScratch = [];
    this._displayHook = null;   // display-only drawing after each cell (setDisplayHook)
    this._composePool = [];
    // Reusable index buffer + packed-palette cache for the indexed compose
    this._indexedScratch = null;
    this._paletteWordsCache = null;
    this._paletteWordsSrc = null;
    // Cells whose composite attribute has FLASH set. Maintained by
    // composeCellToCanvas; driven by the flash clock below.
    this._flashingCells = new Set();
    // Current phase of the ZX FLASH attribute. When true, flashed cells
    // render with INK/PAPER swapped. Toggled by the flash clock.
    this._flashInverted = false;
    this._flashClockId = null;
    // Display-only view switches (View menu): Colours off, Colour grid, Stop
    // flashing. `_dispRaw` is what the user chose; `_disp` is what applies in
    // the ACTIVE mode, recomputed by _refreshDisplayFlags so the per-cell code
    // reads three booleans and nothing else. View state only - never stored in
    // a document, never in an export (see stillImageData).
    this._dispRaw = { coloursOff: false, colourGrid: false, stopFlashing: false };
    this._disp = { mono: false, grid: false, noFlash: false };
    // GigaScreen display: 'average' (the per-channel blend), 'flicker' (the
    // two screens alternating), 'a' or 'b'. What the canvas SHOWS, never where
    // a stroke goes - every stroke writes both screens. Session view state,
    // only read when the mode has two screens.
    this._gigaView = 'average';
    // Which screen the flicker display is showing this frame (0|1).
    this._gigaFlickerPhase = 0;
    this._gigaFlickerId = null;
    // Both screens as last composed, or null (see _showFlickerScreen).
    this._flickerScreens = [null, null];
    this._startFlashClock();
  }

  /**
   * Start the global ZX FLASH clock.
   *
   * The real hardware swaps INK/PAPER on flagged cells every 16 frames at
   * 50Hz (320ms). We mirror that: toggle the phase and re-compose only the
   * cells that currently render as flashing. Re-composition must go through
   * deferCellCompose (not markCellDirty) — markCellDirty only re-blits the
   * existing imageData, it does not re-run composeCellToCanvas.
   *
   * The clock runs for the lifetime of the singleton; the toggle is a cheap
   * no-op while no cell is flashing.
   * @private
   */
  _startFlashClock() {
    if (this._flashClockId !== null) return;
    this._flashClockId = setInterval(() => {
      this._flashInverted = !this._flashInverted;
      if (this._flashingCells.size === 0) return;
      for (const key of this._flashingCells) {
        const comma = key.indexOf(',');
        const cx = key.substring(0, comma) | 0;
        const cy = key.substring(comma + 1) | 0;
        this.deferCellCompose(cx, cy);
      }
    }, 320);
  }

  /** Stop the flash clock; the cells it was driving are shown in the normal phase. @private */
  _stopFlashClock() {
    if (this._flashClockId === null) return;
    clearInterval(this._flashClockId);
    this._flashClockId = null;
    this._flashInverted = false;
    for (const key of this._flashingCells) {
      const comma = key.indexOf(',');
      this.deferCellCompose(key.substring(0, comma) | 0, key.substring(comma + 1) | 0);
    }
  }

  /**
   * Run the flash clock exactly while something can flash on screen: not while
   * Stop flashing applies, and not while the colours are hidden (Colours off
   * and Colour grid show no ink or paper to swap).
   * @private
   */
  _syncFlashClock() {
    const d = this._disp;
    if (d.noFlash || d.mono || d.grid) this._stopFlashClock();
    else this._startFlashClock();
  }

  /**
   * Recompute which view switches apply in the ACTIVE screen mode.
   *   mono   Colours off: every mode with dots (not the indexed modes)
   *   grid   Colour grid: only where cells have attributes (not Timex hi-res,
   *          not the indexed modes: there are no cells to show)
   *   noFlash  Stop flashing: only where the palette flashes (fixed16)
   * Called on a view change and before every full compose, so a screen-mode
   * switch (which always ends in a full compose) cannot leave stale flags.
   * @private
   */
  _refreshDisplayFlags() {
    const r = this._dispRaw;
    const d = this._disp;
    const can = this.displayViewAvailability();
    d.mono = r.coloursOff && can.coloursOff;
    d.grid = r.colourGrid && can.colourGrid;
    d.noFlash = r.stopFlashing && can.stopFlashing;
  }

  /**
   * Which of the three view switches the ACTIVE screen mode can show. The one
   * place this is decided: the compositor and the View menu both ask here.
   *   coloursOff    every mode with dots (the indexed modes have none)
   *   colourGrid    only where cells have attributes (not Timex hi-res)
   *   stopFlashing  only where the palette flashes
   * @returns {{indexed: boolean, coloursOff: boolean, colourGrid: boolean, stopFlashing: boolean}}
   */
  displayViewAvailability() {
    const indexed = ZX_SPECTRUM.PIXEL_DEPTH > 1;
    const model = ACTIVE_SCREEN_MODE.paletteModel;
    return {
      indexed,
      coloursOff: !indexed,
      colourGrid: !indexed && model !== 'timexMono',
      stopFlashing: model === 'fixed16'
    };
  }

  /**
   * The GigaScreen display actually drawn. Flicker is a 50 Hz strobe between
   * the two screens; with the colours hidden it would be a black and white
   * flash with screen A only and screen B only looking the same, so while
   * Colours off or Colour grid applies it shows the Average (the grey levels).
   * @returns {string} 'average' | 'flicker' | 'a' | 'b'
   * @private
   */
  _effectiveGigaView() {
    const v = this._gigaView;
    return (v === 'flicker' && (this._disp.mono || this._disp.grid)) ? 'average' : v;
  }

  /**
   * Apply the three display-only view switches and repaint.
   * @param {{coloursOff?: boolean, colourGrid?: boolean, stopFlashing?: boolean}} v
   */
  setDisplayView(v) {
    this._dispRaw = {
      coloursOff: !!(v && v.coloursOff),
      colourGrid: !!(v && v.colourGrid),
      stopFlashing: !!(v && v.stopFlashing)
    };
    this._refreshDisplayFlags();
    this._syncFlashClock();
    this._syncGigaFlicker();
    this.composeToCanvas();
  }

  /**
   * The ink a cell shows. THE display-colour rule: the four places that
   * resolve a cell's colours (composeCellToCanvas, previewCellColours, the
   * single-screen and blended GigaScreen paths) all ask here, so the view
   * switches cannot apply in one path and not another.
   * Colours off / Colour grid: black. Otherwise the cell's own ink, swapped
   * with its paper in the FLASH inverted phase unless Stop flashing applies.
   * @param {{ink: Uint8Array, paper: Uint8Array, flashing: boolean}} res
   * @returns {Uint8Array} RGB triplet
   * @private
   */
  _cellInk(res) {
    const d = this._disp;
    if (d.mono || d.grid) return DISPLAY_VIEW_COLOURS.BLACK;
    return (res.flashing && this._flashInverted && !d.noFlash) ? res.paper : res.ink;
  }

  /**
   * The paper a cell shows (see _cellInk). Colour grid alternates white and a
   * light grey by cell, like a chessboard.
   * @private
   */
  _cellPaper(res, cellX, cellY) {
    const d = this._disp;
    if (d.mono) return DISPLAY_VIEW_COLOURS.WHITE;
    if (d.grid) return ((cellX + cellY) & 1) ? DISPLAY_VIEW_COLOURS.CELL_ALT : DISPLAY_VIEW_COLOURS.WHITE;
    return (res.flashing && this._flashInverted && !d.noFlash) ? res.ink : res.paper;
  }

  /**
   * Initialize the layer manager with background + one drawing layer
   * Layer 0: Background (default paper color, locked)
   * Layer 1: First drawing layer (transparent cells)
   */
  initialize() {
    this.layers = [];
    this.currentLayerIndex = 1; // Start on layer 1 (first drawing layer)
    this.activeDrawLayerIndex = 1;
    this.selectedLayers.clear();
    this.lastClickedIndex = 1;
    // Reset layer ID system
    this._nextLayerId = 1;
    this._layerIdMap.clear();
    // Drop any flash-tracking from a previous document
    this._flashingCells.clear();

    // Create background layer (layer 0) - always present
    this._createBackgroundLayer();

    // Create first drawing layer (layer 1) - don't push to undo during initialization
    this.addLayer(defaultLayerName(1), false);
    this.selectedLayers.add(1);

    Logger.info('LayerManager', 'Initialized with background + 1 drawing layer');
  }

  /**
   * Create the background layer (layer 0)
   * This layer provides the default paper color and cannot be deleted
   * @private
   */
  _createBackgroundLayer() {
    const layerId = this._nextLayerId++;
    const bgLayer = new LayerClass(0, 'Background', true, layerId); // isBackground = true
    this._layerIdMap.set(layerId, bgLayer);
    this.layers.push(bgLayer);
    StateManager.set('layer.count', this.layers.length);
  }

  /**
   * Get the background layer
   * @returns {Layer} The background layer (layer 0)
   */
  getBackgroundLayer() {
    return this.layers[0];
  }

  /**
   * Set the background paper color
   * @param {number} colorIndex - Color index (0-15, where 0-7 are normal, 8-15 are bright)
   */
  /**
   * Make the picture the part of it inside a block of whole cells (New picture from selection). Every layer keeps its
   * cells for that block, moved to the top left; the cells that are left over are empty, or on the background layer
   * Paper White, as File > New leaves them. The screen mode and the canvas size do not change. The caller wraps this in an
   * undo action (the snapshot holds every layer), as ScreenModeService.switchMode does when it replaces the grids.
   * @param {number} cx - first cell column
   * @param {number} cy - first cell row
   * @param {number} cols
   * @param {number} rows
   * @returns {boolean} false if the block is empty or outside the grid
   */
  cropToCells(cx, cy, cols, rows) {
    if (!(cols > 0 && rows > 0) || cx < 0 || cy < 0 || cx + cols > ZX_SPECTRUM.GRID_COLS || cy + rows > ZX_SPECTRUM.GRID_ROWS) return false;
    const cellW = ZX_SPECTRUM.CELL_WIDTH, cellH = ZX_SPECTRUM.CELL_HEIGHT;
    const WHITE_PAPER = 7;
    for (const layer of this.layers) {
      const old = layer.attributeData;
      layer._initializeAttributeData();
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) layer.attributeData[y][x] = old[cy + y][cx + x];
      }
      if (layer.isBackground) {
        for (let y = 0; y < ZX_SPECTRUM.GRID_ROWS; y++) {
          for (let x = 0; x < ZX_SPECTRUM.GRID_COLS; x++) {
            if (x < cols && y < rows) continue;
            const cell = layer.attributeData[y][x];
            cell.paper = WHITE_PAPER;
            cell.ink = 0;
            cell.bright = false;
            if (cell.indices) cell.indices.fill(Helpers.clamp(WHITE_PAPER, 0, ZX_SPECTRUM.PALETTE_SIZE - 1));
          }
        }
      }
      if (layer.isStamp && layer.stamp) {
        layer.stamp.x -= cx * cellW;
        layer.stamp.y -= cy * cellH;
      }
    }
    if (window.AttributeSystem) AttributeSystem.clearAll();
    this.composeToCanvas();
    if (window.CanvasSystem && CanvasSystem.markAllDirty) CanvasSystem.markAllDirty();
    return true;
  }

  setBackgroundColor(colorIndex) {
    const bgLayer = this.layers[0];
    if (!bgLayer) return;

    // Determine paper color and bright flag
    const isBright = colorIndex >= 8;
    const paper = isBright ? colorIndex - 8 : colorIndex;

    // Default ink is the contrast color: white on black background, black on all others
    const defaultInk = (paper === 0) ? 7 : 0;

    // Update all cells in background layer
    for (let cellY = 0; cellY < ZX_SPECTRUM.GRID_ROWS; cellY++) {
      for (let cellX = 0; cellX < ZX_SPECTRUM.GRID_COLS; cellX++) {
        const cell = bgLayer.getCell(cellX, cellY);
        if (cell) {
          cell.paper = paper;
          cell.ink = defaultInk;
          cell.bright = isBright;
          // Indexed modes: the background is a flat index fill (the default
          // rgb333 palette holds the classic 16 in entries 0–15, so the
          // classic colour picker maps 1:1).
          if (cell.indices) {
            cell.indices.fill(Math.min(colorIndex, ZX_SPECTRUM.PALETTE_SIZE - 1));
          }
        }
      }
    }

    // If no drawing has happened yet (new image state), also update
    // paper and ink values in the first drawing layer so the brush matches
    if (this._isNewImageState()) {
      const drawLayer = this.layers[1];
      if (drawLayer) {
        for (let cellY = 0; cellY < ZX_SPECTRUM.GRID_ROWS; cellY++) {
          for (let cellX = 0; cellX < ZX_SPECTRUM.GRID_COLS; cellX++) {
            const cell = drawLayer.getCell(cellX, cellY);
            if (cell) {
              cell.paper = paper;
              cell.ink = defaultInk;
              cell.bright = isBright;
            }
          }
        }
      }
    }

    // Sync sidebar ink and paper selection to match background defaults
    if (window.ColorManager) {
      ColorManager.setInk(defaultInk);
      ColorManager.setPaper(paper);
      ColorManager.setBright(isBright);
    }

    // Re-compose and render the entire canvas
    this.composeToCanvas();
    CanvasSystem.requestRender();
    StateManager.markModified();

    Logger.debug('LayerManager', `Background color set to ${colorIndex} (paper: ${paper}, bright: ${isBright})`);
  }

  /**
   * Check if image is in new/undrawn state (no altered cells in any drawing layer)
   * @returns {boolean} True if no drawing layer cells have been altered
   * @private
   */
  _isNewImageState() {
    for (let i = 1; i < this.layers.length; i++) {
      const layer = this.layers[i];
      for (let cellY = 0; cellY < ZX_SPECTRUM.GRID_ROWS; cellY++) {
        for (let cellX = 0; cellX < ZX_SPECTRUM.GRID_COLS; cellX++) {
          const cell = layer.getCell(cellX, cellY);
          if (cell && cell.altered) return false;
        }
      }
    }
    return true;
  }

  /**
   * Add a new drawing layer (transparent cells)
   * @param {string} [name] - Optional layer name
   * @param {boolean} [pushToUndo=true] - Whether to push to undo stack
   * @returns {Layer|null} The new layer or null if max layers reached
   */
  addLayer(name = null, pushToUndo = true) {
    if (this.layers.length >= this.maxLayers) {
      Logger.warn('LayerManager', `Maximum layers (${this.maxLayers}) reached`);
      return null;
    }

    if (pushToUndo && window.UndoRedo) UndoRedo.beginAction('Add layer');

    // Insert BELOW any stamp layers so stamps stay topmost
    let insertIndex = this.layers.length;
    for (let i = 1; i < this.layers.length; i++) {
      if (this.layers[i].isStamp) { insertIndex = i; break; }
    }

    const layerId = this._nextLayerId++;
    const layer = new LayerClass(insertIndex, name, false, layerId);
    this._layerIdMap.set(layerId, layer);
    this.layers.splice(insertIndex, 0, layer);
    this._reindexLayers();

    StateManager.set('layer.count', this.layers.length);
    EventBus.emit(EVENTS.LAYER_CREATED, { layer: layer.index, layerId: layerId, name: layer.name });

    if (pushToUndo && window.UndoRedo) UndoRedo.endAction();

    return layer;
  }

  /**
   * Create a stamp layer — always appended above all regular layers.
   * @param {string} name
   * @returns {Layer|null}
   */
  createStampLayer(name) {
    if (this.layers.length >= this.maxLayers) return null;
    // Caller (SelectionService.startFloatingPaste) wraps the whole paste in a
    // single UndoRedo action — no separate undo entry for the layer creation.
    const layerId = this._nextLayerId++;
    const layer = new LayerClass(this.layers.length, name, false, layerId);
    layer.isStamp = true;
    this._layerIdMap.set(layerId, layer);
    this.layers.push(layer); // Always topmost
    this._reindexLayers();
    StateManager.set('layer.count', this.layers.length);
    EventBus.emit(EVENTS.LAYER_CREATED, { layer: layer.index, layerId: layerId, name: layer.name });
    return layer;
  }

  /**
   * Remove a layer by index
   * Cannot remove the background layer (index 0) or last drawing layer
   * @param {number} index - Layer index to remove
   * @param {boolean} [pushToUndo=true] - Whether to push to undo stack
   * @returns {boolean} True if removed successfully
   */
  removeLayer(index, pushToUndo = true) {
    // Cannot remove background layer
    if (index === 0) {
      Logger.warn('LayerManager', 'Cannot remove background layer');
      return false;
    }

    // Must keep at least background + 1 drawing layer
    if (this.layers.length <= 2) {
      Logger.warn('LayerManager', 'Cannot remove last drawing layer');
      return false;
    }

    if (index < 0 || index >= this.layers.length) {
      Logger.warn('LayerManager', `Invalid layer index: ${index}`);
      return false;
    }

    const layer = this.layers[index];

    // Stamps do not count: with only stamps left there is nothing for them
    // to stamp onto.
    if (!layer.isStamp &&
        this.layers.filter(l => !l.isBackground && !l.isStamp).length <= 1) {
      Logger.warn('LayerManager', 'Cannot remove last drawing layer');
      return false;
    }

    if (pushToUndo && window.UndoRedo) UndoRedo.beginAction('Delete layer');

    this.layers.splice(index, 1);
    this._layerIdMap.delete(layer.id);

    // Reindex remaining layers
    this._reindexLayers();

    // Adjust current layer index if needed (never select background)
    this._adjustCurrentLayerIndex();

    StateManager.set('layer.count', this.layers.length);
    EventBus.emit(EVENTS.LAYER_DELETED, { index, layerId: layer.id });

    if (pushToUndo && window.UndoRedo) UndoRedo.endAction();

    return true;
  }

  /**
   * Get the currently selected layer
   * @returns {Layer} The current layer
   */
  getCurrentLayer() {
    return this.layers[this.currentLayerIndex];
  }

  /**
   * Set the current layer by index
   * @param {number} index - Layer index to select
   */
  setCurrentLayer(index) {
    if (index < 0 || index >= this.layers.length) {
      Logger.warn('LayerManager', `Invalid layer index: ${index}`);
      return;
    }
    // Cannot set background layer as current drawing layer
    if (index === 0) {
      Logger.warn('LayerManager', 'Cannot set background layer as current');
      return;
    }
    this.currentLayerIndex = index;
    const layer = this.layers[index];
    // Track activeDrawLayerIndex only when the focused layer is a regular
    // drawing layer — stamps engage but don't change the commit target.
    if (layer && !layer.isStamp) {
      this.activeDrawLayerIndex = index;
    }
    this.lastClickedIndex = index;
    StateManager.set('layer.current', index);
    EventBus.emit(EVENTS.LAYER_SELECTED, { layer: index });
  }

  /**
   * Handle layer click with keyboard modifiers (Krita/GIMP style)
   * @param {number} index - Layer index clicked
   * @param {boolean} ctrlKey - Ctrl/Cmd key pressed
   * @param {boolean} shiftKey - Shift key pressed
   */
  handleLayerClick(index, ctrlKey = false, shiftKey = false) {
    if (index < 0 || index >= this.layers.length) return;
    // Cannot interact with background layer
    if (index === 0) return;

    if (shiftKey && this.lastClickedIndex !== undefined) {
      // Shift+click: range selection (skip background layer 0)
      const lo = Math.min(this.lastClickedIndex, index);
      const start = lo < 1 ? 1 : lo;
      const end = Math.max(this.lastClickedIndex, index);
      for (let i = start; i <= end; i++) {
        this.selectedLayers.add(i);
      }
    } else if (ctrlKey) {
      // Ctrl+click: toggle selection without changing active layer
      if (this.selectedLayers.has(index)) {
        this.selectedLayers.delete(index);
      } else {
        this.selectedLayers.add(index);
      }
    } else {
      // Normal click: clear other selections, add this one.
      // currentLayerIndex tracks the focused layer (can be a stamp) so
      // input-handler's stamp-mode engagement works. activeDrawLayerIndex
      // tracks the last clicked drawing layer — that's where stamps commit
      // pixels and what the regular brush draws into.
      this.selectedLayers.clear();
      this.selectedLayers.add(index);
      this.currentLayerIndex = index;
      const layer = this.layers[index];
      if (layer && !layer.isStamp) {
        this.activeDrawLayerIndex = index;
      }
      StateManager.set('layer.current', index);
    }

    this.lastClickedIndex = index;
    EventBus.emit(EVENTS.LAYER_SELECTED, {
      layer: this.currentLayerIndex,
      selected: Array.from(this.selectedLayers)
    });
  }

  /**
   * Check if a layer is selected for batch operations
   * @param {number} index - Layer index
   * @returns {boolean}
   */
  isLayerSelected(index) {
    return this.selectedLayers.has(index);
  }

  /**
   * Get all selected layer indices
   * @returns {number[]} Array of selected layer indices
   */
  getSelectedLayers() {
    return Array.from(this.selectedLayers).sort((a, b) => a - b);
  }

  /**
   * Clear all layer selections
   */
  clearSelection() {
    this.selectedLayers.clear();
    EventBus.emit(EVENTS.LAYER_SELECTED, {
      layer: this.currentLayerIndex,
      selected: []
    });
  }

  /**
   * Select all layers
   */
  selectAllLayers() {
    for (let i = 0; i < this.layers.length; i++) {
      this.selectedLayers.add(i);
    }
    EventBus.emit(EVENTS.LAYER_SELECTED, {
      layer: this.currentLayerIndex,
      selected: Array.from(this.selectedLayers)
    });
  }

  /**
   * Get a layer by index
   * @param {number} index - Layer index
   * @returns {Layer|null} The layer or null if not found
   */
  getLayer(index) {
    return this.layers[index] || null;
  }

  /**
   * Get a layer by its stable ID
   * @param {number} id - Layer ID
   * @returns {Layer|null} The layer or null if not found
   */
  getLayerById(id) {
    return this._layerIdMap.get(id) || null;
  }

  /**
   * Capture full layer state for undo/redo
   * @param {Layer} layer - Layer to capture
   * @returns {Object} Complete layer state
   * @private
   */
  _captureLayerState(layer, withGrid = true) {
    return {
      id: layer.id,
      index: layer.index,
      name: layer.name,
      visible: layer.visible,
      opacity: layer.opacity,
      locked: layer.locked,
      isBackground: layer.isBackground,
      isStamp: layer.isStamp || false,
      xorMode: layer.xorMode || false,
      stamp: this._plainStamp(layer.stamp),
      // PACKED: this feeds undo snapshots, which are held fifty deep in
      // memory. getAllLayers() packs when asked (autosave, backups, files).
      // null = "grid unchanged" (see dropUnchangedLayers), when the caller
      // already knows it will be.
      attributeData: withGrid ? layer.packAttributeData() : null
    };
  }

  /**
   * Capture complete state of all drawing layers (excludes background)
   * Used for full-snapshot undo/redo of layer operations
   * @param {?Set<number>} [skipGridIds] - layer ids whose grid to leave out
   * @returns {Object} { layerCount, layers: [...layerStates] }
   */
  captureAllLayersState(skipGridIds = null) {
    const layers = [];
    // Skip background (index 0), capture all drawing layers. A layer in
    // `skipGridIds` keeps its properties but not its grid (see UndoRedo.undo).
    for (let i = 1; i < this.layers.length; i++) {
      const layer = this.layers[i];
      layers.push(this._captureLayerState(layer, !(skipGridIds && skipGridIds.has(layer.id))));
    }
    return {
      layerCount: this.layers.length - 1, // Exclude background
      currentLayerIndex: this.currentLayerIndex,
      activeDrawLayerIndex: this.activeDrawLayerIndex,
      layers: layers
    };
  }

  /**
   * Restore complete state of all drawing layers from snapshot
   * Removes all existing drawing layers and recreates from snapshot
   * @param {Object} snapshot - { layerCount, layers: [...layerStates] }
   */
  restoreAllLayersState(snapshot) {
    if (!snapshot || !snapshot.layers) return;

    /*
     * A layer whose grid the action never touched carries `attributeData:
     * null` (see dropUnchangedLayers). Its pixels are already correct in the
     * live layer, so we REUSE that object rather than rebuild it from data the
     * snapshot deliberately did not keep.
     *
     * Safe because a layer is only marked unchanged while it still exists, and
     * any later action that deletes it stores its grid in ITS OWN entry - so
     * undoing back past that point recreates the layer before this entry is
     * reached.
     */
    const existing = new Map(this.layers.map((l) => [l.id, l]));

    // Remove all existing drawing layers (keep background)
    while (this.layers.length > 1) {
      const layer = this.layers.pop();
      this._layerIdMap.delete(layer.id);
    }

    // Recreate layers from snapshot
    for (const layerState of snapshot.layers) {
      const reusable = layerState.attributeData === null && existing.get(layerState.id);
      const layer = reusable
        ? this._applyLayerProperties(reusable, layerState)
        : this._createLayerFromState(layerState);
      this.layers.push(layer);
      this._layerIdMap.set(layer.id, layer);

      // Ensure _nextLayerId stays ahead of restored IDs
      if (layer.id >= this._nextLayerId) {
        this._nextLayerId = layer.id + 1;
      }
    }

    // Reindex and update state
    this._reindexLayers();
    this.currentLayerIndex = snapshot.currentLayerIndex || 1;
    if (this.currentLayerIndex >= this.layers.length) {
      this.currentLayerIndex = this.layers.length - 1;
    }
    if (this.currentLayerIndex < 1 && this.layers.length > 1) {
      this.currentLayerIndex = 1;
    }

    this.activeDrawLayerIndex = snapshot.activeDrawLayerIndex || 1;
    this._adjustCurrentLayerIndex(); // also clamps activeDrawLayerIndex

    // Update selection
    this.selectedLayers.clear();
    this.selectedLayers.add(this.currentLayerIndex);

    StateManager.set('layer.count', this.layers.length);
    StateManager.set('layer.current', this.currentLayerIndex);

    this.composeToCanvas();
    CanvasSystem.requestRender();
    EventBus.emit(EVENTS.LAYER_CREATED, { layer: -1 }); // Signal UI refresh
  }

  /**
   * Create a layer from captured state
   * @param {Object} state - Captured layer state
   * @returns {Layer} New layer with restored state
   * @private
   */
  _createLayerFromState(state) {
    const layer = new LayerClass(state.index, state.name, state.isBackground, state.id);
    this._applyLayerProperties(layer, state);
    layer.restoreAttributeData(state.attributeData);
    return layer;
  }

  /**
   * Everything about a layer EXCEPT its pixels.
   *
   * Split out so a REUSED layer - one the action never drew on - gets its
   * name, visibility, lock and stamp restored without its grid being rebuilt
   * from data the snapshot deliberately did not keep.
   * @private
   */
  _applyLayerProperties(layer, state) {
    layer.name = state.name;
    layer.visible = state.visible;
    layer.opacity = state.opacity;
    layer.locked = state.locked;
    layer.isStamp = state.isStamp || false;
    layer.xorMode = state.xorMode || false;
    layer.stamp = this._plainStamp(state.stamp);
    return layer;
  }

  /**
   * Drop the grids of layers the action never changed.
   *
   * Called at endAction, because that is the first moment we know what an
   * action touched - beginAction runs before it happens. Works by COMPARING
   * rather than by the write paths notifying us: a missed notification would
   * silently corrupt an undo, and there are several legitimate ways to write a
   * layer (the draw gate, flatten/merge, stamp commit, the io codecs). A
   * comparison cannot miss one.
   *
   * Only a layer that STILL EXISTS may be marked unchanged. A deleted one has
   * changed by definition and keeps its data, which is what makes the reuse in
   * restoreAllLayersState safe.
   * @param {Object} snapshot - output of captureAllLayersState, mutated in place
   * @returns {number} how many layer grids were dropped
   */
  dropUnchangedLayers(snapshot) {
    if (!snapshot || !snapshot.layers) return 0;
    let dropped = 0;

    for (const state of snapshot.layers) {
      const live = this._layerIdMap.get(state.id);
      if (!live || !state.attributeData) continue;
      if (!live.matchesPacked(state.attributeData)) continue;
      state.attributeData = null;
      dropped++;
    }
    return dropped;
  }

  /**
   * Restore a layer from captured state at a specific index
   * Used by undo system to restore deleted layers
   * @param {Object} state - Captured layer state
   * @param {number} atIndex - Index to insert the layer at
   * @returns {Layer} The restored layer
   */
  _restoreLayer(state, atIndex) {
    const layer = this._createLayerFromState(state);
    this.layers.splice(atIndex, 0, layer);
    this._layerIdMap.set(layer.id, layer);
    this._reindexLayers();

    StateManager.set('layer.count', this.layers.length);
    this.composeToCanvas();
    EventBus.emit(EVENTS.LAYER_CREATED, { layer: layer.index, layerId: layer.id, name: layer.name });

    return layer;
  }

  /**
   * Remove a layer without pushing to undo stack
   * Used by undo/redo system for layer operations
   * @param {number} index - Layer index to remove
   * @returns {boolean} True if removed successfully
   */
  _removeLayerWithoutUndo(index) {
    const layer = this.layers[index];
    if (!layer || layer.isBackground) return false;

    this.layers.splice(index, 1);
    this._layerIdMap.delete(layer.id);
    this._reindexLayers();
    this._adjustCurrentLayerIndex();

    StateManager.set('layer.count', this.layers.length);
    this.composeToCanvas();
    EventBus.emit(EVENTS.LAYER_DELETED, { index, layerId: layer.id });

    return true;
  }

  /**
   * Reindex all layers after insertion/deletion
   * @private
   */
  _reindexLayers() {
    this.layers.forEach((layer, i) => {
      layer.index = i;
    });
  }

  /**
   * Adjust currentLayerIndex and activeDrawLayerIndex after a layer deletion
   * so they point at valid layers (and activeDrawLayerIndex stays on a regular
   * drawing layer, never on a stamp or the background).
   * @private
   */
  _adjustCurrentLayerIndex() {
    if (this.layers.length <= 1) {
      this.currentLayerIndex = 0;
      this.activeDrawLayerIndex = 0;
    } else {
      if (this.currentLayerIndex >= this.layers.length) {
        this.currentLayerIndex = this.layers.length - 1;
      } else if (this.currentLayerIndex < 1) {
        this.currentLayerIndex = 1; // Skip background
      }

      // Ensure activeDrawLayerIndex points at a valid non-stamp drawing layer.
      const target = this.layers[this.activeDrawLayerIndex];
      const valid = target && !target.isStamp && !target.isBackground;
      if (!valid) {
        this.activeDrawLayerIndex = 0;
        for (let i = 1; i < this.layers.length; i++) {
          if (!this.layers[i].isStamp) {
            this.activeDrawLayerIndex = i;
            break;
          }
        }
      }

      // The bounds clamp above only catches an out-of-range index -- it does
      // NOT catch currentLayerIndex having been left pointing at some OTHER
      // stamp layer that splice() shifted into the removed layer's slot (any
      // stamp above the one just deleted moves down one index). Any op that
      // reads "the current layer" -- copyToClipboard foremost -- would then
      // silently read from that stray, usually-empty stamp instead of the
      // artist's actual drawing layer. Found via: paste a stamp, leave it
      // dangling, paste a second, cancel the second (Escape) -- current
      // layer lands on the FIRST dangling stamp, not the drawing layer.
      const current = this.layers[this.currentLayerIndex];
      if (current && current.isStamp) {
        this.currentLayerIndex = this.activeDrawLayerIndex;
      }
    }
    StateManager.set('layer.current', this.currentLayerIndex);
  }

  /**
   * Get the total number of layers
   * @returns {number}
   */
  getLayerCount() {
    return this.layers.length;
  }

  /**
   * Set layer visibility
   * @param {number} index - Layer index
   * @param {boolean} visible - Visibility state
   */
  setLayerVisibility(index, visible) {
    const layer = this.getLayer(index);
    if (!layer) return;

    layer.visible = visible;
    EventBus.emit(EVENTS.LAYER_VISIBILITY, { layer: index, visible });
    this.requestComposition();
  }

  /**
   * Get layer visibility
   * @param {number} index - Layer index
   * @returns {boolean}
   */
  getLayerVisibility(index) {
    const layer = this.getLayer(index);
    return layer ? layer.visible : false;
  }

  /**
   * Set XOR mode on a layer (typically a stamp). Triggers a recompose.
   * @param {number} index - Layer index
   * @param {boolean} xorMode
   */
  setLayerXorMode(index, xorMode) {
    const layer = this.getLayer(index);
    if (!layer) return;
    layer.xorMode = !!xorMode;
    EventBus.emit(EVENTS.LAYER_VISIBILITY, { layer: index, xorMode: layer.xorMode });
    this.requestComposition();
  }

  /**
   * Set layer locked state
   * @param {number} index - Layer index
   * @param {boolean} locked - Locked state
   */
  setLayerLocked(index, locked) {
    const layer = this.getLayer(index);
    if (!layer) return;
    layer.locked = locked;
    EventBus.emit(EVENTS.LAYER_VISIBILITY, { layer: index, locked });
  }

  /**
   * Check if layer is locked
   * @param {number} index - Layer index
   * @returns {boolean}
   */
  isLayerLocked(index) {
    const layer = this.getLayer(index);
    return layer ? layer.locked : false;
  }

  /**
   * Rename a layer
   * @param {number} index - Layer index
   * @param {string} name - New layer name
   */
  renameLayer(index, name) {
    const layer = this.getLayer(index);
    if (!layer) return;
    layer.name = name || defaultLayerName(index + 1);
  }

  /**
   * Move a layer from one position to another
   * Cannot move the background layer (index 0)
   * @param {number} fromIndex - Source index
   * @param {number} toIndex - Destination index
   */
  moveLayer(fromIndex, toIndex) {
    // Cannot move background layer
    if (fromIndex === 0 || toIndex === 0) {
      Logger.warn('LayerManager', 'Cannot move background layer');
      return;
    }
    if (fromIndex < 0 || fromIndex >= this.layers.length) return;
    if (toIndex < 0 || toIndex >= this.layers.length) return;
    if (fromIndex === toIndex) return;
    // Stamps stay above every drawing layer: each kind moves only among its
    // own kind. Moving Layer 1 up past a stamp used to be allowed, and that
    // order is one a saved project could not bring its stamps back from.
    if (!!this.layers[fromIndex].isStamp !== !!this.layers[toIndex].isStamp) return;

    UndoRedo.beginAction('Move layer');

    const [layer] = this.layers.splice(fromIndex, 1);
    this.layers.splice(toIndex, 0, layer);

    // Reindex all layers
    this.layers.forEach((l, i) => {
      l.index = i;
    });

    // Adjust current layer index if it was affected
    if (this.currentLayerIndex === fromIndex) {
      this.currentLayerIndex = toIndex;
    } else if (fromIndex < this.currentLayerIndex && toIndex >= this.currentLayerIndex) {
      this.currentLayerIndex--;
    } else if (fromIndex > this.currentLayerIndex && toIndex <= this.currentLayerIndex) {
      this.currentLayerIndex++;
    }

    StateManager.set('layer.current', this.currentLayerIndex);
    UndoRedo.endAction();

    EventBus.emit(EVENTS.LAYER_ORDER, { from: fromIndex, to: toIndex });
    this.requestComposition();
  }

  /**
   * Move layer up (towards higher index / foreground)
   * @param {number} index - Layer index
   */
  moveLayerUp(index) {
    if (index > 0 && index < this.layers.length - 1) {
      this.moveLayer(index, index + 1);
    }
  }

  /**
   * Move layer down (towards lower index / background)
   * Cannot move to position 0 (background)
   * @param {number} index - Layer index
   */
  moveLayerDown(index) {
    if (index > 1) {
      this.moveLayer(index, index - 1);
    }
  }

  /**
   * Duplicate a layer
   * Cannot duplicate the background layer
   * @param {number} index - Layer index to duplicate
   * @returns {Layer|null} The new layer or null if failed
   */
  duplicateLayer(index) {
    // Cannot duplicate background layer
    if (index === 0) {
      Logger.warn('LayerManager', 'Cannot duplicate background layer');
      return null;
    }
    const source = this.getLayer(index);
    if (!source) return null;

    const newLayer = this.addLayer(`${source.name} Copy`);
    if (!newLayer) return null;

    // Copy all attribute data (opacity is always 100%)
    newLayer.visible = source.visible;
    newLayer.locked = source.locked;
    newLayer.isStamp = source.isStamp;
    newLayer.xorMode = source.xorMode;
    // The stamp's live data (it may be the one being dragged, or a fresh
    // paste with no parked copy), and none of the preview cells it drew.
    const live = window.SelectionService ? SelectionService.getStampData(source) : source.stamp;
    newLayer.stamp = this._plainStamp(live || source.stamp);
    newLayer.restoreAttributeData(source.cloneAttributeData());
    if (newLayer.isStamp && newLayer.stamp) newLayer.clear();
    EventBus.emit(EVENTS.LAYER_DUPLICATED, { fromId: source.id, toId: newLayer.id });

    return newLayer;
  }

  /**
   * Request layer composition to canvas
   */
  requestComposition() {
    this.composeToCanvas();
  }

  /**
   * Compose all visible layers to the canvas
   * Layers are rendered from index 0 (back) to highest (front)
   */
  composeToCanvas() {
    // Read the geometry ONCE. ZX_SPECTRUM is a live accessor view over the
    // active mode descriptor and GRID_COLS/GRID_ROWS each perform a division,
    // so leaving them in the loop conditions re-derives both on every one of
    // the 768 (or 2,560) iterations.
    this._refreshDisplayFlags();
    this._syncFlashClock();
    this._composeAll();
    CanvasSystem.requestRender();
  }

  /** Compose every cell with the flags and clock as they are. @private */
  _composeAll() {
    const rows = ZX_SPECTRUM.GRID_ROWS;
    const cols = ZX_SPECTRUM.GRID_COLS;
    for (let cellY = 0; cellY < rows; cellY++) {
      for (let cellX = 0; cellX < cols; cellX++) {
        this.composeCellToCanvas(cellX, cellY);
      }
    }
  }

  /**
   * Compose a single cell from all visible layers
   *
   * Compositing rules:
   * 1. Collect all visible layers with ALTERED cells at this position
   * 2. Stack (OR) the ink pixels from all altered cells
   * 3. Use ATTRIBUTES (ink, paper, bright, flash) from the TOPMOST altered cell
   * 4. Paper color comes from background layer (layer 0) if no altered cells
   *
   * @param {number} cellX - Cell X coordinate
   * @param {number} cellY - Cell Y coordinate
   */
  composeCellToCanvas(cellX, cellY) {
    this._flickerScreens[0] = this._flickerScreens[1] = null;
    this._composeCell(cellX, cellY);
    // Display-only layers over the composed cell (an animation's preview
    // layers). Never in the picture's data; stillImageData() leaves them out.
    if (this._displayHook) this._displayHook(cellX, cellY, this._composeScratch);
  }

  /**
   * Install (or with null remove) the display hook: called with
   * (cellX, cellY, the cell's visible altered layers) after every cell is
   * composed, to draw display-only content into the display buffer.
   * @param {?Function} fn
   */
  setDisplayHook(fn) {
    this._displayHook = typeof fn === 'function' ? fn : null;
  }

  /** @private The cell compose itself (see composeCellToCanvas). */
  _composeCell(cellX, cellY) {
    const cellW = ZX_SPECTRUM.CELL_WIDTH;
    const cellH = ZX_SPECTRUM.CELL_HEIGHT;
    const baseX = cellX * cellW;
    const baseY = cellY * cellH;

    // Get background layer for default paper color
    const bgLayer = this.layers[0];
    const bgCell = bgLayer ? bgLayer.getCell(cellX, cellY) : null;

    // Collect visible layers with ALTERED cells (excluding background for pixel stacking)
    //
    // The array and its entry objects are POOLED across cells rather than
    // rebuilt per cell. A full compose visits every cell and every layer, so
    // the old form allocated one array plus one object per altered layer per
    // cell - at the 32-layer cap on the largest canvas that is 2,560 x 31 =
    // 79,360 short-lived objects for a single recompose, and it showed:
    // measured 2026-08-29, a full compose at LAYER2_640 with 32 layers took
    // 17.21 ms, over a 60fps frame. The pool is safe here because nothing
    // downstream retains the list - `_composeCellData`, `_composeIndexedCell`
    // and `_composeGigaCell` all read it within the call and return fresh
    // pixel/attribute data. The bulk paths (flatten, merge) deliberately keep
    // building their own arrays: they are not per-frame, and an escaping
    // reference there would be a genuine bug rather than a saved allocation.
    const alteredLayers = this._composeScratch;
    alteredLayers.length = 0;
    const pool = this._composePool;
    // A stamp is an object "outside" the drawing - only the actively-engaged
    // floating stamp may participate in the composite. Idle/orphan stamps
    // must never mask the canvas (they would write-protect the layer below).
    // The floating paste cannot change while one cell composes, so this is
    // resolved once per cell instead of once per layer per cell.
    const fp = window.SelectionService && SelectionService.floatingPaste;
    const fpLayer = fp ? fp.floatingLayer : null;
    const layers = this.layers;
    for (let i = 1; i < layers.length; i++) {
      const layer = layers[i];
      if (layer.visible) {
        if (layer.isStamp && layer !== fpLayer) continue;
        const cell = layer.getCell(cellX, cellY);
        if (cell && cell.altered) {
          const n = alteredLayers.length;
          let entry = pool[n];
          if (!entry) { entry = pool[n] = { layer: null, cell: null, index: 0 }; }
          entry.layer = layer;
          entry.cell = cell;
          entry.index = i;
          alteredLayers.push(entry);
        }
      }
    }

    // GigaScreen: every cell holds both screens, so the stack composites
    // twice - once per plane - and the canvas shows the per-channel average
    // (RECOIL's ApplyBlend), the flicker, or one screen, per the display
    // control.
    if (ZX_SPECTRUM.SCREENS === 2) {
      this._composeGigaCell(cellX, cellY, alteredLayers, bgCell, cellW, cellH, baseX, baseY);
      return;
    }

    // Indexed modes (pixelDepth > 1, Phase 13): the THIRD compose branch on
    // the descriptor — index-over-index stacking with a transparency index
    // instead of ink-OR + attribute resolution. No attributes, no FLASH.
    if (ZX_SPECTRUM.PIXEL_DEPTH > 1) {
      this._composeIndexedCell(cellX, cellY, alteredLayers, bgCell, cellW, cellH, baseX, baseY);
      return;
    }

    const { attrs: compositeAttrs, pixels: compositePixels } =
      this._composeCellData(alteredLayers, bgCell, cellH);

    // Resolve the cell's palette indices for the active mode. In ULAplus
    // mode FLASH/BRIGHT select the CLUT instead of flashing/brightening,
    // so `flashing` comes back false there and the flash clock stays idle.
    const resolved = this._resolveCellColors(compositeAttrs);

    // Track this cell in the FLASH set so the flash clock knows to re-compose
    // it on phase changes. (Self-healing: a cell that stops flashing re-composes
    // once as non-flashing and drops out here.)
    const flashKey = `${cellX},${cellY}`;
    if (resolved.flashing) {
      this._flashingCells.add(flashKey);
    } else {
      this._flashingCells.delete(flashKey);
    }

    // ZX FLASH: during the inverted phase, flagged cells render with INK and
    // PAPER swapped. Only the render colours are swapped - the cell's stored
    // attributes are untouched so export/undo see the true base values. The
    // display-only view switches (Colours off, Colour grid, Stop flashing)
    // are applied in the same two calls.
    const inkColor = this._cellInk(resolved);
    const paperColor = this._cellPaper(resolved, cellX, cellY);

    // Render the cell (rows are one byte wide — attrCellW is 8 in every
    // classic mode, MSB = leftmost pixel). The two resolved colours are
    // packed once and the 64 words written in one bounds-checked blit; going
    // through setPixel per pixel re-validated both coordinates against the
    // live mode accessors 64 times over for a rectangle already known to be
    // on the canvas. See CanvasSystem.blitCellBits.
    CanvasSystem.blitCellBits(
      baseX, baseY, cellW, cellH, compositePixels,
      CanvasSystem.packRGB(inkColor), CanvasSystem.packRGB(paperColor)
    );

    // Mark cell as dirty for render
    CanvasSystem.markCellDirty(cellX, cellY);
  }

  /**
   * Composite one cell's attrs + pixels from a list of altered layer
   * entries over the background cell — the shared core of the single- and
   * sub-screen compose paths. XOR-mode stamp layers take the cell over
   * entirely (pixels pre-computed as target XOR shape, attrs copied from
   * the target); otherwise ink pixels OR-stack and the topmost altered
   * layer's attributes win. A cell flagged `xorReplace` (set by
   * SelectionService for the top-bar draw-mode selector's XOR entry, as
   * opposed to the per-stamp XOR-mode checkbox above) gets the same
   * take-the-cell-over treatment, scoped to just that cell rather than the
   * whole layer — so a stamp preview can show a correct XOR composite
   * without touching the persisted layer.xorMode flag or its UI checkbox.
   * @param {Array} alteredLayers - [{ layer, cell, index }] bottom -> top
   * @param {Object|null} bgCell - Background layer's cell
   * @param {number} cellH - Active cell height
   * @param {number} [plane=0] - GigaScreen: 1 composites screen B from each
   *   cell's `pixelsB`/`inkB`/... fields, by exactly the same rules
   * @returns {{attrs: Object, pixels: Uint8Array}}
   * @private
   */
  _composeCellData(alteredLayers, bgCell, cellH, plane = 0) {
    const K = plane === 1 ? PLANE_KEYS_B : PLANE_KEYS_A;
    let xorEntry = null;
    for (let i = alteredLayers.length - 1; i >= 0; i--) {
      if (alteredLayers[i].layer.xorMode || alteredLayers[i].cell.xorReplace) { xorEntry = alteredLayers[i]; break; }
    }

    let attrs;
    const pixels = new Uint8Array(cellH);

    if (xorEntry) {
      const c = xorEntry.cell;
      attrs = { ink: c[K.ink], paper: c[K.paper], bright: c[K.bright], flash: c[K.flash] };
      const src = c[K.pixels] || c.pixels;
      for (let row = 0; row < cellH; row++) pixels[row] = src[row];
      return { attrs, pixels };
    }

    if (alteredLayers.length > 0) {
      // Use attributes from topmost altered layer
      const topCell = alteredLayers[alteredLayers.length - 1].cell;
      attrs = {
        ink: topCell[K.ink],
        paper: topCell[K.paper],
        bright: topCell[K.bright],
        flash: topCell[K.flash]
      };
    } else {
      // No altered layers - use background's attributes
      attrs = bgCell ? {
        ink: bgCell[K.ink],
        paper: bgCell[K.paper],
        bright: bgCell[K.bright],
        flash: bgCell[K.flash]
      } : {
        ink: 0,
        paper: 7,
        bright: false,
        flash: false
      };
    }

    // Stack (OR) all ink pixels from altered layers
    for (let i = 0; i < alteredLayers.length; i++) {
      const { cell } = alteredLayers[i];
      const src = cell[K.pixels] || cell.pixels;
      for (let row = 0; row < cellH; row++) {
        pixels[row] |= src[row];
      }
    }

    return { attrs, pixels };
  }

  /**
   * The attributes a cell SHOWS on the page right now - the value a
   * transparent ("use existing") Ink or Paper box takes.
   *
   * The artist's definition (2026-09-16): the pre-existing value of a cell is
   * what the page shows there. The topmost VISIBLE layer whose cell has its own
   * value wins, even when that layer is above the one being drawn on;
   * otherwise the background. Hidden layers do not count. Stamps never count:
   * an idle stamp holds no picture, and the floating one is a preview of the
   * write being decided, not content the write can inherit from.
   *
   * This is `_composeCellData`'s attribute rule (topmost altered cell wins,
   * else the background cell, which the live compositor reads whether or not
   * the background is visible), read top-down so it stops at the first hit.
   * @param {number} cellX
   * @param {number} cellY
   * @param {number} [plane=0] - in GigaScreen, the screen to read (0 = A, 1 = B)
   * @returns {{ink: number, paper: number, bright: boolean, flash: boolean}}
   */
  attrsShowing(cellX, cellY, plane = 0) {
    const layers = this.layers;
    let source = null;
    for (let i = layers.length - 1; i >= 1; i--) {
      const layer = layers[i];
      if (!layer.visible || layer.isStamp) continue;
      const cell = layer.getCell(cellX, cellY);
      if (cell && cell.altered) { source = cell; break; }
    }
    if (!source && layers[0]) source = layers[0].getCell(cellX, cellY);
    return LayerManagerClass.cellAttrs(source, plane);
  }

  /**
   * The attributes a write to `layer` starts from: the cell's own when it has
   * them (altered, or on the background), otherwise what the page shows there.
   *
   * The starting point for every channel a mode does NOT write - Pixels Only's
   * four, Ink Recolour's paper, Paper Recolour's ink - and for the functions
   * that read a cell's colours before recolouring it (Swap, the attribute
   * fill, the transform's destination paper). An empty upper-layer cell holds
   * placeholder black-on-white, which is nothing the artist ever saw.
   * @param {Layer} layer
   * @param {number} cellX
   * @param {number} cellY
   * @param {number} [plane=0] - in GigaScreen, the screen to read
   * @returns {{ink: number, paper: number, bright: boolean, flash: boolean}}
   */
  attrsAsSeen(layer, cellX, cellY, plane = 0) {
    const cell = layer ? layer.getCell(cellX, cellY) : null;
    if (cell && (cell.altered || layer.isBackground)) {
      return LayerManagerClass.cellAttrs(cell, plane);
    }
    return this.attrsShowing(cellX, cellY, plane);
  }

  /**
   * A cell's four attributes as values, with DEFAULT_CELL_ATTRS standing in
   * for a missing cell or an undefined field (see packAttributeData on why a
   * field can be undefined).
   * @param {Object|null} cell
   * @param {number} [plane=0] - 1 reads GigaScreen's screen B; a cell with no
   *   screen B answers with its only screen
   * @returns {{ink: number, paper: number, bright: boolean, flash: boolean}}
   */
  static cellAttrs(cell, plane = 0) {
    const d = DEFAULT_CELL_ATTRS;
    if (!cell) return { ink: d.ink, paper: d.paper, bright: d.bright, flash: d.flash };
    const K = (plane === 1 && cell.pixelsB) ? PLANE_KEYS_B : PLANE_KEYS_A;
    const ink = cell[K.ink], paper = cell[K.paper];
    const bright = cell[K.bright], flash = cell[K.flash];
    return {
      ink: ink === undefined ? d.ink : ink,
      paper: paper === undefined ? d.paper : paper,
      bright: bright === undefined ? d.bright : !!bright,
      flash: flash === undefined ? d.flash : !!flash
    };
  }

  /** Swap a cell's GigaScreen planes in place (its own inverse). */
  static swapCellPlanes(cell) { swapCellPlanes(cell); }

  /** Give a cell a screen B identical to its screen A. */
  static mirrorPlaneB(cell) { mirrorPlaneB(cell, ZX_SPECTRUM.CELL_HEIGHT); }

  /** Remove a cell's screen B. */
  static dropPlaneB(cell) { dropPlaneB(cell); }

  /**
   * What one cell WOULD look like on the canvas with `overrideCell` standing
   * in for `overrideLayer`'s own cell - the colour of every pixel, exactly as
   * composeCellToCanvas would paint it (same layer filter, same attribute and
   * index rules, the GigaScreen view, the current FLASH phase).
   *
   * The live-preview half of the drawing gate: a tool simulates its write with
   * PixelDrawRoutine.simulateCell and asks this how the page would show it,
   * so a preview cannot disagree with the commit. composeCellToCanvas, the
   * measured hot path, is deliberately left alone.
   * @param {number} cellX
   * @param {number} cellY
   * @param {Layer|null} overrideLayer
   * @param {Object|null} overrideCell
   * @returns {Array<Uint8Array>} RGB triplet per pixel, row-major, cellW*cellH
   */
  previewCellColours(cellX, cellY, overrideLayer, overrideCell) {
    const cellW = ZX_SPECTRUM.CELL_WIDTH;
    const cellH = ZX_SPECTRUM.CELL_HEIGHT;
    const bgLayer = this.layers[0];
    const bgCell = (overrideCell && overrideLayer === bgLayer)
      ? overrideCell
      : (bgLayer ? bgLayer.getCell(cellX, cellY) : null);
    const altered = this._previewAltered(cellX, cellY, overrideLayer, overrideCell, null);

    if (ZX_SPECTRUM.SCREENS === 2) {
      return this._gigaCellColours(altered, bgCell, cellW, cellH, cellX, cellY).colours;
    }

    const rgbOf = (index) => (window.ColorManager
      ? ColorManager.getRGB(index) : ZX_PALETTE_RGB[index] || ZX_PALETTE_RGB[0]);
    const out = new Array(cellW * cellH);

    if (ZX_SPECTRUM.PIXEL_DEPTH > 1) {
      const indices = this._composeIndexedCellData(altered, bgCell, cellW, cellH, false);
      for (let p = 0; p < out.length; p++) out[p] = rgbOf(indices[p]);
      return out;
    }

    const { attrs, pixels } = this._composeCellData(altered, bgCell, cellH);
    const resolved = this._resolveCellColors(attrs);
    const ink = this._cellInk(resolved);
    const paper = this._cellPaper(resolved, cellX, cellY);
    for (let row = 0; row < cellH; row++) {
      for (let col = 0; col < cellW; col++) {
        out[row * cellW + col] = ((pixels[row] >> (cellW - 1 - col)) & 1) ? ink : paper;
      }
    }
    return out;
  }

  /**
   * The composited pixels and attributes of one cell with `overrideCell`
   * standing in for `overrideLayer`'s, and `excludeLayer` left out entirely -
   * what previewCellColours resolves to colours, in the model's own terms.
   *
   * The floating stamp's preview uses it: the stamp layer is EXCLUDED (its
   * cells hold the previous frame's preview) while the layer the stamp would
   * commit to is SUBSTITUTED with the simulated result, so the cell written
   * back into the stamp layer is exactly the picture a commit would leave.
   * Classic (1-bit) modes only - indexed stamps preview per pixel.
   * @param {number} cellX
   * @param {number} cellY
   * @param {Layer|null} overrideLayer
   * @param {Object|null} overrideCell
   * @param {Layer|null} excludeLayer
   * @returns {{attrs: Object, pixels: Uint8Array, attrsB?: Object, pixelsB?: Uint8Array}}
   *   GigaScreen adds screen B's composite as attrsB/pixelsB
   */
  previewCellData(cellX, cellY, overrideLayer, overrideCell, excludeLayer) {
    const bgLayer = this.layers[0];
    const bgCell = (overrideCell && overrideLayer === bgLayer)
      ? overrideCell
      : (bgLayer ? bgLayer.getCell(cellX, cellY) : null);
    const altered = this._previewAltered(cellX, cellY, overrideLayer, overrideCell, excludeLayer);
    const cellH = ZX_SPECTRUM.CELL_HEIGHT;
    const out = this._composeCellData(altered, bgCell, cellH);
    if (ZX_SPECTRUM.SCREENS === 2) {
      const b = this._composeCellData(altered, bgCell, cellH, 1);
      out.attrsB = b.attrs;
      out.pixelsB = b.pixels;
    }
    return out;
  }

  /**
   * The composited palette indices of one cell with `overrideCell` standing in
   * for `overrideLayer`'s and `excludeLayer` left out - previewCellData for the
   * indexed modes. The floating stamp's "clear dots overlap" preview uses it:
   * the stamp layer's cell holds the whole picture the commit would leave.
   * @returns {Int16Array} cellW*cellH indices, none transparent
   */
  previewCellIndices(cellX, cellY, overrideLayer, overrideCell, excludeLayer) {
    const bgLayer = this.layers[0];
    const bgCell = (overrideCell && overrideLayer === bgLayer)
      ? overrideCell
      : (bgLayer ? bgLayer.getCell(cellX, cellY) : null);
    const altered = this._previewAltered(cellX, cellY, overrideLayer, overrideCell, excludeLayer);
    return this._composeIndexedCellData(altered, bgCell, ZX_SPECTRUM.CELL_WIDTH, ZX_SPECTRUM.CELL_HEIGHT, false);
  }

  /**
   * The altered-layer list composeCellToCanvas would build for this cell, with
   * one layer's cell substituted and (optionally) one layer left out. Shared
   * by both preview entry points so they cannot disagree about which layers
   * take part.
   * @returns {Array<{layer: Layer, cell: Object, index: number}>}
   * @private
   */
  _previewAltered(cellX, cellY, overrideLayer, overrideCell, excludeLayer) {
    const fp = window.SelectionService && SelectionService.floatingPaste;
    const fpLayer = fp ? fp.floatingLayer : null;
    const layers = this.layers;
    const altered = [];
    for (let i = 1; i < layers.length; i++) {
      const layer = layers[i];
      if (!layer.visible || layer === excludeLayer) continue;
      if (layer.isStamp && layer !== fpLayer) continue;
      const cell = (overrideCell && layer === overrideLayer)
        ? overrideCell : layer.getCell(cellX, cellY);
      if (cell && cell.altered) altered.push({ layer, cell, index: i });
    }
    return altered;
  }

  /**
   * Indexed-mode cell compose (Phase 13, the pure half): start from the
   * background cell's index grid, then let every altered layer's set
   * (≥ 0) pixels win bottom -> top — the topmost set pixel shows,
   * transparent (−1) pixels let the stack below through. Stamp layers
   * participate exactly like the classic branch (they were already
   * filtered into alteredLayers); their xorMode flag is ignored in
   * indexed modes (documented — XOR is a 1-bit concept).
   * @param {Array} alteredLayers - [{ layer, cell, index }] bottom -> top
   * @param {Object|null} bgCell - Background layer's cell
   * @param {number} cellW - Active cell width
   * @param {number} cellH - Active cell height
   * @param {boolean} [transparentWhenNoBg] - When bgCell is absent, fill
   *   with -1 (transparent) instead of the default paper index. The live
   *   canvas compose wants an opaque fallback (nothing to render otherwise);
   *   flattenVisible wants a hidden background to stay genuinely transparent
   *   in the flattened result, matching a hidden background pixel above.
   * @returns {Int16Array} Composited palette indices, length cellW*cellH
   * @private
   */
  _composeIndexedCellData(alteredLayers, bgCell, cellW, cellH, transparentWhenNoBg, reuse) {
    const n = cellW * cellH;
    // `reuse` is the live-canvas path handing back its own scratch buffer:
    // that result is blitted and dropped within the call, so allocating a
    // fresh Int16Array per cell (2,560 of them per compose at LAYER2_640)
    // bought nothing. Every other caller - flatten and merge - STORES the
    // result in a cell and so must keep getting its own array; they simply
    // do not pass the argument.
    const out = (reuse && reuse.length === n) ? reuse : new Int16Array(n);
    if (bgCell && bgCell.indices) {
      out.set(bgCell.indices);
    } else if (transparentWhenNoBg) {
      out.fill(-1);
    } else {
      out.fill(NEXTRGB333.DEFAULT_PAPER);
    }

    // Bottom-up, "last set pixel wins" - which is topmost-wins, since the
    // list is ordered bottom to top. A top-down variant that stops once every
    // pixel is decided was measured on 2026-08-29 and was SLOWER (13.04 ms ->
    // 16.82 ms on the 32-layer LAYER2_640 worst case): upper layers are
    // mostly transparent in any real document, so the early exit almost never
    // fires and the per-pixel "already decided" test is pure overhead. Left
    // as it is deliberately.
    for (let i = 0; i < alteredLayers.length; i++) {
      const src = alteredLayers[i].cell.indices;
      if (!src) continue;
      for (let p = 0; p < n; p++) {
        if (src[p] >= 0) out[p] = src[p];
      }
    }

    return out;
  }

  /**
   * Indexed-mode cell compose (Phase 13): composes via
   * `_composeIndexedCellData` then renders directly. Nothing flashes;
   * cells drop out of the FLASH set.
   * @private
   */
  _composeIndexedCell(cellX, cellY, alteredLayers, bgCell, cellW, cellH, baseX, baseY) {
    const n = cellW * cellH;
    if (!this._indexedScratch || this._indexedScratch.length !== n) {
      this._indexedScratch = new Int16Array(n);
    }
    const out = this._composeIndexedCellData(
      alteredLayers, bgCell, cellW, cellH, false, this._indexedScratch);

    this._flashingCells.delete(`${cellX},${cellY}`);

    // One packed-colour table for the whole palette, resolved once and
    // reused across every cell, instead of a ColorManager.getRGB call and a
    // global lookup per pixel (163,840 of each per compose at LAYER2_640).
    CanvasSystem.blitCellIndices(baseX, baseY, cellW, cellH, out, this._paletteWords());

    CanvasSystem.markCellDirty(cellX, cellY);
  }

  /**
   * The active palette as ABGR words, one per drawable entry.
   *
   * Cached against the identity of `ColorManager.paletteRGB`, which is
   * REPLACED (never mutated in place) every time the palette is re-derived -
   * mode switch, register edit, ULAplus/Next palette load - so an identity
   * check is a complete invalidation test rather than a heuristic. Sized to
   * the mode's drawable window, which is what the per-pixel clamp used.
   * @returns {Uint32Array}
   * @private
   */
  _paletteWords() {
    const src = (window.ColorManager && ColorManager.paletteRGB) || ZX_PALETTE_RGB;
    const size = ZX_SPECTRUM.PALETTE_SIZE;
    if (this._paletteWordsCache &&
        this._paletteWordsSrc === src &&
        this._paletteWordsCache.length === size) {
      return this._paletteWordsCache;
    }
    const words = new Uint32Array(size);
    for (let i = 0; i < size; i++) {
      words[i] = CanvasSystem.packRGB(src[i] || src[0] || ZX_PALETTE_RGB[0]);
    }
    this._paletteWordsCache = words;
    this._paletteWordsSrc = src;
    return words;
  }

  /**
   * GigaScreen cell compose: partition the altered layers by sub-screen
   * tag, composite each sub-screen over the shared background, then render
   * the blend (or one sub-screen, per the view toggle). FLASH applies per
   * sub-screen before blending.
   * @private
   */
  _composeGigaCell(cellX, cellY, alteredLayers, bgCell, cellW, cellH, baseX, baseY) {
    const view = this._effectiveGigaView();
    // One screen at a time (A, B, or a flicker frame) is an ordinary
    // two-colour cell, so it takes the classic blit.
    if (view !== 'average') {
      const plane = view === 'b' ? 1 : view === 'a' ? 0 : this._gigaFlickerPhase;
      const data = this._composeCellData(alteredLayers, bgCell, cellH, plane);
      const res = this._resolveCellColors(data.attrs, plane);
      this._trackFlash(cellX, cellY, res.flashing);
      const ink = this._cellInk(res), paper = this._cellPaper(res, cellX, cellY);
      CanvasSystem.blitCellBits(baseX, baseY, cellW, cellH, data.pixels,
        CanvasSystem.packRGB(ink), CanvasSystem.packRGB(paper));
      CanvasSystem.markCellDirty(cellX, cellY);
      return;
    }

    const { a, b, blends, flashing } = this._gigaCellBlends(alteredLayers, bgCell, cellH, cellX, cellY);
    this._trackFlash(cellX, cellY, flashing);
    CanvasSystem.blitCellBlend(baseX, baseY, cellW, cellH, a, b,
      CanvasSystem.packRGB(blends[0]), CanvasSystem.packRGB(blends[1]),
      CanvasSystem.packRGB(blends[2]), CanvasSystem.packRGB(blends[3]));

    CanvasSystem.markCellDirty(cellX, cellY);
  }

  /** Keep a cell in (or out of) the FLASH clock's set. @private */
  _trackFlash(cellX, cellY, flashing) {
    const flashKey = `${cellX},${cellY}`;
    if (flashing) {
      this._flashingCells.add(flashKey);
    } else {
      this._flashingCells.delete(flashKey);
    }
  }

  /**
   * One GigaScreen cell: both screens composited from the cells' two planes,
   * FLASH applied per screen, and the colour each pair of bits shows - the
   * average, or one screen, per the display control. Shared by the live
   * compose and previewCellColours so the two cannot disagree.
   * @returns {{a: Uint8Array, b: Uint8Array, blends: Array<Uint8Array>, flashing: boolean}}
   *   a, b: each screen's rows; blends: indexed bitA*2 + bitB (GIGA_SLOTS)
   * @private
   */
  _gigaCellBlends(alteredLayers, bgCell, cellH, cellX, cellY) {
    const a = this._composeCellData(alteredLayers, bgCell, cellH, 0);
    const b = this._composeCellData(alteredLayers, bgCell, cellH, 1);
    const resA = this._resolveCellColors(a.attrs, 0);
    const resB = this._resolveCellColors(b.attrs, 1);

    const inkA = this._cellInk(resA), paperA = this._cellPaper(resA, cellX, cellY);
    const inkB = this._cellInk(resB), paperB = this._cellPaper(resB, cellX, cellY);

    const shownView = this._effectiveGigaView();
    const view = shownView === 'flicker'
      ? (this._gigaFlickerPhase ? 'b' : 'a')
      : shownView;
    // Colours off / Colour grid show the dots as grey levels instead: no dot
    // is the cell's paper, a dot on one screen only is a grey, on both black.
    const shown = this._disp.mono || this._disp.grid;
    const blends = view === 'a' ? [paperA, paperA, inkA, inkA] : view === 'b' ? [paperB, inkB, paperB, inkB] : shown ? [
      paperA, DISPLAY_VIEW_COLOURS.SCREEN_B_ONLY,
      DISPLAY_VIEW_COLOURS.SCREEN_A_ONLY, DISPLAY_VIEW_COLOURS.BLACK
    ] : [
      this._blendRGB(paperA, paperB), this._blendRGB(paperA, inkB),
      this._blendRGB(inkA, paperB), this._blendRGB(inkA, inkB)
    ];

    return { a: a.pixels, b: b.pixels, blends, flashing: resA.flashing || resB.flashing };
  }

  /**
   * The colour of every pixel of one GigaScreen cell (see _gigaCellBlends).
   * @returns {{colours: Array<Uint8Array>, flashing: boolean}}
   * @private
   */
  _gigaCellColours(alteredLayers, bgCell, cellW, cellH, cellX = 0, cellY = 0) {
    const { a, b, blends, flashing } = this._gigaCellBlends(alteredLayers, bgCell, cellH, cellX, cellY);
    const colours = new Array(cellW * cellH);
    for (let row = 0; row < cellH; row++) {
      for (let col = 0; col < cellW; col++) {
        const bit = cellW - 1 - col;
        colours[row * cellW + col] = blends[((a[row] >> bit) & 1) * 2 + ((b[row] >> bit) & 1)];
      }
    }
    return { colours, flashing };
  }

  /** Per-channel average of two RGB triplets (RECOIL's blend). @private */
  _blendRGB(c1, c2) {
    return new Uint8Array([
      (c1[0] + c2[0]) >> 1,
      (c1[1] + c2[1]) >> 1,
      (c1[2] + c2[2]) >> 1
    ]);
  }

  /**
   * The four colours a GigaScreen cell can show, as the page would show them
   * in the Average display - index = GIGA_SLOTS slot. The colour rail's four
   * paintable swatches read this, so they are exactly the blend the canvas
   * paints.
   * @param {{ink:number, paper:number, bright:boolean}} a - screen A attributes
   * @param {{ink:number, paper:number, bright:boolean}} b - screen B attributes
   * @returns {Array<Uint8Array>} four RGB triplets
   */
  gigaSlotColours(a, b) {
    const ra = this._resolveCellColors({ ink: a.ink, paper: a.paper, bright: a.bright, flash: false });
    const rb = this._resolveCellColors({ ink: b.ink, paper: b.paper, bright: b.bright, flash: false }, 1);
    return [
      this._blendRGB(ra.paper, rb.paper), this._blendRGB(ra.paper, rb.ink),
      this._blendRGB(ra.ink, rb.paper), this._blendRGB(ra.ink, rb.ink)
    ];
  }

  /**
   * The GigaScreen display: 'average' (default), 'flicker', 'a' or 'b'.
   * @returns {string}
   */
  getGigaView() {
    return this._gigaView;
  }

  /**
   * Choose what the canvas SHOWS in GigaScreen mode. It never changes where a
   * stroke goes - every stroke writes both screens - which is the whole point
   * of it being a display control and not a screen selector. Session view
   * state (not carried by undo/autosave).
   *
   * 'flicker' alternates the two screens at the hardware's 50 Hz
   * (GIGA_FRAME_MS), timed by the clock rather than the display's refresh.
   * The swap is whole-screen, as on the machine; a cell whose two screens
   * hold the same data looks the same on both frames and so stays steady,
   * which is also what a real Spectrum shows.
   * @param {string} view - 'average' | 'flicker' | 'a' | 'b'
   */
  setGigaView(view) {
    if (!LayerManagerClass.GIGA_VIEWS.includes(view)) return;
    if (view === this._gigaView) return;
    this._gigaView = view;
    this._syncGigaFlicker();
    this.composeToCanvas();
    EventBus.emit(EVENTS.GIGA_VIEW_CHANGED, { view });
  }

  /**
   * The canvas as a still picture, for the image exporters (PNG, BMP, JPG).
   *
   * The canvas buffer is whatever was last composed, so three things would
   * leak into an export, and each is taken out:
   *  - the Flicker display (the buffer holds whichever screen the last frame
   *    showed): a still picture gets the Average, which is what the eye sees;
   *  - the display-only view switches (Colours off, Colour grid): an export
   *    is the picture, not the way it is being looked at;
   *  - a FLASH cell caught in its inverted phase: exports show the normal one.
   * Every other display (Average, A, B) exports as shown, exactly as before.
   * @returns {ImageData} the live buffer, or a copy rendered as above
   */
  stillImageData() {
    // The buffer must be current first: the flash clock and queued strokes
    // only mark cells for the next frame.
    this.flushPendingCompose();
    const d = this._disp;
    const viewSwitch = d.mono || d.grid;
    const flicker = ZX_SPECTRUM.SCREENS === 2 && this._gigaView === 'flicker';
    const midFlash = this._flashInverted && this._flashingCells.size > 0;
    // Display-only layers (an animation's preview layers) are not the picture.
    const overlay = !!this._displayHook;
    if (!viewSwitch && !flicker && !midFlash && !overlay) return CanvasSystem.getImageData();

    const savedRaw = this._dispRaw;
    const savedPhase = this._flashInverted;
    const savedView = this._gigaView;
    const savedHook = this._displayHook;
    try {
      this._displayHook = null;
      this._dispRaw = { coloursOff: false, colourGrid: false, stopFlashing: false };
      this._flashInverted = false;
      if (flicker) this._gigaView = 'average';
      this._refreshDisplayFlags();
      this._composeAll();
      const live = CanvasSystem.getImageData();
      const copy = Helpers.createCanvas(live.width, live.height).getContext('2d')
        .createImageData(live.width, live.height);
      copy.data.set(live.data);
      return copy;
    } finally {
      // Put the screen back as the user has it, whatever happened above.
      this._displayHook = savedHook;
      this._dispRaw = savedRaw;
      this._flashInverted = savedPhase;
      this._gigaView = savedView;
      this._refreshDisplayFlags();
      this._composeAll();
    }
  }

  /**
   * Render a block of cells that are NOT the live stack - an animation
   * frame's stored contents - into ABGR words (CanvasSystem.packRGB order),
   * through the same primitives the live compose uses. Nothing live is read
   * or written except the palette and the display view.
   *
   * Classic cells give their plain Ink and Paper (no FLASH phase, no view
   * switch): a still picture of the frame. GigaScreen gives the view shown.
   * @param {{cx:number, cy:number, cw:number, ch:number}} rect - cells
   * @param {Function} cellsAt - (cellX, cellY) => { entries: [{layer, cell, index}] bottom to top, bgCell }
   * @param {Uint32Array} out - (rect.cw x CELL_WIDTH) x (rect.ch x CELL_HEIGHT) words, row by row
   */
  renderCellsToWords(rect, cellsAt, out) {
    const cellW = ZX_SPECTRUM.CELL_WIDTH, cellH = ZX_SPECTRUM.CELL_HEIGHT;
    const stride = rect.cw * cellW;
    const indexed = ZX_SPECTRUM.PIXEL_DEPTH > 1;
    const giga = ZX_SPECTRUM.SCREENS === 2;
    const words = indexed ? this._paletteWords() : null;
    for (let cy = 0; cy < rect.ch; cy++) {
      for (let cx = 0; cx < rect.cw; cx++) {
        const x = rect.cx + cx, y = rect.cy + cy;
        const { entries, bgCell } = cellsAt(x, y);
        const base = cy * cellH * stride + cx * cellW;
        if (indexed) {
          const idx = this._composeIndexedCellData(entries, bgCell, cellW, cellH, false);
          for (let p = 0; p < idx.length; p++) {
            const v = idx[p];
            out[base + ((p / cellW) | 0) * stride + (p % cellW)] = words[v >= 0 ? v : NEXTRGB333.DEFAULT_PAPER];
          }
        } else if (giga) {
          const { colours } = this._gigaCellColours(entries, bgCell, cellW, cellH, x, y);
          for (let row = 0; row < cellH; row++)
            for (let col = 0; col < cellW; col++)
              out[base + row * stride + col] = CanvasSystem.packRGB(colours[row * cellW + col]);
        } else {
          const { attrs, pixels } = this._composeCellData(entries, bgCell, cellH);
          const res = this._resolveCellColors(attrs);
          const ink = CanvasSystem.packRGB(res.ink), paper = CanvasSystem.packRGB(res.paper);
          for (let row = 0; row < cellH; row++) {
            const bits = pixels[row];
            for (let col = 0; col < cellW; col++)
              out[base + row * stride + col] = ((bits >> (cellW - 1 - col)) & 1) ? ink : paper;
          }
        }
      }
    }
  }

  /**
   * Show one screen of the flicker display. A picture nobody is changing shows
   * the same two screens fifty times a second, so each is composed once and
   * kept; any compose in between (composeCellToCanvas) drops both. Not kept
   * while something flashes or a display hook draws: those change by themselves.
   * @param {number} phase - 0 = screen A, 1 = screen B
   * @private
   */
  _showFlickerScreen(phase) {
    const kept = this._flickerScreens[phase];
    if (kept && kept.length === CanvasSystem.pixels.length) {
      CanvasSystem.pixels.set(kept);
      CanvasSystem.markAllDirty();
      return;
    }
    const other = this._flickerScreens[1 - phase];
    this.composeToCanvas();
    if (this._displayHook || this._flashingCells.size > 0) return;
    this._flickerScreens[phase] = CanvasSystem.pixels.slice();
    this._flickerScreens[1 - phase] = other;
  }

  /**
   * Run the flicker display's frame loop exactly while it is wanted: the
   * display says flicker AND the mode has two screens. Called on a view
   * change and on every mode switch.
   */
  _syncGigaFlicker() {
    const want = this._gigaView === 'flicker' && ZX_SPECTRUM.SCREENS === 2 &&
      !(this._disp.mono || this._disp.grid);
    const raf = typeof window !== 'undefined' && window.requestAnimationFrame;
    if (!want || !raf) {
      if (this._gigaFlickerId !== null && window.cancelAnimationFrame) {
        window.cancelAnimationFrame(this._gigaFlickerId);
      }
      this._gigaFlickerId = null;
      this._gigaFlickerPhase = 0;
      return;
    }
    if (this._gigaFlickerId !== null) return;
    // The phase follows a 50 Hz clock, not the display: the frame callback
    // only asks which hardware frame it is now, and recomposes when that
    // changed. Swapping once per callback tied the rate to the monitor - 119
    // swaps a second on a 119 Hz display [M, 2026-09-23], more than twice the
    // hardware's, which blends into a picture no Spectrum ever showed. On a
    // 60 Hz display a 50 Hz swap means one screen is occasionally held for
    // two refreshes; an emulator on the same display does exactly that.
    const frameMs = LayerManagerClass.GIGA_FRAME_MS;
    const tick = (now) => {
      if (this._gigaView !== 'flicker' || ZX_SPECTRUM.SCREENS !== 2 || this._disp.mono || this._disp.grid) {
        this._gigaFlickerId = null;
        this._gigaFlickerPhase = 0;
        return;
      }
      const phase = Math.floor(now / frameMs) & 1;
      if (phase !== this._gigaFlickerPhase) {
        this._gigaFlickerPhase = phase;
        this._showFlickerScreen(phase);
      }
      this._gigaFlickerId = window.requestAnimationFrame(tick);
    };
    this._gigaFlickerId = window.requestAnimationFrame(tick);
  }

  /**
   * Resolve a cell's attribute set to render RGB triplets for the active
   * mode. Delegates to ColorManager (the palette-as-data owner) when it is
   * loaded; falls back to the fixed ZX palette in headless contexts (the
   * Node test harness loads this module without ColorManager — same seam
   * the tests already stub CanvasSystem through).
   * @param {Object} attrs - { ink, paper, bright, flash }
   * @param {number} [plane=0] - in a two-screen mode, the screen these
   *   attributes belong to (the hi-res pair resolves each screen through its
   *   own colour scheme)
   * @returns {{ink: Uint8Array, paper: Uint8Array, flashing: boolean}}
   * @private
   */
  _resolveCellColors(attrs, plane = 0) {
    if (window.ColorManager && ColorManager.attrToIndices) {
      const t = ColorManager.attrToIndices(attrs, plane);
      return {
        ink: ColorManager.getRGB(t.ink),
        paper: ColorManager.getRGB(t.paper),
        flashing: t.flashing
      };
    }
    const inkIndex = CanvasSystem.getColorIndex(attrs.ink, attrs.bright);
    const paperIndex = CanvasSystem.getColorIndex(attrs.paper, attrs.bright);
    return {
      ink: ZX_PALETTE_RGB[inkIndex],
      paper: ZX_PALETTE_RGB[paperIndex],
      flashing: attrs.flash
    };
  }

  /**
   * Compose a single cell (alias for external use)
   * @param {number} cellX - Cell X coordinate
   * @param {number} cellY - Cell Y coordinate
   */
  renderCell(cellX, cellY) {
    this.composeCellToCanvas(cellX, cellY);
  }

  /**
   * Queue a cell for composition on the next RAF render pass.
   * Called by PixelDrawRoutine for every pixel draw — each unique cell
   * is composed exactly once per RAF frame regardless of pixel count.
   *
   * @param {number} cellX - Cell column (0–31)
   * @param {number} cellY - Cell row (0–23)
   */
  deferCellCompose(cellX, cellY) {
    // A number, not a "x,y" string: this runs once per pixel written, and
    // building (then parsing back) a string each time showed in fill
    // profiles. Cells stay far below 65536 in either direction.
    this._pendingComposeCells.add(cellY * 65536 + cellX);
    CanvasSystem.requestRender();
  }

  /**
   * Compose all queued cells to imageData.
   * Called by CanvasSystem._render() before putImageData.
   */
  flushPendingCompose() {
    if (this._pendingComposeCells.size === 0) return;
    for (const key of this._pendingComposeCells) {
      this.composeCellToCanvas(key % 65536, Math.floor(key / 65536));
    }
    this._pendingComposeCells.clear();
  }

  /**
   * Flatten all visible layers into a single layer
   * Follows ZX Spectrum compositing: pixels stack (OR), attributes from topmost
   * altered. In GigaScreen both planes flatten, each by the same rule.
   * @returns {Layer} A new layer containing the flattened result
   */
  flattenVisible() {
    const result = new LayerClass(0, 'Flattened');
    const cellW = ZX_SPECTRUM.CELL_WIDTH;
    const cellH = ZX_SPECTRUM.CELL_HEIGHT;
    const indexed = ZX_SPECTRUM.PIXEL_DEPTH > 1;
    const bgLayer = this.layers[0];

    // For each cell, collect altered layers and composite through the same
    // canonical primitives the live canvas compose path uses.
    for (let cellY = 0; cellY < ZX_SPECTRUM.GRID_ROWS; cellY++) {
      for (let cellX = 0; cellX < ZX_SPECTRUM.GRID_COLS; cellX++) {
        const resultCell = result.getCell(cellX, cellY);
        const bgCell = (bgLayer && bgLayer.visible) ? bgLayer.getCell(cellX, cellY) : null;

        // Collect visible, non-stamp altered layers (skip background and
        // components) - same filter as before.
        const alteredLayers = [];
        for (let i = 1; i < this.layers.length; i++) {
          const layer = this.layers[i];
          if (!layer.visible || layer.isStamp) continue;

          const cell = layer.getCell(cellX, cellY);
          if (cell && cell.altered) alteredLayers.push({ layer, cell, index: i });
        }

        if (indexed) {
          const indices = this._composeIndexedCellData(alteredLayers, bgCell, cellW, cellH, true);
          if (resultCell.indices) resultCell.indices.set(indices);
        } else {
          const { attrs, pixels } = this._composeCellData(alteredLayers, bgCell, cellH);
          resultCell.ink = attrs.ink;
          resultCell.paper = attrs.paper;
          resultCell.bright = attrs.bright;
          resultCell.flash = attrs.flash;
          resultCell.pixels.set(pixels);
          if (resultCell.pixelsB) {
            const b = this._composeCellData(alteredLayers, bgCell, cellH, 1);
            resultCell.inkB = b.attrs.ink;
            resultCell.paperB = b.attrs.paper;
            resultCell.brightB = b.attrs.bright;
            resultCell.flashB = b.attrs.flash;
            resultCell.pixelsB.set(b.pixels);
          }
        }

        if (alteredLayers.length > 0) {
          resultCell.altered = true;
        }
      }
    }

    return result;
  }

  /**
   * Absorb one cell into another — the shared core of `mergeDown` and
   * `mergeSelected`. Unlike `_composeCellData`/`_composeIndexedCellData`
   * (which build a fresh composite over a background), this needs the
   * TARGET's own existing pixels preserved and its own transparency
   * shape kept — an untouched `-1` index in the target must stay `-1`
   * even where the source is also `-1`, which seeding through the
   * background-relative compose primitives would get wrong.
   * No-op if the source cell was never drawn on.
   * @param {Object} targetCell - Mutated in place
   * @param {Object} sourceCell - Absorbed into targetCell
   * @param {number} cellH - Active cell height
   * @private
   */
  _mergeCellInto(targetCell, sourceCell, cellH) {
    if (!sourceCell.altered) return;

    if (targetCell.indices && sourceCell.indices) {
      // Indexed mode: source layer's set pixels win, transparency elsewhere untouched
      for (let p = 0; p < sourceCell.indices.length; p++) {
        if (sourceCell.indices[p] >= 0) targetCell.indices[p] = sourceCell.indices[p];
      }
    } else {
      // Stack pixels using OR operation
      for (let row = 0; row < cellH; row++) {
        targetCell.pixels[row] |= sourceCell.pixels[row];
      }

      // Source is the higher layer, so its attributes take precedence
      targetCell.ink = sourceCell.ink;
      targetCell.paper = sourceCell.paper;
      targetCell.bright = sourceCell.bright;
      targetCell.flash = sourceCell.flash;

      // GigaScreen: plane B merges by the same rule
      if (targetCell.pixelsB && sourceCell.pixelsB) {
        for (let row = 0; row < cellH; row++) {
          targetCell.pixelsB[row] |= sourceCell.pixelsB[row];
        }
        targetCell.inkB = sourceCell.inkB;
        targetCell.paperB = sourceCell.paperB;
        targetCell.brightB = sourceCell.brightB;
        targetCell.flashB = sourceCell.flashB;
      }
    }
    targetCell.altered = true;
  }

  /**
   * Merge a layer with the one below it
   * Follows ZX Spectrum compositing: pixels stack (OR), attributes from topmost altered
   * @param {number} index - Layer index to merge down
   * @returns {boolean} True if merged successfully
   */
  mergeDown(index) {
    // Cannot merge layer 1 into background (layer 0), or invalid indices
    if (index < 1 || index >= this.layers.length) {
      Logger.warn('LayerManager', 'Cannot merge down: invalid layer index', { index });
      return false;
    }
    // Cannot merge into background layer
    if (index === 1) {
      Logger.warn('LayerManager', 'Cannot merge into background layer');
      return false;
    }

    const upper = this.layers[index];
    const lower = this.layers[index - 1];

    // Stamps are never folded by the merge button. They live in the Stamps
    // panel and are baked only via their own explicit Commit action. Refuse the
    // merge if either side is a stamp, so a stamp can't merge into a drawing
    // layer or into another stamp.
    if (upper.isStamp || lower.isStamp) {
      Logger.warn('LayerManager', 'Merge does not apply to stamp layers — use the stamp Commit button');
      return false;
    }

    // Skip if upper layer is not visible - just delete, no merge
    if (!upper.visible) {
      return this.removeLayer(index);
    }

    if (window.UndoRedo) UndoRedo.beginAction('Merge down');
    EventBus.emit(EVENTS.LAYERS_MERGING, { targetId: lower.id, sourceIds: [upper.id], flatten: false });

    // Merge upper into lower following compositing rules
    const cellH = ZX_SPECTRUM.CELL_HEIGHT;
    for (let cellY = 0; cellY < ZX_SPECTRUM.GRID_ROWS; cellY++) {
      for (let cellX = 0; cellX < ZX_SPECTRUM.GRID_COLS; cellX++) {
        const upperCell = upper.getCell(cellX, cellY);
        const lowerCell = lower.getCell(cellX, cellY);

        if (!upperCell || !lowerCell) continue;

        this._mergeCellInto(lowerCell, upperCell, cellH);
      }
    }

    // Remove the upper layer WITHOUT pushing to undo (the merge action wraps both)
    this.removeLayer(index, false);

    this.requestComposition();

    if (window.UndoRedo) UndoRedo.endAction();

    return true;
  }

  /**
   * Merge all selected REGULAR drawing layers into the bottommost selected one.
   * Follows ZX Spectrum compositing: pixels stack (OR), attributes from topmost altered.
   *
   * Stamps are excluded entirely — they are never OR-merged and never committed
   * here. A stamp is baked into a drawing layer only via its own Commit action in
   * the Stamps panel. If the selection contains stamps they are simply ignored;
   * the merge needs at least two selected regular drawing layers to do anything.
   *
   * @returns {boolean} True if merged successfully
   */
  mergeSelected() {
    const selectedIdx = this.getSelectedLayers();
    if (selectedIdx.length < 2) return false;

    // Capture layer OBJECT references — indices shift as layers are removed.
    const selectedLayers = selectedIdx.map(i => this.layers[i]);

    // Only regular drawing layers participate: exclude stamps and the background.
    const regularLayers = selectedLayers.filter(
      l => l && !l.isStamp && this.layers.indexOf(l) >= 1
    );

    // Need at least two regular drawing layers; stamps never count toward this.
    if (regularLayers.length < 2) {
      Logger.warn('LayerManager', 'Merge needs at least two drawing layers — stamps are excluded');
      return false;
    }

    if (window.UndoRedo) UndoRedo.beginAction('Merge selected');

    const regularIndices = regularLayers
      .map(l => this.layers.indexOf(l))
      .filter(i => i >= 1)
      .sort((a, b) => a - b);

    // Target is the bottommost selected regular layer (lowest index, never background).
    const targetIndex = regularIndices[0];
    const targetLayer = this.layers[targetIndex];
    EventBus.emit(EVENTS.LAYERS_MERGING, {
      targetId: targetLayer.id,
      sourceIds: regularIndices.slice(1).map(i => this.layers[i]).filter(l => l.visible).map(l => l.id),
      flatten: false
    });

    // Process from bottom to top, OR-stacking pixels and taking attributes
    // from the topmost (highest-index) altered cell.
    const mergeCellH = ZX_SPECTRUM.CELL_HEIGHT;
    for (let i = 1; i < regularIndices.length; i++) {
      const srcLayer = this.layers[regularIndices[i]];
      if (!srcLayer || !srcLayer.visible) continue;

      for (let cellY = 0; cellY < ZX_SPECTRUM.GRID_ROWS; cellY++) {
        for (let cellX = 0; cellX < ZX_SPECTRUM.GRID_COLS; cellX++) {
          const srcCell = srcLayer.getCell(cellX, cellY);
          const targetCell = targetLayer.getCell(cellX, cellY);

          if (!srcCell || !targetCell) continue;

          this._mergeCellInto(targetCell, srcCell, mergeCellH);
        }
      }
    }

    // Remove the merged-away source layers, top to bottom, WITHOUT pushing to
    // undo (the merge action wraps both). Re-derive indices for each removal
    // since the array shrinks as we go; never touch the background (index 0).
    const removeObjs = regularIndices.slice(1).map(i => this.layers[i]);
    removeObjs.sort((a, b) => this.layers.indexOf(b) - this.layers.indexOf(a));
    for (const obj of removeObjs) {
      const idx = this.layers.indexOf(obj);
      if (idx >= 1) this.removeLayer(idx, false);
    }

    // Select the surviving target.
    const newTargetIndex = this.layers.indexOf(targetLayer);
    this.selectedLayers.clear();
    this.selectedLayers.add(newTargetIndex);
    this.currentLayerIndex = newTargetIndex;
    this.activeDrawLayerIndex = newTargetIndex;
    StateManager.set('layer.current', newTargetIndex);

    this.requestComposition();

    if (window.UndoRedo) UndoRedo.endAction();

    return true;
  }

  /**
   * Delete all selected layers
   * @returns {number} Number of layers deleted
   */
  deleteSelected() {
    const selected = this.getSelectedLayers();
    if (selected.length === 0) return 0;

    // Cannot delete all layers
    if (selected.length >= this.layers.length) {
      Logger.warn('LayerManager', 'Cannot delete all layers');
      return 0;
    }

    let deleted = 0;
    // Delete from top to bottom to preserve indices
    for (let i = selected.length - 1; i >= 0; i--) {
      if (this.removeLayer(selected[i])) {
        deleted++;
      }
    }

    this.selectedLayers.clear();
    this.requestComposition();
    return deleted;
  }

  /**
   * Set visibility for all selected layers
   * @param {boolean} visible - Visibility state
   */
  setSelectedVisibility(visible) {
    const selected = this.getSelectedLayers();
    selected.forEach(index => {
      this.setLayerVisibility(index, visible);
    });
  }

  /**
   * Set locked state for all selected layers
   * @param {boolean} locked - Locked state
   */
  setSelectedLocked(locked) {
    const selected = this.getSelectedLayers();
    selected.forEach(index => {
      this.setLayerLocked(index, locked);
    });
  }

  /**
   * Duplicate all selected layers
   * @returns {number} Number of layers duplicated
   */
  duplicateSelected() {
    const selected = this.getSelectedLayers();
    let duplicated = 0;

    selected.forEach(index => {
      if (this.duplicateLayer(index)) {
        duplicated++;
      }
    });

    return duplicated;
  }

  /**
   * Does any layer paint with a palette index in [lo, hi]? Only indexed
   * modes store indices, so in a classic mode the answer is always false.
   * @param {number} lo
   * @param {number} hi
   * @returns {boolean}
   */
  usesPaletteIndices(lo, hi) {
    for (const layer of this.layers) {
      for (const row of layer.attributeData) {
        for (const cell of row) {
          if (!cell.indices) continue;
          for (let i = 0; i < cell.indices.length; i++) {
            const v = cell.indices[i];
            if (v >= lo && v <= hi) return true;
          }
        }
      }
    }
    return false;
  }

  /**
   * Get all layers as an array (for serialization)
   * @param {{packed?: boolean}} [opts] - grids in the compact undo form
   *   (packAttributeData) rather than one object per cell; see
   *   App._getProjectData
   * @returns {Array}
   */
  getAllLayers({ packed = false } = {}) {
    return this.layers.map(layer => {
      const out = {
        name: layer.name,
        visible: layer.visible,
        opacity: layer.opacity,
        locked: layer.locked,
        isBackground: layer.isBackground,
        attributeData: packed ? layer.packAttributeData() : layer.cloneAttributeData()
      };
      // Written only when set, so a document without stamps saves exactly
      // as before. Until 2026-09-27 neither was written at all: every stamp
      // reopened (and came back from autosave) as an empty plain layer.
      if (layer.isStamp) {
        // Live from the floating paste if this is the stamp being dragged
        // (layer.stamp is only written when it is parked).
        const stamp = this._plainStamp(window.SelectionService
          ? SelectionService.getStampData(layer) : layer.stamp);
        if (stamp) {
          out.isStamp = true;
          out.stamp = stamp;
          if (layer.xorMode) out.xorMode = true;
        }
      }
      return out;
    });
  }

  /**
   * A copy of a stamp's data in plain arrays and objects, safe for JSON and
   * never sharing rows with the live stamp.
   * @param {Object|null} s - {mask, indices, attrs, x, y, w, h, colorSelection}
   * @returns {Object|null} null if there is no usable mask
   * @private
   */
  _plainStamp(s) {
    if (!s || !Array.isArray(s.mask) || s.mask.length === 0) return null;
    const out = {
      x: s.x, y: s.y, w: s.w, h: s.h,
      colorSelection: s.colorSelection ? { ...s.colorSelection } : null,
      mask: s.mask.map(row => Array.from(row, Boolean)),
      indices: s.indices ? s.indices.map(row => Array.from(row)) : null,
      attrs: s.attrs ? Array.from(s.attrs) : null
    };
    // Written only when set, so a stamp without settings saves as it always did.
    if (s.attrGrid) out.attrGrid = { ...s.attrGrid };
    // The dots a text stamp CLEARS (its opposite-dot shade / contour). Only when there is one, and only if it has the
    // mask's shape, so every other stamp saves byte for byte as before.
    if (Array.isArray(s.clearMask) && s.clearMask.length === s.mask.length &&
        s.clearMask.every((row, i) => row && row.length === s.mask[i].length) &&
        s.clearMask.some(row => Array.from(row).some(Boolean))) {
      out.clearMask = s.clearMask.map(row => Array.from(row, Boolean));
    }
    if (s.opts) {
      out.opts = { ...s.opts };
      if (s.opts.showThrough) out.opts.showThrough = { ...s.opts.showThrough };
    }
    return out;
  }

  /**
   * The per-stamp settings of a file's stamp, cleaned: only allowed values
   * survive and anything else falls back to the default (null).
   * @private
   */
  _readStampOpts(o) {
    if (!o || typeof o !== 'object') return null;
    const out = {};
    if (o.colours === 'pixels' || o.colours === 'coloured') out.colours = o.colours;
    if (o.clearDots === 'transparent' || o.clearDots === 'overlap') out.clearDots = o.clearDots;
    // 'rail': a cell without attributes of its own is drawn with the attribute bar (a coloured-font text stamp), not a hole
    if (o.uncoloured === 'rail') out.uncoloured = 'rail';
    if (o.showThrough && typeof o.showThrough === 'object') {
      out.showThrough = {};
      for (const k of ['ink', 'paper', 'bright', 'flash']) out.showThrough[k] = o.showThrough[k] === true;
    }
    return Object.keys(out).length ? out : null;
  }

  /**
   * The attribute grid of a file's stamp, or null if it does not hold
   * together with the attrs it describes.
   * @private
   */
  _readStampAttrGrid(g, attrs) {
    if (!g || typeof g !== 'object' || !Array.isArray(attrs)) return null;
    const ints = [g.cols, g.rows, g.cw, g.ch, g.ox, g.oy];
    if (!ints.every(Number.isInteger)) return null;
    if (g.cols < 1 || g.rows < 1 || g.cw < 1 || g.ch < 1) return null;
    if (g.cols * g.rows !== attrs.length) return null;
    if (g.ox < 0 || g.ox >= g.cw || g.oy < 0 || g.oy >= g.ch) return null;
    return { cols: g.cols, rows: g.rows, cw: g.cw, ch: g.ch, ox: g.ox, oy: g.oy };
  }

  /**
   * Stamp data read back from a file, or null if it does not hold together
   * (an opened file is outside input; a bad stamp loads as a plain layer).
   * @param {Object} s
   * @returns {Object|null}
   * @private
   */
  _readStamp(s) {
    if (!s || typeof s !== 'object') return null;
    const w = s.w, h = s.h;
    if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1) return null;
    if (!Number.isFinite(s.x) || !Number.isFinite(s.y)) return null;
    const rowsOk = (rows) => Array.isArray(rows) && rows.length === h &&
      rows.every(row => Array.isArray(row) && row.length === w);
    if (!rowsOk(s.mask)) return null;
    // Every part checked BEFORE it is copied: a damaged `indices` ({}, or a
    // null row) used to throw out of restoreFromData halfway through.
    return this._plainStamp({
      x: s.x, y: s.y, w, h,
      mask: s.mask,
      colorSelection: s.colorSelection && typeof s.colorSelection === 'object' ? s.colorSelection : null,
      indices: rowsOk(s.indices) ? s.indices : null,
      attrs: Array.isArray(s.attrs) ? s.attrs : null,
      attrGrid: this._readStampAttrGrid(s.attrGrid, s.attrs),
      opts: this._readStampOpts(s.opts),
      clearMask: rowsOk(s.clearMask) ? s.clearMask : null
    });
  }

  /**
   * Restore layers from serialized data
   * @param {Array} data - Serialized layer data
   */
  restoreFromData(data) {
    if (!Array.isArray(data) || data.length === 0) return;

    this.layers = [];
    this._layerIdMap.clear();
    // Reset ID counter to ensure unique IDs
    this._nextLayerId = 1;

    data.forEach((layerData, i) => {
      const isBackground = layerData.isBackground || (i === 0);
      const layerId = this._nextLayerId++;
      const layer = new LayerClass(i, layerData.name, isBackground, layerId);
      layer.visible = layerData.visible !== undefined ? layerData.visible : true;
      layer.opacity = layerData.opacity !== undefined ? layerData.opacity : 100;
      layer.locked = layerData.locked !== undefined ? layerData.locked : isBackground;
      if (layerData.attributeData) {
        layer.restoreAttributeData(layerData.attributeData);
      }
      let stamp = null;
      if (!isBackground && layerData.isStamp) {
        try { stamp = this._readStamp(layerData.stamp); } catch (e) { stamp = null; }
      }
      if (stamp) {
        layer.isStamp = true;
        layer.stamp = stamp;
        // Only a stamp has an XOR switch; a plain layer that kept the flag
        // would composite as an XOR stamp with no way to turn it off.
        layer.xorMode = layerData.xorMode === true;
        // A parked stamp holds no pixels of its own - it is drawn from
        // `stamp.mask` when picked up again.
        layer.clear();
      }
      this._layerIdMap.set(layerId, layer);
      this.layers.push(layer);
    });

    // Every layer saved under the old tag model carried a `gigaScreen` field
    // (0 or 1) in every mode, and nothing writes one now, so the field's
    // PRESENCE marks an old document. Testing for a 1 missed the ones whose
    // layers were all on screen A: those showed the background alone on
    // screen B, and loaded with screen B equal to screen A instead.
    if (ZX_SPECTRUM.SCREENS === 2 && data.some(d => d && typeof d.gigaScreen === 'number')) {
      this._convertTaggedGigaLayers(data.map(d => (d && d.gigaScreen) || 0));
    }

    this._keepStampsOnTop();

    // Set current layer to first drawing layer (not background)
    this.currentLayerIndex = this.layers.length > 1 ? 1 : 0;
    this.activeDrawLayerIndex = this.currentLayerIndex;
    StateManager.set('layer.count', this.layers.length);
    StateManager.set('layer.current', this.currentLayerIndex);
  }

  /**
   * Put every stamp above every drawing layer, keeping each group's order,
   * and make sure a drawing layer exists for them to stamp onto.
   *
   * The app keeps both true (moveLayer, removeLayer), but a file written by
   * a build that did not can break either, and the first version of stamp
   * saving answered that by demoting every stamp to an empty plain layer
   * (found 2026-09-28 by review): the artist's stamps were gone for good.
   * Reordering loses nothing.
   * @private
   */
  _keepStampsOnTop() {
    const [bg, ...rest] = this.layers;
    const drawing = rest.filter(layer => !layer.isStamp);
    const stamps = rest.filter(layer => layer.isStamp);
    if (stamps.length === 0) return;
    if (drawing.length === 0) {
      const layerId = this._nextLayerId++;
      const layer = new LayerClass(1, defaultLayerName(1), false, layerId);
      this._layerIdMap.set(layerId, layer);
      drawing.push(layer);
    }
    this.layers = [bg, ...drawing, ...stamps];
    this._reindexLayers();
  }

  /**
   * Convert a document saved under the old GigaScreen model, where each layer
   * was tagged to screen A or B and the background was shared.
   *
   * Layers cannot convert one by one: a layer that was on screen A alone would
   * need its cells to be see-through on screen B only, and `altered` belongs to
   * the whole cell. So each old screen is composited exactly as the old
   * compositor did it - the background plus that screen's layers - and the two
   * results become planes A and B of ONE layer above the background. The
   * picture is unchanged; the old layer split is not kept.
   *
   * Hidden layers are not part of the picture, so they are not merged - and
   * they are not dropped either. Each stays a hidden layer of its own, above
   * the merged one in its old order, holding its content on both screens
   * (restoreAttributeData has already mirrored it): unhiding one shows its
   * content solid rather than on the one screen it used to belong to, which
   * is the nearest a single layer can come (see above).
   * @param {number[]} tags - each restored layer's old tag, by index
   * @private
   */
  _convertTaggedGigaLayers(tags) {
    const cellH = ZX_SPECTRUM.CELL_HEIGHT;
    const bgLayer = this.layers[0];
    const upper = this.layers.slice(1);
    const hidden = upper.filter(layer => !layer.visible);
    if (hidden.length === upper.length) {
      Logger.info('LayerManager', 'Tagged GigaScreen document had no visible layers to convert');
      return;
    }
    const merged = new LayerClass(1, 'GigaScreen', false, this._nextLayerId++);
    for (let cellY = 0; cellY < ZX_SPECTRUM.GRID_ROWS; cellY++) {
      for (let cellX = 0; cellX < ZX_SPECTRUM.GRID_COLS; cellX++) {
        const bgCell = bgLayer ? bgLayer.getCell(cellX, cellY) : null;
        const lists = [[], []];
        for (let i = 1; i < this.layers.length; i++) {
          const layer = this.layers[i];
          if (!layer.visible) continue;
          const cell = layer.getCell(cellX, cellY);
          if (cell && cell.altered) lists[tags[i] === 1 ? 1 : 0].push({ layer, cell, index: i });
        }
        if (lists[0].length === 0 && lists[1].length === 0) continue;
        const a = this._composeCellData(lists[0], bgCell, cellH);
        const b = this._composeCellData(lists[1], bgCell, cellH);
        const out = merged.getCell(cellX, cellY);
        out.ink = a.attrs.ink; out.paper = a.attrs.paper;
        out.bright = a.attrs.bright; out.flash = a.attrs.flash;
        out.pixels = a.pixels;
        out.inkB = b.attrs.ink; out.paperB = b.attrs.paper;
        out.brightB = b.attrs.bright; out.flashB = b.attrs.flash;
        out.pixelsB = b.pixels;
        out.altered = true;
      }
    }
    this.layers = bgLayer ? [bgLayer, merged, ...hidden] : [merged, ...hidden];
    this._layerIdMap.clear();
    this.layers.forEach(l => this._layerIdMap.set(l.id, l));
    this._reindexLayers();
    Logger.info('LayerManager', 'Converted a tagged GigaScreen document to one two-screen layer'
      + (hidden.length ? ` (${hidden.length} hidden layer(s) kept)` : ''));
  }

  /**
   * Reset the layer manager to initial state
   * Creates background layer + one drawing layer
   */
  reset() {
    this.layers = [];
    this.currentLayerIndex = 1;
    this.activeDrawLayerIndex = 1;
    this.selectedLayers.clear();
    this.lastClickedIndex = 1;
    // Reset layer ID system
    this._nextLayerId = 1;
    this._layerIdMap.clear();

    // Create background layer (layer 0)
    this._createBackgroundLayer();

    // Create first drawing layer (layer 1) - don't push to undo during reset
    this.addLayer(defaultLayerName(1), false);
    this.selectedLayers.add(1);

    this.composeToCanvas();
  }
}

/**
 * Are two packed grids identical?
 *
 * Compared field by field over the typed arrays, which is a memcmp-shaped loop
 * rather than the string building a JSON comparison would do - this runs once
 * per layer per action, on grids up to 212 KB.
 *
 * Geometry mismatches (a mode switch inside the action) count as CHANGED, so
 * the grid is kept. Being wrong in that direction costs memory; being wrong in
 * the other costs the artwork.
 * @param {Object} a @param {Object} b
 * @returns {boolean}
 */
LayerManagerClass.PACKED_KEYS = Object.freeze([
  'ink', 'paper', 'flags', 'pixels', 'indices', 'transparent',
  'inkB', 'paperB', 'flagsB', 'pixelsB'
]);

LayerManagerClass.packedGridsEqual = function(a, b) {
    if (!a || !b) return false;
    if (a.rows !== b.rows || a.cols !== b.cols || a.cellH !== b.cellH || a.tile !== b.tile ||
        (a.ox || 0) !== (b.ox || 0) || (a.oy || 0) !== (b.oy || 0)) {
        return false;
    }

    // Every array the pack writes, GigaScreen's screen B included - an action
    // that only touched screen B must not compare as unchanged.
    for (const key of LayerManagerClass.PACKED_KEYS) {
        const x = a[key], y = b[key];
        if (!x !== !y) return false;      // one present, one not
        if (!x) continue;
        if (x.length !== y.length) return false;
        for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
    }
    return true;
};

// Create singleton instance
const LayerManagerInstance = new LayerManagerClass();

// Export to global scope
window.Layer = LayerClass;
window.LayerManager = LayerManagerInstance;
window.LayerManagerClass = LayerManagerClass;

/** The GigaScreen displays, in the order the colour rail offers them. */
LayerManagerClass.GIGA_VIEWS = Object.freeze(['average', 'flicker', 'a', 'b']);

/**
 * One hardware frame, the interval between GigaScreen swaps. Every two-screen
 * mode alternates on the frame interrupt, which is the PAL 50 Hz field [P,
 * archiveteam "Gigascreen" and Wikipedia "ZX Spectrum graphic modes", read
 * 2026-09-23: "alternating between two screens on every frame interrupt (50
 * Hz)"]. 1000 / 50 = 20 [C]. The 128K's own frame is 70,908 T-states at
 * 3.5469 MHz, 19.99 ms [C], which no display could tell apart from 20.
 */
LayerManagerClass.GIGA_FRAME_MS = 20;

Logger.debug('LayerManager', 'Layer manager loaded');

})(); // End IIFE
