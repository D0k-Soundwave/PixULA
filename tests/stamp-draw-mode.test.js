'use strict';
/**
 * The top-bar draw-mode selector (Normal / Ink Recolour / Paper Recolour /
 * Pixels Only / XOR) must govern committing a stamp or text placement
 * exactly as it governs a brush stroke — SelectionService.stampAt/eraseAt/
 * commitStamp used to hardcode DRAW_MODE.NORMAL/ERASE regardless of
 * StateManager.getDrawMode(), so every mode except Normal had no effect on
 * a placed stamp or text. Fixed by routing both the drag-paint path
 * (stampAt/eraseAt) and the final bake (commitStamp) through
 * PixelDrawRoutine.resolveUserMode(), same as BrushEngine.
 */
const { loadModule, check, summary } = require('./helpers/zx-stubs');
const { withBlit } = require('./helpers/canvas-stub.js');

global.window = global;
global.Logger = { info() {}, debug() {}, warn() {}, error() {} };

loadModule('js/core/constants.js');
loadModule('js/utils/helpers.js');
loadModule('js/utils/validators.js');
loadModule('js/core/event-bus.js');
loadModule('js/core/state-manager.js');
loadModule('js/core/attribute-system.js');

global.CanvasSystem = withBlit({
  setPixel() {}, markCellDirty() {}, requestRender() {}, _render() {},
  getColorIndex(base, bright) { return base + (bright ? 8 : 0); },
  setCanvasCursor() {}, onReady(cb) { cb(); }, composeToCanvas() {},
  getIframeDocument() { return null; }, getCanvasElement() { return null; },
  createOverlayCanvas() { return null; },
  getScrollPosition() { return { x: 0, y: 0 }; }, setScrollPosition() {}
});
global.ColorManager = {
  _sel: { ink: 3, paper: 7, bright: false, flash: false, inkTransparent: false, paperTransparent: false },
  getCurrentSelection() { return { ...this._sel }; },
  hasCellAttributes() { return true; }
};
global.UndoRedo = { beginAction() {}, endAction() {}, cancelAction() {}, snapshot() {} };
global.TransformService = {};
global.ClipboardCodec = {};
global.Storage = { save() {}, load() { return null; } };

loadModule('js/core/layer-manager.js');
loadModule('js/core/pixel-draw-routine.js');
loadModule('js/services/selection-service.js');

LayerManager.initialize();
const target = LayerManager.getCurrentLayer(); // index 1, the initial drawing layer

// Paint a half-ink/half-paper 8x8 cell at (40,40)-(47,47) directly, with a
// distinct attribute pair, so a later commit can prove whether it recoloured
// only vs. also overwrote the shape.
const CELL_X = 5, CELL_Y = 5; // pixel (40,40)
function paintHalfCell(ink, paper) {
  const sel = { ink, paper, bright: false, flash: false, inkTransparent: false, paperTransparent: false };
  PixelDrawRoutine.beginBatch();
  for (let y = 40; y < 44; y++) for (let x = 40; x < 48; x++) {
    PixelDrawRoutine.draw(x, y, sel, DRAW_MODE.NORMAL, { layer: target });
  }
  for (let y = 44; y < 48; y++) for (let x = 40; x < 48; x++) {
    PixelDrawRoutine.draw(x, y, sel, DRAW_MODE.ERASE, { layer: target }); // clears bit, keeps attrs
  }
  PixelDrawRoutine.endBatch();
}

function cellBits() {
  const cell = target.getCell(CELL_X, CELL_Y);
  return Array.from(cell.pixels);
}
function cellAttrs() {
  const cell = target.getCell(CELL_X, CELL_Y);
  return { ink: cell.ink, paper: cell.paper, bright: cell.bright, flash: cell.flash };
}

function makeSolidStamp() {
  const W = 8, H = 8;
  const pixels = [];
  for (let r = 0; r < H; r++) pixels.push(new Array(W).fill(true));
  SelectionService.startFloatingPasteFromMask(pixels, W, H, 40, 40, 'Text', {}, 'none');
  return SelectionService.floatingPaste.floatingLayer;
}

// ── Ink Recolour: recolours the cell, places NO pixel shape ────────────────
paintHalfCell(2, 6);
const beforeInkBits = cellBits();
StateManager.setDrawMode('ink');
global.ColorManager._sel = { ink: 5, paper: 1, bright: true, flash: true, inkTransparent: false, paperTransparent: false };
let stamp = makeSolidStamp();
SelectionService.commitStamp(stamp);
check('ink mode: pixel bits unchanged (no shape placed)',
  JSON.stringify(cellBits()) === JSON.stringify(beforeInkBits));
