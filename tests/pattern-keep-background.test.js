'use strict';
/**
 * KEEP BACKGROUND, for every tool that draws with a library pattern.
 *
 * On, a pattern lays only its own ink pixels: its gaps are not written, and
 * each cell it touches keeps the Paper, Bright and Flash it shows. What a cell
 * cannot keep is two inks - the hardware has one per cell - so the cell's
 * existing ink pixels take the pattern's Ink. Pinned here, through the real
 * tools and the real drawing gate:
 *
 *   1. Round, Square, Pattern, Fade, Fill (both kinds) and Apply to Canvas all
 *      follow the one setting; off, they clear the gaps as before.
 *   2. The cell colours: Ink from the bar, the other three kept.
 *   3. Upper layers, the indexed and GigaScreen modes, XOR, the recolour modes.
 *   4. The right button, and a brush with no pattern, are not affected.
 *   5. The hover mark promises what the click leaves.
 */
const { loadModule, check, summary } = require('./helpers/zx-stubs');
const { withBlit } = require('./helpers/canvas-stub.js');

global.window = global;
global.Logger = { info() {}, debug() {}, warn() {}, error() {} };
for (const m of ['js/core/constants.js', 'js/utils/helpers.js', 'js/utils/validators.js',
  'js/core/event-bus.js', 'js/core/state-manager.js', 'js/core/attribute-system.js']) {
  loadModule(m);
}

global.CanvasSystem = withBlit({
  setPixel() {}, markCellDirty() {}, requestRender() {}, _render() {},
  getColorIndex(b, br) { return b === 0 ? 0 : b + (br ? 8 : 0); },
  setCanvasCursor() {}, onReady(cb) { cb(); }, composeToCanvas() {},
  getIframeDocument() { return null; }, getCanvasElement() { return null; },
  createOverlayCanvas() { return null; },
  getScrollPosition() { return { x: 0, y: 0 }; }, setScrollPosition() {},
  getViewportSize() { return { width: 512, height: 384 }; },
  getScale() { return 1; }, getScaleFor(z) { return z / 100; },
  setZoom() {}, zoomTo() {}, zoomToRect() {}, fitZoom() { return 100; }, zoomToFit() {}
});
global.setInterval = () => 0;
global.Storage = { get: async () => undefined, set: async () => {}, STORES: {} };
global.GridOverlay = new Proxy({}, {
  get(target, prop) {
    if (prop === 'getFunctionPreviewContext' || prop === 'getCompositePreviewContext') {
      return () => null;
    }
    return () => {};
  }
});
global.UndoRedo = {
  beginAction() {}, endAction() {}, cancelAction() {}, snapshot() {},
  initialize() {}, revertAction() {}, revertLast() {}, peekLast() { return null; }
};
global.ClipboardCodec = { encode() { return null; }, decode() { return null; } };

loadModule('js/core/layer-manager.js');
loadModule('js/core/color-manager.js');
loadModule('js/core/pixel-draw-routine.js');
loadModule('js/services/pattern-service.js');
loadModule('js/services/selection-service.js');
loadModule('js/data/zx-rom-font.js');
loadModule('js/tools/tool-base.js');
loadModule('js/tools/tool-manager.js');
loadModule('js/utils/brush-shapes.js');
loadModule('js/tools/brush-engine.js');
loadModule('js/tools/shape-generator.js');
loadModule('js/utils/mask-ops.js');
loadModule('js/utils/coverage-ops.js');
loadModule('js/utils/font-rasterizer.js');
loadModule('js/tools/figure-model.js');
loadModule('js/tools/figure-editor.js');
for (const f of ['brush-tool.js', 'fill-tool.js', 'shape-tool.js', 'eyedropper-tool.js']) {
  loadModule('js/tools/' + f);
}

ColorManager.initialize();
BrushEngine.initialize();
ToolManager.register(new BrushTool());
ToolManager.register(new FillTool());
ToolManager.register(new ShapeTool());
ToolManager.register(new EyedropperTool());
ToolManager.initialize(TOOLS.BRUSH);

const ev = (over = {}) => ({ button: 0, buttons: 1, pressure: 1, clientX: 0, clientY: 0,
  preventDefault() {}, stopPropagation() {}, ...over });

function enter(modeId) {
  __setActiveScreenMode(modeId);
  AttributeSystem.clearAll();
  ColorManager.applyScreenMode();
  LayerManager.initialize();
  StateManager.setDrawMode('normal');
}

function resetColours() {
  for (const k of ['Ink', 'Paper', 'Bright', 'Flash']) ColorManager['set' + k + 'Transparent'](false);
  ColorManager.setInk(2);
  ColorManager.setPaper(5);
  ColorManager.setBright(false);
  ColorManager.setFlash(false);
}


const TILE = {
  width: 8, height: 8,
  bitmap: Array.from({ length: 64 }, (_, i) => ((i % 8) * 3 + Math.floor(i / 8) * 5) % 7 < 3 ? 1 : 0)
};
const tileBit = (x, y) => !!TILE.bitmap[(y % 8) * 8 + (x % 8)];
PatternService._currentPattern = { name: 'test' };
PatternService._currentPatternData = TILE;

