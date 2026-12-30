## Patterns and dithering

A cell holding two colours has no mid-tone. To suggest one you interleave the
two colours you have and let the eye blend them, and the pattern library exists
to give you tiles that do that at known strengths.

To use one, switch on **Use pattern** in a tool that offers it - the fill and
the Brush both do - and pick a tile from the pattern panel. The Pattern tool
always draws with one. The panel stays open while the option is on. The Fade tool can
fade a pattern too: set its **Fade Brush** to Pattern.

**Use pattern on the Brush.** The round and square Brush can uncover a pattern instead of painting solid. Tick **Use pattern** in its options and the Pattern Library panel opens. The pattern stays fixed to the picture, as if it already lay underneath, so separate and overlapping strokes join without a seam. It replaces what was there, except in the XOR modes, which leave the gaps of the pattern alone. The right button clears as usual. Until you choose a tile the Brush paints solid.

**Keep background.** While a tool draws with a pattern, its options also offer **Keep background**. Tick it and the pattern is drawn over your picture: only its ink pixels are added, and the gaps leave what is there alone. It is one setting for the Brush, Pattern, Fade and Fill tools and for Apply to Canvas. Each cell keeps its own Paper, Bright and Flash. A cell can hold only one Ink, though, so ink already in a cell the pattern touches changes to the pattern's Ink, and the pattern takes that cell's Bright. The modes with a colour for every pixel have no such limit.

The tiles named `density-NN` are generated, and the number is the actual
proportion of ink pixels in the tile: `density-25` has ink in a quarter of its pixels. The halftone and
noise families cover the same range of greys with a different texture, so you
can change how a shade looks without changing how dark it is.

You can also draw your own tiles in the Pattern Creator and keep them in your
own library alongside these.

**From picture.** The **From picture...** button in the pattern panel makes a fill from a picture file (PNG, JPG, GIF or BMP). A dialog shows the tile as it will repeat and offers Brightness, Contrast, Scaling, Tile size (8, 16 or 32 pixels square) and the same 31 Dither methods as the importer; the default is Floyd-Steinberg. **No dithering**, at the top of the list, makes a plain black-and-white split with no dots. The dark parts of the picture become ink pixels. OK adds the tile to your own library under the file's name - a second file with the same name becomes "name 2" and never replaces the first - and makes it the current pattern, ready for the fill and the pattern brush.

{{patterns}}
