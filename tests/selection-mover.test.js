'use strict';
/**
 * SelectionMover: dragging what is selected. Real layers, drawing, undo and selection; only the screen is stubbed.
 *
 * Pinned: pixels and attributes land in whole cells and arrive as they were; Pixels only moves by the pixel and leaves
 * every attribute; Attributes only leaves the pixels; what was underneath comes back when the same selection is dragged
 * on; one drag is one undo step, Escape is none; a move past the edge keeps part of the content on the picture; the
 * drawing guide and Mirror do not touch it; palette and two-screen modes move their own pixels.
 */
const { installStubs, loadModule, check, summary } = require('./helpers/zx-stubs');
const { withBlit } = require('./helpers/canvas-stub.js');

installStubs();
loadModule('js/utils/validators.js');
loadModule('js/core/event-bus.js');
loadModule('js/core/state-manager.js');
loadModule('js/core/attribute-system.js');
global.CanvasSystem = withBlit({
  setPixel() {}, markCellDirty() {}, requestRender() {}, _render() {},
  getColorIndex(base, bright) { return base === 0 ? 0 : base + (bright ? 8 : 0); },
  setCanvasCursor() {}, onReady(cb) { cb(); }, getIframeDocument() { return null; },
  getCanvasElement() { return null; }, createOverlayCanvas() { return null; },
  getScrollPosition() { return { x: 0, y: 0 }; }, setScrollPosition() {}
});
global.setInterval = () => 0;
global.ClipboardCodec = { encode() { return null; } };
global.Storage = { save() {}, load() { return null; }, get: async () => undefined, set: async () => {} };
loadModule('js/utils/snap-grid.js');
loadModule('js/core/layer-manager.js');
loadModule('js/core/color-manager.js');
loadModule('js/core/pixel-draw-routine.js');
loadModule('js/services/undo-redo.js');
loadModule('js/services/screen-mode-service.js');
loadModule('js/services/selection-service.js');
loadModule('js/services/transform-service.js');
loadModule('js/services/selection-mover.js');

LayerManager.initialize();
if (UndoRedo.initialize) UndoRedo.initialize();

const layer = () => LayerManager.getCurrentLayer();
const ink = (x, y) => layer().getPixelState(x, y);
const attrs = (cx, cy) => { const c = layer().getCell(cx, cy); return `${c.ink}/${c.paper}/${c.bright ? 1 : 0}`; };
const put = (x, y, sel) => {
  PixelDrawRoutine.beginBatch();
  PixelDrawRoutine.draw(x, y, { bright: false, flash: false, ...sel }, DRAW_MODE.NORMAL);
  PixelDrawRoutine.endBatch();
};
const fresh = () => { layer().clear(); UndoRedo.clear(); SelectionService.clear(); };
const select = (x, y, width, height, mask) => SelectionService.setSelection({ x, y, width, height, mask });
const box = () => { const s = SelectionService.getSelection(); return s && [s.x, s.y, s.width, s.height].join(); };
const drag = (dx, dy, content) => { const ok = SelectionMover.begin(content) && SelectionMover.moveTo(dx, dy); SelectionMover.end(); return ok; };
const steps = () => UndoRedo.undoStack.length;

// Pixels and attributes
fresh();
put(2, 1, { ink: 2, paper: 5 });
put(33, 1, { ink: 1, paper: 6 });           // art underneath, in cell (4,0)
select(0, 0, 8, 8);
let before = steps();
check('a drag of 30 lands on the nearest whole cell', drag(30, 3, 'both') && box() === '32,0,8,8', box());
check('the pixel went with it', ink(34, 1) && !ink(2, 1));
check('and its ink and paper', attrs(4, 0) === '2/5/0', attrs(4, 0));
check('a cell that moves lands whole: what was in it is covered', !ink(33, 1));
check('one undo step', steps() === before + 1);

// Carrying on
check('dragging the same selection on', drag(16, 0, 'both') && box() === '48,0,8,8', box());
check('brings back what it was resting on', ink(33, 1) && attrs(4, 0) === '1/6/0', attrs(4, 0));
check('and carries only its own pixels', ink(50, 1) && !ink(49, 1));
UndoRedo.undo();
check('undo steps back one drag', ink(34, 1) && !ink(50, 1) && box() === '32,0,8,8', box());
UndoRedo.undo();
check('and one more to the start', ink(2, 1) && ink(33, 1) && !ink(34, 1) && box() === '0,0,8,8', box());

// Drawing in between ends the carrying on
fresh();
put(2, 1, { ink: 2, paper: 5 }); put(33, 1, { ink: 1, paper: 6 });
select(0, 0, 8, 8);
drag(32, 0, 'both');
put(36, 5, { ink: 3, paper: 6 });
drag(8, 0, 'both');
check('a stroke after the drag travels with the next one', ink(44, 5) && !ink(33, 1));

// Pixels only
fresh();
put(2, 1, { ink: 2, paper: 5 }); put(9, 1, { ink: 1, paper: 6 });
select(0, 0, 8, 8);
drag(5, 0, 'dots');
check('Pixels only moves by the pixel', ink(7, 1) && !ink(2, 1) && box() === '5,0,8,8', box());
check('leaves every attribute', attrs(0, 0) === '2/5/0' && attrs(1, 0) === '1/6/0');
check('and its paper pixels cover nothing', ink(9, 1));

