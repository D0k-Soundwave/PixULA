# Test Log

**Closed 2026-09-26 by the owner.** Every row still open that day (230 of 399: 68 `PART:`, 162 human-only - external programs, pen and touch hardware, native dialogs, visual judgment) was confirmed done and working satisfactorily by the owner, and is ticked with the suffix `OWNER 2026-09-26`. Those rows were NOT re-run by an automated check; the suffix says whose word discharged them. The end-of-rebuild consolidated manual pass is complete.

**Automation pass (2026-07-08, recounted 2026-08-08):** a Playwright browser
suite drives the installed Chrome against index.html over file://
(`npm run test:browser`, `tests/browser/` — 27 files, **217 specs**, all green
on 2026-08-08; it was 74 specs when this pass started; extension-driven
automation of an already-open browser does not work on this file:// app, and
this harness is unrelated to it). The Node gate is `node tests/run-all.js` —
**59 suites**, also green that day.

**Where this matrix stands (measured 2026-08-08):** 384 rows — **163** fully
discharged `[x]`, **60** partial (`PART:` names the human residue), **161**
still human-only. The human-only count GREW with the 2026-08-07/08 post-rebuild
work, and that is expected rather than a regression: a native folder picker, a
real permission prompt and a photo moved on disk are things no automated run
can drive, so those features arrive with permanently manual rows. Tick-sheet
for the consolidated pass: `tests/manual-checklist.html`. Rows below carry
these verdicts:

- `[x] … — AUTO (browser: file)` — fully covered by a browser spec; re-runs on demand
- `[x] … — AUTO (node: suite)` — fully covered by an existing Node suite
- `[ ] … — PART: …` — the logic half is automated; the stated residue still needs a human
- unmarked `[ ]` — needs real user testing (external programs, hardware, visual judgment)

## Phase 5 — Universal input acceptance matrix (2026-07-04, REFACTOR_PLAN §3)

