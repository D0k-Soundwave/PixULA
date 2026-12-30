'use strict';
/**
 * Batch 5 part 5A2: a copy keeps the colours of the cells it covered. They ride with the pasted stamp, which
 * starts as "Pixels only" (it pastes exactly as it always did); switching it to "Own colours" brings them back.
 * Covers: what is captured (and where it is not), the lasso rule, the grid offset, the codec, the paste, and what
 * a scale / flip does to colours a stamp merely carries.
 */
const { installStubs, loadModule, check, summary } = require('./helpers/zx-stubs');

installStubs();
loadModule('js/utils/validators.js');
loadModule('js/utils/helpers.js');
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
loadModule('js/utils/clipboard-codec.js');
loadModule('js/utils/coverage-ops.js');
loadModule('js/services/selection-service.js');

ColorManager.initialize();

function enter(modeId) {
  __setActiveScreenMode(modeId);
  AttributeSystem.clearAll();
  ColorManager.applyScreenMode();
  LayerManager.initialize();
  StateManager.setDrawMode('normal');
  StateManager.setInverse(false);
  ColorManager.setInk(2); ColorManager.setPaper(5);
  ColorManager.setBright(false); ColorManager.setFlash(false);
  for (const k of ['Ink', 'Paper', 'Bright', 'Flash']) ColorManager['set' + k + 'Transparent'](false);
  LayerManager.addLayer();
  LayerManager.setCurrentLayer(1);
  return LayerManager.layers[1];
}

/** Two cells at (cx, cy) and (cx+1, cy): ink 1 paper 6 bright, and ink 4 paper 0 flash, with dots. */
function seed(layer, cx, cy) {
  const a = layer.getCell(cx, cy), b = layer.getCell(cx + 1, cy);
  Object.assign(a, { ink: 1, paper: 6, bright: true, flash: false, altered: true });
  Object.assign(b, { ink: 4, paper: 0, bright: false, flash: true, altered: true });
  a.pixels.fill(0xF0);
  b.pixels.fill(0x0F);
}
const ATTR_A = 1 | (6 << 3) | 0x40;
const ATTR_B = 4 | (0 << 3) | 0x80;

// --- capture ---------------------------------------------------------------------------------------------------
let layer = enter('standard_ula');
seed(layer, 2, 3);
SelectionService.setSelection({ x: 16, y: 24, width: 16, height: 8 });
SelectionService.copyToClipboard();
let c = SelectionService.clipboard;
check('a cell-aligned copy captures one colour byte per cell', JSON.stringify(c.attrs) === JSON.stringify([ATTR_A, ATTR_B]));
check('and a grid of 2 x 1 with no offset', JSON.stringify(c.attrGrid) === JSON.stringify({ cols: 2, rows: 1, cw: 8, ch: 8, ox: 0, oy: 0 }));

SelectionService.setSelection({ x: 19, y: 26, width: 12, height: 4 });
SelectionService.copyToClipboard();
c = SelectionService.clipboard;
check('an off-grid copy still sees the two cells it touches', JSON.stringify(c.attrs) === JSON.stringify([ATTR_A, ATTR_B]));
check('and records how far the first cell starts before the stamp', c.attrGrid.ox === 3 && c.attrGrid.oy === 2);

// a lasso that never touches the right cell
const lasso = Array.from({ length: 8 }, () => Array.from({ length: 16 }, (_, i) => i < 8));
SelectionService.setSelection({ x: 16, y: 24, width: 16, height: 8, mask: lasso });
SelectionService.copyToClipboard();
check('a cell the lasso did not touch has no colours (null)', JSON.stringify(SelectionService.clipboard.attrs) === JSON.stringify([ATTR_A, null]));

// --- not captured where one pair per cell does not describe it ------------------------------------------------------
for (const mode of ['gigascreen', 'layer2_256', 'timex_hires']) {
  const l = enter(mode);
  SelectionService.setSelection({ x: 0, y: 0, width: 16, height: 8 });
  SelectionService.copyToClipboard();
  check(`${mode}: no colours captured`, !SelectionService.clipboard.attrs && !SelectionService.clipboard.attrGrid);
  void l;
}

// --- codec round trip, and a damaged block ----------------------------------------------------------------------------
layer = enter('standard_ula');
seed(layer, 2, 3);
SelectionService.setSelection({ x: 16, y: 24, width: 16, height: 8, mask: lasso });
SelectionService.copyToClipboard();
const payload = JSON.parse(JSON.stringify(ClipboardCodec.encode(SelectionService.clipboard)));
let back = ClipboardCodec.decode(payload);
check('the colours survive the codec (a hole stays a hole)', JSON.stringify(back.attrs) === JSON.stringify([ATTR_A, null]) && back.attrGrid.cols === 2);
back = ClipboardCodec.decode({ ...payload, ag: { ...payload.ag, cols: 3 } });
check('a grid that does not fit its colours is dropped, the pixels still decode', back && !back.attrs && !back.attrGrid && back.pixels.length === 8);
back = ClipboardCodec.decode({ ...payload, att: [999, -1] });
check('a colour byte out of range drops the block', back && !back.attrs);
const plain = JSON.parse(JSON.stringify(ClipboardCodec.encode({ ...SelectionService.clipboard, attrs: undefined, attrGrid: undefined })));
check('a payload without colours has neither field', !('att' in plain) && !('ag' in plain));

