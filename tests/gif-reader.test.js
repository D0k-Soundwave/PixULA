'use strict';
/**
 * GifReader - every frame of a GIF as the whole picture: changed rectangles, see-through pixels, the disposals, interlaced
 * rows, delays, and damaged files. The files are written by hand here (and by GIFFormat.encode), so what each frame must show
 * is known. tests/browser/gif-frames.spec.js checks the same reader against the browser's own decoder.
 */
const { installStubs, loadModule, check, summary } = require('./helpers/zx-stubs');
const { gif } = require('./helpers/gif-builder');

installStubs({ SCRFormat: { export: () => new Uint8Array(6912) } });
loadModule('js/utils/helpers.js');
loadModule('js/io/gif-format.js');
loadModule('js/io/gif-reader.js');

const PAL = [[0, 0, 0], [255, 0, 0], [0, 255, 0], [0, 0, 255]];
const NAMES = { '0,0,0,255': 'k', '255,0,0,255': 'r', '0,255,0,255': 'g', '0,0,255,255': 'b', '0,0,0,0': '.' };
/** A frame as text, one letter a pixel, rows parted by a slash. */
const seen = (reader, i) => {
  const d = reader.frame(i), rows = [];
  for (let y = 0; y < reader.height; y++) {
    let s = '';
    for (let x = 0; x < reader.width; x++) {
      const o = (y * reader.width + x) * 4;
      s += NAMES[[d[o], d[o + 1], d[o + 2], d[o + 3]].join()] || '?';
    }
    rows.push(s);
  }
  return rows.join('/');
};
const full = (c) => ({ x: 0, y: 0, w: 4, h: 2, pixels: Array(8).fill(c) });

// -- Changed rectangles and see-through pixels
let r = GifReader.read(gif(4, 2, PAL, [
  { ...full(1), delay: 10 },
  { x: 1, y: 0, w: 2, h: 2, pixels: [2, 3, 3, 2], transparent: 3, delay: 20 },
  { x: 3, y: 1, w: 1, h: 1, pixels: [0], delay: 30 }
]));
check('three frames are found', r && r.count === 3 && r.width === 4 && r.height === 2);
check('frame 1 is the whole picture', seen(r, 0) === 'rrrr/rrrr');
check('frame 2 changes only its rectangle, and see-through pixels keep what was there', seen(r, 1) === 'rgrr/rrgr', seen(r, 1));
check('frame 3 builds on frame 2', seen(r, 2) === 'rgrr/rrgk', seen(r, 2));
check('going back gives the same pictures again', seen(r, 0) === 'rrrr/rrrr' && seen(r, 1) === 'rgrr/rrgr');

// -- What happens to a frame before the next
const dot = (c, disposal) => ({ x: 1, y: 0, w: 1, h: 1, pixels: [c], disposal, delay: 10 });
r = GifReader.read(gif(4, 2, PAL, [{ ...full(1), delay: 10 }, dot(2, 2), dot(3, 3), { x: 0, y: 1, w: 1, h: 1, pixels: [2], delay: 10 }]));
check('a frame is shown before it is cleared', seen(r, 1) === 'rgrr/rrrr', seen(r, 1));
check('disposal 2 leaves the rectangle empty', seen(r, 2) === 'rbrr/rrrr' && seen(r, 3)[1] === '.', seen(r, 3));
check('disposal 3 puts back what was there before', seen(r, 3) === 'r.rr/grrr', seen(r, 3));
check('and the order asked for does not matter', seen(r, 2) === 'rbrr/rrrr' && seen(r, 3) === 'r.rr/grrr');