check('ink mode: ink recoloured to selection', cellAttrs().ink === 5);
check('ink mode: paper left as it was (6)', cellAttrs().paper === 6);
check('ink mode: bright/flash taken from selection', cellAttrs().bright === true && cellAttrs().flash === true);

// ── Paper Recolour: mirror of Ink Recolour ─────────────────────────────────
target.clearCell(CELL_X, CELL_Y);
paintHalfCell(2, 6);
const beforePaperBits = cellBits();
StateManager.setDrawMode('paper');
global.ColorManager._sel = { ink: 1, paper: 4, bright: false, flash: true, inkTransparent: false, paperTransparent: false };
stamp = makeSolidStamp();
SelectionService.commitStamp(stamp);
check('paper mode: pixel bits unchanged (no shape placed)',
  JSON.stringify(cellBits()) === JSON.stringify(beforePaperBits));
check('paper mode: paper recoloured to selection', cellAttrs().paper === 4);
check('paper mode: ink left as it was (2)', cellAttrs().ink === 2);

// -- Attributes Only: all four attributes, no pixel shape --------------------
target.clearCell(CELL_X, CELL_Y);
paintHalfCell(2, 6);
const beforeAttrBits = cellBits();
StateManager.setDrawMode('attributes');
global.ColorManager._sel = { ink: 5, paper: 1, bright: true, flash: true, inkTransparent: false, paperTransparent: false };
stamp = makeSolidStamp();
SelectionService.commitStamp(stamp);
check('attributes mode: pixel bits unchanged (no shape placed)',
  JSON.stringify(cellBits()) === JSON.stringify(beforeAttrBits));
check('attributes mode: ink AND paper recoloured to the selection',
  cellAttrs().ink === 5 && cellAttrs().paper === 1);
check('attributes mode: bright/flash taken from the selection',
  cellAttrs().bright === true && cellAttrs().flash === true);

// ── Pixels Only: places the shape, never touches attributes ────────────────
target.clearCell(CELL_X, CELL_Y);
paintHalfCell(2, 6);
StateManager.setDrawMode('pixel_only');
global.ColorManager._sel = { ink: 5, paper: 1, bright: true, flash: true, inkTransparent: false, paperTransparent: false };
stamp = makeSolidStamp();
SelectionService.commitStamp(stamp);
check('pixel_only mode: the stamp shape IS placed (bits now fully set)',
  cellBits().every(row => row === 0xFF));
check('pixel_only mode: attributes untouched (still 2/6, not the selection 5/1)',
  cellAttrs().ink === 2 && cellAttrs().paper === 6);

// ── XOR: toggles bits, applies selection colour ─────────────────────────────
target.clearCell(CELL_X, CELL_Y);
paintHalfCell(2, 6); // top 4 rows ink=1, bottom 4 rows ink=0
StateManager.setDrawMode('xor');
global.ColorManager._sel = { ink: 6, paper: 0, bright: false, flash: false, inkTransparent: false, paperTransparent: false };
stamp = makeSolidStamp(); // solid mask XORed against the half-filled cell
SelectionService.commitStamp(stamp);
const xorBits = cellBits();
check('xor mode: top half (was ink) toggled OFF', xorBits.slice(0, 4).every(b => b === 0x00));
check('xor mode: bottom half (was paper) toggled ON', xorBits.slice(4, 8).every(b => b === 0xFF));
check('xor mode: attributes overwritten by selection', cellAttrs().ink === 6 && cellAttrs().paper === 0);

// ── XOR with both colours transparent: bright and flash still land ─────────
// Bright and flash are their own functions: with Ink and Paper on "use
// existing" they are still written, in the preview AND the commit. Both used
// to skip them in this case (2026-09-15), while the Normal preview did not.
target.clearCell(CELL_X, CELL_Y);
paintHalfCell(2, 6);
StateManager.setDrawMode('xor');
global.ColorManager._sel = { ink: 6, paper: 0, bright: true, flash: true, inkTransparent: true, paperTransparent: true };
stamp = makeSolidStamp();
const xorPreview = stamp.getCell(CELL_X, CELL_Y);
check('xor, both colours transparent: the preview shows bright and flash from the selection',
  xorPreview.bright === true && xorPreview.flash === true);
check('xor, both colours transparent: the preview keeps the target colours',
  xorPreview.ink === 2 && xorPreview.paper === 6);
SelectionService.commitStamp(stamp);
check('xor, both colours transparent: the commit writes bright and flash',
  cellAttrs().bright === true && cellAttrs().flash === true);
check('xor, both colours transparent: the commit keeps the target colours',
  cellAttrs().ink === 2 && cellAttrs().paper === 6);

