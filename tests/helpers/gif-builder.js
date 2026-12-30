'use strict';
/**
 * Writes small GIF89a files by hand for tests: frames that are rectangles, with see-through pixels, disposals, interlacing and
 * palettes of their own - things PixULA's own encoder never writes.
 */

/** Pack colour numbers with codes of one size: a clear code often enough that the size never has to grow. */
function pack(pixels, bits) {
  const clear = 1 << bits, size = bits + 1, out = [];
  let cur = 0, held = 0;
  const put = (code) => { cur |= code << held; held += size; while (held >= 8) { out.push(cur & 255); cur >>= 8; held -= 8; } };
  put(clear);
  pixels.forEach((p, i) => { if (i && i % (clear - 2) === 0) put(clear); put(p); });
  put(clear + 1);
  if (held) out.push(cur & 255);
  return out;
}

/**
 * @param {number} width
 * @param {number} height
 * @param {number[][]} palette - RGB triples, 2, 4, 8 ... of them
 * @param {Array<{x:number,y:number,w:number,h:number,pixels:number[],delay?:number,disposal?:number,transparent?:number,
 *   interlaced?:boolean,palette?:number[][]}>} frames - pixels in reading order
 * @returns {Uint8Array}
 */
function gif(width, height, palette, frames) {
  const out = [...Buffer.from('GIF89a')];
  const u16 = (v) => out.push(v & 255, v >> 8);
  const bitsOf = (p) => Math.round(Math.log2(p.length));
  u16(width); u16(height);
  out.push(0x80 | (bitsOf(palette) - 1), 0, 0, ...palette.flat());
  for (const f of frames) {
    out.push(0x21, 0xF9, 4, ((f.disposal || 0) << 2) | (f.transparent === undefined ? 0 : 1));
    u16(f.delay === undefined ? 10 : f.delay);
    out.push(f.transparent || 0, 0, 0x2C);
    u16(f.x); u16(f.y); u16(f.w); u16(f.h);
    out.push((f.palette ? 0x80 | (bitsOf(f.palette) - 1) : 0) | (f.interlaced ? 0x40 : 0));
    if (f.palette) out.push(...f.palette.flat());
    let pixels = f.pixels;
    if (f.interlaced) {
      const order = [];
      for (const [s, d] of [[0, 8], [4, 8], [2, 4], [1, 2]]) for (let y = s; y < f.h; y += d) order.push(y);
      pixels = order.flatMap((y) => f.pixels.slice(y * f.w, (y + 1) * f.w));
    }
    const bits = Math.max(2, bitsOf(f.palette || palette));
    const data = pack(pixels, bits);
    out.push(bits);
    for (let i = 0; i < data.length; i += 255) { const part = data.slice(i, i + 255); out.push(part.length, ...part); }
    out.push(0);
  }
  out.push(0x3B);
  return Uint8Array.from(out);
}

module.exports = { gif };