// -- Interlaced rows, a palette of the frame's own, a rectangle past the edge
const rows = Array.from({ length: 10 }, (_, y) => y % 4);
r = GifReader.read(gif(1, 10, PAL, [{ x: 0, y: 0, w: 1, h: 10, pixels: rows, interlaced: true }]));
check('interlaced rows land in their places', seen(r, 0) === 'k/r/g/b/k/r/g/b/k/r', seen(r, 0));
r = GifReader.read(gif(2, 2, PAL, [{ x: 0, y: 0, w: 2, h: 2, pixels: [0, 1, 1, 0], palette: [[0, 0, 255], [0, 255, 0]] }]));
check('a frame can have its own colours', seen(r, 0) === 'bg/gb', seen(r, 0));
r = GifReader.read(gif(2, 2, PAL, [{ x: 1, y: 1, w: 3, h: 3, pixels: Array(9).fill(1), disposal: 2 }, { x: 0, y: 0, w: 1, h: 1, pixels: [2] }]));
check('a frame reaching past the edge is cut there', seen(r, 0) === '../.r' && seen(r, 1) === 'g./..', seen(r, 0));

// -- Time
r = GifReader.read(gif(4, 2, PAL, [3, 3, 3, 3].map((delay) => ({ ...full(1), delay }))));
check('odd delays keep the animation its length', r.delayTicks().join() === '2,1,2,1', r.delayTicks().join());
r = GifReader.read(gif(4, 2, PAL, [0, 1, 2, 10, 65535].map((delay) => ({ ...full(1), delay }))));
check('0 and 1 hundredths play as a tenth of a second, as browsers do', r.delayTicks().join() === '5,5,1,5,32768',
  r.delayTicks().join());

// -- Long data: the code table fills, and PixULA's own files read back
const W = 256, H = 192, noise = new Uint8Array(W * H);
let seed = 7;
for (let i = 0; i < noise.length; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; noise[i] = (seed >> 16) & 15; }
const flat = new Uint8Array(W * H).fill(5);
const pal16 = Array.from({ length: 16 }, (_, i) => [i * 16, 255 - i * 16, i]);
r = GifReader.read(GIFFormat.encode({ width: W, height: H, palette: pal16, frames: [{ indices: noise, delayCs: 6 }, { indices: flat, delayCs: 8 }] }));
const same = (i, idx) => { const d = r.frame(i); return idx.every((c, p) => d[p * 4] === pal16[c][0] && d[p * 4 + 1] === pal16[c][1] && d[p * 4 + 3] === 255); };
check('a noisy screen PixULA saved reads back pixel for pixel', same(0, noise));
check('and a one-colour one', same(1, flat));
check('with its delays', r.delayTicks().join() === '3,4');

// -- Many frames, asked for in any order
const many = Array.from({ length: 60 }, (_, i) => ({ x: i % 4, y: (i >> 2) % 2, w: 1, h: 1, pixels: [i % 4], disposal: [1, 2, 3][i % 3], delay: 4 }));
const bytes = gif(4, 2, PAL, many);
const forward = GifReader.read(bytes), any = GifReader.read(bytes);
const expected = many.map((_, i) => seen(forward, i));
check('60 frames asked for in a jumbled order are the same as in order',
  many.every((_, k) => { const i = (k * 37) % 60; return seen(any, i) === expected[i]; }));

// -- Files that are damaged, or not GIFs
const good = gif(4, 2, PAL, [{ ...full(1), delay: 5 }, { ...full(2), delay: 5 }]);
check('a file cut inside its last frame still gives the first', (() => { const x = GifReader.read(good.subarray(0, good.length - 6)); return x && seen(x, 0) === 'rrrr/rrrr'; })());
let threw = 0;
for (let i = 0; i < good.length; i++) {
  for (const v of [0, 255, good[i] ^ 0x10]) {
    const bad = good.slice(); bad[i] = v;
    try { const x = GifReader.read(bad); if (x) for (let k = 0; k < x.count; k++) x.frame(k); } catch (e) { threw++; }
  }
  try { const x = GifReader.read(good.subarray(0, i)); if (x) for (let k = 0; k < x.count; k++) x.frame(k); } catch (e) { threw++; }
}
check('no damaged byte makes the reader throw', threw === 0, String(threw));
check('something that is not a GIF is refused', GifReader.read(new Uint8Array(100)) === null && GifReader.read(new Uint8Array(0)) === null);

summary();
