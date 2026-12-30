'use strict';
/**
 * System clipboard paste: a picture from another program -> a stamp, through the same conversions as an opened picture.
 *
 * REWRITTEN on purpose (owner, 2026-12-29): a paste used to keep one ink colour and skip the Import dialog
 * (PNGFormat.imageToInkMask). It now becomes a stamp with its own attributes, or its own palette colours in the indexed
 * modes. The pixel rules the old file pinned (dark flat cells solid, light ones empty, the rarer colour is the ink,
 * transparency is paper) are all still here, asked of the new path; the colours are new.
 *
 * The pictures are screen-sized with everything outside them transparent, so no canvas is needed: scaling and placing are
 * covered in the browser (tests/browser/paste-picture.spec.js).
 */
const { installStubs, loadModule, check, summary } = require('./helpers/zx-stubs');

installStubs();
loadModule('js/utils/validators.js');
loadModule('js/core/event-bus.js');
loadModule('js/core/state-manager.js');
loadModule('js/core/attribute-system.js');
global.document = undefined;
global.CanvasSystem = {
  setPixel() {}, markCellDirty() {}, requestRender() {}, _render() {},
  getColorIndex(base, bright) { return base === 0 ? 0 : base + (bright ? 8 : 0); },
  packRGB(rgb) { return (255 << 24) | (rgb[2] << 16) | (rgb[1] << 8) | rgb[0]; },
  blitCellBits() {}, blitCellIndices() {}, blitCellBlend() {}
};
global.setInterval = () => 0;
loadModule('js/core/color-manager.js');
loadModule('js/core/layer-manager.js');
loadModule('js/core/pixel-draw-routine.js');
loadModule('js/services/undo-redo.js');
loadModule('js/utils/coverage-ops.js');
loadModule('js/services/selection-service.js');
loadModule('js/utils/palette-ops.js');
loadModule('js/utils/dither.js');
loadModule('js/utils/giga-quant.js');
loadModule('js/utils/placement.js');
loadModule('js/io/png-format.js');
ColorManager.initialize();

function enter(modeId) {
  __setActiveScreenMode(modeId);
  AttributeSystem.clearAll();
  ColorManager.applyScreenMode();
  LayerManager.initialize();
  StateManager.setDrawMode('normal');
  LayerManager.addLayer();
  LayerManager.setCurrentLayer(1);
}

const WHITE = [255, 255, 255, 255], BLACK = [0, 0, 0, 255], CLEAR = [0, 0, 0, 0];
/** A w x h picture (fn gives [r,g,b,a]) at (ox, oy) on a transparent screen. */
function screenWith(w, h, fn, ox = 0, oy = 0) {
  const W = ZX_SPECTRUM.WIDTH, H = ZX_SPECTRUM.HEIGHT;
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(fn(x, y), ((y + oy) * W + x + ox) * 4);
  return { width: W, height: H, data };
}
const stampOf = (img, dithering = 'none') => PNGFormat.stampFromImage(img, { dithering });
const countInk = (s) => s.mask.reduce((n, row) => n + row.filter(Boolean).length, 0);
const CS = 8;

enter('standard_ula');

// -- Pixels: the rules a paste always had ---------------------------------------------------------------------------
const white = stampOf(screenWith(CS, CS, () => WHITE));
check('flat white cell -> no ink pixels', countInk(white) === 0);
check('the stamp is the size of the picture', white.width === CS && white.height === CS && white.x === 0 && white.y === 0);
check('flat black cell -> solid ink', countInk(stampOf(screenWith(CS, CS, () => BLACK))) === CS * CS);

const logo = stampOf(screenWith(CS, CS, (x, y) => (x >= 2 && x < 6 && y >= 2 && y < 6) ? BLACK : WHITE));
check('black square on white: 16 ink pixels in place', countInk(logo) === 16 &&
  logo.mask[2][2] && logo.mask[5][5] && !logo.mask[0][0] && !logo.mask[7][7]);
const glyph = stampOf(screenWith(CS, CS, (x, y) => (x === 4 && y >= 1 && y < 7) ? WHITE : BLACK));
check('white stroke on black: the stroke is the ink', countInk(glyph) === 6 && glyph.mask[1][4] && !glyph.mask[1][1]);
const two = stampOf(screenWith(CS * 2, CS, (x) => (x < CS ? BLACK : WHITE)));
check('two cells: dark solid, light empty', two.mask[0][0] && two.mask[7][7] && !two.mask[0][CS] && !two.mask[7][15]);

const part = stampOf(screenWith(CS, CS, (x, y) => (y === 7 || x === 7 || (x < 4 && y < 4)) ? BLACK : CLEAR));
check('transparent pixels inside become paper', !part.mask[5][5] && part.mask[0][0] && part.mask[7][7]);
const round = stampOf(screenWith(CS, CS, (x, y) => (x + y > 1 ? [215, 0, 0, 255] : CLEAR)));
check('see-through corner of a mostly solid cell is paper, the picture is ink', !round.mask[0][0] && round.mask[7][7]);

const odd = stampOf(screenWith(10, 5, (x, y) => (x + y === 0 ? BLACK : WHITE)));
check('a size that is not whole cells is kept', odd.width === 10 && odd.height === 5 &&
  odd.mask.length === 5 && odd.mask.every(r => r.length === 10));
check('its one dark pixel is the only ink', odd.mask[0][0] && countInk(odd) === 1);
check('nothing but transparency gives no stamp', stampOf(screenWith(4, 4, () => CLEAR)) === null);