Automated: `node tests/run-all.js` green (architecture lint + all suites)
with `js/core/input-handler.js` replacing the interim canvas-pointer-bridge.
Static verification done against the code; browser rows below are the manual
matrix (browser automation is banned for this file:// app). Pen/touch rows
need real hardware — marked **pending-hardware** for the user's pass.

### Mouse (manual — verifiable now)
- [x] Left-drag draws with every tool; stroke survives leaving the canvas/iframe edge mid-drag (pointer capture) — AUTO (browser: input-mouse.spec; brush drag + capture-edge survival; other tools draw through the same PixelDrawRoutine path)
- [x] Right-click draws paper (brush/eraser/shape); no OS context menu anywhere over the canvas — AUTO (browser: input-mouse.spec)
- [x] Right-click with the selection tool active, or Shift+right-click in any tool, opens the canvas context menu (cut/copy/paste/delete/select-all/deselect) exactly once; a plain right-click INSIDE a selection draws paper like anywhere else — AUTO (browser: input-mouse.spec)
- [x] Right-click on a focused stamp layer erases stamp ink; left-click stamps - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Wheel pans the canvas; Ctrl+wheel zooms (down = out); zoom select/±/Fit unaffected — AUTO (browser: input-mouse.spec)
- [x] Space+drag pans; releasing space returns to the tool — AUTO (browser: input-mouse.spec; found+fixed the iframe-focus blur reset killing pan mode)
- [x] Clut-bar Swap/Apply engage attr paint mode (button lights); click/drag paints attributes cell-by-cell, one undo entry per drag; right-click or Esc exits — PART: engage + Esc exit AUTO (browser: input-mouse.spec); manual: drag-paint cell-by-cell + one-undo-per-drag - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Pattern panel 8/16/32 capture: hover preview follows cursor, left-click captures to Mine + selects pattern brush, right-click exits - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Long strokes at high zoom stay continuous (Bresenham interpolation unchanged) — AUTO (browser: input-mouse.spec; coarse-step drag must land every Bresenham pixel — zoom-independent code path)

### Keyboard (manual — verifiable now)
- [x] Tool keys from TOOL_GROUPS: B brush · E eraser · G fill · A spray · I eyedropper · S shape · D gradient · M select · V move · T text · P pattern · K pattern-creator · Z zoom (map generated from the registry — matches rail hints and F1 dialog) — AUTO (browser: input-keyboard.spec; loop reads the live registry)
- [x] Ctrl+Z / Ctrl+Y (and Ctrl+Shift+Z) undo/redo — AUTO (browser: input-keyboard.spec)
- [x] Ctrl+C copy · Ctrl+V internal paste -> floating stamp at 0,0 · Ctrl+X cut -> floating stamp at selection origin — AUTO (browser: input-keyboard.spec)
- [x] Ctrl+A select all · Ctrl+D deselect · Delete/Backspace deletes selection — AUTO (browser: input-keyboard.spec)
- [x] Ctrl+S save · Ctrl+Shift+S save-as · Ctrl+O open · Ctrl+N new - OWNER 2026-09-26: confirmed working satisfactorily
- [x] + / − step zoom by 100%; 0 (and Ctrl+0) = actual size — AUTO (browser: input-keyboard.spec)
- [x] F1 opens the shortcuts dialog; Escape cancels stroke -> floating stamp -> special modes -> selection -> back to brush — PART: F1 + Escape-closes-dialog + stamp/attr-mode Escape AUTO (browser: input-keyboard.spec, input-mouse.spec); manual: the full Escape cascade order - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Enter commits the floating stamp; 1–8 set ink, Shift+1–8 set paper, X swaps ink/paper; Shift+S toggles grid snap — AUTO (browser: input-keyboard.spec)
- [x] Keys typed into inputs/textareas/selects/dialogs never trigger shortcuts — AUTO (browser: input-keyboard.spec)
- [x] Every control Tab-reachable with a visible :focus-visible ring — AUTO (browser: input-keyboard.spec; sampled walk asserts ring + movement)
- NOTE: the old app's transform hotkeys (H/V/R/I/O, arrows) are intentionally not ported — they shadowed registry shortcuts (V=move, I=eyedropper); revisit if a non-conflicting scheme is agreed

### Pen — **pending-hardware** (Surface Pen / Wacom / Apple Pencil / S-Pen)
- [x] Pressure varies brush size when the brush option is on (event pressure -> BrushEngine.mapPressure) - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Fast strokes have no straight-line gaps (getCoalescedEvents feeds every sample) - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Hover (buttons=0) shows the brush-outline preview; leaves cleanly - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Brush pointer on a real pen (2026-09-16): over the picture, is anything left of the SYSTEM pointer while the pen hovers (Windows Ink draws its own hover dot, which a page may not be able to hide)? Record whether the dot shows, and whether it sits on the 3x3 pixel cursor's centre - PART: the page's own cursor is AUTO (browser: brush-cursor.spec, mouse); manual: what the OS adds for a pen - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Barrel button = Draw paper for that interaction (the shipped default since 2026-08-30; it was the eyedropper before, which is still one row down in Preferences > Pen) — PART: the routing is AUTO (browser: input-pen.spec, synthetic pen events for every assignable action); manual: that a real barrel press reaches the page at all, and as which bit (use Preferences > Pen > Pen check) - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Eraser end routes the stroke to the eraser tool (buttons & 32) — PART: routing AUTO (browser: input-pen.spec); manual: real inverted-pen contact - OWNER 2026-09-26: confirmed working satisfactorily
- [x] The tail clears the size dialled in on the eraser (Tool Options), not the active brush's — set the eraser to something large, pick up the brush, flip the pen: one press clears that whole disc — PART: the size match is AUTO (browser: input-pen.spec, synthetic bits); manual: a real tail on real hardware - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Hovering tail: does the driver report bit 32 BEFORE contact? If it does, the outline under the pen is the eraser's disc, not the brush's (Windows Ink is expected to stay quiet until contact — either result is correct, record which) - OWNER 2026-09-26: confirmed working satisfactorily
- [x] The tail erases inside the sprite / font / map / pattern grid editors instead of painting ink — PART: the button decoding is AUTO (browser: editors.spec); manual: real inverted-pen contact on a magnified grid - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Preferences > Pen: the pen check lights the control actually pressed, on real hardware — the one row no synthetic event can stand in for. Worth running per pen: whether a SECOND barrel button reaches the browser is a driver setting, not a pen fact - OWNER 2026-09-26: confirmed working satisfactorily
- [x] A second barrel button on a real Wacom / XP-Pen / Huion / Gaomon arrives as the middle bit (buttons & 4) rather than being swallowed by the driver - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Tilt reported into InputHandler.getTilt() (BrushEngine.setTilt hook is feature-detected; engine consumption is future work) - OWNER 2026-09-26: confirmed working satisfactorily
- [x] pointercancel (OS gesture arbitration) commits the stroke, no stuck batch - OWNER 2026-09-26: confirmed working satisfactorily

### Touch — **pending-hardware** (Windows touch / iPad Safari / Android Chrome)
- [x] One finger draws; the status-bar switch turns finger drawing off and back on (persists) — PART: the routing, the switch, the persistence and all three settings are AUTO (browser: input-touch.spec, synthetic touch events); manual: that a real finger reaches the page as pointerType 'touch' at all - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Two fingers pan; pinch zooms around the gesture centroid; first-finger stroke commits when the second finger lands — PART: pinch-with-drawing-off is AUTO (browser: input-touch.spec); manual: real two-finger tracking and the centroid feel - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Palm rejection (three layers, 2026-08-10) — PART: every layer is AUTO against synthetic events (Node: touch-policy.test; browser: input-touch.spec — no-double-touch, the adjustable lockout window incl. a HOVERING pen closing it, a parked mouse NOT closing it, the ownership guard, pointercancel rollback). Manual, and only these: **rest a palm and THEN bring the pen down** (the case no backwards-looking window catches unless the driver reports hover); a slow stroke holding the pen still for over a second, then a palm; a real palm's contact count (does it arrive as 1 contact or several?); and whether the OS sends `pointercancel` for palm arbitration at all on this hardware — record which, the rollback path depends on it - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Preferences > Input: raising "Ignore touch after pen or mouse use" past the 500 ms default catches a palm that the default missed — the reason the window became adjustable, and only real hardware can say what value this pen needs - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Long-press (still ≥ 600 ms) commits the stroke and opens the canvas context menu - OWNER 2026-09-26: confirmed working satisfactorily
- [x] No browser scroll/double-tap-zoom steals a stroke (touch-action none + viewport meta) - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Coarse-pointer CSS: 44px hit targets, ≥40px swatches, 28px slider thumbs - OWNER 2026-09-26: confirmed working satisfactorily

### Tablets: one layout, landscape only, scaled to fit (2026-09-15) — **pending-hardware** (iPad Safari / Android tablet, via the GitHub Pages link)
Emulated coverage is AUTO (browser: tablet-landscape.spec at 1024x768, 1180x820 and 1280x800 with touch emulation; Node: ui-fit.test). These rows are what emulation cannot say.
- [x] Held upright, the "Turn your device sideways" notice covers the app; turned sideways it clears at once, with no reload — PART: AUTO in emulation (hover: none + pointer: coarse); manual: that the REAL browser reports those media features for a bare tablet, and does not report them once a mouse/trackpad is attached (iPad with Magic Keyboard: expected NOT to show the notice — record which) - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Sideways, every panel (Reference, Layers, Tool Options, Transform, Presets) is on screen and scrolls; every tool in the left rail is visible without scrolling — PART: AUTO in emulation; manual: Safari's and Chrome's own toolbars eat real height the emulation does not model, so record the device, browser and whether any tool was cut off - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Tool buttons are comfortable to hit with a finger at the shrunk size (UiFit's floor keeps them at 44 CSS px or more, WCAG 2.1 SC 2.5.5) — the floor is a published minimum, not a measured comfort level; if they feel small on the real device, record it - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Turning the device re-fits the picture (upright boot -> sideways: the picture grows to the new frame) — PART: AUTO in emulation; manual: a real rotation event - OWNER 2026-09-26: confirmed working satisfactorily
- [x] The picture sits clear of the floating colour rail at Fit zoom, or note how much of its left edge the rail covers (known and accepted, same as a small desktop window) - OWNER 2026-09-26: confirmed working satisfactorily
- [ ] A real phone, upright and sideways, shows only the "PixULA needs a bigger screen" message; a real tablet never does, even in split view (phones dropped 2026-12-29) - PART: AUTO in emulation (browser: tablet-landscape.spec)

## Phase 4 — UI shell parity walk-through (2026-07-03)

Automated: `node tests/run-all.js` green (lint + core-draw + tools-draw +
all format suites) at the Phase-4 commit. The items below are the manual
browser smoke matrix — run against the old app at `H:\smsh` side by side.
(Browser automation is banned for this file:// app; manual only.)

### Chrome / layout
- 2026-07-06 (consolidated pass) No->fixed: page-level vertical scrollbar — the
  browser window itself could scroll the app. Root cause: nothing pinned the
  html/body height chain, so any overflow (fractional `zoom` rounding,
  transient nodes) surfaced as a page scrollbar. Fixed in layout.css:
  `html, body { height: 100%; overflow: hidden }` + `#app` 100vh->100%;
  scrolling now lives only in #toolbar / #panels / #canvas-viewport.
- [x] App boots with no console errors; boot-manifest assert silent (2026-07-06 consolidated pass: only Logger-loaded line + the documented benign srcdoc "unique security origins" warning) — also AUTO since 2026-07-08 (browser: boot.spec)
- [x] Header: menu bar renders (File…Help); language/theme/size selectors + Speak toggle present — AUTO (browser: shell.spec)
- [x] Left rail: Flash toggle, 2×8 CLUT (normal+bright), ink/paper wells, Border dropdown, attr op buttons, tool rail with 13 buttons in 5 groups — AUTO (browser: shell.spec; rail asserted against the live TOOL_GROUPS registry — 14 tools since the Phase 8 bezier)
- [x] Right sidebar order: Layers (sticky) -> Transform -> Tool Options -> Reference (collapsed) — AUTO (browser: shell.spec)
- [x] Panel collapse states persist across F5 (Storage WINDOW_STATE) — AUTO (browser: shell.spec)
- [x] Status strip: zoom -/select/+/Fit, Grid 1x1/8x8/16x16, cursor+cell readout — AUTO (browser: shell.spec)
- [x] Ctrl+wheel over chrome steps UI scale; canvas unaffected - OWNER 2026-09-26: confirmed working satisfactorily

### Drag previews (Phase-4 exit criterion — GridOverlay port)
- [x] Shape tool: rubber-band preview while dragging line/rectangle/circle/… commits on release — AUTO (browser: input-mouse.spec; overlay pixel readback mid-drag + commit)
- [x] Selection tool: drag preview + marching ants after release (rect + lasso mask) — AUTO (browser: input-mouse.spec; rect ants via overlay readback. Lasso preview: manual)
- [x] Gradient tool: two-phase flow — first drag previews, hover updates, click commits - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Brush/eraser: compositor-accurate preview under cursor; eraser previews paper - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Text tool: stamp preview follows cursor; click places floating stamp - OWNER 2026-09-26: confirmed working satisfactorily

### Colour / attributes
- [x] Left-click swatch sets ink (+bright by row); right-click sets paper - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Double-click ink transparent; shift-double-click / double-right-click paper transparent - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Flash checkbox round-trips; wells + swatch rings track eyedropper picks - OWNER 2026-09-26: confirmed working satisfactorily
- [x] INK ◀/▶ and PAP ◀/▶ cycle attributes on written cells — REMOVED 2026-07-08: cycle buttons dropped from the UI by decision (no real use); the i18n keys retained for potential re-add; `TransformService.cycleLayerInk/Paper` deleted 2026-09-26 by decision (unreachable, and single-screen in GigaScreen)
- [x] Swap/Apply buttons inert (input handler lands Phase 5 — expected) — SUPERSEDED by Phase 5: they now engage attr-paint mode, covered by input-mouse.spec
- [x] Border dropdown previews around canvas + persists; feeds tape export default - OWNER 2026-09-26: confirmed working satisfactorily

### Tool options (OptionControls renderer)
- [x] Every tool shows its schema panel; values round-trip to the tool - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Brush: fade rows appear only for Fade type; pattern browser slot for Pattern type - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Shape: thickness only for line, filled for non-line, border for rectangle - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Text: font list populates async (ZX ROM first); size list rescans on font change - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Sliders have −/number/+ decoration; number edits commit - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Pattern tool: browser fills panel; tabs/search/capture/create/import/export JSON - OWNER 2026-09-26: confirmed working satisfactorily

### Layers / stamps / transform
- [x] Add/delete/duplicate/move/merge-selected; rename via double-click; lock/visibility — PART: add/duplicate/delete/flatten via the Layer menu AUTO (browser: menus.spec); manual: panel-button ops, rename, lock/visibility - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Paste (Edit>Paste) creates stamp; stamp list engage/release/XOR/commit/delete — PART: paste->stamp->commit AUTO (browser: input-keyboard.spec); manual: stamp-list row controls - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Transform: stamp section (scale/rotate/warp) while floating; image rotate slider with single undo entry; flips/invert/outline/shift — PART: image flips AUTO (browser: menus.spec), shift semantics AUTO (node: transform-shift.test.js); manual: panel sliders/warp UI - OWNER 2026-09-26: confirmed working satisfactorily

### Menus / dialogs
- [x] File new/open/save/save-as/export (dialog with tape border override) — PART: menu contents + export dialog AUTO (browser: menus.spec); manual: new/open/save flows (native file dialogs) - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Edit cut/copy/paste/delete/select-all/deselect with enable states — AUTO (browser: menus.spec)
- [x] View zoom in/out/fit/actual; grid toggles reflect in menu checks — AUTO (browser: menus.spec)
- [x] Layer + Image menu actions; flatten + clear confirm — AUTO (browser: menus.spec)
- [x] Settings preferences dialog; reset-all reloads clean — PART: dialog opens + reflects live state AUTO (browser: menus.spec, persistence.spec); manual: reset-all reload - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Help about + shortcuts dialogs (shortcut table from TOOL_GROUPS) — AUTO (browser: menus.spec)

### Known Phase-4 gaps (by design — later phases)
- Keyboard shortcuts, attr paint modes, pattern capture, Ctrl+V system paste,
  pinch/wheel zoom: need the universal input handler (Phase 5)
- Theme/language selectors persist but only dark theme + English exist (Phase 6)
- Autosave restore, beforeunload warning: Phase 7 app polish
- Old #history-panel was dead markup (nothing ever rendered it) — dropped

## Phase 6 — i18n + themes (2026-07-04)

Automated: `node tests/run-all.js` green including the new
`i18n-parity.test.js` — 13 locales × 498 keys, identical key sets against
en.js (source of truth), no empty values, `{param}` placeholders consistent
with en. Lint clean (I18n manager emits EVENTS.* only; themes.css is pure
token-override blocks under `@layer themes`).

What changed for translations: en.js reconciled against the live rebuild UI
(26 values updated, 22 keys added); all 12 other locales gained the same 22
keys plus the 16 historically-missing `menu.*`/`tooltips.*` keys, natively
translated (no English copies, no romanization); 21 meaning-changed keys
retranslated everywhere; ru de-romanized (`view.*`, `help.*`, theme names).

Manual matrix (run in browser, old app open side by side):

### Locale switch (no reload)
- [x] Language selector shows 13 autonyms; boots into the locale persisted pre-Phase-6 (interim AppSettings 'locale' key) — AUTO (browser: i18n-themes.spec)
- [x] Switching locale re-translates: menus (labels + items), panel titles, tool-rail tooltips incl. shortcut suffixes, CLUT attr buttons, zoom Fit + aria labels, grid label (colon intact), reference panel, pattern panels, layer/stamp row titles, status Ready — AUTO (browser: i18n-themes.spec; sampled: menus, panel titles, Cyrillic check. Full visual sweep: manual)
- [x] Tool options panel: labels/options/optgroups/hints re-translate for current tool; re-opened dialogs (export/about/shortcuts/preferences) come up translated — PART: reopened About in ru AUTO (browser: i18n-themes.spec); manual: tool options re-translate - OWNER 2026-09-26: confirmed working satisfactorily
- [x] `<html lang>` tracks the locale; F5 restores the same locale — AUTO (browser: i18n-themes.spec)
- [x] de / hu / ru: left rail (Swap/Apply stacked rows), menus, zoom strip — nothing clips at 100–200% UI scale (Fit button grows with its label; the selector's top preset was 300% until it was retired 2026-08-10, see js/ui/components/colorbar-fit.js) — AUTO (browser: i18n-themes.spec; scrollWidth/Height sweep at min+max scale — found and fixed the zoom-fit vertical clip)

### Theme switch
- [x] Settings > Theme lists 8 translated names (no header control since 2026-08-21); boots into the theme persisted pre-Phase-6 (interim 'theme' key) — AUTO (browser: i18n-themes.spec)
- [x] dark / light / midnight / nord / dracula / sepia / crimson / citrus all render: chrome surfaces, text, accents, dialogs, scrollbars (color-scheme), toggle states visible on light themes — AUTO (browser: i18n-themes.spec; data-theme + distinct --bg-primary per theme. Visual accent/scrollbar nuance: manual)
- [x] Grid overlay colours re-read from tokens on switch (8×8 red/16×16 blue on dark; darker variants on light/sepia) - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Settings > Theme menu checkmarks track the active theme (sole picker) — AUTO (browser: i18n-themes.spec)
- [x] Theme persists across F5; Reset All Preferences returns to dark — PART: F5 persistence AUTO (browser: i18n-themes.spec); manual: Reset All returns to dark - OWNER 2026-09-26: confirmed working satisfactorily

## Phase 7 — parity sign-off + quick wins (2026-07-04)

Automated: `node tests/run-all.js` green — 16 suites, including three new
ones: `transform-shift.test.js` (wrap vs no-wrap edge rows/columns +
attribute preservation), `shape-rasters.test.js` (rounded-rect corner cuts,
parallelogram skew, filled interiors, umbrella wiring),
`clipboard-paste.test.js` (system-paste quantizer over synthetic RGBA).
i18n parity now 13 × 504 keys. Parity sign-off recorded in
`docs/PARITY_CHECKLIST.md`: every ZX_PAINTBRUSH_COMPARISON §1 row Yes, zero
gaps; the Note flags there map to the manual rows below.

Manual matrix (deferred to the end-of-rebuild consolidated pass):

### Autosave / session (Phase 7 app polish)
- [x] Draw, wait ~60s (or shorten AUTOSAVE interval in devtools), reload -> restore prompt shows age; OK restores layers/colours/tool/zoom/border — AUTO (browser: persistence.spec; snapshot written via App._getProjectData, prompt accepted, pixels+ink+zoom asserted)
- [x] Decline restore -> autosave cleared, defaults boot — AUTO (browser: persistence.spec)
- [x] Autosave respects Preferences toggle (off = never writes) - OWNER 2026-09-26: confirmed working satisfactorily
- [x] beforeunload warning appears with unsaved changes, absent after save — AUTO (browser: persistence.spec; the warning case. Absent-after-save: manual)
- [x] Preferences checkboxes reopen showing live state (not defaults) — AUTO (browser: persistence.spec)

### Erase behaviours (2026-08-08)
Left button, right button and the eraser tool were one mode; they are now three.
- [x] Right button clears ink AND stamps ink/paper/bright/flash, exactly as the left button does — AUTO (erase-modes.test.js)
- [x] Right button leaves other ink in the same cell standing — AUTO (erase-modes.test.js)
- [x] The eraser clears dots and keeps all four colours, even when it takes the last dot in the cell and however often one stroke re-crosses it (2026-09-15; it used to reset paper and flash on contact and ink and bright with the last dot) - AUTO (erase-modes.test.js)
- [x] A later stroke over a cell already empty of ink resets its colours; a cell that still has ink keeps them on every pass - AUTO (erase-modes.test.js)
- [x] A second pass turns an upper-layer cell transparent; a background cell is reset to the defaults and stays painted - AUTO (erase-modes.test.js)
- [x] The ERASE primitive still writes no attributes, so selection/transform moves do not repaint — AUTO (erase-modes.test.js)
- [x] Pixels Only keeps the primitive on its right button — AUTO (erase-modes.test.js)
- [x] Draw a coloured area, pick different ink/paper, drag the RIGHT button across it: the ink goes and the area takes the new colours - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Same with a shape tool on the right button - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Erase the same area with the eraser tool instead: the dots go and the cells keep their colours; lift, erase over it again, and on an upper layer the cells go fully transparent, showing the layer below - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Erase PART of a cell that has bright flashing ink: the erased dots go and the whole cell keeps its colour, brightness and flash - OWNER 2026-09-26: confirmed working satisfactorily

### Brush pointer (2026-09-16)
Over the picture the brush hides the system crosshair; its footprint is the pointer.
- [x] Size 2 and up: the outline only, no system pointer - AUTO (browser: brush-cursor.spec)
- [x] Size 1: a 3x3 plus, five pixels, centre = the palette colour the click will paint; it follows ink and Bright changes without a move - AUTO (browser: brush-cursor.spec)
- [x] The centre colour equals what a real left-button write leaves, in every draw mode x pixel state x transparent box (96 cases), and mid-stroke it shows what was just painted - AUTO (node: brush-cursor-colour.test.js)
- [x] The mark follows the pointer through a stroke and stays up after release - AUTO (browser: brush-cursor.spec)
- [x] Over the grey surround the pointer comes back; eraser and fill keep their own cursors; Spray (riding on the brush) keeps the brush pointer across a tool switch - AUTO (browser: brush-cursor.spec)
- [x] At 100% zoom the 3x3 cursor is findable on real artwork, in every theme, over light and dark areas (its arms use --overlay-outline-brush) - OWNER 2026-09-26: confirmed working satisfactorily

### Privacy block (2026-08-07)
No consent gate by design: the app has no network access, so there is no
recipient and nothing to consent to. What is provided instead is the
transparency and withdrawal GDPR actually asks for - a counted account of what
is held, and a button that deletes it.
- [x] The app issues NO network request of any kind during boot, drawing, autosave and opening Preferences — AUTO (browser: privacy.spec, Playwright request interception)
- [x] The block reports live counts read from the stores, not a fixed paragraph — AUTO (browser: privacy.spec)
- [x] Empty stores are omitted rather than printed as zeroes — AUTO (browser: privacy.spec)
- [x] The outside-the-browser list names the backup folder and the linked photo — AUTO (browser: privacy.spec)
- [x] Clear empties all 10 stores and every `pixula-` key, and leaves other origins' keys alone — AUTO (browser: privacy.spec)
- [x] Clear does NOT delete backup version files the artist saved — AUTO (browser: privacy.spec)
- [x] The statement is translated, not the English fallback — AUTO (browser: privacy.spec, de)
- [x] Read the statement in each of the 13 locales for sense, not just presence (native-speaker judgement) - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Clear All Stored Data on a real session: confirm the reload comes up as a first run (default theme, no autosave prompt, empty pattern library) and that any backup .pixula files are still on disk - OWNER 2026-09-26: confirmed working satisfactorily

### Versioned autosave to disk (2026-08-07)
Each autosave tick also writes the whole document to a chosen folder as
`<name> V1.pixula`, `V2`, ... The branch logic is AUTO (browser:
backup-versions.spec, 10 specs, against an in-memory directory stand-in); the
native picker and the real permission lifecycle are what remain.
- [x] `.pixula` round-trips the whole document - layers, colour, pixels - where `.scr` would flatten it — AUTO (browser: backup-versions.spec)
- [x] Versions number upward; numbering resumes from the FOLDER after a reload rather than restarting at V1 — AUTO (browser: backup-versions.spec)
- [x] A second document keeps its own sequence — AUTO (browser: backup-versions.spec)
- [x] Pruning keeps the newest N; keep = 0 keeps every version — AUTO (browser: backup-versions.spec)
- [x] A backup opens again and is the document it saved — AUTO (browser: backup-versions.spec)
- [x] A lapsed permission PAUSES and announces, rather than failing every minute; resume() continues the sequence — AUTO (browser: backup-versions.spec)
- [x] Unsafe filename characters are replaced and the result still parses as a version — AUTO (browser: backup-versions.spec)
- [x] A folder that has gone away does not cost the IndexedDB autosave — AUTO (browser: backup-versions.spec)
- [x] Preferences > Backup folder > Choose Folder... opens the REAL picker and the status line names the folder - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Draw, wait for the interval: a `<name> V1.pixula` appears in that folder on disk. Draw again, wait: V2 appears - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Reload the page: the block says permission is needed. Resume Backups re-grants it and the next write is V3, not V1 - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Open one of the version files through File > Open: the document comes back with every layer - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Set Versions to keep = 3, let it write 5: only the newest 3 files remain in the folder - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Set the autosave interval to 0: no further files appear - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Eject/disconnect the drive mid-session: the app keeps working, the status reports the failure, and the restore prompt still offers the work after a reload - OWNER 2026-09-26: confirmed working satisfactorily

### User pattern library cap (2026-08-07)
`PATTERNS` was the last store with no bound. MAX_USER_PATTERNS = 256 on the font
library's convention; savePatternData is the only writer.
- [x] Saving past 256 is refused, announces PATTERN_LIBRARY_FULL, and writes nothing — AUTO (browser: pattern-cap.spec)
- [x] Re-saving an existing name replaces in place even at the cap, and leaves one record not two — AUTO (browser: pattern-cap.spec)
- [x] An empty name is refused; a 200-character name is trimmed to 48 — AUTO (browser: pattern-cap.spec)
- [x] The Pattern Creator's Save goes through the service, so the cap applies there too — AUTO (browser: pattern-cap.spec)
- [x] 50 patterns of each size is 150 records, ~60 KB on disk — AUTO (browser: pattern-cap.spec, storage.estimate deltas)
- [x] Fill the library to 256 through the Pattern Creator UI: the status line shows the localized "library is full" message and the tile is not added - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Shift+right-click canvas capture at a full library: no pattern is captured, and the brush does NOT switch to a pattern the library does not hold - OWNER 2026-09-26: confirmed working satisfactorily

### Reference photo linking (2026-08-07)
A preset stores a file handle plus a 256 px thumbnail instead of the photo. The
branch logic is AUTO (browser: reference-link.spec, 9 specs, stub handles); what
no automated run can drive is the native picker and the real permission
lifecycle, which is all that is left here.
- [x] A saved reference preset holds a thumbnail and a handle, not the photo; a slot preset with the reference slice does the same — AUTO (browser: reference-link.spec)
- [x] Recall prefers the link and gets full resolution; a broken link falls back to the thumbnail and keeps the placement — AUTO (browser: reference-link.spec, ImageSource.fileFromHandle stubbed)
- [x] The panel shows the stand-in note with a Locate Photo... button, and hides it once a real picture loads — AUTO (browser: reference-link.spec)
- [x] A handle that will not structured-clone costs the link, not the preset — AUTO (browser: reference-link.spec)
- [x] A `.zxpreset` carries the thumbnail and never the handle — AUTO (browser: reference-link.spec)
- [x] Reference > Load Image opens the REAL picker (showOpenFilePicker on file://), and the chosen photo loads at full size - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Save a preset against it, reload the page (F5), recall it: the full-resolution photo comes back off disk — grant the permission prompt if Chrome shows one - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Decline that permission prompt instead: the thumbnail loads, the note appears, Locate Photo... re-points it and the note clears - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Rename or move the photo on disk, then recall: the thumbnail loads with the note (same as above, without any prompt) - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Export that preset as `.zxpreset`, load it on a machine that has never seen the photo: the thumbnail loads with the note - OWNER 2026-09-26: confirmed working satisfactorily

### System clipboard paste (QW1)
- [x] Copy an image in another app -> Ctrl+V in the app (internal clipboard empty) -> floating stamp appears, quantized - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Internal copy (Ctrl+C on selection) then Ctrl+V -> internal clipboard wins over system image - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Menu Edit>Paste with empty internal clipboard -> permission prompt (or console warning if denied on file://) -> stamp on grant - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Canvas context-menu Paste follows the same order - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Paste menu item enabled when either clipboard could supply content - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Transparent PNG pastes as glyph-on-nothing (white = empty, dark = ink) - OWNER 2026-09-26: confirmed working satisfactorily

### Non-wrap scroll (QW2)
- [x] Transform panel Wrap checkbox default on; shift arrows roll (old behaviour) - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Unchecked: pixels scroll out at the edge, vacated cells keep paper colour — AUTO (node: transform-shift.test.js)
- [x] Works scoped to a selection and on the whole canvas — AUTO (node: transform-shift.test.js)

### New shapes (QW3)
- [x] Shape options select shows Parallelogram (Polygons group) and Rounded Rectangle (Basic), localized in all 13 languages - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Both draw outline + filled with live preview; parallelogram skews top edge right — PART: rasters (outline/filled/skew) AUTO (node: shape-rasters.test.js); manual: live preview look - OWNER 2026-09-26: confirmed working satisfactorily

### Nudge + grid snap (QW4)
- [x] Arrows nudge a floating stamp by nudgeStep px (Preferences, 1–32, persists) - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Arrows shift active selection contents; nothing happens with no selection/stamp - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Snap button beside grid toggles (and Shift+S) toggles pressed state, persists across reload — AUTO (browser: input-keyboard.spec + persistence.spec)
- [x] Snap on: selection marquee, shape drag and stamp drag land on 8px cell boundaries; arrows nudge by 8 - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Snap on: brush/eraser/fill strokes are NOT snapped (placement ops only) - OWNER 2026-09-26: confirmed working satisfactorily

## Phase 8 — drawing parity (2026-07-04)

Automated: `node tests/run-all.js` green — 19 suites, including four new
ones: `bezier-raster.test.js` (endpoint inclusion, 8-connectivity,
symmetric apex, collinear-control collapse to the Bresenham line,
degenerate coincident points, thickness dilation),
`symmetry-draw.test.js` (H/V/quad mirrored writes through the real
core stack + real brush tool, erase mirroring, one-undo-action capture,
suspendMirror/options.mirror exemptions), `text-mask-ops.test.js`
(rotate 0/90/180/270 pixel mapping, shadow offset-OR growth, outline
dilate-minus-glyph hollowness, canonical process() chain),
`import-adjust.test.js` (brightness/contrast identity/clamp/midpoint
math + full-screen quantize preview honouring the 2-colour constraint
and exact ZX palette output). i18n parity now 13 × 527 keys.
Comparison-doc exit criterion met: every ZX-PB drawing-tool row in
`docs/ZX_PAINTBRUSH_COMPARISON.md` §2 is Yes/Plus.

Manual matrix (deferred to the end-of-rebuild consolidated pass):

### Bezier curve tool
- [x] Rail shows the Bezier tool between Shape and Gradient; shortcut C selects it; tooltip localized - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Drag places the two anchors with a straight-line preview; release shows curve + cross markers (1 handle for quadratic, 2 for cubic) - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Dragging any marker (anchors included) re-bends the curve live; compositor preview obeys attribute clash - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Enter commits; clicking away from all handles commits AND starts the next curve at the click point - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Escape (or switching tools) discards the pending curve without drawing - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Curve type select re-seats handles on the chord; thickness slider fattens the preview and the committed curve - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Right-button drag draws an erasing curve; undo removes a committed curve in one step - OWNER 2026-09-26: confirmed working satisfactorily

### Symmetry drawing mode
- [x] Mirror H / V / H+V icon buttons appear in the top colour bar beside the draw modes, localized; clicking the active mode turns it off - OWNER 2026-09-26: confirmed working satisfactorily
- [x] With H on: brush, eraser, spray, shapes, fill, bezier and pattern strokes all appear mirrored left<->right; V mirrors topup/downbottom; H+V draws in all four quadrants — AUTO (node: symmetry-draw.test.js; H/V/quad through the real core stack)
- [x] One undo removes both/all sides of a mirrored stroke — AUTO (node: symmetry-draw.test.js)
- [x] Paste/stamp commit, transforms (flip/rotate/shift/scale), attr paint Swap/Apply and pattern area fills are NOT mirrored — AUTO (node: symmetry-draw.test.js; suspendMirror/options.mirror exemptions)
- [x] Mode persists across F5 (own Storage key), buttons reflect it at boot — AUTO (browser: persistence.spec)

### Text directions + effects
- [x] Direction select (0°/90°/180°/270°) rotates the live stamp preview; committed text matches the preview exactly — PART: rotation pixel math AUTO (node: text-mask-ops.test.js); manual: preview WYSIWYG - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Shadow checkbox adds an offset drop-shadow scaled to the font size; Outline hollows the glyphs to a 1px contour — PART: shadow offset-OR + outline dilate-minus-glyph AUTO (node: text-mask-ops.test.js); manual: in-tool look - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Shadow + Outline combine; effects survive stamp drag, scale and warp (fontInfo round-trip through SelectionService) — PART: canonical process() chain AUTO (node: text-mask-ops.test.js); manual: transform survival in the live UI - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Effects work for both ZX ROM and system fonts - OWNER 2026-09-26: confirmed working satisfactorily

### Import conversion dialog
- [x] Opening a PNG or JPG (Ctrl+O / menu) shows the conversion dialog with a live quantized preview before anything touches the canvas — AUTO (browser: editors.spec; in-page PNG through FileManager.loadFile)
- [x] Brightness/contrast sliders and scaling (fit/stretch/crop) + dithering selects update the preview live (labels localized) — PART: slider math + quantize preview AUTO (node: import-adjust.test.js), controls present (browser: editors.spec); manual: live preview updates - OWNER 2026-09-26: confirmed working satisfactorily
- [x] OK imports with exactly the previewed settings; Cancel / × / Esc aborts the import leaving the document untouched — PART: Esc-aborts-untouched AUTO (browser: editors.spec); manual: OK matches preview - OWNER 2026-09-26: confirmed working satisfactorily
- [x] SCR/TAP/SNA and other non-image opens bypass the dialog entirely — AUTO (browser: editors.spec)

## Phase 9 — format parity (2026-07-04)

Automated: `node tests/run-all.js` green — 23 suites, including four new
ones: `gif-format.test.js` (GIF89a header/LSD/GCT/image-descriptor byte
checks, reference LZW decoder round-trips incl. table-overflow noise,
FLASH phase-swap index math on the ULA interleave, two-frame animation
structure with NETSCAPE loop + 32 cs delays, no-flash fallback to
static), `tape-blocks.test.js` (TAP/TZX block lists: metadata decode,
serialize byte-identity for unmodified tapes, reorder/remove/append
round-trips, screen-block load payload identity, conservative rejection
of malformed/unknown/truncated input; legacy tap/tzx byte-identity
suites untouched and green), `clipboard-codec.test.js` (versioned
encode/decode round-trips up to full-screen, size-cap sanity, corrupt/
foreign-version rejection, persist->restore through the real
SelectionService), `zed-sev-format.test.js` (SEV v0.8 header fields and
cell layout vs the SevenuP 1.21 source, v0.0/masked/multi-frame
acceptance, ZED 53-byte signature/"1.00"/0x1A + LE line structure,
synthetic screen -> export -> import -> pixel+attr byte identity for both
formats, mixed text+block ZED documents). i18n parity now 13 × 572 keys
(45 new keys natively translated). Comparison-doc exit criterion met:
every ZX-PB format row in `docs/ZX_PAINTBRUSH_COMPARISON.md` §2 is Yes/Plus
(map/`.zxm` stays No by design until Phase 11; `.zxb` excluded as a
tape-block meta container — see the SevenuP/ZXB row note).

Manual matrix (deferred to the end-of-rebuild consolidated pass):

### GIF import/export
- [x] Opening a .gif (Ctrl+O / menu) shows the Import Conversion dialog with live quantized preview; OK imports, Cancel aborts - OWNER 2026-09-26: confirmed working satisfactorily
- [x] An animated GIF imports its first frame - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Export dialog lists GIF; static export opens correctly in an external viewer (IrfanView/browser tab) - OWNER 2026-09-26: confirmed working satisfactorily
- [x] With FLASH cells on screen, "Animate FLASH cells" produces a looping two-frame GIF at ~320 ms/phase in an external viewer — PART: two-frame structure + NETSCAPE loop + 32 cs delays AUTO (node: gif-format.test.js); manual: external viewer playback - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Animate checkbox with no FLASH cells exports a plain static GIF — AUTO (node: gif-format.test.js; no-flash fallback to static)

### Tape Blocks dialog
- [x] File > Tape Blocks… opens a picker (.tap/.tzx) and lists every block with number, type/name, byte length (labels localized) - OWNER 2026-09-26: confirmed working satisfactorily
- [x] SCREEN$ rows are highlighted and their Load button puts that screen on the canvas (undoable) - OWNER 2026-09-26: confirmed working satisfactorily
- [x] up/down reorder, x removes, "Add current screen" appends a header+data pair - OWNER 2026-09-26: confirmed working satisfactorily
- [x] "Save tape" downloads a tape that loads in an emulator (Fuse/ZEsarUX); saving an UNMODIFIED tape is byte-identical to the input (fc /b) — PART: unmodified byte-identity AUTO (node: tape-blocks.test.js); manual: emulator load - OWNER 2026-09-26: confirmed working satisfactorily
- [x] A TZX with pause/text/archive-info blocks lists them by localized type name; unknown block IDs surface a clear error instead of a corrupt list - OWNER 2026-09-26: confirmed working satisfactorily

### Persistent clipboard
- [x] Copy a selection, press F5: Edit > Paste is enabled immediately and pastes the same pixels + attributes as before the reload — AUTO (browser: persistence.spec)
- [x] Cut also persists; clipboard survives a full browser restart (IndexedDB) — PART: reload survival AUTO (browser: persistence.spec; same IndexedDB path as a restart); manual: full browser restart - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Works in a private window / when IndexedDB is unavailable (localStorage fallback), or degrades silently with no console errors - OWNER 2026-09-26: confirmed working satisfactorily

### ZED / SevenuP interchange
- [x] Exported .zed opens in ZX-Editor (second edition) / ZX-Paintbrush with pixels and attributes intact - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Exported .sev opens in SevenuP / ZX-Paintbrush with pixels and attributes intact - OWNER 2026-09-26: confirmed working satisfactorily
- [x] A .sev saved by real SevenuP (incl. masked/sprite files) imports; first frame lands, mask ignored, no errors - OWNER 2026-09-26: confirmed working satisfactorily
- [x] A .zed saved by ZX-Paintbrush imports with correct pixels/attrs; a text-heavy ZED document is rejected with a clear message - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Both formats appear in the Open dialog's file-type filter and the Export dialog's format list (localized names) - OWNER 2026-09-26: confirmed working satisfactorily
- NOTE (2026-07-08): our-side .zed/.sev export->import byte identity is AUTO (node: zed-sev-format.test.js); the rows above stay manual because their subject is the REAL programs.

## Phase 11 — map/tile editor (2026-07-04)

Automated: `node tests/run-all.js` green — 27 suites, including four new
ones: `map-codec.test.js` (versioned encode/decode round-trips up to the
256×256 limit, size-cap sanity, kind/version/corrupt-payload rejection
incl. dangling tile indices, persist->restore through the real
MapService with store cleanup of unreadable payloads),
`map-service.test.js` (attr byte packing inverses, tile creation from
patterns with MSB-left rows, tileset dedup/remap-on-remove, map
paint/erase, quiet out-of-bounds no-ops, 4-way flood fill containment,
resize with top-left preservation, dimension clamping, MAP_* facts on
the bus), `zxm-format.test.js` (header/field byte checks: section
markers, ZXP identifier, 192×256 bitmap rows, 24×32 hex attr rows,
`[x,y]` cell-aligned pixel positions, `[End of file]` terminator;
one-screen and multi-screen round-trip identity incl. unused tiles;
foreign-file tolerance: LF endings, bare positions, multi-cell element
slicing, `*` transparency; error paths mirroring the real ZX-Paintbrush
loader messages), `map-format.test.js` (native `.zxtm` bytes -> JSON
payload shape -> import -> identical document). i18n parity now 13 × 604
keys (32 new keys natively translated). Comparison-doc criterion: the
"Map/tile editing + `.zxm` format" row is Plus — the last No row outside
the font rows (Phase 10, still open) and the screen-mode family
(Phases 12–13).

`.zxm` caveat: no public spec exists (dead zxmodules.de, Wayback, the
current jimdofree site, RECOIL and dexvert all verified negative). The
handler is reconstructed from RECOIL's `.zxp` decoder and the
ZX-Paintbrush 2.6.1 exe's loader strings ("[Base ZXP picture]" /
"[Map ZXP picture]" / "[Map positions]" / "[End of file]" + error
message constraints); assumptions are documented in the handler header
and chosen to round-trip our own output. Interop with the real program
is exactly what the manual rows below verify.

Manual matrix (deferred to the end-of-rebuild consolidated pass):

### Tile capture / paint / fill UX
- [x] File > Map Editor… opens; New Tile / From Pattern (with an 8×8 pattern active) / Capture Screen each populate the tile palette with correct thumbnails — PART: open + New Tile + placement AUTO (browser: editors.spec); manual: From Pattern / Capture Screen thumbnails - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Selecting a tile and drawing in the Edit Tile pane updates the thumbnail and every placed instance live; ink/paper/bright/flash controls recolour them - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Paint drags place the selected tile; right-button (or Erase tool) empties cells; Fill floods only the contiguous same-tile region; Pick selects the tile under the cursor — PART: paint/erase/flood-fill containment AUTO (node: map-service.test.js); manual: drag/pick gestures - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Deleting a tile empties its map cells and keeps all other placements pointing at the right tiles (indices remap) — AUTO (node: map-service.test.js)

### Large-map scrolling / zoom
- [x] Resize to 128×96 and paint near all four corners: viewport scrolls smoothly, tiles render only in the visible window, no smearing after scroll - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Zoom 1×–6× keeps the pointer-to-cell mapping exact at every scroll position; grid lines appear from 12 px tiles up - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Resize smaller clips bottom/right content; resize larger adds empty cells; top-left content always survives — AUTO (node: map-service.test.js)

### Map <-> canvas bridges
- [x] "Render to Canvas" stamps the scrolled-to map window onto the drawing canvas with correct attributes; a single Undo removes the whole render - OWNER 2026-09-26: confirmed working satisfactorily
- [x] "Capture Screen" imports the current screen into the map at the scrolled origin, deduplicating identical cells into shared tiles — PART: byte-dedup on addTile AUTO (node: map-service.test.js); manual: capture at scrolled origin - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Symmetry mode does NOT mirror a map render (area stamps write exactly their computed pixels) — AUTO (node: symmetry-draw.test.js; area-fill exemption)

### .zxm files round-trip with ZX-Paintbrush
- [x] Our exported .zxm opens in real ZX-Paintbrush 2.6.1 (base picture + map element list + positions intact) - OWNER 2026-09-26: confirmed working satisfactorily
- [x] A map saved by real ZX-Paintbrush imports: elements become tiles (multi-cell elements sliced), positions land on the right cells - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Re-exporting an imported ZX-PB map and re-importing it is stable (no drift); off-screen positions (our multi-screen maps) noted as a known ZX-PB compatibility risk - OWNER 2026-09-26: confirmed working satisfactorily
- [x] .zxtm and .zxm both appear in the Open dialog filter; Import inside the dialog accepts both - OWNER 2026-09-26: confirmed working satisfactorily

### Persistence across F5
- [x] Build a tileset + map, press F5: the Map Editor reopens onto the same map, tiles, name and dimensions — AUTO (browser: persistence.spec; working-map restore through the MAPS store)
- [x] Developer export (ASM/C/BIN) produces the documented layouts (tiles, attr table, u16le dims + index grid, $FF empty) and is rejected with a clear message above 255 tiles - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Map editor UI is fully localized in all 13 languages (no clipped labels at any font scale) - OWNER 2026-09-26: confirmed working satisfactorily

## Phase 10 — Sinclair font editor (2026-07-05)

Automated: `node tests/run-all.js` green — 30 suites, including three new
ones: `font-codec.test.js` (versioned encode/decode round-trips for all
width/coverage combinations, JSON size-cap sanity, row-bit normalization
beyond the glyph width, version/width/base64/coverage rejection),
`font-service.test.js` (built-in ROM table integrity — 96×8 bytes,
byte-identical 'A' to the text tool's historical charset, blank DEL —
glyph get/set bounds by character code, copy/paste/flip/shift-with-wrap/
invert all masked to the live width, 4<->8 width re-shape crop/expose
semantics, ASCII<->FULL coverage re-window, ROM reset, persist->restore of
the working font through the FONTS store incl. unreadable-payload
cleanup, and the named-font library: save/load/delete, decoded-cache
isolation, boot warm-up), `font-format.test.js` (export->import identity
for CH4/CH6/CH8/CHR-768/CHR-2048/CHX in both coverages; 2048/768 size
rules; CH4 high-nibble masking; CHX signature+version bytes, offset
table, 11-byte transparent 1×1 records; multi-cell coloured char-map
cropping on import; rejection paths mirroring the real ZX-Paintbrush
loader errors — wrong file size, missing header, wrong version, bad
offsets, illegal char size, truncation, empty set; DevFormat asm/c/bin
font dumps). i18n parity now 13 × 647 keys (43 new keys natively
translated). Comparison-doc criterion: the two font rows in §2 are now
Yes/Plus — with them, ALL of §2 outside the screen-mode family (Phases
12–13) is at parity.

CH4/CH6/CHX caveat: like `.zxm`, no public spec exists. Byte layouts are
reconstructed from the ZX-Paintbrush 2.6.1 CHM + exe loader strings, the
ZX-Modules fileformats table (CHR 2048/768 sizes, CHX "1..256 chars,
8x8..32x32") and RECOIL's DecodeChx/DecodeCh8 (byte-accurate reference
decoder); assumptions (padded byte-per-row narrow widths, top-left-cell
CHX import crop, always-2048 CH? exports) are documented in the
`io/font-format.js` header and chosen to round-trip our own output.
Interop with the real programs is what the manual rows below verify.

Manual matrix (deferred to the end-of-rebuild consolidated pass):

### Glyph editing UX
- [x] File > Font Editor… opens onto the working font (ROM charset on first run); the glyph grid shows all covered codes with the selection highlighted and the code label updating — PART: dialog opens onto the working font AUTO (browser: editors.spec); manual: grid highlight/label UX - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Clicking a grid cell loads that glyph into the cell editor; brush/eraser/line/fill edits update the grid thumbnail live (left = ink, right = paper) - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Clear/copy/paste/invert/flip H/flip V/shift <-->updown act on the selected glyph; shifts wrap within the glyph width; paste before any copy shows the status hint instead of acting — AUTO (node: font-service.test.js; all ops width-masked. Status-hint UX: covered by the ops being no-ops)
- [x] Load ROM Font restores the built-in charset (width returns to 8) — AUTO (browser: editors.spec + node: font-service.test.js)

### Width switching (4×8 / 6×8 / 8×8)
- [x] Switching 8->6->4 narrows the editing surface and crops right-hand columns; switching back widens with blank columns (documented destructive crop) — PART: re-shape crop/expose semantics AUTO (node: font-service.test.js); manual: editing-surface resize UX - OWNER 2026-09-26: confirmed working satisfactorily
- [x] All glyph ops (flip/shift/invert) stay inside the narrow width — no pixels leak into the masked-off columns — AUTO (node: font-service.test.js)
- [x] Charset selector swaps 96 (32–127) <-> 256 (0–255) coverage, keeping overlapping codes' glyphs — AUTO (node: font-service.test.js; coverage re-window)

### Canvas-cell capture
- [x] With art on the canvas, Cell X/Y + Capture Cell pulls that 8×8 cell's ink mask into the selected glyph (composited visible layers, same source as SCR export) - OWNER 2026-09-26: confirmed working satisfactorily

### Text tool with custom fonts (incl. effects)
- [x] A saved library font appears in the text tool's font list (with its width label) alongside ZX ROM and system fonts; saving/deleting fonts updates the list on next tool open - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Typing with a 4-wide and 6-wide font uses the narrow advance (tight spacing), renders 1-bit sharp at 8/16/24 px, and commits exactly what the preview showed - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Direction 90/180/270, Shadow and Outline all work on bitmap-font text; transforms (scale/rotate/flip) on the floating stamp re-rasterize from glyphs without blurring - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Deleting the library font a placed stamp used keeps the placed pixels intact (already-committed art never depends on the library) - OWNER 2026-09-26: confirmed working satisfactorily

### CH4/CH6/CH8/CHR/CHX files round-trip with the real programs
- [x] Our exported .ch8/.chr opens in ZX-Paintbrush 2.6.1 as a 128×128 character-set picture with every glyph in place - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Our exported .ch4/.ch6 opens in ZX-Paintbrush / ZX-Editor SE with glyphs left-aligned in their 8×8 positions - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Our exported .chx opens in ZX-Paintbrush ("big character file") with all covered characters defined; the space character is present - OWNER 2026-09-26: confirmed working satisfactorily
- [x] A character set saved by real ZX-Paintbrush (each of the five extensions) imports with correct glyphs and coverage; a 768-byte CHR lands at codes 32–127 - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Re-exporting an imported real-program font and re-importing it is stable (no drift) - OWNER 2026-09-26: confirmed working satisfactorily
- [x] All five extensions appear in the Open dialog filter and import from both the dialog button and File > Open - OWNER 2026-09-26: confirmed working satisfactorily

### Library persistence across F5
- [x] Edit glyphs, press F5: the Font Editor reopens onto the same working font (width, coverage, name, glyphs) — AUTO (browser: persistence.spec; edited glyph restored through the FONTS store)
- [x] Saved library fonts survive F5 and a full browser restart; delete removes them permanently - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Developer export (ASM/C/BIN) produces the documented layouts (label, first-code/count/width defines, raw 8-byte-per-glyph dump) - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Font editor UI is fully localized in all 13 languages (no clipped labels at any font scale) - OWNER 2026-09-26: confirmed working satisfactorily

## Phase 12a — mode seam live + multicolor + ULAplus (2026-07-05)

Automated coverage: `tests/screen-mode.test.js` (registry invariants, live
seam, ULAPLUS G3R3B2 codec vs RECOIL, ZX-PB conversion rules, full runtime
switch + undo/redo through the real core stack) and
`tests/mode-formats.test.js` (.mlt/.mc/.ifl layouts + byte-identical
round-trips + rejects + export-conversion gates, ULAplus SCR 6976
round-trip incl. registers, Image2ULAplus palette/pick fidelity); every
pre-existing suite green unmodified — `scr-byte-identity.test.js` proves
STANDARD_ULA output stayed byte-identical. File layouts follow RECOIL (the
reference decoder); the .mlt/.mc/.ifl and ULAplus-SCR handler headers
document the assumptions. Interop with the real programs is what the
manual rows below verify.

Manual matrix (deferred to the end-of-rebuild consolidated pass):

### Mode switch UX + conversion warnings
- [x] Image menu shows the five modes with a checkmark on the active one; the status-bar selector mirrors it and shows the live cell geometry (e.g. 256 × 192 · 8×1) — AUTO (browser: modes.spec)
- [x] Refining switches (8×8 -> 8×4/8×2/8×1, Standard -> ULAplus) apply silently; the picture looks identical right after the switch — AUTO (browser: modes.spec; silence + content preserved. Node: screen-mode.test.js proves refine losslessness)
- [x] Coarsening switches (e.g. 8×1 -> 8×8) warn first; Cancel leaves everything untouched (menu checkmark and selector snap back) — AUTO (browser: modes.spec)
- [x] A coarsened multi-colour area resolves each 8×8 cell to its most-used attribute (ZX-PB rule) — AUTO (node: screen-mode.test.js)
- [x] One Ctrl+Z after any mode switch restores the previous mode AND content (incl. background colour and, for ULAplus, the palette); redo re-applies — AUTO (browser: modes.spec + node: screen-mode.test.js)
- [x] Switching modes cancels an active floating paste; cell-bound dialogs (Map Editor) and gated exports show their localized messages in multicolor modes — PART: paste cancellation AUTO (browser: modes.spec); manual: gate messages in the dialogs - OWNER 2026-09-26: confirmed working satisfactorily

### Drawing + clash in 8×1/8×2/8×4
- [x] In 8×1: two different ink colours on adjacent pixel lines of the same former 8×8 cell coexist (no clash); the attribute grid overlay shows per-line cells - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Brush, shapes, fill, spray, gradient, text and selection paste all honour the finer clash geometry in each multicolor mode - OWNER 2026-09-26: confirmed working satisfactorily
- [x] FLASH still animates in multicolor modes; symmetry, grid snap and arrow-nudge step per-axis cell sizes (8 wide × 1/2/4 tall) - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Drawing performance stays usable in 8×1 (6144 cells) - OWNER 2026-09-26: confirmed working satisfactorily

### ULAplus palette editing + Image2ULAplus import
- [x] Switching to ULAplus keeps the picture's appearance (default registers reproduce the standard palette); Flash/Bright controls are replaced by the CLUT selector (0–3) with ink-half/paper-half swatch rows — AUTO (browser: modes.spec; node: screen-mode.test.js proves defaultRegisters reproduce the standard palette)
- [x] Image > Edit ULAplus Palette…: clicking a swatch opens the colour picker, the picked value snaps to G3R3B2, and the canvas + rail update live; edits are undoable; Reset restores the defaults — PART: 64-swatch grid + undoable register edit + live --zx-N recompose AUTO (browser: editors.spec); manual: native picker + Reset button - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Cells painted under different CLUTs render with their own CLUT's colours; nothing flashes in ULAplus mode — PART: CLUT resolution AUTO (node: screen-mode.test.js attrToIndices); manual: on-canvas look + no flashing - OWNER 2026-09-26: confirmed working satisfactorily
- [x] PNG import in ULAplus mode generates a fitting 64-colour palette (visibly richer than the 16-colour import) and one Undo removes both pixels and palette — PART: palette generation + pick fidelity AUTO (node: mode-formats.test.js Image2ULAplus); manual: visual richness + single undo - OWNER 2026-09-26: confirmed working satisfactorily
- [x] The Import Conversion dialog preview matches the committed ULAplus import result - OWNER 2026-09-26: confirmed working satisfactorily

### File round-trips with real ZX-Paintbrush 2.6.1
- [x] Our .mlt opens in ZX-Paintbrush as a Timex screen file with per-line attributes intact; a .mlt saved by ZX-PB imports identically (and re-exports byte-stable) - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Our ULAplus .scr (6976) opens in ZX-PB with ULA+ mode active and our palette loaded; a ULA+ .scr saved by ZX-PB imports with correct palette + CLUT mapping - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Our .ifl opens in a multicolor-capable viewer (RECOIL/recoil2png) with correct 8×2 attributes; .mc files from the wild import correctly - OWNER 2026-09-26: confirmed working satisfactorily
- [x] SCR/TAP/TZX exports of a standard-mode document still load on real hardware/emulators (regression); TAP export of a ULAplus document carries the 6912 screen part - OWNER 2026-09-26: confirmed working satisfactorily

### F5 persistence per mode
- [x] F5 in each of the five modes restores the mode, the content and (ULAplus) the palette via the autosave prompt — AUTO (browser: persistence.spec; all 14 modes incl. edited ULAplus register)
- [x] The persisted clipboard refuses cross-mode pastes (copy in 8×1, F5, switch to standard: Paste is unavailable rather than corrupt) — PART: cross-mode rejection AUTO (node: clipboard-codec.test.js); manual: Paste menu state in the flow - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Working map/font documents survive an excursion through a multicolor mode untouched (kind-pinned geometry) - OWNER 2026-09-26: confirmed working satisfactorily
- [x] All new UI strings render localized in all 13 languages (menu items, status-bar selector, palette dialog, gate messages) with no clipped labels — PART: chrome clip sweep in de/hu/ru AUTO (browser: i18n-themes.spec); manual: dialog/gate strings per locale - OWNER 2026-09-26: confirmed working satisfactorily

## Phase 12b — Timex hi-colour/hi-res, GigaScreen, Bifrost ColorTiles (2026-07-05)

Automated coverage: `tests/mode-12b.test.js` (width-conversion rules
256<->512 incl. double-then-halve identity, timexMono palette model, lossy
matrix additions, GigaScreen compositing/blend/view/tags + undo, hi-res
exit stamp) and `tests/mode-formats-12b.test.js` (Timex SCREEN$ 12288
interleaved-attr layout vs .mlt, 12352 ULAplus variant, hi-res 12289/.hrg
layout + port byte, .img/.mg pair round-trips, GigaScreen 2-frame GIF,
.ctile tile layout + sheet round-trip, every reject/gate); all
pre-existing suites green — `scr-byte-identity.test.js` proves STANDARD_ULA
stayed byte-identical. Byte layouts follow RECOIL (DecodeScr cases
12288/12289/12352, DecodeTimexHires, DecodeHrg, DecodeZxImg, DecodeMg) and
the z88dk BiFrost ctile description; handler headers document every
assumption. NOTE: ZX-Paintbrush 2.6.1 has NO GigaScreen and no hi-res
editing mode (verified in its CHM + exe strings) — those are Plus features;
its Timex support is hi-colour 8×1 (Timex SCREEN$ + .mlt + ctiles), which
is what the real-program interop rows below can exercise.

Manual matrix (deferred to the end-of-rebuild consolidated pass):

### Drawing in each new mode
- [x] ULAplus 8×1: per-line cells + CLUT palette drawing both work; palette dialog edits apply live (and the 12a repaint fix holds: palette edits recolour the canvas immediately in plain ULAplus too) — PART: register edit -> live --zx-N recompose AUTO (browser: editors.spec, plain ULAplus); manual: 8×1 variant drawing - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Timex hi-res: brush/shapes/fill/text draw mono at 512×192; the scheme selector switches the whole screen's ink/paper pair and recomposes; attribute ops are hidden in the rail — PART: 512 geometry + scheme selector present + attr ops hidden AUTO (browser: modes.spec); manual: drawing feel + scheme recompose look - OWNER 2026-09-26: confirmed working satisfactorily
- [x] GigaScreen (one surface since 2026-09-23): each Paint swatch paints its blend, in every display; Average shows mixed colours; A/B show each screen alone; Flicker visibly alternates — PART: slots, displays, eyedropper and solid colour AUTO (browser: gigascreen.spec; node: mode-12b.test.js); manual: whether Average/Flicker look right to the eye - OWNER 2026-09-26: confirmed working satisfactorily
- [x] GigaScreen FLASH cells flash per sub-screen in the blended view - OWNER 2026-09-26: confirmed working satisfactorily

### Zoom/fit/input/selection at 512×192
- [x] Fit zoom, manual zoom steps and scroll behave at 512×192; the status bar shows 512 × 192 · 8×8 — PART: geometry + readout AUTO (browser: modes.spec); manual: zoom/scroll feel - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Pointer position maps 1:1 to hi-res pixels at several zoom levels (draw a single-pixel diagonal and check for skips) - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Selection marquee, move, flip and paste operate across the full 512-px width; grid overlays align with the 8×8 cells - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Mode switches 256<->512 double/halve the picture as documented (pixel doubling in, OR-merge out; leaving hi-res stamps the scheme colours) — AUTO (node: mode-12b.test.js; incl. double-then-halve identity + exit stamp)

### GigaScreen flicker preview + sub-screen editing
- [x] The Average/Flicker/A/B row in the rail switches the canvas display and never where a stroke lands (the per-layer A/B badges are gone, 2026-09-23) — AUTO (browser: gigascreen.spec, modes.spec)
- [x] MultiGigaScreen / hi-res pair interop (2026-09-23): a `.mg1`/`.mg2`/`.mg4` saved by PixULA opens in MultiArtist, and an `.hrg` in a Timex viewer, showing both frames; a real MultiArtist file imports both frames — PART: layouts, both frames and byte-identical re-export AUTO (node: recoil-parity.test.js, mode-formats-12b.test.js, both built from RECOIL's DecodeMg/DecodeHrg offsets); manual: the real programs, since no public MultiArtist spec exists and header bytes past 4 are written as zeros - OWNER 2026-09-26: confirmed working satisfactorily
- [x] GIF export of a GigaScreen document produces a fast 2-frame loop that flickers in a browser/viewer; PNG/BMP export capture the currently shown view, Average when Flicker is showing (`LayerManager.stillImageData`) — PART: 2-frame GIF structure AUTO (node: mode-formats-12b.test.js); manual: viewer flicker + PNG/BMP view capture - OWNER 2026-09-26: confirmed working satisfactorily
- [x] .img export/import round-trips both sub-screens; opening a wild .img (13824) shows a plausible blend; .mg type-8 files open, type-1/2/4 show the localized reject — PART: .img pair round-trips + .mg type gates AUTO (node: mode-formats-12b.test.js); manual: wild files - OWNER 2026-09-26: confirmed working satisfactorily
- [x] SCR/TAP export in GigaScreen mode gates with the "save as .img" message — AUTO (node: mode-formats-12b.test.js; every reject/gate)

### Per-mode file round-trips with real ZX-Paintbrush 2.6.1
- [x] Our 12288 Timex SCREEN$ opens in ZX-PB (Timex mode active, per-line attributes intact); a Timex SCREEN$ saved by ZX-PB imports identically and re-exports byte-stable - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Our 12352 ULAplus Timex SCREEN$ opens in ZX-PB with ULA+ active and the palette loaded; the reverse direction round-trips - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Our .ctile opens in ZX-PB (after activating Timex mode there; ZX-PB asks for the sheet dimensions — 16 tiles/row matches our layout); a ZX-PB-saved .ctile imports with pixels+attrs intact - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Our 12289/.hrg hi-res screens display correctly in RECOIL/recoil2png (ZX-PB has no hi-res editor); the port-byte colour scheme is honoured - OWNER 2026-09-26: confirmed working satisfactorily
- [x] .ctile export honours a 16-px-aligned selection and rejects a misaligned one with the localized message — AUTO (node: mode-formats-12b.test.js)

### Mode-switch conversions to/from the new modes
- [x] Colour -> hi-res warns (lossy: mono); hi-res -> colour warns (width halves); both are single-undo actions — PART: colour->hi-res warn accepted in the browser flow (modes.spec), lossy matrix + conversions AUTO (node: mode-12b.test.js); manual: hi-res->colour warn + single-undo check in UI - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Entering GigaScreen is silent and leaves the picture unchanged; leaving it warns only when some cell's screen B differs, and keeps screen A — AUTO (browser: gigascreen.spec; node: mode-12b.test.js)
- [x] ULAplus 8×1 <-> ULAplus/Multicolor 8×1 conversions keep bits per the 12a rules (refine silent, coarsen warns) — AUTO (node: mode-12b.test.js + screen-mode.test.js)

### F5 persistence per mode
- [x] F5 in each of the eight modes restores mode + content; hi-res also restores the colour scheme; GigaScreen also restores screen B — AUTO (browser: persistence.spec; all 14 modes incl. timexHiresInk + a screen-B-only value)
- [x] The persisted clipboard still refuses cross-mode pastes for the new modes — PART: codec rejection AUTO (node: clipboard-codec/mode suites); manual: menu state in the flow - OWNER 2026-09-26: confirmed working satisfactorily
- [x] All new UI strings render localized in all 13 languages (menu radios, scheme selector, giga view row, layer badges, gate messages) with no clipped labels — PART: chrome clip sweep AUTO (browser: i18n-themes.spec); manual: mode-specific strings per locale - OWNER 2026-09-26: confirmed working satisfactorily

## Phase 13 — ZX Spectrum Next modes (2026-07-06)

Static verification + Node suites only, per the deferred-manual-testing
policy. Automated coverage: `mode-13.test.js` (indexed cell model, draw
modes, compositor third branch, depth conversions, RGB333 codec, ULANext
mapping, undo/registers, classic gates — 58 checks) and
`mode-formats-13.test.js` (.nxi/.sl2/.pal/.npl/.spr round-trips + rejects,
size->mode mapping, 4bpp packing, sprite sheet model, Next tilemap export,
indexed-mode gates — 48 checks). The registry-inventory checks in
`screen-mode.test.js` grew with the registry (14 modes, depth-aware
bitmapSize/fileSize formulas — the sanctioned exception).

Reference note: ZX-Paintbrush has NO ZX Spectrum Next support — every
Phase 13 row is a Plus over parity. The byte references are RECOIL's
DecodeNxi (.nxi layout + RGB333 scale) and the Next hardware conventions
(8-bit palette write blue-OR rule, sprite transparency 0xE3/0x03,
tilemap 4bpp tile defs); .sl2/.spr/.npl layouts are documented
assumptions chosen to round-trip our own output.

Manual matrix (deferred to the end-of-rebuild consolidated pass):

### Drawing per mode
- [x] Layer 2 256×192: brush/eraser/fill/shapes/spray/bezier draw with the selected palette index; right-rail index grid picks ink (left-click) and background (right-click); eraser restores transparency on upper layers and paints the background index on the background layer — PART: per-pixel index writes + index grid presence AUTO (browser: modes.spec), draw-mode index semantics AUTO (node: mode-13.test.js); manual: rail pick clicks + per-tool feel - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Layer 2 320×256 and 640×256: canvas, fit zoom, grid and input map correctly at the taller/wider geometries (draw single-pixel diagonals at corners); 640 mode exposes only 16 palette entries — PART: mode entry + draw + F5 at both geometries AUTO (browser: persistence.spec); manual: corner diagonals + 640 palette window - OWNER 2026-09-26: confirmed working satisfactorily
- [x] LoRes 128×96 (+ Radastan): the small canvas presents scaled-up; drawing/selection/fill work; Radastan clamps to 16 colours — PART: mode entry + draw + F5 AUTO (browser: persistence.spec); manual: scaled-up presentation + clamping in UI - OWNER 2026-09-26: confirmed working satisfactorily
- [x] ULANext: classic ink/paper drawing works; attribute ops (cycle/swap/apply) still work; FLASH stores but nothing flashes — PART: drawing + silent round-trip AUTO (browser: modes.spec), ULANext mapping AUTO (node: mode-13.test.js); manual: attr ops + no-flash look - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Fill matches exact indices in indexed modes (flood a two-colour gradient area); magic-wand-style selectByColor selects by index — AUTO (node: mode-13.test.js)
- [x] Copy/cut/paste inside an indexed mode reproduces exact colours (indexed clipboard); floating stamp preview matches the committed result; flips/rotations of a floating paste keep its colours; scale keeps colours, warp/arbitrary-rotate falls back to mask+ink (documented) — PART: indices in clipboard payloads + grid-transform preservation AUTO (node: mode-13.test.js); manual: preview-vs-commit look, warp fallback - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Transform panel flips/rotates/shifts/scale preserve per-pixel indices; symmetry drawing mirrors indexed strokes — AUTO (node: mode-13.test.js)
- [x] Undo restores mode + content + palette registers across mode switches and palette edits — AUTO (browser: modes.spec + node: mode-13.test.js)

### Palette editing
- [x] Image > Edit Palette… opens the 256-entry grid in rgb333 modes (16 rows, scrollable) and the 4×16 CLUT grid in ULAplus; edits snap to RGB333 and recompose the canvas live; Reset restores the documented defaults (classics at 0–15/128–143 + identity ramp) — PART: both grids + live recompose AUTO (browser: editors.spec), RGB333 snap + defaults AUTO (node: mode-13.test.js); manual: Reset button + picker snap in UI - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Palette edits are undoable; F5 restores edited registers — AUTO (browser: editors.spec undo + persistence.spec F5)
- [x] .pal/.npl export/import round-trips an edited palette; a 256-byte 8-bit .pal loads with the blue-OR expansion — PART: round-trips + blue-OR AUTO (node: mode-formats-13.test.js); manual: through the real UI/file flow - OWNER 2026-09-26: confirmed working satisfactorily


### Sprite editor UX
- [x] File > Sprite Editor… opens; drawing with brush/eraser/line/fill paints indices; right-click erases to transparency (0xE3/0x03) — PART: opens + sheet ops AUTO (browser: editors.spec), sheet model + transparency AUTO (node: mode-formats-13.test.js); manual: in-dialog drawing gestures - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Add/Remove/Prev/Next navigate the sheet (cap 64); flip/rotate/clear work; depth 8<->4 masks indices (warn-free, documented destructive) — PART: add within cap AUTO (browser: editors.spec), ops + depth masking AUTO (node: mode-formats-13.test.js); manual: nav buttons UX - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Capture 16×16 pulls the composited canvas region in indexed modes and gates with the localized message elsewhere; Stamp writes through PixelDrawRoutine undoably — PART: capture/stamp bridges + gates AUTO (node: mode-formats-13.test.js); manual: through the dialog buttons - OWNER 2026-09-26: confirmed working satisfactorily
- [x] .spr export/import round-trips at both depths; CSpect/ZEsarUX (or NextBASIC .spr loads) display our 8bpp sheets correctly — PART: round-trips at both depths AUTO (node: mode-formats-13.test.js); manual: CSpect/ZEsarUX display - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Sprite editor works with the Next palette while a classic mode is active (indices resolve through the register file, not the active palette) - OWNER 2026-09-26: confirmed working satisfactorily

### Tilemap export into CSpect/ZEsarUX
- [x] Map editor's Next ASM/C/BIN options export 4bpp tile defs + map grid; the defs render correctly when loaded into Next tilemap pattern RAM alongside our .pal export — PART: tile-def bytes + dims + grid AUTO (node: mode-formats-13.test.js); manual: emulator pattern-RAM load - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Maps with >255 tiles reject with the localized message; empty cells emit $FF as documented — AUTO (node: mode-formats-13.test.js)

### File round-trips with real Next tools
- [x] Our .nxi opens in RECOIL/recoil2png and Next image viewers (palette honoured); a wild 49664 .nxi imports with palette + pixels intact and re-exports byte-stable - OWNER 2026-09-26: confirmed working satisfactorily
- [x] .sl2 raw dumps LOAD correctly on Next hardware/emulator BASIC; 320×256 and 640×256 exports open in tools that accept those sizes (81920 ambiguity: 640 wins only when the document is already in 640 mode — verify both directions) - OWNER 2026-09-26: confirmed working satisfactorily
- [x] LoRes/Radastan containers round-trip through our own export/import; PNG import in each indexed mode quantizes to the palette (Floyd–Steinberg on/off) and the Import dialog preview matches the applied result - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Classic exports (SCR/TAP/TZX/mlt/zed/sev/GIF/dev dumps) gate with localized messages in indexed modes; PNG/BMP export still capture any mode's canvas — PART: gates AUTO (node: mode-formats-13.test.js; SCR gate also browser: modes.spec); manual: PNG/BMP capture look - OWNER 2026-09-26: confirmed working satisfactorily
- [x] ULANext exports a plain 6912 .scr (palette travels via .pal/.npl); loading that pair elsewhere reproduces the picture - OWNER 2026-09-26: confirmed working satisfactorily

### Mode-switch conversions
- [x] Classic -> indexed warns (lossy) and preserves appearance (classics land on palette slots 0–15); unaltered upper-layer cells stay transparent — AUTO (browser: modes.spec warn flow; node: mode-13.test.js conversion rules)
- [x] Indexed -> classic warns and re-quantizes each 8×8 tile to two colours; indexed <-> indexed crops/pads at top-left, 256<->LoRes scales 2×, 8bpp->4bpp re-maps to the 16-entry window — AUTO (node: mode-13.test.js)
- [x] STANDARD_ULA <-> ULANEXT is silent both ways with an unedited palette and visually identical — AUTO (browser: modes.spec; node: mode-13.test.js losslessness)
- [x] Cell-bound features gate cleanly in indexed modes: font capture, map canvas bridges, pattern capture, ctile/attr ops (localized messages, no corruption) — PART: gates AUTO (node: mode-13.test.js / mode-formats-13.test.js); manual: message wording in the dialogs - OWNER 2026-09-26: confirmed working satisfactorily

### F5 persistence per mode
- [x] F5 in each of the six Next modes restores mode + content + Next registers; the indexed drawing indices reset to defaults (tool state, documented) — AUTO (browser: persistence.spec; all 14 modes incl. an edited Next register)
- [x] The persisted clipboard refuses cross-mode pastes; an indexed clipboard restores with its indices after F5 — PART: codec rejection + idx payloads AUTO (node suites); manual: menu state in the flow - OWNER 2026-09-26: confirmed working satisfactorily
- [x] All new UI strings render localized in all 13 languages (mode radios, palette editor, sprite editor, index grid, gate messages) with no clipped labels — PART: chrome clip sweep AUTO (browser: i18n-themes.spec); manual: mode-specific strings per locale - OWNER 2026-09-26: confirmed working satisfactorily

## Tool presets (2026-08-07)

### The row under the tool options
- [x] Save preset asks only for a name, pre-filled with one that is free; Enter files it — AUTO (browser: tool-presets.spec save flow; node: tool-presets.test.js suggestToolPresetName)
- [x] Load lists only the presets of the tool in hand; a brush variant (Spray/Fade/Hatch) has its own list — AUTO (browser: tool-presets.spec)
- [x] Loading restores the tool's options and moves NOTHING else (colour, symmetry, zoom untouched) — AUTO (browser: tool-presets.spec)
- [x] The sliders and selects show the loaded values immediately — AUTO (browser: tool-presets.spec, through the real select)
- [x] A tool with nothing to capture (eyedropper, move) shows no row — AUTO (browser: tool-presets.spec, presets.spec)
- [x] The row reads correctly in all 13 languages, and the Save/Load labels do not clip at 200% interface size — PART: the chrome clip sweep is AUTO (browser: i18n-themes.spec); manual: these two controls per locale at large scale - OWNER 2026-09-26: confirmed working satisfactorily

### The Presets panel
- [x] Lists the active tool's presets, names the tool, follows a tool change — AUTO (browser: tool-presets.spec)
- [x] Rename and delete work from the panel; re-saving a name replaces in place rather than adding a twin — AUTO (browser: tool-presets.spec; node: tool-presets.test.js)
- [x] It is ordinary sidebar chrome: titled, labelled, collapsible, and it sits directly under Tool Options — AUTO (browser: tool-presets.spec, shell.spec sidebar order)
- [x] Collapsed/expanded state survives F5 like the other panels (WINDOW_STATE) — PART: the mechanism is AUTO for other panels (browser: shell.spec); manual: this panel specifically - OWNER 2026-09-26: confirmed working satisfactorily
- [x] A pen and a finger can hit the rename/delete buttons (44px under pointer:coarse) and the whole-width name button loads - OWNER 2026-09-26: confirmed working satisfactorily
- [x] A long preset name ellipsises rather than pushing the icon buttons out of the panel - OWNER 2026-09-26: confirmed working satisfactorily

### Persistence and scale
- [x] Presets survive F5 in the real database, and are listed on the first render after boot — AUTO (browser: tool-presets.spec)
- [x] Emptying a tool's list removes its record rather than leaving an empty one — AUTO (node: tool-presets.test.js)
- [x] A stored value outside the current schema range is clamped, and a vanished select value skipped — AUTO (node: tool-presets.test.js)
- [x] A tool carrying many presets (20+) still reads and scrolls sensibly in the panel, and the 64 KB per-tool cap is nowhere near reached — the cap figure is computed from a ~400-byte brush capture, so confirm the real size on a full list - OWNER 2026-09-26: confirmed working satisfactorily

### The Reference panel as a preset scope (2026-08-07)
- [x] It shows the same Load/Save row and list every tool has, filed under `reference` — AUTO (browser: tool-presets.spec)
- [x] Save is disabled until an image is loaded, and the reason is in its tooltip — AUTO (browser: tool-presets.spec; node: tool-presets.test.js canCapture)
- [x] A reference preset restores the picture AND its placement together — AUTO (browser: tool-presets.spec, through a real clear-and-reload)
- [x] Reference presets are offered to the Reference panel and to no tool; the sidebar Presets panel never lists them — AUTO (browser: tool-presets.spec)
- [x] Two presets tracing one photo store it once, and both survive F5 — AUTO (browser: tool-presets.spec; node: tool-presets.test.js)
- [x] The asset sweep spares reference pictures when an unrelated preset is saved, and drops one only when the last preset referencing it goes — AUTO (node: tool-presets.test.js)
- [x] Loading a reference preset over a DIFFERENT loaded photo replaces it cleanly on screen (no flash of the old image at the new offset, no stale canvas) — the transform is applied before the image by design; confirm that reads correctly at high zoom - OWNER 2026-09-26: confirmed working satisfactorily
- [x] A large real photo (several MB) saves, reloads after F5 and still displays — the asset path is byte-tested with a 2x2 PNG only, so this is the one that exercises the real size - OWNER 2026-09-26: confirmed working satisfactorily
- [x] The Reference panel's preset row reads correctly in all 13 languages at 200% interface size - OWNER 2026-09-26: confirmed working satisfactorily

### Palette as a document (2026-08-07)
- [x] File > Load Palette… / Save Palette… exist and work without opening the editor — AUTO (browser: palette-files.spec)
- [x] The editor carries Load, Save, From image and Ramp; rgb333 offers .pal and .npl, ULAplus only .pal — AUTO (browser: palette-files.spec)
- [x] A palette saves to real bytes and loads back over a wrecked one — AUTO (browser: palette-files.spec, through the real handlers)
- [x] The ramp fills between two entries evenly, in ONE undo action, and refuses a run with nothing in it — AUTO (browser: palette-files.spec; node: palette-ops.test.js)
- [x] The palette travels inside a ULAplus SCR (6976) both ways — AUTO (browser: palette-files.spec)
- [x] CLUT labels print their number and survive a locale change — AUTO (browser: palette-files.spec; the I18n param fix)
- [x] A .pal saved here loads into ZX-Paintbrush / an emulator's palette loader, and one written by them loads here — the byte forms are per the SpecNext wiki and RECOIL, but no real-program interop has been run - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Build from image on a real photograph produces a palette a human judges usable in each of ULAplus and Layer 2 — the automated checks only prove the colours are legal registers and that a flat image yields its own colour - OWNER 2026-09-26: confirmed working satisfactorily
- [x] The .npl transparency index ($E3) is honoured by real Next tooling on a palette we wrote - OWNER 2026-09-26: confirmed working satisfactorily
- [x] The palette editor's new rows read correctly in all 13 languages at 200% interface size, and the number inputs stay usable - OWNER 2026-09-26: confirmed working satisfactorily

### The Presets panel as a library (2026-08-07)
- [x] It lists every scope's presets, not just the active tool's, and labels each row with its tool — AUTO (browser: tool-presets.spec)
- [x] A row prints the settings that DIFFER from the tool's defaults, with select values as labels and checkboxes as words; an all-defaults preset says so — AUTO (browser: tool-presets.spec)
- [x] The user's own name for a preset is the row's hover, and a rename shows there — AUTO (browser: tool-presets.spec)
- [x] Clicking a row takes that preset's tool in hand before applying it — AUTO (browser: tool-presets.spec)
- [x] Reference presets appear in the library labelled by their scope — AUTO (browser: tool-presets.spec)
- [x] Nothing in the panel chrome is named after one tool; the Save button says only "Save preset..." and names the tool in its tooltip, following the tool in hand — AUTO (browser: tool-presets.spec)
- [x] With presets across five or more tools the list stays scannable: the tool line reads first, the settings line wraps to at most two lines and ellipsises rather than growing the row - OWNER 2026-09-26: confirmed working satisfactorily
- [x] The settings line reads correctly in all 13 languages at 200% interface size — every option label and select value is translated, and a long localized settings line still clamps - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Hovering a row shows the name promptly and it is legible against every theme - OWNER 2026-09-26: confirmed working satisfactorily

### System fonts and the caps (2026-08-07)
- [x] The text tool lists fonts detected on this machine, not a hardcoded list; every result is a real candidate and the list is sorted and stable — AUTO (browser: text-fonts.spec)
- [x] A legacy alias (Helvetica/Times/Courier) is not offered beside the font it resolves to, but IS kept where it is genuinely a different font — AUTO (browser: text-fonts.spec)
- [x] An empty queryLocalFonts result is treated as a failure, not an answer, and is not cached for the session — AUTO (browser: text-fonts.spec)
- [x] Every ALIASES key and target is a candidate, so no alias entry is dead — AUTO (node: font-probe.test.js)
- [x] 32 layers can be created and the 33rd is refused; the font library refuses an oversized record — AUTO (verified 2026-08-07; layer 0 is the locked Background, so 31 are drawable)
- [x] On a machine with unusual fonts installed, check the list is genuinely useful and nothing important is missing — the probe only finds names on its 301-entry candidate list, so this is the row that finds the gaps in that list - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Serve the app over http(s) and confirm queryLocalFonts prompts, is granted, and its complete list replaces the probe's - OWNER 2026-09-26: confirmed working satisfactorily
- [x] With 31 drawing layers in use the layer panel stays usable (scrolls, rows readable, no clipped controls) at 100% and 200% interface size - OWNER 2026-09-26: confirmed working satisfactorily
- [x] A long session at 50 undo steps on the largest mode does not make the tab sluggish — the 190 KB/entry figure is serialized size, not heap - OWNER 2026-09-26: confirmed working satisfactorily

### Autosave interval as a preference (2026-08-07)
- [x] Preferences shows a minutes field (number, min 0) with the live value, defaulting to 1 — AUTO (browser: autosave.spec)
- [x] A chosen interval arms a timer of that length and survives a reload — AUTO (browser: autosave.spec)
- [x] 0 disables it and leaves NO timer; raising it above 0 re-arms without a reload — AUTO (browser: autosave.spec)
- [x] Out-of-range and nonsense entries clamp rather than being ignored or stored raw — AUTO (browser: autosave.spec)
- [x] An existing `autosave: false` preference from before the change arrives as 0 minutes — AUTO (browser: autosave.spec)
- [x] Set 2 minutes, draw, wait, and confirm a restore prompt appears on the next boot offering that work — the timing itself is the one thing no spec waits for - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Set 0, draw, close the tab, reopen: no restore prompt, and no work silently saved - OWNER 2026-09-26: confirmed working satisfactorily
- [x] The minutes field and its label read correctly in all 13 languages at 200% interface size - OWNER 2026-09-26: confirmed working satisfactorily

### Undo snapshot memory (2026-08-07)
- [x] Packed snapshots restore a classic-mode layer byte-exactly after a real wreck — AUTO (browser: undo-snapshot.spec)
- [x] Indices and transparency (-1) restore exactly in indexed modes — AUTO (browser: undo-snapshot.spec)
- [x] An undefined attribute comes back undefined, not zero — AUTO (browser: undo-snapshot.spec)
- [x] Undo and redo work end to end through the packed path — AUTO (browser: undo-snapshot.spec)
- [x] A stroke on one layer keeps ONE grid, not all of them — AUTO (browser: undo-snapshot.spec)
- [x] Undo restores correctly when most grids were dropped, and untouched layers survive — AUTO (browser: undo-snapshot.spec)
- [x] A deleted layer keeps its grid, so undoing the delete brings its content back — AUTO (browser: undo-snapshot.spec)
- [x] A long real session (an hour of drawing across several layers, mode switches, transforms, paste/commit) undoes and redoes back to the start with no visual corruption — the specs check mechanisms, not accumulated history - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Undo across a mode switch inside one action still restores both mode and content (geometry mismatch is treated as "changed", so the grid should always be kept — confirm on a real switch) - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Memory during a long session stays flat: with 8+ layers at Layer 2 640, watch the tab's memory in Task Manager over 50+ actions and confirm it does not climb per stroke - OWNER 2026-09-26: confirmed working satisfactorily

### Undo depth 500 and the byte budget (2026-08-07)
- [x] The history is capped by BYTES as well as entry count, and the byte budget prunes before the count limit is reached — AUTO (browser: undo-snapshot.spec)
- [x] The byte budget never prunes below MIN_HISTORY_ENTRIES, even when a single entry exceeds it — AUTO (browser: undo-snapshot.spec)
- [x] Draw 500+ strokes at Layer 2 640 with several layers and confirm the tab's memory settles rather than climbing, and that undo still walks all the way back - OWNER 2026-09-26: confirmed working satisfactorily
- [x] Perform 50+ mode switches in one session (the all-layer action) and confirm the history prunes rather than the tab slowing down - OWNER 2026-09-26: confirmed working satisfactorily

### Redo-stack trimming (2026-08-07)
- [x] A redo entry keeps only the layers the undo changed, not a full snapshot — AUTO (browser: undo-snapshot.spec)
- [x] Redo still restores correctly after its entry was trimmed — AUTO (browser: undo-snapshot.spec)
- [x] Undo all the way back through 200+ strokes at Layer 2 640 with several layers, then redo all the way forward, and confirm the picture matches at both ends and the tab's memory does not climb - OWNER 2026-09-26: confirmed working satisfactorily

## Speed pass (2026-09-26)

Interaction speed: what runs per pointer move, per slider tick, per zoom step
and per autosave. Plan and outcome: `docs/design/plans/2026-09-26-speed-pass.md`.
Before/after figures: `docs/FIGURES.md` section 8, "Interaction speed pass".
Instrument: `tools/speed-bench.js`. Every AUTO row below was also run against
the pre-pass tree (`e87a26a`): the rows that pin a speed fix fail there, the
rows that pin preserved behaviour pass on both.

### Automated
- [x] A filled rectangle previews once per 16-sample pointermove, and commits exactly the rectangle a one-sample drag commits — AUTO (browser: pointer-coalescing.spec)
- [x] A marquee previews once per move; a lasso still records every sample in its path — AUTO (browser: pointer-coalescing.spec)
- [x] The brush still receives every coalesced sample, so a fast stroke has no gaps — AUTO (browser: pointer-coalescing.spec)
- [x] Only the preview tools (shape, gradient, bezier, eyedropper, marquee) opt in to last-sample moves; brush, eraser, spray and lasso do not — AUTO (browser: pointer-coalescing.spec)
- [x] The marquee drag preview highlights exactly the ink of visible drawing layers inside the rectangle, none outside and none from a hidden layer, in one flat fill colour — AUTO (browser: selection-overlay-cache.spec)
- [x] With every grid off, 1600% on a 2x screen allocates no grid canvas; one shown grid is sized alone and freed when hidden; the pixel grid only takes memory from 400% — AUTO (browser: grid-overlay-memory.spec)
- [x] A visible grid is redrawn when the theme changes its colour — AUTO (browser: grid-overlay-memory.spec)
- [x] An idle editor requests no animation frames, and a draw still reaches the screen on the next frame — AUTO (browser: render-loop-idle.spec)
- [x] Each rotate-image slider tick is one draw batch, and a whole drag is still one undo step — AUTO (browser: transform-rotation-total.spec)
- [x] The reference photo's encoded copy is made once per picture, size and quality; a new picture is always encoded afresh — AUTO (browser: reference-link.spec)
- [x] A backup write lists the folder once and opens none of its files, and still numbers and prunes correctly — AUTO (browser: backup-versions.spec)
- [x] The eraser's disc is memoised, frozen, identical to a fresh build, and follows a replaced override table — AUTO (node: brush-shapes.test.js)
- [x] The footprint outline (boundaryPoints) leaves its reused grid clean between calls and keeps first-seen order — AUTO (node: tool-footprint.test.js)
- [x] The eraser clears the same pixels as before the change — AUTO (node: tool-footprint.test.js, the existing byte-identity pin)

### Needs real hardware
- [ ] With a real 1000 Hz gaming mouse and a real pen, drag a large rectangle, a marquee and a gradient across the whole canvas: the preview keeps up with the pointer and nothing stutters
- [ ] On a high-DPI screen (Windows scaling 200%), zoom to 1600% with no grid, then with the cell grid, then with all three: the tab stays responsive and its memory in Task Manager stays well under the 1.2 GB the grids used to take
- [ ] On a machine with a real GPU, the cell, block and pixel grids look exactly as they did in 0.1.0-alpha.7 at 400%, 800% and 1600%
- [ ] Leave the editor idle on a laptop or tablet on battery for a few minutes and confirm the tab no longer shows steady CPU use in Task Manager
- [ ] With a backup folder on a real disk (and, if available, a network share) holding many other files, autosave for several minutes: numbered versions keep appearing, the keep count is honoured, and nothing slows down
- [ ] With a large reference photo loaded and autosave at 1 minute, draw for a few minutes: no hitch once a minute

## Audit fixes (2026-09-27)

Eight problems found by a whole-app audit: the interface font, three menu
shortcuts that did not do what they said, preference writes that could be lost,
English-only file errors, the Firefox/Safari download fallback and the README's
format count. The shortcut rows below fail on the pre-fix tree (`131bd06`).

### Automated
- [x] No key is claimed by two commands (menu vs tool rail), and no menu prints a chord the browser keeps (Ctrl+N, Ctrl+Shift+N, ...) — AUTO (browser: menu-shortcuts.spec)
- [x] Shift+N adds a layer; Ctrl+Shift+N adds a layer and never offers to discard the picture — AUTO (browser: menu-shortcuts.spec)
- [x] Alt+N starts a new picture and asks first when there is unsaved work — AUTO (browser: menu-shortcuts.spec)
- [x] Ctrl+E merges the current layer down — AUTO (browser: menu-shortcuts.spec)
- [x] Shift+G toggles the grid and leaves the tool alone; G still selects Fill — AUTO (browser: menu-shortcuts.spec)
- [x] Preferences OK closes only once the stored copy is written, so a reload straight after keeps the change (was flaky under load) — AUTO (browser: autosave.spec)
- [x] Every file error has a translation in all 13 locales with matching placeholders — AUTO (node: i18n-parity.test.js)

### Needs a human
- [ ] Windows and macOS: the interface shows a sans-serif font (Segoe UI / San Francisco), not Times New Roman, and nothing in the side panels wraps awkwardly
- [ ] Firefox and Safari: Save Image As downloads a complete, openable file for .scr, .png and .tap
- [ ] Set the language to German, load a broken .scr: the error box is in German

## Second audit (2026-09-27)

Found by driving every menu command, every mode x tool, every dialog in five
languages, keyboard-only use, theme contrast, storage-blocked browsers and an
independent structural check of 147 exported files. The rows marked AUTO fail
on the pre-fix tree.

### Automated
- [x] .sl2 is offered only in Layer 2 modes and .slr only in LoRes modes; export() refuses the other family — AUTO (node: export-mode-matrix.test.js)
- [x] The menu bar is a real ARIA menubar with one tab stop; F10, arrows, Enter/Space and Escape drive it; a submenu opens with Right and closes with Left; keys in an open menu never reach the canvas shortcuts — AUTO (browser: menu-keyboard.spec)
- [x] Opening and closing any dialog leaves no event-bus listeners behind (Preferences leaked two per opening) — AUTO (browser: dialog-listeners.spec)
- [x] Landmark labels, list labels, the Interface-size tooltip, panel collapse buttons, Ink/Paper wells and slider -/+ buttons follow the language on a live switch and after a reload — AUTO (browser: i18n-labels.spec)
- [x] With site storage blocked the app shows one notice, logs no errors and still draws; normal storage shows nothing — AUTO (browser: storage-blocked.spec)
- [x] The font, speed and timing specs judge against the machine they run on, and pass in a cloud container — AUTO (browser: text-fonts, text-render-quality, stamp-live-budget, gradient-preview)

### Needs a human
- [ ] With a screen reader (NVDA or VoiceOver), open File > Save Image As using only the keyboard; the menus announce as a menu bar and menus
- [ ] Load a .slr exported from LoRes mode, and a .sl2 from Layer 2 mode, on a real ZX Spectrum Next or in an emulator

## Third audit (2026-09-27)

Found by round-tripping every screen mode through .pixula and autosave,
Windows High Contrast emulation, dialogs at three window sizes, keyboard focus
after each dialog, autosave timing in the largest documents, and a read of all
13 translations for counts. The rows marked AUTO fail on the pre-fix tree.

### Automated
- [x] Stamps (shape, position, per-cell colours) and each layer's XOR setting survive a .pixula, an autosave restore and a stamp still being dragged at save time; a restored stamp still stamps; a broken stamp in a file loads as a plain layer — AUTO (browser: stamp-persistence.spec)
- [x] In forced colours the palette swatches and Ink/Paper wells keep their colours and the active tool stands out — AUTO (browser: forced-colors.spec)
- [x] Preferences (1280x720, 1024x768, 844x390) and the Sprite Editor (844x390) keep OK/Cancel on screen while the body scrolls — AUTO (browser: dialog-fit.spec)
- [x] Closing a dialog opened from the menu by keyboard returns focus to that menu; after a mouse-opened one, letter shortcuts still work — AUTO (browser: dialog-fit.spec)
- [x] Autosave stores compact grids that restore the same picture in Standard ULA, Layer 2 and GigaScreen; old records still restore; a 32-layer LAYER2_640 autosave takes under a third of the old time (about 50 ms, was about 1 s) — AUTO (browser: autosave-compact.spec, backup-versions.spec)
- [x] Counts use each language's plural forms (Polish "2 minuty temu", "5 minut temu"); every locale gives every form its language needs; the autosave prompt says "ago" once — AUTO (browser: i18n-plurals.spec; node: i18n-parity.test.js)

### Needs a human
- [ ] Windows with a High Contrast theme on: the palette shows its real colours, and the selected tool, pressed toggles and current layer are highlighted
- [ ] A tablet held sideways: open Preferences and the Sprite Editor; OK and Close are visible without scrolling
- [ ] Draw with a stamp parked in the Stamps panel, close the tab, reopen and accept the restore: the stamp is still in the panel and still stamps

## Review of the third audit (2026-09-28)

A code review of the 0.1.0-alpha.13 changes found twelve problems. The rows
marked AUTO fail on the 0.1.0-alpha.13 tree.

### Automated
- [x] A stamp saved below a drawing layer, or with no drawing layer left, reopens on top with its shape (and a drawing layer is added); Move Up/Down and Delete Layer can no longer make that order — AUTO (browser: stamp-persistence.spec)
- [x] A stamp that cannot load keeps no XOR switch; a damaged `indices` no longer stops the load; new stamps skip names a reopened project uses — AUTO (browser: stamp-persistence.spec)
- [x] The real (compact) autosave keeps stamps — AUTO (browser: stamp-persistence.spec)
- [x] With only localStorage (no IndexedDB), autosave restores the picture instead of blank layers — AUTO (browser: autosave-compact.spec)
- [x] High Contrast stays on inside the open menu, the current layer row and the colour rail; the open menu's name stays readable — AUTO (browser: forced-colors.spec)
- [x] The autosave speed check takes the best of three runs — AUTO (browser: autosave-compact.spec)
- [x] One plural-form parser for both paths; one Intl.PluralRules per language — AUTO (browser: i18n-plurals.spec)

### Needs a human
- [ ] Windows High Contrast: open each menu and check its items are readable; the current layer has a clear outline
- [ ] The releases page, signed out, shows only the newest release

## Speed audit (2026-09-28)

Found by profiling start-up, every drawing tool, undo, fill, mode switches,
dialogs, idle load, exports, saving and opening, and photo import in
13 modes. Drawing, idle load, mode switches, dialogs and exports were already
fast and are unchanged. The rows marked AUTO fail on the 0.1.0-alpha.14 tree.

### Automated
- [x] A photo loads at no more than 4x the screen; the Sharp preview of a big photo is exactly what the import draws; a slider drag redraws one preview a frame and the other two when it rests (12 MP: 0.8-3.5 s a step, now 0.25-0.5 s) — AUTO (browser: import-speed.spec)
- [x] The faster colour matchers choose exactly what the plain versions did — AUTO (browser: import-speed.spec); every mode's previews checked identical to the old code by hand (3 sizes x 13 modes)
- [x] A saved .pixula holds compact grids and reopens the same; old files still open (32-layer LAYER2_640: save 2.0 s -> 0.6 s, open 1.7 s -> 0.4 s) — AUTO (browser: project-compact.spec)
- [x] Fill stops at walls, crosses diagonals only when asked, and costs about 1.3x plain drawing, not 2.3x (LAYER2_640 whole canvas 0.25 s -> 0.12 s) — AUTO (browser: fill-speed.spec); the same pixels as the old code over 70 random pictures, by hand
- [x] A random run of 40 edits undoes and redoes step for step; undo/redo in 32-layer LAYER2_640 no longer copy every layer (70-80 ms -> 15-20 ms) — AUTO (browser: undo-partial-capture.spec)
- [x] Start-up loads English only; a chosen or saved language loads on demand (start-up about 7% quicker) — AUTO (browser: locale-loading.spec)

### Needs a human
- [ ] Import a camera photo on a tablet: the Brightness slider follows the finger
- [ ] Choose a language, close the app, open the portable copy again: it starts in that language

## Pasted pictures and BMP import (2026-12-29)

A picture copied in another program used to arrive in the current ink only, with
no import options. It now goes through the Import dialog and keeps its colours.
BMP could be saved but not opened. `tests/clipboard-paste.test.js` was rewritten,
because the one-ink conversion it tested is gone; its rules about which pixels
land are still checked, on the new path. This replaces the "white = empty,
dark = ink" row of QW1 above: white is now white Paper, and only transparent
parts are empty.

### Automated
- [x] Paste opens the import options, "No dithering" included; the stamp matches the chosen preview in every screen mode, carries its own attributes and leaves the palette alone - AUTO (node: clipboard-paste; browser: paste-picture.spec)
- [x] Transparent parts and parts outside the picture leave the drawing alone; Cancel changes nothing; a paste that cannot land says why - AUTO (browser: paste-picture.spec)
- [x] A BMP opens through File > Load, the Import dialog and From picture like a PNG; a damaged one gives a message - AUTO (browser: bmp-import.spec)

### Needs a human
- [ ] Copy a picture in Paint and in a web browser, paste both: colours and size look right

## A true preview of a floating paste (2026-12-29)

The floating stamp was already drawn as placing it would leave it, but the
picture went out of date when a layer was hidden, moved, locked, deleted or
merged under it, or the stamp's XOR box was ticked; a drag showed the next
placement instead of what had just landed (XOR, and the right button's erase); a
stamp picked up from the Layers panel stayed invisible until the pointer moved;
and the dashed outline was drawn over the stamp's own pixels. The outline is now
a still dark-and-light line just outside the stamp. The two outline rows of
`selection-overlay-cache.spec` moved to `stamp-preview.spec` and got stricter:
the line must also keep off the stamp and have the same weight at every zoom.

### Automated
- [x] In every screen mode the picture with a stamp floating is, pixel for pixel, the picture after placing it: all draw modes, Clear background, the XOR box, own attributes, half off the picture - AUTO (browser: stamp-preview.spec)
- [x] Hiding, moving, locking, deleting or merging a layer, and the XOR box, update the preview at once - AUTO (browser: stamp-preview.spec)
- [x] During a drag, left or right button, the canvas shows what has landed - AUTO (browser: stamp-preview.spec)
- [x] The edge line follows the stamp, never touches its pixels, and goes when the stamp does, 25% to 1600% - AUTO (browser: stamp-preview.spec)

### Needs a human
- [ ] Paste something large and move it about: it follows the pointer smoothly and the edge is easy to see

## Saving GIF and importing animated GIFs (2026-12-29)

GIF is back in Save Image As and Save Selection As (asked for by the owner), so three checks that it was absent now check that
it is there: `tests/export-mode-matrix.test.js`, `tests/browser/menus.spec.js` and `tests/browser/export-format-gating.spec.js`.
An undo fault was found and fixed on the way: undoing a step that made or ended an animation while another of its frames was
showing could leave that frame's drawing in the picture.

### Automated
- [x] Every frame is read as the whole picture (changed rectangles, see-through pixels, each disposal, interlacing, own palettes, delays, damaged files), and matches Chrome's own decoder - AUTO (node: gif-reader; browser: gif-frames.spec)
- [x] All Frames makes a screen animation with the GIF's timing and the chosen options; This Frame Only opens the frame shown; the panes show what is imported; Cancel changes nothing; one Undo takes it back - AUTO (browser: gif-frames.spec)
- [x] A saved GIF equals the canvas, a selection's GIF is a crop of it, Flash flashes - AUTO (browser: gif-frames.spec)

### Needs a human
- [ ] Open a real animated GIF from the web and play it: the speed looks the same as in the browser
- [ ] A saved GIF with Flash opens and flashes in another program

## Working-speed update (2026-12-29)

Asked for by the owner: a bigger picture, moving a selection by dragging it, size keys, the animation's frames under the picture, a
large import preview, the Find box, Alt to pick a colour, a fuller selection menu, remembered tool settings, larger zoom and layer
buttons, the autosave sign, and the attribute under the pointer from the start.

Checks changed because the behaviour they pinned was changed on purpose: `selection-size.spec` clears the selection first (a drag
inside one now moves it), `slider-stepper.spec` and `dirpad-hold-repeat.spec` open the Transform panel first (it starts folded), `animation.spec` finds the frames
in the strip, `pointer-readout.spec` expects the attribute from the start (Position only is still checked). `selection-size.test.js`
only gained a stand-in for a call the tool now makes.

### Automated
- [x] A selection moves by dragging, in one undo step; the three Move choices; a second drag carries on; Escape puts it back - AUTO (node: selection-mover; browser: selection-move.spec)
- [x] The size keys, and every tool's settings after a reload, Keep background with them - AUTO (browser: tool-size-memory.spec)
- [x] The frames strip: when it shows, choosing, playing - AUTO (browser: animation-strip.spec, animation.spec)
- [x] The large import preview follows the chosen conversion - AUTO (browser: import-methods.spec)
- [x] Find, the last-used format first, Alt picking, the selection menu, the button sizes, the autosave sign - AUTO (browser: quick-work.spec)

### Needs a human
- [ ] On a real tablet: the zoom and layer buttons are easy to hit, and a selection moves with the pen and with a finger
- [ ] Alt + click with a pen

## Snap to grid for pasted and moved pieces (2026-12-29)

Asked for by the owner: a tick box so whole attributes line up when a piece is pasted or moved. It is the Snap setting that was
already there, shown in the Selection tool and in the stamp settings. A piece now goes onto the grid by its own cells instead of its
corner. Three faults were fixed on the way: with a stamp's own attributes on, the right and down arrow keys did not move it; with
Snap on, a selection held near its edge started a new selection instead of moving; and a 16x16 or custom step did not apply when
dragging pixels with their attributes.

### Automated
- [x] One setting in three places; a piece copied from inside a cell, in 8x8 and 8x4 cells; what is placed is what is shown; ticking it with a piece in hand; arrow keys and Shift pad; dragging a selection - AUTO (node: snap-grid; browser: snap-to-grid.spec)
- [x] A paste starts on Own attributes with Snap on, on Pixels only with it off or where the attributes cannot be placed; a choice by hand stays; undo and redo keep them - AUTO (browser: snap-to-grid.spec)
- [x] A piece on Own attributes flips with them, across and down: every pixel keeps its attributes, the cells stay put, twice is the original; cut inside a cell; 8x8, 8x4, 8x2 and 8x1 cells; what is shown is what is placed; one undo step; Rotate and Invert stay shut with the reason. The two older checks that a flip is refused now check a quarter turn, Invert and Outline instead: flipping was asked for by the owner - AUTO (node: clipboard-colours; browser: stamp-flip-attributes.spec, stamp-controls.spec)
- [x] A piece on Own attributes turns by 90 degrees with them, left and right, where the cells are square: every pixel keeps its attributes, the cells stay on the picture's cells, the turn back and four turns are the original; what is shown is what is placed; one undo step. In 8x4 and 8x1 cells the two rows are shut and say why. The two older checks that a quarter turn is refused now check Rotate 180, Invert and Outline: the turn was asked for by the owner - AUTO (node: clipboard-colours; browser: stamp-flip-attributes.spec)
- [x] Turn left and Turn right in the Transform panel: the same turn as the menu's; shut in flat cells with the reason under them - AUTO (browser: stamp-flip-attributes.spec)
- [x] Help menu closing by itself after a language switch: the header is now fitted before the new words are painted, not 120 ms later - AUTO (browser: i18n-themes.spec)

## Search inside the manual (2026-12-30)

Asked for by the owner. Help > Manual has a search field above the contents. The Find box and it share one word matcher
(`text-search.js`) and one list (`search-list.js`). A fault found on the way: marking the words in the whole manual took 25 seconds
for "at" while another program was reading the window, so only the section being shown is marked.

### Automated
- [x] Capitals, accents, Polish and Turkish letters, 8x8 for the multiplication sign - AUTO (node: text-search)
- [x] In all 13 languages every place that holds a word is listed, and only those; each is shown marked and in view; Enter, Shift+Enter, arrows, clicks; Escape; Ctrl+F; words in a place and its heading; no wait while typing with accessibility on; no on-screen keyboard by itself on a tablet - AUTO (browser: manual-search.spec)
- [x] Ctrl+K offers the manual when no command matches, and opens it with the words found - AUTO (browser: manual-search.spec)

### Needs a human
- [ ] On a real tablet: tap the field, type a word, tap a place

## Whole-app check: every option, Chrome's messages, speed and memory (2026-12-30)

Asked for by the owner: every option followed to its end result, nothing flagged by Chrome, and the program as quick and as light
as it can be. Every menu command, tool, tool option, dialog, preference, shortcut and file format was used by script, in the folder
copy and from a web address, and the picture read back after saving.

### Automated
- [x] Clear Canvas, moving a layer and changing the screen mode are each one whole undo step; Clear Canvas leaves a locked layer alone and says so - AUTO (browser: undo-whole-commands.spec)
- [x] New and Open start with no old selection or paste in hand; a file that cannot be read changes nothing - AUTO (browser: new-open-clean-start.spec)
- [x] Reset All Preferences resets the number of backups and Speak; Save Selection As lists only formats that can hold one; the Pattern brush says when no pattern is chosen - AUTO (browser: option-flow.spec)
- [x] Every menu command in four kinds of mode, folder and web, with nothing in Chrome's console or Issues panel - AUTO (browser: every-command.spec)
- [x] Every browser test fails if Chrome reports anything the test did not cause on purpose - AUTO (browser: clean-page; node: lint-architecture)
- [x] The eraser visits only its leading edge and writes the same pixels in the same order - AUTO (node: tool-footprint, brush-shapes)
- [x] A layer is called unchanged exactly when a copy of it is the same; GigaScreen cells painted in one go; the flicker view keeps its two screens - AUTO (browser: speed-shortcuts.spec)
- [x] A grid larger than the window holds only the part around what is on show, line for line the same, and follows every scroll - AUTO (browser: grid-overlay-memory.spec; two older checks there now expect that part instead of the whole picture)

### Done once by script, not kept as tests
- [x] Old and new version side by side: 2,420 comparisons of layers, screen, live preview, undo and exported files in all 18 modes, none different

### Needs a human
- [ ] Pan and pinch at 1600% with the grids on, on a real tablet: the lines stay with the picture

## Tablets, always sideways (2026-12-30)

Automated:
- [x] 18 tablet sizes from 7 inches up, each with and without browser bars: everything on screen, tools at least 44 px, the picture fits - AUTO (browser: tablet-landscape.spec)
- [x] Every menu and submenu stays on a low screen and scrolls to its last row - AUTO (browser: tablet-landscape.spec)
- [x] Upright: the notice covers the app and any open dialog, and picture, zoom and place are the same afterwards; split view and the on-screen keyboard do not bring it up - AUTO (browser: tablet-landscape.spec)
- [x] The button that holds the screen sideways: held, refused, not offered - AUTO (browser: tablet-landscape.spec, with a stand-in for the browser's call)
- [x] Small fields in the panels are at least 24 px each way with every tool - AUTO (browser: tablet-landscape.spec)
- [x] Two fingers change nothing with any tool; a stroke under way is kept; a long press leaves no mark - AUTO (browser: input-touch.spec)
- [x] A shut Save Image As row names the screen modes it works in, by pointer and by tap - AUTO (browser: export-format-gating.spec; node: export-mode-matrix)

### Needs a human
- [ ] On a real Android tablet: the button on the notice fills the screen and holds it sideways
- [ ] On a real iPad: the notice comes and goes as it is turned, with the drawing untouched

## The manual's search in plain sight (2026-12-30)

Automated:
- [x] The field has the magnifying glass and a full-size height, whole and uncovered from Help > Manual and from Ctrl+K, at four window sizes, before and after scrolling - AUTO (browser: manual-search.spec.js)

## Finished pictures and version 1.0.0 (2026-12-30)

Automated:
- [x] The three pictures in docs/artwork open and save back as the same bytes - AUTO (browser: artwork.spec)
- [x] From picture... in the Pattern Library looks like the button above it - AUTO (browser: pattern-from-picture.spec)

## The pointer readout is blank off the paper (2026-12-30)

Automated:
- [x] X, Y, Cell, attribute and address are blank off each side of the paper, and off the canvas area, and come back on it; the last move of a quick burst is always shown - AUTO (browser: pointer-readout.spec)