// ── Normal (default) is unaffected — the pre-existing, still-tested path ───
target.clearCell(CELL_X, CELL_Y);
StateManager.setDrawMode('normal');
global.ColorManager._sel = { ink: 3, paper: 7, bright: false, flash: false, inkTransparent: false, paperTransparent: false };
stamp = makeSolidStamp();
SelectionService.commitStamp(stamp);
check('normal mode: shape placed', cellBits().every(row => row === 0xFF));
check('normal mode: ink from selection', cellAttrs().ink === 3);

// ── Normal stamps the WHOLE attribute, both buttons ────────────────────────
// The left button used to apply the selected ink but inherit the target's
// paper and flash (`inkOnlyColor`, paperTransparent: true), so a stamp landed
// half in the artist's colours and half in whatever was already underneath -
// a pair nobody chose. NORMAL means "set the pixel, stamp the attributes"
// everywhere else in the app (`_stampAttributes` writes all four fields), the
// right button already did exactly that, and the floating PREVIEW already
// showed the selected flash - so the three disagreed with each other as well
// as with the selector. The target below starts 2/6 in each check so an
// inherited value cannot be mistaken for a selected one.
StateManager.setDrawMode('normal');

// Left button, drag-painting (stampAt).
paintHalfCell(2, 6);
global.ColorManager._sel = { ink: 3, paper: 1, bright: false, flash: true, inkTransparent: false, paperTransparent: false };
stamp = makeSolidStamp();
const previewCell = { ...stamp.getCell(CELL_X, CELL_Y) };   // read BEFORE placing: a placement takes the preview off
PixelDrawRoutine.beginBatch();
SelectionService.stampAt(stamp);
PixelDrawRoutine.endBatch();
check('normal, left button: ink from selection', cellAttrs().ink === 3);
check('normal, left button: PAPER from selection, not inherited (6)', cellAttrs().paper === 1);
check('normal, left button: flash from selection, not inherited', cellAttrs().flash === true);

// The preview the artist is looking at must agree with what lands.
check('normal: the floating preview shows the same paper it will commit',
  previewCell.paper === 1 && previewCell.ink === 3);
check('normal: once placed, the preview is off the page, so what shows is what landed',
  stamp.getCell(CELL_X, CELL_Y).altered === false);
SelectionService.cancelFloatingPaste();

// Right button (eraseAt): ink pixels become paper, in the selected colours.
paintHalfCell(2, 6);
stamp = makeSolidStamp();
PixelDrawRoutine.beginBatch();
SelectionService.eraseAt(stamp);
PixelDrawRoutine.endBatch();
check('normal, right button: the ink pixels are cleared to paper',
  cellBits().every(row => row === 0x00));
check('normal, right button: the cell still takes the selected colours',
  cellAttrs().ink === 3 && cellAttrs().paper === 1);
SelectionService.cancelFloatingPaste();

// And the final bake agrees with the drag.
paintHalfCell(2, 6);
stamp = makeSolidStamp();
SelectionService.commitStamp(stamp);
check('normal: commitStamp bakes the same paper the drag painted',
  cellAttrs().ink === 3 && cellAttrs().paper === 1);

// ── The preview IS the commit, in every mode and box combination ──────────
//
// Not "shows the right colours" but "is the same picture": the floating
// layer's cell is compared with the composite the commit actually leaves.
// The three hand-written previews this replaced read the colour already there
// from the target or else the BACKGROUND, skipping any layer between them,
// and one of them showed a flash the commit did not write (2026-09-16).
{
  const composite = () => {
    const altered = [];
    for (let i = 1; i < LayerManager.layers.length; i++) {
      const layer = LayerManager.layers[i];
      if (!layer.visible || layer.isStamp) continue;
      const cell = layer.getCell(CELL_X, CELL_Y);
      if (cell && cell.altered) altered.push({ layer, cell, index: i });
    }
    const out = LayerManager._composeCellData(altered,
      LayerManager.layers[0].getCell(CELL_X, CELL_Y), ZX_SPECTRUM.CELL_HEIGHT);
    return JSON.stringify({
      ink: out.attrs.ink, paper: out.attrs.paper,
      bright: out.attrs.bright, flash: out.attrs.flash,
      pixels: Array.from(out.pixels)
    });
  };
  const previewed = (stampLayer) => {
    const cell = stampLayer.getCell(CELL_X, CELL_Y);
    return JSON.stringify({
      ink: cell.ink, paper: cell.paper, bright: cell.bright, flash: cell.flash,
      pixels: Array.from(cell.pixels)
    });
  };

  let disagreements = 0;
  for (const dm of ['normal', 'pixel_only', 'ink', 'paper', 'attributes', 'xor', 'xor_pixel']) {
    for (const inkT of [false, true]) {
      for (const paperT of [false, true]) {
        target.clearCell(CELL_X, CELL_Y);
        paintHalfCell(2, 6);
        StateManager.setDrawMode(dm);
        global.ColorManager._sel = { ink: 4, paper: 1, bright: true, flash: true,
          inkTransparent: inkT, paperTransparent: paperT };
        const s = makeSolidStamp();
        const before = previewed(s);
        SelectionService.commitStamp(s);
        const after = composite();
        if (before !== after) {
          disagreements++;
          if (disagreements <= 3) {
            console.log(`  preview != commit: ${dm} inkT=${inkT} paperT=${paperT}`);
            console.log(`    preview ${before}`);
            console.log(`    commit  ${after}`);
          }
        }
      }
    }
  }
  check('the floating preview equals the committed composite in all 24 ' +
    'draw-mode x transparent-box combinations', disagreements === 0);
  StateManager.setDrawMode('normal');
}