// -- Colours: each cell keeps its own two (the fault: one ink colour for the whole picture) -------------------------
const cols = stampOf(screenWith(CS * 3, CS, (x) => {
  if (x < 8) return x < 3 ? [215, 0, 0, 255] : WHITE;
  if (x < 16) return x < 11 ? [0, 0, 215, 255] : [215, 215, 0, 255];
  return CLEAR;
}));
const at = (s, i) => SelectionService.unpackStampAttr(s.attrs[i]);
check('red on white, blue on yellow: two different attributes', at(cols, 0).ink === 2 && at(cols, 0).paper === 7 &&
  at(cols, 1).ink === 1 && at(cols, 1).paper === 6, JSON.stringify([at(cols, 0), at(cols, 1)]));
check('the grid describes the cells', JSON.stringify(cols.attrGrid) === JSON.stringify({ cols: 2, rows: 1, cw: 8, ch: 8, ox: 0, oy: 0 }));
const gap = stampOf(screenWith(CS * 3, CS, (x) => (x < 8 || x >= 16 ? BLACK : CLEAR)));
check('a wholly transparent cell is a hole', gap.attrs.length === 3 && gap.attrs[1] === null && gap.attrs[0] !== null);
const off = stampOf(screenWith(10, 10, () => BLACK, 21, 10));
check('off the cell grid: the grid remembers how far', off.x === 21 && off.y === 10 && off.attrGrid.ox === 5 && off.attrGrid.oy === 2 &&
  off.attrGrid.cols === 2 && off.attrGrid.rows === 2);

// -- The preview shows the stamp, and only the stamp -----------------------------------------------------------------
const colsImg = screenWith(CS * 3, CS, (x) => (x < 8 ? (x < 3 ? [215, 0, 0, 255] : WHITE) : CLEAR));
const prev = PNGFormat.previewRenderer(colsImg, 'stretch', null, true)('flat');
const px = (p, x, y) => Array.from(p.data.slice((y * p.width + x) * 4, (y * p.width + x) * 4 + 4)).join();
check('preview: red, then white, then nothing', px(prev, 0, 0).split(',')[1] === '0' && px(prev, 5, 0).endsWith(',255') &&
  px(prev, 9, 0) === '0,0,0,0' && px(prev, 100, 100) === '0,0,0,0', [px(prev, 0, 0), px(prev, 5, 0), px(prev, 9, 0)].join(' / '));

// -- Placed, the drawing layer looks like the preview, in every mode; the picture's palette is not touched ------------
const photo = (x, y) => [(x * 11) & 255, (y * 13) & 255, ((x + y) * 7) & 255, 255];
for (const mode of Object.values(SCREEN_MODES).map((m) => m.id)) {
  enter(mode);
  const regs = () => JSON.stringify([Array.from(ColorManager.getUlaplusRegisters()), Array.from(ColorManager.getNextRegisters()),
    ColorManager.getTimexHiresInk(), ColorManager.getTimexHiresInkB()]);
  const before = regs();
  const img = screenWith(37, 21, photo, 19, 11);
  const shown = PNGFormat.previewRenderer(img, 'stretch', null, true)('smooth', 'bayer-4');
  const s = stampOf(img, 'bayer-4');
  SelectionService.startFloatingPasteFromMask(s.mask, s.width, s.height, s.x, s.y, 'Paste', null, 'none', s.opts, null, null, s);
  const layer = LayerManager.layers[LayerManager.layers.length - 1];
  SelectionService.commitStamp(layer);
  const L = LayerManager.layers[1];
  let bad = 0;
  for (let y = 0; y < 21; y++) for (let x = 0; x < 37; x++) {
    const cx = x + 19, cy = y + 11;
    let rgb;
    if (ZX_SPECTRUM.PIXEL_DEPTH > 1) rgb = ColorManager.getRGB(L.getPixelIndex(cx, cy));
    else {
      const c = L.getCell(Math.floor(cx / ZX_SPECTRUM.CELL_WIDTH), Math.floor(cy / ZX_SPECTRUM.CELL_HEIGHT));
      const bit = (rows) => (rows[cy % ZX_SPECTRUM.CELL_HEIGHT] >> (7 - (cx % 8))) & 1;
      const i = ColorManager.attrToIndices(c);
      rgb = ColorManager.getRGB(bit(c.pixels) ? i.ink : i.paper);
      if (c.pixelsB) {
        const j = ColorManager.attrToIndices({ ink: c.inkB, paper: c.paperB, bright: c.brightB, flash: c.flashB }, 1);
        rgb = GigaQuant.blend(rgb, ColorManager.getRGB(bit(c.pixelsB) ? j.ink : j.paper));
      }
    }
    if (px(shown, cx, cy) !== `${rgb[0]},${rgb[1]},${rgb[2]},255`) bad++;
  }
  check(`${mode}: the placed picture is the preview`, bad === 0, `${bad} of ${37 * 21} pixels differ`);
  check(`${mode}: the palette stays`, regs() === before);
}

// -- Undo gives the indexed stamp its colours back -------------------------------------------------------------------
enter('layer2_256');
const ix = stampOf(screenWith(9, 9, photo));
SelectionService.startFloatingPasteFromMask(ix.mask, 9, 9, 0, 0, 'Paste', null, 'none', ix.opts, null, null, ix);
check('an indexed stamp floats with its colours', JSON.stringify(SelectionService.captureFloatingState().indices) === JSON.stringify(ix.indices));

// -- Where a paste starts ---------------------------------------------------------------------------------------------
enter('standard_ula');
const P = (w, h, x, y) => { const p = Placement.pasted(w, h, x, y); return [p.scale, p.offsetX, p.offsetY].join(); };
check('a picture that fits keeps its size, where asked', P(40, 30, 24, 16) === '100,24,16');
check('it is kept on the screen', P(40, 30, 250, 190) === '100,216,162');
check('a bigger picture is fitted', P(512, 192, 5, 5) === '50,0,48');

summary();
