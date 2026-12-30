'use strict';
(function() {

/**
 * GifReader - every frame of a GIF, as the whole picture shown at that moment.
 *
 * The browser's own decoder hands over the first frame only, and the one API that gives the rest (ImageDecoder) is not in
 * every browser, so this reads the file itself, from the published GIF89a specification. Pure byte work, Node-testable.
 *
 * A GIF frame usually stores only the rectangle that changed, with see-through pixels where nothing did, and says what
 * happens to that rectangle before the next frame (its disposal). frame(i) plays that out and returns the full picture.
 * Frames depend on the ones before, so going forward costs one frame; going back restarts from a saved picture
 * (_checkpoints) or the beginning.
 */

/** [A] Memory for saved pictures that make going back in a long GIF quick: 64 MB. More would only be quicker still. */
const CHECKPOINT_BYTES = 64 * 1024 * 1024;
/** [A] The largest GIF read frame by frame, in pixels (4096 x 4096, 64 MB a picture [C: x 4 bytes]). A bigger one opens as its first frame. */
const MAX_PIXELS = 4096 * 4096;
/** [M] Browsers show a frame that asks for 0 or 1 hundredths of a second for 10 (Chrome 159, 2026-12-29: 31 such frames timed on a page). */
const FAST_DELAY_CS = 10;
/** [P] GIF89a: LZW codes are at most 12 bits. */
const MAX_CODES = 4096;

class GifReaderClass {
  /**
   * @param {ArrayBuffer|Uint8Array} buffer - a GIF file
   * @returns {?GifReaderClass} null if this is not a GIF whose frames can be read
   */
  static read(buffer) {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    const reader = new GifReaderClass(bytes);
    try {
      reader._scan();
    } catch (error) {
      return null;
    }
    return reader.frames.length ? reader : null;
  }

  /** @private use GifReaderClass.read */
  constructor(bytes) {
    this.bytes = bytes;
    this.width = 0;
    this.height = 0;
    /** @type {Array<{x:number,y:number,w:number,h:number,delayCs:number,disposal:number,transparent:number,interlaced:boolean,table:number,colours:number,data:number}>} */
    this.frames = [];
    this._screen = null;       // the picture as drawn so far, RGBA
    this._at = -1;             // the frame it shows
    this._saved = null;        // what disposal 3 puts back
    this._checkpoints = new Map();
  }

  get count() { return this.frames.length; }

  // -- The file's structure ----------------------------------------------------

  /** Find every frame without unpacking any. A file cut short keeps the frames that are there. @private */
  _scan() {
    const b = this.bytes;
    const u16 = (o) => b[o] | (b[o + 1] << 8);
    const head = String.fromCharCode(...b.subarray(0, 6));
    if (head !== 'GIF89a' && head !== 'GIF87a') return;
    this.width = u16(6);
    this.height = u16(8);
    if (!this.width || !this.height || this.width * this.height > MAX_PIXELS) return;
    let pos = 13;
    let globalTable = -1, globalColours = 0;
    if (b[10] & 0x80) {
      globalTable = pos;
      globalColours = 2 << (b[10] & 7);
      pos += globalColours * 3;
    }
    const skipBlocks = () => {
      while (pos < b.length && b[pos]) pos += b[pos] + 1;
      pos++;
    };
    let control = null;
    while (pos < b.length) {
      const kind = b[pos++];
      if (kind === 0x3B) break;                      // trailer
      if (kind === 0x21) {                           // extension
        const label = b[pos++];
        if (label === 0xF9 && b[pos] >= 4) {
          const flags = b[pos + 1];
          control = { delayCs: u16(pos + 2), disposal: (flags >> 2) & 7, transparent: flags & 1 ? b[pos + 4] : -1 };
        }
        skipBlocks();
        continue;
      }
      if (kind !== 0x2C) break;                      // not a GIF block: keep what was found
      if (pos + 10 > b.length) break;
      const flags = b[pos + 8];
      const frame = {
        x: u16(pos), y: u16(pos + 2), w: u16(pos + 4), h: u16(pos + 6),
        delayCs: 0, disposal: 0, transparent: -1, ...control,
        interlaced: (flags & 0x40) !== 0, table: globalTable, colours: globalColours, data: 0
      };
      if (frame.delayCs <= 1) frame.delayCs = FAST_DELAY_CS;
      control = null;
      pos += 9;
      if (flags & 0x80) {
        frame.table = pos;
        frame.colours = 2 << (flags & 7);
        pos += frame.colours * 3;
      }
      if (pos >= b.length) break;
      frame.data = pos++;
      skipBlocks();
      this.frames.push(frame);
    }
  }

  /**
   * Each frame's time in Spectrum frames of 1/50 s, at least one. The rounding is carried from frame to frame, so the
   * whole animation keeps its length: 3, 3, 3, 3 hundredths become 2, 1, 2, 1 ticks.
   * @returns {number[]}
   */
  delayTicks() {
    let end = 0, ticks = 0;
    return this.frames.map((f) => {
      end += f.delayCs;
      const n = Math.max(1, Math.round(end / 2) - ticks);
      ticks += n;
      return n;
    });
  }

  /** The whole animation's length in seconds. */
  get seconds() { return this.frames.reduce((sum, f) => sum + f.delayCs, 0) / 100; }

  // -- The pictures --------------------------------------------------------------

  /**
   * The whole picture at frame `index`. The array is the reader's own and changes with the next call: copy it to keep it.
   * @param {number} index
   * @returns {Uint8ClampedArray} RGBA, width x height; alpha 0 where nothing has been drawn
   */
  frame(index) {
    const i = Helpers.clamp(index | 0, 0, this.frames.length - 1);
    if (i < this._at || this._at < 0) this._rewind(i);
    while (this._at < i) this._step();
    return this._screen;
  }

  /** Back to the latest saved picture at or before frame i, or to an empty screen. @private */
  _rewind(i) {
    let from = -1;
    for (const k of this._checkpoints.keys()) if (k <= i && k > from) from = k;
    if (from >= 0) {
      const c = this._checkpoints.get(from);
      this._screen = c.screen.slice();
      this._saved = c.saved;
    } else {
      this._screen = new Uint8ClampedArray(this.width * this.height * 4);
      this._saved = null;
    }
    this._at = from;
  }

  /** Clear up after the frame shown and draw the next. @private */
  _step() {
    const last = this.frames[this._at];
    if (last && last.disposal === 2) this._clear(last);
    if (last && last.disposal === 3 && this._saved) {
      this._screen = this._saved;
    }
    this._saved = null;
    const i = this._at + 1;
    const f = this.frames[i];
    if (f.disposal === 3) this._saved = this._screen.slice();
    this._draw(f);
    this._at = i;

    const slots = Math.floor(CHECKPOINT_BYTES / this._screen.length);
    const every = slots ? Math.ceil(this.frames.length / slots) : Infinity;
    // A frame that puts the old picture back would need two pictures kept: the next one serves as well
    if (i % Math.max(8, every) === 0 && i > 0 && !this._saved && !this._checkpoints.has(i)) {
      this._checkpoints.set(i, { screen: this._screen.slice(), saved: null });
    }
  }

  /** The part of a frame's rectangle that is on the screen. @private */
  _clip(f) {
    return { x1: Math.min(this.width, f.x + f.w), y1: Math.min(this.height, f.y + f.h) };
  }

  /** @private */
  _clear(f) {
    const { x1, y1 } = this._clip(f);
    if (x1 <= f.x) return;
    for (let y = f.y; y < y1; y++) this._screen.fill(0, (y * this.width + f.x) * 4, (y * this.width + x1) * 4);
  }

  /** @private */
  _draw(f) {
    if (f.table < 0 || !f.w || !f.h || f.w * f.h > MAX_PIXELS) return;
    const pixels = this._unpack(f);
    const { x1, y1 } = this._clip(f);
    const b = this.bytes, out = this._screen;
    // Interlaced rows are stored in four passes: every 8th from 0, every 8th from 4, every 4th from 2, every 2nd from 1
    const rows = [];
    for (const [start, step] of f.interlaced ? [[0, 8], [4, 8], [2, 4], [1, 2]] : [[0, 1]]) {
      for (let y = start; y < f.h; y += step) rows.push(y);
    }
    for (let r = 0; r < f.h; r++) {
      const y = f.y + rows[r];
      if (y >= y1) continue;
      for (let x = f.x, s = r * f.w, o = (y * this.width + f.x) * 4; x < x1; x++, s++, o += 4) {
        if (s >= pixels.length) return;              // the data stopped early
        const c = pixels[s];
        if (c === f.transparent || c >= f.colours) continue;
        const t = f.table + c * 3;
        out[o] = b[t]; out[o + 1] = b[t + 1]; out[o + 2] = b[t + 2]; out[o + 3] = 255;
      }
    }
  }

  /**
   * Unpack one frame's LZW data (GIF89a appendix F). Every code stands for the string of an earlier code plus one more
   * colour, so a string is kept as (earlier code, last colour, length) and written from its end backwards.
   * @returns {Uint8Array} colour numbers in stored order; shorter than the frame if the data is damaged or cut short
   * @private
   */
  _unpack(f) {
    const b = this.bytes;
    const total = f.w * f.h;
    const out = new Uint8Array(total);
    const literalBits = b[f.data];
    if (literalBits < 1 || literalBits > 8) return out.subarray(0, 0);
    const clear = 1 << literalBits, end = clear + 1;
    const earlier = new Uint16Array(MAX_CODES), lastColour = new Uint8Array(MAX_CODES), length = new Uint16Array(MAX_CODES);
    for (let c = 0; c < clear; c++) { lastColour[c] = c; length[c] = 1; }

    let pos = f.data + 1, left = b[pos++] || 0;      // the data comes in blocks, each led by its size
    let bits = 0, held = 0;
    let size = literalBits + 1, next = end + 1, before = -1, n = 0;
    while (n < total) {
      while (held < size) {
        if (!left || pos >= b.length) return out.subarray(0, n);
        bits |= b[pos++] << held;
        held += 8;
        if (--left === 0) left = b[pos++] || 0;
      }
      const code = bits & ((1 << size) - 1);
      bits >>>= size;
      held -= size;
      if (code === end) break;
      if (code === clear) {
        size = literalBits + 1;
        next = end + 1;
        before = -1;
        continue;
      }
      // A code one past the newest is the string before it plus that string's own first colour
      const fresh = code === next && before >= 0;
      if (code > next || (code === next && !fresh)) break;
      let c = fresh ? before : code;
      const len = length[c];
      for (let o = n + len - 1; o >= n; o--) {
        if (o < total) out[o] = lastColour[c];
        if (o > n) c = earlier[c];
      }
      const first = lastColour[c];
      n += len;
      if (fresh && n < total) out[n] = first;
      if (fresh) n++;
      if (before >= 0 && next < MAX_CODES) {
        earlier[next] = before;
        lastColour[next] = first;
        length[next] = length[before] + 1;
        next++;
        if (next === 1 << size && size < 12) size++;
      }
      before = code;
    }
    return out.subarray(0, Math.min(n, total));
  }
}

window.GifReader = GifReaderClass;

Logger.debug('GifReader', 'GIF frame reader loaded');

})(); // End IIFE