// Attributes only
fresh();
put(2, 1, { ink: 2, paper: 5 }); put(9, 1, { ink: 1, paper: 6 });
select(0, 0, 8, 8);
drag(8, 0, 'colours');
check('Attributes only moves the attributes', attrs(1, 0) === '2/5/0');
check('and no pixel', ink(2, 1) && ink(9, 1) && !ink(10, 1));

// See-through cells
fresh();
put(2, 1, { ink: 2, paper: 5 }); put(41, 1, { ink: 1, paper: 6 });
select(0, 0, 16, 8);                          // the second cell is empty
drag(32, 0, 'both');
check('an empty cell of the content leaves the picture under it', ink(41, 1) && attrs(5, 0) === '1/6/0', attrs(5, 0));

// Shape
fresh();
put(0, 0, { ink: 2, paper: 7 }); put(1, 0, { ink: 2, paper: 7 });
select(0, 0, 2, 1, [[true, false]]);
drag(16, 0, 'dots');
check('only the shape moves, not its box', ink(16, 0) && ink(1, 0) && !ink(17, 0));

// Escape
fresh();
put(2, 1, { ink: 2, paper: 5 });
select(0, 0, 8, 8);
before = steps();
SelectionMover.begin('both'); SelectionMover.moveTo(64, 32); SelectionMover.cancel();
check('cancel puts everything back, with no undo step',
  ink(2, 1) && !ink(66, 33) && box() === '0,0,8,8' && steps() === before && !layer().isCellAltered(8, 4));
SelectionMover.begin('both'); SelectionMover.moveTo(64, 32); SelectionMover.moveTo(0, 0);
check('coming back to the start is no step either', SelectionMover.end() === false && steps() === before && ink(2, 1));

// The edges
fresh();
put(2, 1, { ink: 2, paper: 5 });
select(0, 0, 16, 8);
SelectionMover.begin('both'); SelectionMover.moveTo(-500, 0);
check('part of the content always stays on the picture', box() === '0,0,8,8', box());
SelectionMover.moveTo(24, 0); SelectionMover.end();
check('and what went over the edge in the same drag is not lost', ink(26, 1) && box() === '24,0,16,8', box());
drag(-32, 0, 'both');
drag(32, 0, 'both');
check('nor when it is dragged back out', ink(26, 1) && box() === '24,0,16,8', box());

// Guide and Mirror
fresh();
put(2, 1, { ink: 2, paper: 5 });
select(0, 0, 8, 8);
StateManager.setSymmetryMode('h');
drag(32, 0, 'both');
check('Mirror adds no second copy', ink(34, 1) && !ink(ZX_SPECTRUM.WIDTH - 1 - 34, 1));
StateManager.setSymmetryMode('off');

// What cannot move
layer().locked = true;
check('a locked layer does not move', !SelectionMover.canMove() && !SelectionMover.begin('both'));
layer().locked = false;
SelectionService.clear();
check('nor does nothing', !SelectionMover.begin('both'));

// Palette mode: each pixel with its own colour, one pixel at a time
ScreenModeService.applyModeRaw(SCREEN_MODES.LAYER2_256.id);
fresh();
PixelDrawRoutine.beginBatch();
PixelDrawRoutine.draw(3, 3, { index: 200 }, DRAW_MODE.NORMAL);
PixelDrawRoutine.draw(12, 3, { index: 90 }, DRAW_MODE.NORMAL);
PixelDrawRoutine.endBatch();
select(0, 0, 8, 8);
drag(9, 0, 'both');
check('Layer 2: the palette colour moves by the pixel', layer().getPixelIndex(12, 3) === 200 && layer().getPixelIndex(3, 3) === -1);
drag(1, 0, 'both');
check('Layer 2: the pixel underneath comes back', layer().getPixelIndex(12, 3) === 90 && layer().getPixelIndex(13, 3) === 200);

// Two-screen mode: both screens move
const giga = Object.values(SCREEN_MODES).find(m => m.screens === 2 && m.paletteModel !== 'timexHires');
ScreenModeService.applyModeRaw(giga.id);
fresh();
PixelDrawRoutine.beginBatch();
PixelDrawRoutine.draw(3, 3, { ink: 2, paper: 5, inkB: 4, paperB: 6, gigaSlot: GIGA_SLOTS.INK_PAPER }, DRAW_MODE.NORMAL);
PixelDrawRoutine.endBatch();
select(0, 0, 8, 8);
drag(16, 0, 'both');
const c2 = layer().getCell(2, Math.floor(3 / ZX_SPECTRUM.CELL_HEIGHT));
check('GigaScreen: the blend moves', layer().getPixelSlot(19, 3) === GIGA_SLOTS.INK_PAPER && layer().getPixelSlot(3, 3) === GIGA_SLOTS.PAPER_PAPER);
check('GigaScreen: with the attributes of both screens', c2.ink === 2 && c2.inkB === 4 && c2.paperB === 6);

summary('selection mover');