// --- paste: starts as Pixels only, exactly as before; Own colours brings them back -------------------------------------
layer = enter('standard_ula');
seed(layer, 2, 3);
SelectionService.setSelection({ x: 16, y: 24, width: 16, height: 8 });
SelectionService.copyToClipboard();
// wipe the source so the paste is visible
for (const [cx] of [[2], [3]]) { const cell = layer.getCell(cx, 3); cell.pixels.fill(0); Object.assign(cell, { ink: 0, paper: 7, bright: false, flash: false }); }
SelectionService.startFloatingPaste(21, 10);
let fp = SelectionService.floatingPaste;
check('a paste carries the colours', Array.isArray(fp.attrs) && fp.attrs.length === 2 && fp.attrGrid.cols === 2);
check('but starts as Pixels only', SelectionService.stampOptions(fp).colours === 'pixels' && !SelectionService.stampColoured(fp));
check('so it is free to sit between cells', (SelectionService.moveFloatingPaste(21, 10), fp.x === 21 && fp.y === 10));
SelectionService.setStampOptions({ colours: 'coloured' });
check('Own colours snaps it to the cell grid', fp.x === 16 && fp.y === 8);
check('and it now places its own colours', SelectionService.stampColoured(fp));
const stampLayer = fp.floatingLayer;
LayerManager.setCurrentLayer(1);
SelectionService.commitStamp(stampLayer);
const l1 = LayerManager.layers[1];
const got = (cx, cy) => { const k = l1.getCell(cx, cy); return `${k.ink}/${k.paper}/${k.bright ? 1 : 0}/${k.flash ? 1 : 0}`; };
check('the committed cells carry the copied colours', got(2, 1) === '1/6/1/0' && got(3, 1) === '4/0/0/1', `${got(2, 1)} ${got(3, 1)}`);

// as Pixels, the same paste takes the rail colours
layer = enter('standard_ula');
seed(layer, 2, 3);
SelectionService.setSelection({ x: 16, y: 24, width: 16, height: 8 });
SelectionService.copyToClipboard();
SelectionService.startFloatingPaste(16, 8);
LayerManager.setCurrentLayer(1);
SelectionService.commitStamp(SelectionService.floatingPaste.floatingLayer);
check('a Pixels paste takes the rail colours, as before', got2(2, 1) === '2/5/0/0', got2(2, 1));
function got2(cx, cy) { const k = LayerManager.layers[1].getCell(cx, cy); return `${k.ink}/${k.paper}/${k.bright ? 1 : 0}/${k.flash ? 1 : 0}`; }

// --- shape changes ----------------------------------------------------------------------------------------------------
layer = enter('standard_ula');
seed(layer, 2, 3);
SelectionService.setSelection({ x: 16, y: 24, width: 16, height: 8 });
SelectionService.copyToClipboard();
SelectionService.startFloatingPaste(16, 8);
fp = SelectionService.floatingPaste;
SelectionService.setStampScale(2, 2);
check('scaling a Pixels stamp drops the colours it carried', fp.attrs === null && fp.attrGrid === null);

SelectionService.startFloatingPaste(16, 8);
fp = SelectionService.floatingPaste;
SelectionService.setStampOptions({ colours: 'coloured' });
SelectionService.setStampScale(2, 2);
check('a stamp placing its own colours refuses to scale', fp.attrs !== null && fp._scaleX === 1);
for (const type of ['rotate180', 'invert', 'outline']) {
  const was = JSON.stringify([fp.pixels, fp.attrs, fp.width]);
  SelectionService.transformStamp(type);
  check(`and refuses ${type}`, JSON.stringify([fp.pixels, fp.attrs, fp.width]) === was && SelectionService.stampColoured(fp));
}
SelectionService.transformStamp('rotate90CW');
check('a quarter turn takes its attributes along', fp.width === 8 && fp.height === 16 && SelectionService.stampColoured(fp)
  && fp.attrs.length === 2 && fp.attrGrid.cols === 1 && fp.attrGrid.rows === 2);

