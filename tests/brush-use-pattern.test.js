'use strict';
/**
 * USE PATTERN ON THE ROUND AND SQUARE BRUSH.
 *
 * The plain brush can uncover the current library pattern instead of painting
 * solid: the tile is fixed to the CANVAS, as if it already lay under the
 * picture, and the stroke rubs the cover off. Pinned here:
 *
 *   1. Each pixel of the nib takes its own tile bit at its canvas position.
 *   2. Separate and overlapping strokes join without a seam.
 *   3. The nib keeps its shape - round stays round.
 *   4. Off, or with no pattern chosen, the brush is the plain brush.
 *   5. Right-click still clears the whole nib; XOR leaves the gaps alone.
 *   6. The other brush types ignore the option.
 *   7. The hover mark promises exactly what the click writes.
 */
const { loadModule, check, summary } = require('./helpers/zx-stubs');

global.window = global;
global.Logger = { info() {}, debug() {}, warn() {}, error() {} };

loadModule('js/core/constants.js');
loadModule('js/utils/helpers.js');
loadModule('js/utils/validators.js');
loadModule('js/utils/brush-shapes.js');
loadModule('js/core/event-bus.js');
loadModule('js/core/state-manager.js');
loadModule('js/core/attribute-system.js');

global.CanvasSystem = {
  setPixel() {}, markCellDirty() {}, requestRender() {}, _render() {},
  getColorIndex(base, bright) { return base + (bright ? 8 : 0); },
  setCanvasCursor() {}, onReady(cb) { cb(); },
  getIframeDocument() { return null; }, getCanvasElement() { return null; },
  createOverlayCanvas() { return null; },
  getScrollPosition() { return { x: 0, y: 0 }; }, setScrollPosition() {}
};
global.ColorManager = {
  _sel: { ink: 0, paper: 7, bright: false, flash: false, inkTransparent: false, paperTransparent: false },
  getCurrentSelection() { return { ...this._sel }; },
  hasCellAttributes() { return true; }
};

// Asymmetric in both axes, so a wrong phase or a swapped axis cannot pass.
const TILE = {
  width: 8, height: 8,
  bitmap: Array.from({ length: 64 }, (_, i) => ((i % 8) * 3 + Math.floor(i / 8) * 5) % 7 < 3 ? 1 : 0)
};
const tileBit = (x, y) => TILE.bitmap[(y % 8) * 8 + (x % 8)];
let current = TILE;
global.PatternService = {
  getCurrentPattern() { return current && { id: 'test' }; },
  getCurrentPatternData() { return current; },
  shouldDrawPixel(x, y) { return !current || !!tileBit(x, y); }
};
global.SelectionService = {
  isFloating() { return false; }, endFloatingPaste() {}, clear() {},
  hasSelection() { return false; }, getSelection() { return null; },
  hasClipboard() { return false; }
};

loadModule('js/core/layer-manager.js');
loadModule('js/core/pixel-draw-routine.js');
loadModule('js/tools/tool-base.js');
loadModule('js/tools/brush-engine.js');
loadModule('js/tools/brush-tool.js');

LayerManager.initialize();
BrushEngine.initialize();

const W = ZX_SPECTRUM.WIDTH, H = ZX_SPECTRUM.HEIGHT;
const layer = () => LayerManager.getCurrentLayer();
const at = (x, y) => (layer().getPixelState(x, y) ? 1 : 0);
/** Every pixel of the layer ink (1) or paper (0). */
function fill(v) {
  for (let cy = 0; cy < H / 8; cy++) for (let cx = 0; cx < W / 8; cx++) layer().getCell(cx, cy).pixels.fill(v ? 255 : 0);
}

const brush = new global.BrushTool();
const LEFT = { button: 0, buttons: 1, pressure: 0 };
const RIGHT = { button: 2, buttons: 2, pressure: 0 };
function stroke(points, e = LEFT) {
  brush.onPointerDown(points[0][0], points[0][1], e);
  for (const [x, y] of points.slice(1)) brush.onPointerMove(x, y, e);
  brush.onPointerUp(0, 0, e);
}
/** The nib's pixels around (x, y), as the hover footprint reports them. */
const nib = (x, y) => BrushEngine.getFootprint(x, y);
const every = (points, want) => points.every(p => at(p.x, p.y) === want(p.x, p.y));

check('the option is off by default', brush.getUsePattern() === false);

// -- 1. The tile shows at its canvas position, on both nibs ------------------
for (const type of ['round', 'square']) {
  brush.setBrushType(type);
  brush.setSize(12);
  brush.setUsePattern(true);
  for (const start of [0, 1]) {
    fill(start);
    stroke([[53, 41]]);
    check(`${type}: the nib shows the tile over ${start ? 'ink' : 'paper'}`,
      every(nib(53, 41), tileBit));
    const inside = new Set(nib(53, 41).map(p => p.y * W + p.x));
    let outside = 0;
    for (let i = 0; i < W * H; i++) if (!inside.has(i) && at(i % W, Math.floor(i / W)) !== start) outside++;
    check(`${type}: nothing outside the nib changes (over ${start ? 'ink' : 'paper'})`, outside === 0, `${outside} pixels`);
  }
}
brush.setBrushType('round');
check('the round nib stays round', nib(53, 41).length < 144, `${nib(53, 41).length} of 144`);