// ── Coloured stamps: the preview IS the commit here too ─────────────────────
//
// A coloured stamp brings its own colours per cell and ignores the draw mode,
// so the matrix is: cell shape (dots, no dots at all, a hole) x clear dots
// (transparent, overlap) x Inverse x the four show-through boxes. The "no
// dots at all" cell is the one the old attributed preview skipped: its commit
// recolours the paper, and the preview used to show nothing there.
{
  const composite = () => {
    const altered = [];
    for (let i = 1; i < LayerManager.layers.length; i++) {
      const layer = LayerManager.layers[i];
      if (!layer.visible || layer.isStamp) continue;
      const cell = layer.getCell(CELL_X, CELL_Y);
      if (cell && cell.altered) altered.push({ layer, cell, index: i });
    }
    const out = LayerManager._composeCellData(altered,
      LayerManager.layers[0].getCell(CELL_X, CELL_Y), ZX_SPECTRUM.CELL_HEIGHT);
    return JSON.stringify({ ink: out.attrs.ink, paper: out.attrs.paper,
      bright: out.attrs.bright, flash: out.attrs.flash, pixels: Array.from(out.pixels) });
  };
  const previewed = (stampLayer) => {
    const cell = stampLayer.getCell(CELL_X, CELL_Y);
    return JSON.stringify({ ink: cell.ink, paper: cell.paper, bright: cell.bright, flash: cell.flash,
      pixels: Array.from(cell.pixels) });
  };
  const shapes = {
    dots: Array.from({ length: 8 }, (_, r) => Array.from({ length: 8 }, (_, c) => (r + c) % 3 === 0)),
    noDots: Array.from({ length: 8 }, () => new Array(8).fill(false))
  };
  const ATTR = (1 << 6) | (2 << 3) | 1; // bright, paper 2, ink 1
  let disagreements = 0, runs = 0, recoloured = 0;
  for (const shape of ['dots', 'noDots']) {
    for (const clearDots of ['transparent', 'overlap']) {
      for (const inverse of [false, true]) {
        for (let mask = 0; mask < 16; mask++) {
          const showThrough = { ink: !!(mask & 1), paper: !!(mask & 2), bright: !!(mask & 4), flash: !!(mask & 8) };
          target.clearCell(CELL_X, CELL_Y);
          paintHalfCell(3, 6);
          StateManager.setDrawMode('normal');
          StateManager.setInverse(inverse);
          global.ColorManager._sel = { ink: 4, paper: 5, bright: false, flash: false,
            inkTransparent: false, paperTransparent: false };
          SelectionService.startFloatingPasteFromMask(shapes[shape], 8, 8, 40, 40, 'T', {}, 'none');
          const fp = SelectionService.floatingPaste;
          fp.attrs = [ATTR];
          fp.opts = { colours: 'coloured', clearDots, showThrough };
          const s = fp.floatingLayer;
          SelectionService.moveFloatingPaste(40, 40);
          const before = previewed(s);
          SelectionService.commitStamp(s);
          const after = composite();
          runs++;
          if (shape === 'noDots' && !showThrough.paper && JSON.parse(after).paper === 2) recoloured++;
          if (before !== after) {
            disagreements++;
            if (disagreements <= 3) {
              console.log(`  coloured preview != commit: ${shape} ${clearDots} inverse=${inverse} show=${JSON.stringify(showThrough)}`);
              console.log(`    preview ${before}`);
              console.log(`    commit  ${after}`);
            }
          }
        }
      }
    }
  }
  check(`a coloured stamp's preview equals its commit in all ${runs} combinations`, disagreements === 0);
  check('a dot-less coloured cell recolours the paper (and the preview agrees)', recoloured > 0);
  StateManager.setInverse(false);
}

summary();