const layer = () => LayerManager.getCurrentLayer();
const W = () => ZX_SPECTRUM.WIDTH, H = () => ZX_SPECTRUM.HEIGHT;
const brush = ToolManager.getTool(TOOLS.BRUSH), fillTool = ToolManager.getTool(TOOLS.FILL);
/** The picture under test: one ink column in four, coloured ink 1 on paper 6, bright. */
const art = (x) => x % 4 === 0;
function paintArt(l = layer()) {
  for (let cy = 0; cy < ZX_SPECTRUM.GRID_ROWS; cy++) for (let cx = 0; cx < ZX_SPECTRUM.GRID_COLS; cx++) {
    const c = l.getCell(cx, cy);
    if (c.indices) {
      for (let i = 0; i < c.indices.length; i++) c.indices[i] = 40 + (i % 7);
    } else {
      c.pixels.fill(0x88);
      if (c.pixelsB) { c.pixelsB.fill(0x88); Object.assign(c, { inkB: 1, paperB: 6, brightB: true, flashB: false }); }
      Object.assign(c, { ink: 1, paper: 6, bright: true, flash: false });
    }
    c.altered = true;
  }
}
function scene(modeId = 'standard_ula') {
  enter(modeId);
  if (ColorManager.hasCellAttributes()) resetColours();     // ink 2, paper 5, not bright
  brush.setUsePattern(false);
  brush.setFadeBrushType('round');
  fillTool.setUsePattern(true);
  fillTool.setContiguous(true);
  paintArt();
}
const click = (t, x, y, over) => { t.onPointerDown(x, y, ev(over)); t.onPointerUp(x, y, ev(over)); };
const TOOLS_UNDER_TEST = {
  round:   () => { brush.setBrushType('round'); brush.setUsePattern(true); brush.setSize(16); click(brush, 60, 60); },
  square:  () => { brush.setBrushType('square'); brush.setUsePattern(true); brush.setSize(16); click(brush, 60, 60); },
  pattern: () => { brush.setBrushType('pattern'); brush.setSize(16); click(brush, 60, 60); },
  'size 1': () => { brush.setBrushType('round'); brush.setUsePattern(true); brush.setSize(1);
    brush.onPointerDown(56, 60, ev()); brush.onPointerMove(72, 60, ev()); brush.onPointerUp(72, 60, ev()); },
  fade:    () => { brush.setBrushType('fade'); brush.setFadeBrushType('pattern'); brush.setSize(16); click(brush, 60, 60); },
  fill:    () => { click(fillTool, 61, 60); },              // the paper strip, columns 61 to 63
  'fill everywhere': () => { fillTool.setContiguous(false); click(fillTool, 61, 60); },
  'Apply to Canvas': () => { PatternService.applyToSelection(); }
};
const readBits = () => {
  const out = new Uint8Array(W() * H());
  for (let y = 0; y < H(); y++) for (let x = 0; x < W(); x++) out[y * W() + x] = layer().getPixelState(x, y) ? 1 : 0;
  return out;
};

// -- 1 and 2. Every tool, classic screen --------------------------------------
for (const [name, run] of Object.entries(TOOLS_UNDER_TEST)) {
  scene();
  StateManager.setPatternKeepBackground(true);
  const before = readBits();
  run();
  const after = readBits();
  let lost = 0, stray = 0, added = 0;
  const inked = new Set();
  for (let i = 0; i < after.length; i++) {
    const x = i % W(), y = Math.floor(i / W());
    if (before[i] && !after[i]) lost++;
    if (!before[i] && after[i]) { added++; if (!tileBit(x, y)) stray++; inked.add(Math.floor(y / 8) * 32 + Math.floor(x / 8)); }
  }
  check(`${name}: adds the pattern's ink pixels and removes nothing`, added > 0 && lost === 0 && stray === 0, `added ${added}, lost ${lost}, stray ${stray}`);
  let kept = true, ink = true;
  for (let cy = 0; cy < 24; cy++) for (let cx = 0; cx < 32; cx++) {
    const c = layer().getCell(cx, cy);
    if (c.paper !== 6 || c.bright !== true || c.flash !== false) kept = false;
    if (inked.has(cy * 32 + cx) && c.ink !== 2) ink = false;
  }
  check(`${name}: every cell keeps its Paper, Bright and Flash`, kept);
  check(`${name}: the cells it inks take the chosen Ink`, ink);

  scene();
  StateManager.setPatternKeepBackground(false);
  run();
  const c = layer().getCell(7, 7), off = readBits();
  if (!name.startsWith('fill')) {
    // y = 60 is under every one of these strokes
    let cleared = true;
    for (let x = 56; x < 64; x++) if (!!off[60 * W() + x] !== tileBit(x, 60)) cleared = false;
    check(`${name}: off, the gaps are cleared as before`, cleared);
  }
  check(`${name}: off, the cell takes all four colours as before`, c.ink === 2 && c.paper === 5 && c.bright === false);
}