// A flip takes the attributes along: every pixel keeps the attributes it had, the cells stay on the picture's cells, the
// block of cells stays put, and a second flip gives back the original. Pieces that start or end inside a cell, square
// cells and flat ones.
for (const [ox, oy, w, h, cw, ch] of [[0, 0, 16, 16, 8, 8], [3, 0, 16, 8, 8, 8], [3, 5, 10, 9, 8, 8], [1, 1, 4, 4, 8, 8],
    [0, 3, 13, 6, 8, 4], [5, 1, 20, 5, 8, 2], [2, 0, 9, 7, 8, 1]]) {
  const cols = Math.ceil((ox + w) / cw), rows = Math.ceil((oy + h) / ch);
  const f = { x: 40 + ox, y: 32 + oy, width: w, height: h, attrGrid: { cols, rows, cw, ch, ox, oy },
              attrs: Array.from({ length: cols * rows }, (_, i) => (i === 1 ? null : i)) };
  const start = JSON.stringify(f);
  const at = (s, px, py) => s.attrs[Math.floor((py + s.attrGrid.oy) / ch) * cols + Math.floor((px + s.attrGrid.ox) / cw)];
  const name = `${w}x${h} at ${ox},${oy} in ${cw}x${ch} cells`;
  for (const type of ['flipH', 'flipV']) {
    const was = JSON.parse(start);
    SelectionService._flipAttrCells(f, type);
    let wrong = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (at(f, x, y) !== at(was, type === 'flipH' ? w - 1 - x : x, type === 'flipV' ? h - 1 - y : y)) wrong++;
    }
    check(`${type} ${name}: every pixel keeps its attributes`, wrong === 0, wrong);
    const g = f.attrGrid;
    check(`${type} ${name}: the cells have not moved`, f.x - g.ox === 40 && f.y - g.oy === 32 && g.ox >= 0 && g.ox < cw && g.oy >= 0 && g.oy < ch);
    SelectionService._flipAttrCells(f, type);
    check(`${type} ${name}: twice is the original`, JSON.stringify(f) === start);
  }
}

// A quarter turn, square cells only: every pixel keeps its attributes, the cells stay on the picture's cells, a turn back
// and four turns are the original, two turns are the same whichever way round.
for (const [ox, oy, w, h, size] of [[0, 0, 16, 16, 8], [0, 0, 24, 8, 8], [3, 0, 16, 8, 8], [3, 5, 10, 9, 8], [1, 1, 4, 4, 8],
    [7, 2, 30, 5, 8], [2, 6, 3, 40, 8], [5, 9, 20, 30, 16]]) {
  const cols = Math.ceil((ox + w) / size), rows = Math.ceil((oy + h) / size);
  const f = { x: 48 + ox, y: 64 + oy, width: w, height: h, attrGrid: { cols, rows, cw: size, ch: size, ox, oy },
              attrs: Array.from({ length: cols * rows }, (_, i) => (i === 1 ? null : i)) };
  const start = JSON.stringify(f);
  const turn = (type) => { [f.width, f.height] = [f.height, f.width]; SelectionService._turnAttrCells(f, type, f.x, f.y); };
  const at = (s, px, py) => s.attrs[Math.floor((py + s.attrGrid.oy) / size) * s.attrGrid.cols + Math.floor((px + s.attrGrid.ox) / size)];
  const name = `${w}x${h} at ${ox},${oy} in ${size}x${size} cells`;
  const twice = [];
  for (const [type, back] of [['rotate90CW', 'rotate90CCW'], ['rotate90CCW', 'rotate90CW']]) {
    const was = JSON.parse(start);
    turn(type);
    let wrong = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const [nx, ny] = type === 'rotate90CW' ? [h - 1 - y, x] : [y, w - 1 - x];
      if (at(f, nx, ny) !== at(was, x, y)) wrong++;
    }
    check(`${type} ${name}: every pixel keeps its attributes`, wrong === 0, wrong);
    const g = f.attrGrid;
    check(`${type} ${name}: on the picture's cells`, (f.x - g.ox) % size === 0 && (f.y - g.oy) % size === 0
      && g.ox >= 0 && g.ox < size && g.oy >= 0 && g.oy < size && g.cols === rows && g.rows === cols);
    turn(back);
    check(`${type} ${name}: the turn back is the original`, JSON.stringify(f) === start);
    turn(type); turn(type);
    twice.push(JSON.stringify(f));
    turn(type); turn(type);
    check(`${type} ${name}: four turns are the original`, JSON.stringify(f) === start);
  }
  check(`${name}: two turns are the same either way`, twice[0] === twice[1]);
}
const cell = (cw, ch) => ({ attrs: [1], width: 8, height: 8, attrGrid: { cols: 1, rows: 1, cw, ch, ox: 0, oy: 0 } });
check('square cells can turn, flat ones cannot', SelectionService.attrCellsCanFollow(cell(8, 8), 'rotate90CW')
  && !SelectionService.attrCellsCanFollow(cell(8, 4), 'rotate90CW') && !SelectionService.attrCellsCanFollow(cell(8, 1), 'rotate90CCW'));

SelectionService.startFloatingPaste(16, 8);
fp = SelectionService.floatingPaste;
SelectionService.transformStamp('flipH');
check('flipping a Pixels stamp drops the colours it carried', fp.attrs === null);

summary();