// -- 2. Separate, overlapping strokes are one pattern -------------------------
brush.setBrushType('square');
brush.setSize(10);
fill(0);
stroke([[20, 30], [61, 30]]);
stroke([[63, 37], [23, 36]]);
stroke([[41, 24], [44, 47]]);
let wrong = 0;
for (let y = 32; y < 35; y++) for (let x = 25; x < 60; x++) if (at(x, y) !== tileBit(x, y)) wrong++;
check('three crossing strokes leave one seamless pattern', wrong === 0, `${wrong} wrong`);

// -- 3. Size 1 reveals its one pixel ------------------------------------------
brush.setSize(1);
fill(0);
stroke([[8, 9], [24, 9]]);
let row = true;
for (let x = 8; x <= 24; x++) if (at(x, 9) !== tileBit(x, 9)) row = false;
check('a 1 pixel line uncovers one row of the tile', row);

// -- 4. Off, or nothing chosen: the plain brush -------------------------------
brush.setSize(8);
brush.setUsePattern(false);
fill(0);
stroke([[70, 70]]);
check('off paints solid', every(nib(70, 70), () => 1));
brush.setUsePattern(true);
current = null;
fill(0);
stroke([[70, 70]]);
check('no pattern chosen paints solid, as the Fill tool does', every(nib(70, 70), () => 1));
current = TILE;

// -- 5. Right-click and XOR ---------------------------------------------------
fill(1);
stroke([[70, 70]], RIGHT);
check('right-click clears the whole nib', every(nib(70, 70), () => 0));

StateManager.setDrawMode('xor');
fill(1);
stroke([[70, 70]]);
check('XOR flips the pattern pixels and leaves the gaps',
  every(nib(70, 70), (x, y) => (tileBit(x, y) ? 0 : 1)));
StateManager.setDrawMode('normal');

// -- 6. Only the round and square brush take it -------------------------------
brush.setUsePattern(true);
for (const type of ['round', 'square']) {
  brush.setBrushType(type);
  check(`${type} reveals`, BrushEngine.revealsPattern() === true);
}
for (const type of ['spray', 'hatch', 'fade', 'crosshatch']) {
  brush.setBrushType(type);
  check(`${type} ignores the option`, BrushEngine.revealsPattern() === false);
}
brush.setUsePattern(false);
brush.setBrushType('fade');
brush.setFadeBrushType('pattern');
check('a fade drawing with the Pattern brush reveals', BrushEngine.revealsPattern() === true);
for (const size of [12, 1]) {
  // The click point is full strength, so the whole first dab shows the tile.
  brush.setSize(size);
  for (const start of [0, 1]) {
    fill(start);
    stroke([[53, 41]]);
    check(`fade over Pattern, size ${size}: the dab shows the tile over ${start ? 'ink' : 'paper'}`,
      every(nib(53, 41), tileBit));
  }
}
brush.setSize(12);
fill(0);
stroke([[30, 41], [80, 41]]);
let stray = 0, near = 0, far = 0;
for (let y = 35; y < 47; y++) for (let x = 24; x < 90; x++) {
  if (at(x, y) && !tileBit(x, y)) stray++;
  if (at(x, y)) { if (x < 42) near++; else if (x >= 72) far++; }
}
check('a fading stroke inks only the tile, and thins out', stray === 0 && near > far, `stray ${stray}, ${near} -> ${far}`);
brush.setFadeBrushType('round');
brush.setBrushType('pattern');
check('the Pattern brush reveals whatever the option says', BrushEngine.revealsPattern() === true);

// -- 7. The hover mark matches the click --------------------------------------
brush.setBrushType('round');
brush.setSize(8);
brush.setUsePattern(true);
check('the mark uses the tile: ink on its pixels, the gap mode between',
  nib(70, 70).every(p => brush.markWrite(p.x, p.y) === (tileBit(p.x, p.y)
    ? PixelDrawRoutine.resolveUserMode(true)
    : PixelDrawRoutine.resolvePatternGapMode())));

// -- 8. The sidebar hears about it --------------------------------------------
let heard = 0;
EventBus.on(EVENTS.BRUSH_TYPE_CHANGED, () => { heard++; });
brush.setUsePattern(false);
check('switching the option announces it, so the pattern panel can follow', heard === 1);

const entry = global.BrushTool.optionsSchema.find(o => o.key === 'usePattern');
check('the row is a tick box shown for round and square only',
  !!entry && entry.type === 'check' && entry.i18n === 'opt.usePattern' &&
  entry.showIf.key === 'brushType' && entry.showIf.in.join() === 'round,square');

summary();