// -- 3. Upper layers ----------------------------------------------------------
scene();
LayerManager.addLayer('Top', false);
LayerManager.setCurrentLayer(LayerManager.layers.length - 1);
StateManager.setPatternKeepBackground(true);
TOOLS_UNDER_TEST.pattern();
{
  const shown = LayerManager.previewCellData(7, 7, null, null, null);
  let ok = true;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const bit = (shown.pixels[y] >> (7 - x)) & 1;
    if (!!bit !== (art(x) || tileBit(56 + x, 56 + y))) ok = false;
  }
  check('on a layer above, the picture below still shows through the gaps', ok);
  check('...on its own Paper and Bright', shown.attrs.paper === 6 && shown.attrs.bright === true && shown.attrs.ink === 2, JSON.stringify(shown.attrs));
}

// -- Indexed: every pixel has its own colour, so nothing else changes at all --
scene('layer2_256');
{
  const at0 = Array.from(layer().getCell(7, 7).indices);
  const ink = ColorManager.getIndexedInk();
  TOOLS_UNDER_TEST.pattern();
  const now = layer().getCell(7, 7).indices;
  check('Layer 2: ink on the pattern\'s pixels, every gap keeps its own colour',
    now.every((v, i) => v === (tileBit(56 + i % 8, 56 + Math.floor(i / 8)) ? ink : at0[i])));
}

// -- GigaScreen: both screens keep theirs --------------------------------------
{
  const giga = Object.values(SCREEN_MODES).find(m => m.screens === 2);
  scene(giga.id);
  TOOLS_UNDER_TEST.pattern();
  const c = layer().getCell(7, 7);
  let ok = true;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    if (tileBit(56 + x, 56 + y)) continue;
    for (const plane of [c.pixels, c.pixelsB]) if (!!((plane[y] >> (7 - x)) & 1) !== art(x)) ok = false;
  }
  check('GigaScreen: the gaps are untouched on both screens', ok);
  check('GigaScreen: both screens keep their Paper and Bright',
    c.paper === 6 && c.paperB === 6 && c.bright === true && c.brightB === true, `${c.paper} ${c.paperB} ${c.bright} ${c.brightB}`);
}

// -- Draw modes ----------------------------------------------------------------
scene();
StateManager.setDrawMode('xor');
TOOLS_UNDER_TEST.pattern();
{
  let ok = true;
  for (let y = 56; y < 64; y++) for (let x = 56; x < 64; x++) if (!!layer().getPixelState(x, y) !== (art(x) !== tileBit(x, y))) ok = false;
  const c = layer().getCell(7, 7);
  check('XOR: toggles the pattern\'s pixels only, Paper kept', ok && c.paper === 6 && c.bright === true);
}
scene();
StateManager.setDrawMode('paper');
TOOLS_UNDER_TEST.pattern();
check('Paper Recolour still recolours: colours are all it writes', layer().getCell(7, 7).paper === 5 && layer().getCell(7, 7).ink === 1);
StateManager.setDrawMode('normal');

// -- 4. What it must not touch ---------------------------------------------------
scene();
brush.setBrushType('square'); brush.setUsePattern(true); brush.setSize(16);
click(brush, 60, 60, { button: 2, buttons: 2 });
check('the right button clears the whole nib and colours the cell, as always',
  layer().getCell(7, 7).pixels.every(b => b === 0) && layer().getCell(7, 7).paper === 5);
scene();
brush.setBrushType('square'); brush.setUsePattern(false); brush.setSize(16);
click(brush, 60, 60);
check('a brush without a pattern paints as always',
  layer().getCell(7, 7).pixels.every(b => b === 255) && layer().getCell(7, 7).paper === 5);

// -- 5. The mark ------------------------------------------------------------------
scene();
brush.setBrushType('square'); brush.setUsePattern(true); brush.setSize(8);
{
  const pixels = BrushEngine.getFootprint(60, 60);
  const colours = PixelDrawRoutine.markColours(brush, pixels, { centre: { x: 60, y: 60 } });
  const promised = pixels.map(p => colours(p.x, p.y));
  const was = LayerManager.previewCellColours(7, 7, null, null).map(c => c.join());
  click(brush, 60, 60);
  const is = LayerManager.previewCellColours(7, 7, null, null).map(c => c.join());
  check('the hover mark shows exactly what the click leaves', pixels.every((p, i) => {
    const k = (p.y % 8) * 8 + (p.x % 8);
    return promised[i] === (was[k] === is[k] ? null : `rgb(${is[k]})`);
  }));
}

// -- One setting ---------------------------------------------------------------------
fillTool.setKeepBackground(false);
check('switching it on one tool switches it on every tool', brush.getKeepBackground() === false);
brush.setKeepBackground(true);
check('...both ways', fillTool.getKeepBackground() === true);

summary();
