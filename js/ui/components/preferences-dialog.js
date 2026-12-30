'use strict';
(function() {

/** The eight colour names (black to white), for the standard-colour pickers' tooltips. */
const COLOUR_KEYS = ['color.black', 'color.blue', 'color.red', 'color.magenta', 'color.green', 'color.cyan', 'color.yellow', 'color.white'];
const COLOUR_FALLBACKS = ['Black', 'Blue', 'Red', 'Magenta', 'Green', 'Cyan', 'Yellow', 'White'];
const UNDO_HINT_FALLBACK = 'How many steps Undo can go back, {min} to {max}. Lowering it forgets the oldest steps at once. Undo also keeps within a {mb} MB memory cap, so on a big picture it can keep fewer steps than set.';

/**
 * PreferencesDialog — Settings > Preferences… and Reset All Preferences.
 *
 * Extracted out of MenuSystem (2026-08-29 debt pass): the whole Preferences
 * dialog (~650 lines) used to be hand-built inline in what is nominally "the
 * menu bar" component, unlike every other dialog (PaletteEditorDialog,
 * PresetDialog, ImportDialog), which each got its own file. Pure
 * restructuring — every method here is the same code, same call order, same
 * DOM and Storage keys as before the move; MenuSystem now only routes
 * `settings:preferences` to `open()` and `settings:resetAll` to `resetAll()`.
 */
class PreferencesDialogClass {

    /**
     * English fallback (dialog builds DOM, I18n.apply re-translates).
     *
     * `params` used to be accepted by callers and silently dropped: it was
     * never forwarded to I18n.t, so a parameterised string came out with its
     * `{placeholder}` intact in every language except English, where the
     * fallback template literal had already interpolated the value.
     * `msg.confirmReopen` had shipped that way. Same class of bug as the CLUT
     * labels: a parameterised string must carry its parameters to every place
     * that re-translates it, which for DOM elements means `data-i18n-param-*`
     * (read back by `I18nClass.paramsOf`) and here means this argument.
     * @param {string} key
     * @param {string} [fallback] - English text, used when the key is missing
     * @param {Object} [params] - values for any {placeholder} in the string
     * @private
     */
    _t(key, fallback, params) {
        if (window.I18n && typeof I18n.t === 'function') {
            const v = I18n.t(key, params);
            if (v && v !== key) return v;
        }
        if (fallback && params) {
            return String(fallback).replace(/\{(\w+)\}/g,
                (m, name) => (name in params ? params[name] : m));
        }
        return fallback;
    }

    /** Settings > Preferences… */
    open() {
        if (Dialog.isOpen('preferences-dialog')) return;
        // The Undo steps hint names the range and the memory cap from the figures themselves.
        const undoParams = {
            min: ZX_SPECTRUM.MIN_UNDO_LIMIT,
            max: ZX_SPECTRUM.MAX_UNDO_LIMIT,
            mb: Math.round(UndoRedo.constructor.MAX_HISTORY_BYTES / (1024 * 1024))
        };
        const content = document.createElement('div');
        content.className = 'preferences-dialog-body';
        content.innerHTML = `
            <h3 data-i18n="pref.general">${this._t('pref.general', 'General')}</h3>
            <label class="pref-row">
                <span data-i18n="pref.autosaveMinutes">${this._t('pref.autosaveMinutes', 'Autosave every (minutes, 0 = off)')}</span>
                <input type="number" id="pref-autosave-minutes" name="pref-autosave-minutes"
                       min="0" max="60" step="1" value="0">
            </label>
            <label class="pref-row">
                <span data-i18n="pref.defaultScreenMode">${this._t('pref.defaultScreenMode', 'New document screen type')}</span>
                <select id="pref-default-screen-mode" name="pref-default-screen-mode">
                    ${(window.ScreenModeService ? ScreenModeService.getModes() : []).map(m =>
                        `<option value="${m.id}" data-i18n="${m.i18n}">${this._t(m.i18n, m.id)}</option>`).join('')}
                </select>
            </label>
            <div class="pref-block__hint" data-i18n="pref.defaultScreenModeHint">${this._t('pref.defaultScreenModeHint', 'The screen mode File > New starts a blank canvas in.')}</div>
            <label class="pref-row">
                <input type="checkbox" id="pref-restore-on-boot" name="pref-restore-on-boot" checked>
                <span data-i18n="pref.restoreOnBoot">${this._t('pref.restoreOnBoot', 'Offer to restore unsaved work on start')}</span>
            </label>
            <div class="pref-block__hint" data-i18n="pref.restoreOnBootHint">${this._t('pref.restoreOnBootHint', 'Off starts every session with a blank canvas. Autosave still runs on its own interval above, in case of a crash within the session - this only decides whether it is ever offered back.')}</div>
            <label class="pref-row">
                <input type="checkbox" id="pref-confirm-clear" name="pref-confirm-clear" checked>
                <span data-i18n="pref.confirmClear">${this._t('pref.confirmClear', 'Confirm before clearing')}</span>
            </label>
            <label class="pref-row">
                <span data-i18n="pref.undoLimit">${this._t('pref.undoLimit', 'Undo steps')}</span>
                <input type="number" id="pref-undo-limit" name="pref-undo-limit"
                       min="${ZX_SPECTRUM.MIN_UNDO_LIMIT}" max="${ZX_SPECTRUM.MAX_UNDO_LIMIT}" step="1"
                       value="${ZX_SPECTRUM.DEFAULT_UNDO_LIMIT}">
            </label>
            <div class="pref-block__hint" id="pref-undo-limit-hint" data-i18n="pref.undoLimitHint"
                 data-i18n-param-min="${undoParams.min}" data-i18n-param-max="${undoParams.max}"
                 data-i18n-param-mb="${undoParams.mb}">${this._t('pref.undoLimitHint', UNDO_HINT_FALLBACK, undoParams)}</div>
            <div class="pref-block" id="pref-backup">
                <div class="pref-block__label" data-i18n="pref.backupFolder">${this._t('pref.backupFolder', 'Backup folder')}</div>
                <div class="pref-block__hint" data-i18n="pref.backupHint">${this._t('pref.backupHint', 'Each autosave also writes the whole document here as a numbered version, so you can go back to any of them.')}</div>
                <div class="pref-block__status" id="pref-backup-status"></div>
                <div class="pref-row">
                    <button type="button" class="panel-button" id="pref-backup-choose"
                            data-i18n="pref.backupChoose">${this._t('pref.backupChoose', 'Choose Folder...')}</button>
                    <button type="button" class="panel-button" id="pref-backup-resume" hidden
                            data-i18n="pref.backupResume">${this._t('pref.backupResume', 'Resume Backups')}</button>
                    <button type="button" class="panel-button" id="pref-backup-forget" hidden
                            data-i18n="pref.backupForget">${this._t('pref.backupForget', 'Stop')}</button>
                </div>
                <label class="pref-row">
                    <span data-i18n="pref.backupKeep">${this._t('pref.backupKeep', 'Versions to keep (0 = all)')}</span>
                    <input type="number" id="pref-backup-keep" name="pref-backup-keep"
                           min="0" max="999" step="1" value="20">
                </label>
            </div>
            <h3 data-i18n="pref.drawing">${this._t('pref.drawing', 'Drawing')}</h3>
            <label class="pref-row">
                <input type="checkbox" id="pref-reset-draw-mode" name="pref-reset-draw-mode">
                <span data-i18n="pref.resetDrawMode">${this._t('pref.resetDrawMode', 'Picking a tool returns the draw mode to Normal')}</span>
            </label>
            <label class="pref-row">
                <span data-i18n="pref.nudgeStep">${this._t('pref.nudgeStep', 'Arrow-key nudge distance (pixels)')}</span>
                <input type="number" id="pref-nudge-step" name="pref-nudge-step" min="1" max="32" value="1">
            </label>
            <label class="pref-row">
                <span data-i18n="pref.snapStepX">${this._t('pref.snapStepX', 'Custom snap step, across (pixels)')}</span>
                <input type="number" id="pref-snap-x" name="pref-snap-x" min="1" max="640" value="24">
            </label>
            <label class="pref-row">
                <span data-i18n="pref.snapStepY">${this._t('pref.snapStepY', 'Custom snap step, down (pixels)')}</span>
                <input type="number" id="pref-snap-y" name="pref-snap-y" min="1" max="256" value="24">
            </label>
            <label class="pref-row">
                <input type="checkbox" id="pref-inverse" name="pref-inverse">
                <span data-i18n="pref.inverse">${this._t('pref.inverse', 'Inverse: swap the mouse buttons')}</span>
            </label>
            <div class="pref-block__hint" data-i18n="pref.inverseHint">${this._t('pref.inverseHint', 'The left button draws paper pixels and the right button draws ink pixels, like BASIC\'s INVERSE 1. Shift+I switches it from the keyboard, and the status bar says when it is on. It changes nothing in the Ink Recolour, Paper Recolour, Attributes Only and XOR draw modes.')}</div>
            <h3 data-i18n="pref.input">${this._t('pref.input', 'Input')}</h3>
            <label class="pref-row">
                <input type="checkbox" id="pref-touch-draw" name="pref-touch-draw">
                <span data-i18n="pref.touchDrawing">${this._t('pref.touchDrawing', 'Touch draws on the canvas')}</span>
            </label>
            <label class="pref-row">
                <input type="checkbox" id="pref-touch-no-double" name="pref-touch-no-double">
                <span data-i18n="pref.touchNoDouble">${this._t('pref.touchNoDouble', 'Ignore touch while a pen or mouse button is down')}</span>
            </label>
            <label class="pref-row">
                <span data-i18n="pref.touchLockout">${this._t('pref.touchLockout', 'Ignore touch after pen or mouse use (milliseconds)')}</span>
                <input type="number" id="pref-touch-lockout" name="pref-touch-lockout"
                       min="0" max="${TOUCH_DEFAULTS.LOCKOUT_MAX_MS}" step="${TOUCH_DEFAULTS.LOCKOUT_STEP_MS}"
                       value="${TOUCH_DEFAULTS.lockoutMs}">
            </label>
            <div class="pref-block__hint" data-i18n="pref.touchLockoutHint">${this._t('pref.touchLockoutHint', 'Catches the palm that lands just before or just after the pen does. A hovering pen counts; a mouse counts only while it is dragging. 0 turns the window off.')}</div>
            <h3 data-i18n="pref.pen">${this._t('pref.pen', 'Pen')}</h3>
            <label class="pref-row">
                <input type="checkbox" id="pref-pressure-sensitivity" name="pref-pressure-sensitivity">
                <span data-i18n="pref.pressureSensitivity">${this._t('pref.pressureSensitivity', 'Pressure Sensitivity')}</span>
            </label>
            <label class="pref-row" id="pref-pressure-strength-row" hidden>
                <span data-i18n="pref.pressureStrength">${this._t('pref.pressureStrength', 'Pressure strength')} (%)</span>
                <input type="number" id="pref-pressure-strength" name="pref-pressure-strength"
                       min="0" max="200" step="5" value="100">
            </label>
            <div class="pref-block__hint" id="pref-pressure-strength-hint" hidden data-i18n="pref.pressureStrengthHint">${this._t('pref.pressureStrengthHint', 'How strongly pen pressure changes brush size and flow. 0% turns the effect off; 200% is the most dramatic.')}</div>
            <label class="pref-row">
                <span data-i18n="pref.penProfile">${this._t('pref.penProfile', 'Pen model')}</span>
                <select id="pref-pen-profile" name="pref-pen-profile"></select>
            </label>
            <div id="pref-pen-shape" hidden>
                <label class="pref-row">
                    <span data-i18n="pref.penButtonCount">${this._t('pref.penButtonCount', 'Side buttons')}</span>
                    <select id="pref-pen-barrels" name="pref-pen-barrels">
                        <option value="0">0</option>
                        <option value="1">1</option>
                        <option value="2">2</option>
                    </select>
                </label>
                <label class="pref-row">
                    <input type="checkbox" id="pref-pen-eraser-end" name="pref-pen-eraser-end">
                    <span data-i18n="pref.penHasEraser">${this._t('pref.penHasEraser', 'Has an eraser end')}</span>
                </label>
            </div>
            <div id="pref-pen-controls"></div>
            <div class="pen-check" id="pref-pen-check">
                <div class="pen-check__label" data-i18n="pref.penCheck">${this._t('pref.penCheck', 'Pen check')}</div>
                <div class="pen-check__hint" data-i18n="pref.penCheckHint">${this._t('pref.penCheckHint', 'Press each control against this box. Whatever the browser reports lights up - that is what can be assigned.')}</div>
                <div class="pen-check__bits"></div>
            </div>
            <h3 data-i18n="pref.privacy">${this._t('pref.privacy', 'Privacy')}</h3>
            <div class="pref-block" id="pref-privacy">
                <div class="pref-block__hint" data-i18n="pref.privacyStatement">${this._t('pref.privacyStatement', 'This program has no network access of any kind. Nothing you draw, and nothing about how you use it, is ever sent anywhere - there is no server, no analytics and no third-party code. What it keeps is kept on this machine, for you.')}</div>
                <div class="pref-block__label" data-i18n="pref.privacyStored">${this._t('pref.privacyStored', 'Stored in this browser')}</div>
                <div class="pref-block__status" id="pref-privacy-usage"></div>
                <div class="pref-block__label" data-i18n="pref.privacyDisk">${this._t('pref.privacyDisk', 'Written outside the browser')}</div>
                <div class="pref-block__status" id="pref-privacy-disk"></div>
                <div class="pref-row">
                    <button type="button" class="panel-button" id="pref-privacy-clear"
                            data-i18n="pref.privacyClear">${this._t('pref.privacyClear', 'Clear All Stored Data...')}</button>
                </div>
                <div class="pref-block__hint" data-i18n="pref.privacyClearHint">${this._t('pref.privacyClearHint', 'Empties everything listed above and reloads. Files you saved yourself, including backup versions, are left alone.')}</div>
            </div>
            <h3 data-i18n="pref.standardColours">${this._t('pref.standardColours', 'Standard colours')}</h3>
            <div class="pref-block" id="pref-standard-colours">
                <div class="pref-block__hint" data-i18n="pref.standardColoursHint">${this._t('pref.standardColoursHint', 'The 15 colours the standard, Multicolor, GigaScreen and Timex modes show, and image exports (PNG, GIF, BMP, JPG) use. Bright black is always black. They never change .scr or .tap files, and ULAplus and Next palettes are separate. Kept in this browser.')}</div>
                <div class="pref-block__label" data-i18n="pref.standardColours.normal">${this._t('pref.standardColours.normal', 'Normal')}</div>
                <div class="pref-row pref-std-row">
                    ${[0, 1, 2, 3, 4, 5, 6, 7].map((n) => `<input type="color" class="pref-std" id="pref-std-${n}" name="pref-std-${n}" data-std="${n}" value="#000000" title="${this._t(COLOUR_KEYS[n], COLOUR_FALLBACKS[n])}">`).join('')}
                </div>
                <div class="pref-block__label" data-i18n="color.bright">${this._t('color.bright', 'Bright')}</div>
                <div class="pref-row pref-std-row">
                    ${[9, 10, 11, 12, 13, 14, 15].map((n) => `<input type="color" class="pref-std" id="pref-std-${n}" name="pref-std-${n}" data-std="${n}" value="#000000" title="${this._t(COLOUR_KEYS[n - 8], COLOUR_FALLBACKS[n - 8])}">`).join('')}
                </div>
                <div class="pref-row">
                    <button type="button" class="panel-button" id="pref-std-load" data-i18n="pref.standardColours.load">${this._t('pref.standardColours.load', 'Load .pal...')}</button>
                    <button type="button" class="panel-button" id="pref-std-save" data-i18n="pref.standardColours.save">${this._t('pref.standardColours.save', 'Save .pal...')}</button>
                    <button type="button" class="panel-button" id="pref-std-reset" data-i18n="pref.standardColours.reset">${this._t('pref.standardColours.reset', 'Reset to standard')}</button>
                    <input type="file" id="pref-std-file" name="pref-std-file" accept=".pal" hidden>
                </div>
                <div class="pref-block__hint" id="pref-std-note" hidden></div>
            </div>
            <h3 data-i18n="pref.pointerAndGrids">${this._t('pref.pointerAndGrids', 'Pointer readout and grids')}</h3>
            <label class="pref-row">
                <span data-i18n="pref.readoutDetail">${this._t('pref.readoutDetail', 'Pointer readout shows')}</span>
                <select id="pref-readout-detail" name="pref-readout-detail">
                    <option value="position" data-i18n="pref.readoutDetail.position">${this._t('pref.readoutDetail.position', 'Position only')}</option>
                    <option value="attribute" data-i18n="pref.readoutDetail.attribute">${this._t('pref.readoutDetail.attribute', 'Position and attribute')}</option>
                    <option value="addresses" data-i18n="pref.readoutDetail.addresses">${this._t('pref.readoutDetail.addresses', 'Position, attribute and memory addresses')}</option>
                </select>
            </label>
            <label class="pref-row">
                <span data-i18n="pref.yDirection">${this._t('pref.yDirection', 'Y counts from')}</span>
                <select id="pref-y-direction" name="pref-y-direction">
                    <option value="screen" data-i18n="pref.yDirection.screen">${this._t('pref.yDirection.screen', 'The top (screen)')}</option>
                    <option value="plot" data-i18n="pref.yDirection.plot">${this._t('pref.yDirection.plot', 'The bottom (BASIC PLOT)')}</option>
                </select>
            </label>
            <div class="pref-block__hint" data-i18n="pref.yDirectionHint">${this._t('pref.yDirectionHint', 'Changes the readout only. PLOT numbers (0 to 175, 0 at the bottom) exist over the top 176 rows of a 256x192 screen; elsewhere the readout shows a dash.')}</div>
            <div class="pref-block" id="pref-grid-colours">
                <div class="pref-block__label" data-i18n="pref.gridColours">${this._t('pref.gridColours', 'Grid colours')}</div>
                ${['pixel', 'cell', 'block', 'custom'].map((k) => `
                <div class="pref-row">
                    <span data-i18n="pref.gridColour.${k}">${this._t('pref.gridColour.' + k, { pixel: 'Pixel grid', cell: 'Cell grid', block: 'Block grid', custom: 'Custom grid' }[k])}</span>
                    <input type="color" id="pref-gridcolour-${k}" name="pref-gridcolour-${k}" value="#808080">
                    <label class="pref-inline">
                        <input type="checkbox" id="pref-gridcolour-${k}-theme" name="pref-gridcolour-${k}-theme">
                        <span data-i18n="pref.gridColour.theme">${this._t('pref.gridColour.theme', 'Theme colour')}</span>
                    </label>
                </div>`).join('')}
                <div class="pref-row">
                    <button type="button" id="pref-gridcolours-reset"
                            data-i18n="pref.gridColour.reset">${this._t('pref.gridColour.reset', 'Reset to theme colours')}</button>
                </div>
            </div>
            <h3 data-i18n="pref.accessibility">${this._t('pref.accessibility', 'Accessibility')}</h3>
            <label class="pref-row">
                <input type="checkbox" id="tts-toggle" name="tts-toggle">
                <span data-i18n="a11y.speak">${this._t('a11y.speak', 'Speak')}</span>
            </label>
            <div class="pref-block__hint" data-i18n="a11y.speakHint">${this._t('a11y.speakHint', 'Speak UI changes aloud')}</div>
        `;
        this._initPenPreferences(content);
        // Bus subscriptions the dialog's blocks make for as long as it is
        // open; released in onClose below. They used to wait for a
        // 'dialog-closed' event nothing ever sent, so every opening left two
        // listeners (and the closed dialog they reference) behind for good.
        const releases = this._releaseOnClose = [];
        this._initBackupPreferences(content);
        this._initPrivacyPreferences(content);
        if (window.A11yAnnouncer) A11yAnnouncer.wireTtsToggle(content);
        // Reflect the live state (seeded from Storage at boot)
        const autosaveMinutes = content.querySelector('#pref-autosave-minutes');
        if (autosaveMinutes) {
            autosaveMinutes.value = String(StateManager.getAutosaveMinutes());
            // A number input left EMPTY has no value for the spinner to step
            // from, so the HTML stepping algorithm falls back to a base of 0
            // and the very first spinner click lands on 1 - not the 0 the
            // empty field actually reads as. Snapping empty back to '0' the
            // instant it happens means the spinner always steps from the
            // value on screen, matching what a clamp on save would store.
            autosaveMinutes.addEventListener('input', () => {
                if (autosaveMinutes.value === '') autosaveMinutes.value = '0';
            });
        }
        const defaultScreenMode = content.querySelector('#pref-default-screen-mode');
        if (defaultScreenMode) {
            defaultScreenMode.value = StateManager.get('defaultScreenMode') || 'standard_ula';
        }
        const restoreOnBoot = content.querySelector('#pref-restore-on-boot');
        if (restoreOnBoot) restoreOnBoot.checked = StateManager.get('restoreOnBoot') !== false;
        const confirmClear = content.querySelector('#pref-confirm-clear');
        if (confirmClear) confirmClear.checked = StateManager.get('confirmClear') !== false;
        const undoLimit = content.querySelector('#pref-undo-limit');
        if (undoLimit) undoLimit.value = String(UndoRedo.getMaxStates());
        const resetDrawMode = content.querySelector('#pref-reset-draw-mode');
        if (resetDrawMode) resetDrawMode.checked = StateManager.get('resetDrawModeOnTool') === true;
        const inverse = content.querySelector('#pref-inverse');
        if (inverse) inverse.checked = StateManager.getInverse();
        const nudgeStep = content.querySelector('#pref-nudge-step');
        if (nudgeStep) nudgeStep.value = String(clamp(parseInt(StateManager.get('nudgeStep'), 10) || 1, 1, 32));
        const snapX = content.querySelector('#pref-snap-x');
        const snapY = content.querySelector('#pref-snap-y');
        if (snapX) snapX.value = String(StateManager.getGridSnapStep().x);
        if (snapY) snapY.value = String(StateManager.getGridSnapStep().y);
        const touchDraw = content.querySelector('#pref-touch-draw');
        if (touchDraw) touchDraw.checked = StateManager.get('touchDrawing') !== false;
        const touchNoDouble = content.querySelector('#pref-touch-no-double');
        if (touchNoDouble) touchNoDouble.checked = StateManager.get('touchBlockWhileContact') !== false;
        const touchLockout = content.querySelector('#pref-touch-lockout');
        if (touchLockout) {
            touchLockout.value = String(TouchPolicy.normalizeLockout(StateManager.get('touchLockoutMs')));
        }
        this._initPressurePreferences(content);
        this._initReadoutAndGridPreferences(content);
        this._initStandardColours(content);

        Dialog.open({
            id: 'preferences-dialog',
            titleI18n: 'dialog.preferences',
            title: 'Preferences',
            content,
            buttons: [
                { i18n: 'dialog.cancel', label: 'Cancel' },
                {
                    i18n: 'dialog.ok', label: 'OK', primary: true,
                    onClick: (dialog) => this._save(dialog)
                }
            ],
            onClose: () => {
                for (const release of releases.splice(0)) release();
            }
        });
    }

    /**
     * The pointer-readout selects and the grid-colour pickers. A grid's colour
     * is the owner's only while its "Theme colour" box is off: with it on the
     * grid follows the theme (so changing theme still recolours it) and the
     * picker is just showing what the theme gives. OK stores the choices;
     * Cancel stores nothing.
     * @private
     */
    _initReadoutAndGridPreferences(root) {
        const readout = StateManager.getReadout();
        const detail = root.querySelector('#pref-readout-detail');
        const yDir = root.querySelector('#pref-y-direction');
        if (detail) detail.value = readout.detail;
        if (yDir) yDir.value = readout.yDirection;

        const own = StateManager.get('gridColors') || {};
        for (const key of ['pixel', 'cell', 'block', 'custom']) {
            const picker = root.querySelector(`#pref-gridcolour-${key}`);
            const theme = root.querySelector(`#pref-gridcolour-${key}-theme`);
            if (!picker || !theme) continue;
            const mine = Validators.normaliseHexColour(own[key]);
            const themed = window.GridOverlay ? GridOverlay.themeGridColour(key) : '#808080';
            picker.value = mine || themed;
            theme.checked = !mine;
            theme.addEventListener('change', () => {
                if (theme.checked) picker.value = themed;
            });
            // Choosing a colour is choosing not to follow the theme.
            picker.addEventListener('input', () => { theme.checked = false; });
        }
        const reset = root.querySelector('#pref-gridcolours-reset');
        if (reset) {
            reset.addEventListener('click', () => {
                for (const key of ['pixel', 'cell', 'block', 'custom']) {
                    const theme = root.querySelector(`#pref-gridcolour-${key}-theme`);
                    if (theme) {
                        theme.checked = true;
                        theme.dispatchEvent(new Event('change'));
                    }
                }
            });
        }
    }

    /**
     * The standard-colours section (Batch 6 part 6B). The pickers edit a WORKING copy; OK applies it
     * (ColorManager.setStandardColours) and stores it with the other preferences, Cancel discards it.
     * Load .pal and Save .pal use ZX Paintbrush's 256-byte layout (NextPaletteFormat).
     * @private
     */
    _initStandardColours(root) {
        this._stdWork = ColorManager.getStandardColours();
        const pickers = Array.from(root.querySelectorAll('.pref-std'));
        const note = root.querySelector('#pref-std-note');
        const show = () => {
            for (const p of pickers) p.value = this._stdWork[parseInt(p.dataset.std, 10)].toLowerCase();
        };
        const say = (key, fallback) => {
            if (!note) return;
            note.hidden = !key;
            note.textContent = key ? this._t(key, fallback) : '';
        };
        show();
        for (const p of pickers) {
            p.addEventListener('input', () => {
                const n = parseInt(p.dataset.std, 10);
                const hex = Validators.normaliseHexColour(p.value);
                if (!hex) return;
                this._stdWork[n] = hex.toUpperCase();
                if (n === 0) { this._stdWork[8] = this._stdWork[0]; }
                say(null);
            });
        }
        const reset = root.querySelector('#pref-std-reset');
        if (reset) reset.addEventListener('click', () => { this._stdWork = ZX_PALETTE.slice(); show(); say(null); });
        const file = root.querySelector('#pref-std-file');
        const load = root.querySelector('#pref-std-load');
        if (load && file) load.addEventListener('click', () => file.click());
        if (file) {
            file.addEventListener('change', async () => {
                const f = file.files[0];
                file.value = '';
                if (!f) return;
                try {
                    const decoded = NextPaletteFormat.decodeStandardColours(
                        new Uint8Array(await Helpers.readFileAsArrayBuffer(f)));
                    if (!decoded) { say('pref.standardColours.loadFailed', 'That is not a ZX Paintbrush standard-colours .pal file (256 bytes).'); return; }
                    this._stdWork = decoded.hex16;
                    show();
                    if (decoded.brightBlackDropped) {
                        say('pref.standardColours.brightBlackDropped', 'Bright black is always black here, so that file\'s bright black was not used.');
                    } else say(null);
                } catch (error) {
                    Logger.warn('PreferencesDialog', 'Standard colours load failed', error);
                    say('pref.standardColours.loadFailed', 'That is not a ZX Paintbrush standard-colours .pal file (256 bytes).');
                }
            });
        }
        const save = root.querySelector('#pref-std-save');
        if (save) {
            save.addEventListener('click', async () => {
                try {
                    await FormatRegistry.download(NextPaletteFormat.encodeStandardColours(this._stdWork), 'standard-colours.pal');
                } catch (error) {
                    Logger.warn('PreferencesDialog', 'Standard colours save failed', error);
                }
            });
        }
    }

    /** The grid colours the dialog shows, as stored: "#rrggbb", or null for the theme. @private */
    _readGridColours(dialog) {
        const out = {};
        for (const key of ['pixel', 'cell', 'block', 'custom']) {
            const picker = dialog.querySelector(`#pref-gridcolour-${key}`);
            const theme = dialog.querySelector(`#pref-gridcolour-${key}-theme`);
            out[key] = (picker && theme && !theme.checked) ? Validators.normaliseHexColour(picker.value) : null;
        }
        return out;
    }

    /**
     * Wire the Preferences privacy block.
     *
     * It prints the LIVE contents of the database rather than a paragraph
     * someone wrote once: "what does this keep about me" should be answered by
     * counting, the same way every other figure in this project is. Stores
     * holding nothing are left out - a list of twelve zeroes is harder to read
     * than the two lines that are actually true.
     * @private
     */
    _initPrivacyPreferences(root) {
        const block = root.querySelector('#pref-privacy');
        if (!block) return;

        const usage = block.querySelector('#pref-privacy-usage');
        const disk = block.querySelector('#pref-privacy-disk');
        const clear = block.querySelector('#pref-privacy-clear');

        const renderDisk = () => {
            const lines = [];
            const backup = window.BackupService ? BackupService.getState() : null;
            if (backup && backup.configured) {
                lines.push(this._t('pref.privacyDiskBackup',
                    'Backup versions in the folder {folder}.',
                    { folder: backup.folderName }));
            }
            // A linked reference photo is a pointer to a file of the artist's
            // own, which is exactly the kind of thing this list exists to name.
            if (window.ReferenceLayerService && ReferenceLayerService.getFileHandle &&
                ReferenceLayerService.getFileHandle()) {
                lines.push(this._t('pref.privacyDiskReference',
                    'A link to your reference photo.'));
            }
            disk.textContent = lines.length
                ? lines.join(' ')
                : this._t('pref.privacyDiskNone', 'Nothing. No folder or file is linked.');
        };

        const renderUsage = async () => {
            usage.textContent = this._t('pref.privacyCounting', 'Counting...');
            try {
                const info = await Storage.describeUsage();
                const filled = info.stores.filter(s => s.records);
                const parts = filled.map(s => `${s.store}: ${s.records}`);
                if (info.localKeys) {
                    parts.push(Helpers.localizedPlural('plural.settingsKeys', info.localKeys,
                        'one: {count} settings key | other: {count} settings keys',
                        { count: info.localKeys }));
                }
                const size = typeof info.bytes === 'number'
                    ? this._t('pref.privacySize', 'About {kb} KB in total.',
                        { kb: Math.round(info.bytes / 1024) }) : '';
                usage.textContent = parts.length
                    ? `${parts.join(', ')}. ${size}`.trim()
                    : this._t('pref.privacyEmpty', 'Nothing stored yet.');
            } catch (error) {
                usage.textContent = this._t('pref.privacyUnknown',
                    'Could not read the stored data.');
            }
        };

        clear.addEventListener('click', async () => {
            if (!confirm(this._t('msg.confirmClearData',
                'Delete everything this program has stored in the browser, and reload? Files you saved yourself are not touched.'))) {
                return;
            }
            await Storage.clearEverything();
            location.reload();
        });

        renderDisk();
        renderUsage();
        this._releaseOnClose.push(EventBus.on(EVENTS.BACKUP_STATE_CHANGED, renderDisk));
    }

    /**
     * Wire the Preferences backup block.
     *
     * All three buttons act IMMEDIATELY rather than on OK, because two of them
     * open a native permission flow: `showDirectoryPicker` and
     * `requestPermission` both need the click itself as the user gesture, and
     * deferring them to the dialog's OK handler would put a second click
     * between the gesture and the ask - which Chrome does not accept. The keep
     * count is an ordinary field and is read back with the rest on OK.
     * @private
     */
    _initBackupPreferences(root) {
        const block = root.querySelector('#pref-backup');
        if (!block) return;

        const status = block.querySelector('#pref-backup-status');
        const choose = block.querySelector('#pref-backup-choose');
        const resume = block.querySelector('#pref-backup-resume');
        const forget = block.querySelector('#pref-backup-forget');
        const keep = block.querySelector('#pref-backup-keep');

        const render = (state) => {
            keep.value = String(state.keepVersions);

            if (!state.supported) {
                status.textContent = this._t('pref.backupUnsupported',
                    'This browser cannot write to a folder.');
                choose.disabled = true;
                resume.hidden = forget.hidden = true;
                return;
            }
            resume.hidden = !state.needsPermission;
            forget.hidden = !state.configured;

            if (!state.configured) {
                status.textContent = this._t('pref.backupOff',
                    'Off - autosave only saves inside the browser.');
            } else if (state.needsPermission) {
                status.textContent = this._t('pref.backupNeedsPermission',
                    'Paused - the browser needs permission for this folder again.');
            } else if (state.lastWritten) {
                status.textContent = this._t('pref.backupLast',
                    'Backing up to {folder}. Last saved {file}.',
                    { folder: state.folderName, file: state.lastWritten.name });
            } else {
                status.textContent = this._t('pref.backupReady', 'Backing up to {folder}.',
                    { folder: state.folderName });
            }
        };

        choose.addEventListener('click', async () => {
            await BackupService.chooseFolder();
        });
        resume.addEventListener('click', async () => {
            await BackupService.resume();
        });
        forget.addEventListener('click', async () => {
            await BackupService.forgetFolder();
        });

        // The service is the fact source; the dialog only renders it. That is
        // what keeps the status right after a pick without re-reading anything.
        this._releaseOnClose.push(EventBus.on(EVENTS.BACKUP_STATE_CHANGED, render));

        render(BackupService.getState());
    }

    /**
     * Read the pen block back out of the dialog.
     *
     * Only the controls the chosen profile shows are written, and any earlier
     * assignment for a control that is no longer visible is KEPT: switching to
     * a simpler pen to try it should not silently discard the mapping you had.
     * @returns {?{profile: string, custom: Object, actions: Object}}
     * @private
     */
    _readPenPreferences(dialog) {
        const profileSelect = dialog.querySelector('#pref-pen-profile');
        if (!profileSelect) return null;
        const barrelsSelect = dialog.querySelector('#pref-pen-barrels');
        const eraserCheck = dialog.querySelector('#pref-pen-eraser-end');

        const previous = (window.InputHandler && InputHandler.getPenConfig)
            ? InputHandler.getPenConfig().actions : {};
        const actions = Object.assign({}, previous);
        for (const select of dialog.querySelectorAll('[data-pen-control]')) {
            actions[select.getAttribute('data-pen-control')] = select.value;
        }

        return {
            profile: profileSelect.value,
            custom: {
                barrels: barrelsSelect ? parseInt(barrelsSelect.value, 10) : 1,
                eraser: eraserCheck ? eraserCheck.checked : false
            },
            actions
        };
    }

    /**
     * Wire the Preferences pressure block: reflect live state, and show the
     * strength row only while the checkbox is on (same hide-don't-disable
     * pattern as #pref-pen-shape below).
     * @private
     */
    _initPressurePreferences(root) {
        const enabledCheck = root.querySelector('#pref-pressure-sensitivity');
        const strengthRow = root.querySelector('#pref-pressure-strength-row');
        const strengthHint = root.querySelector('#pref-pressure-strength-hint');
        const strengthInput = root.querySelector('#pref-pressure-strength');
        if (!enabledCheck || !strengthRow || !strengthInput) return;

        enabledCheck.checked = StateManager.get('pressureSensitivity') === true;
        const rawStrength = StateManager.get('pressureStrength');
        strengthInput.value = String(clamp(typeof rawStrength === 'number' ? rawStrength : 100, 0, 200));

        const syncStrengthVisibility = () => {
            strengthRow.hidden = !enabledCheck.checked;
            if (strengthHint) strengthHint.hidden = !enabledCheck.checked;
        };
        syncStrengthVisibility();
        enabledCheck.addEventListener('change', syncStrengthVisibility);
    }

    /**
     * Wire the Preferences pen block: the model selector, the generic profile's
     * own shape controls, the per-control action rows and the live pen check.
     *
     * The rows are rebuilt rather than hidden, because which controls exist is
     * the profile's whole contribution — an Apple Pencil has nothing to assign
     * and should say so rather than show three inert selects.
     * @private
     */
    _initPenPreferences(root) {
        const profileSelect = root.querySelector('#pref-pen-profile');
        const shapeBlock = root.querySelector('#pref-pen-shape');
        const barrelsSelect = root.querySelector('#pref-pen-barrels');
        const eraserCheck = root.querySelector('#pref-pen-eraser-end');
        const controls = root.querySelector('#pref-pen-controls');
        if (!profileSelect || !controls) return;

        const config = (window.InputHandler && InputHandler.getPenConfig)
            ? InputHandler.getPenConfig()
            : { profile: PEN_PROFILES.generic.id, custom: {}, actions: {} };

        // Grouped by vendor (optgroup) so ~20 real models stay scannable;
        // `generic` carries no group and renders as a plain top-level option.
        const groups = new Map();
        for (const key of Object.keys(PEN_PROFILES)) {
            const profile = PEN_PROFILES[key];
            const option = document.createElement('option');
            option.value = profile.id;
            // Brand and model names are proper nouns; what is translated is the
            // generic entry and the words some models carry ('1st generation',
            // 'series') - those have a labelI18n, with the English as fallback.
            const labelKey = profile.labelI18n || profile.i18n;
            option.textContent = profile.labelI18n
                ? this._t(profile.labelI18n, profile.label)
                : (profile.label || this._t(profile.i18n, 'Generic / other'));
            if (labelKey) option.setAttribute('data-i18n', labelKey);

            if (!profile.group) {
                profileSelect.appendChild(option);
                continue;
            }
            let optgroup = groups.get(profile.group);
            if (!optgroup) {
                optgroup = document.createElement('optgroup');
                optgroup.label = profile.group;
                groups.set(profile.group, optgroup);
                profileSelect.appendChild(optgroup);
            }
            optgroup.appendChild(option);
        }
        // A saved family-level id (from before the list was split into real
        // models) resolves through PEN_PROFILE_ALIASES so the picker highlights
        // the specific model it now means, not a mismatched value that falls
        // through to nothing and reads as Generic.
        profileSelect.value = PenMap.getProfile(config.profile).id;
        if (barrelsSelect) barrelsSelect.value = String(PenMap.shape(config.profile, config.custom).barrels);
        if (eraserCheck) eraserCheck.checked = PenMap.shape(config.profile, config.custom).eraser === true;

        const readShape = () => ({
            barrels: barrelsSelect ? parseInt(barrelsSelect.value, 10) : 1,
            eraser: eraserCheck ? eraserCheck.checked : false
        });
        const render = () => {
            const profileId = profileSelect.value;
            const isCustom = PenMap.getProfile(profileId).custom === true;
            if (shapeBlock) shapeBlock.hidden = !isCustom;
            this._renderPenControlRows(controls, profileId, readShape(), config.actions);
        };

        const penCheck = this._initPenCheck(root.querySelector('#pref-pen-check'));
        const renderPenCheck = () => penCheck.setControls(
            [PEN_CONTROLS.TIP.id, ...PenMap.controlsFor(profileSelect.value, readShape())]);
        const renderAll = () => { render(); renderPenCheck(); };

        profileSelect.addEventListener('change', renderAll);
        if (barrelsSelect) barrelsSelect.addEventListener('change', renderAll);
        if (eraserCheck) eraserCheck.addEventListener('change', renderAll);
        renderAll();
    }

    /**
     * One action row per assignable control, plus the fixed note about the tip.
     * @private
     */
    _renderPenControlRows(container, profileId, custom, assigned) {
        container.textContent = '';
        const controlList = PenMap.controlsFor(profileId, custom);

        if (controlList.length === 0) {
            const note = document.createElement('p');
            note.className = 'pref-note';
            note.setAttribute('data-i18n', 'pref.penNoControls');
            note.textContent = this._t('pref.penNoControls',
                'This pen has no buttons a browser can see.');
            container.appendChild(note);
            return;
        }

        for (const controlId of controlList) {
            const control = Object.keys(PEN_CONTROLS)
                .map(k => PEN_CONTROLS[k]).find(c => c.id === controlId);
            const row = document.createElement('label');
            row.className = 'pref-row';

            const label = document.createElement('span');
            label.setAttribute('data-i18n', control.i18n);
            label.textContent = this._t(control.i18n, controlId);
            row.appendChild(label);

            const select = document.createElement('select');
            select.setAttribute('data-pen-control', controlId);
            select.name = `pref-pen-${controlId}`;
            for (const key of Object.keys(PEN_ACTIONS)) {
                const action = PEN_ACTIONS[key];
                const option = document.createElement('option');
                option.value = action.id;
                option.setAttribute('data-i18n', action.i18n);
                option.textContent = this._t(action.i18n, action.id);
                select.appendChild(option);
            }
            select.value = PenMap.actionFor(controlId, { profile: profileId, actions: assigned });
            row.appendChild(select);
            container.appendChild(row);
        }

        // The tip is stated, not offered — see js/utils/pen-map.js
        const tipRow = document.createElement('p');
        tipRow.className = 'pref-note';
        tipRow.setAttribute('data-i18n', 'pref.penTipFixed');
        tipRow.textContent = this._t('pref.penTipFixed',
            'The pen tip always draws with the active tool.');
        container.appendChild(tipRow);
    }

    /**
     * The pen check: a box that prints what the browser ACTUALLY reports when
     * each control is pressed against it. It only shows the controls the
     * current profile (and, for generic, the declared shape) claims to have -
     * `setControls()` rebuilds the chip row from the same `PenMap.controlsFor()`
     * list the action rows above it use, plus the tip. A chip for a button the
     * chosen pen does not have would never light and would just read as a
     * broken control instead of a nonexistent one.
     * @private
     * @returns {{setControls: (controlIds: string[]) => void}}
     */
    _initPenCheck(box) {
        if (!box) return { setControls() {} };
        const bits = box.querySelector('.pen-check__bits');
        if (!bits) return { setControls() {} };

        let chips = {};
        const setControls = (controlIds) => {
            bits.textContent = '';
            chips = {};
            for (const controlId of controlIds) {
                const control = Object.keys(PEN_CONTROLS)
                    .map(k => PEN_CONTROLS[k]).find(c => c.id === controlId);
                if (!control) continue;
                const chip = document.createElement('span');
                chip.className = 'pen-check__bit';
                chip.setAttribute('data-i18n', control.i18n);
                chip.textContent = this._t(control.i18n, control.id);
                bits.appendChild(chip);
                chips[control.id] = chip;
            }
        };

        const light = (e) => {
            if (e.pointerType !== 'pen') return;
            const control = PenMap.controlFromEvent(e);
            for (const id of Object.keys(chips)) {
                chips[id].classList.toggle('pen-check__bit--lit', id === control);
                if (id === control) chips[id].classList.add('pen-check__bit--seen');
            }
        };
        const clear = () => {
            for (const id of Object.keys(chips)) {
                chips[id].classList.remove('pen-check__bit--lit');
            }
        };

        box.addEventListener('pointerdown', light);
        box.addEventListener('pointermove', light);
        box.addEventListener('pointerup', clear);
        box.addEventListener('pointerleave', clear);
        // A barrel press is a right-click to the OS: keep the browser's own
        // menu out of the way while the user is testing the button.
        box.addEventListener('contextmenu', (e) => e.preventDefault());

        return { setControls };
    }

    /**
     * Apply and store the dialog's values. Async so the dialog stays open
     * until the stored copy is written (Dialog awaits an async onClick): the
     * write used to be fired and forgotten, so a reload straight after OK
     * could lose the change, and a failed write vanished without a word.
     * @private
     */
    async _save(dialog) {
        const autosaveEl = dialog.querySelector('#pref-autosave-minutes');
        const defaultScreenModeEl = dialog.querySelector('#pref-default-screen-mode');
        const restoreOnBoot = dialog.querySelector('#pref-restore-on-boot');
        const confirmClear = dialog.querySelector('#pref-confirm-clear');
        const resetDrawMode = dialog.querySelector('#pref-reset-draw-mode');
        const inverseEl = dialog.querySelector('#pref-inverse');
        const nudgeStepEl = dialog.querySelector('#pref-nudge-step');
        const nudgeStep = nudgeStepEl ? clamp(parseInt(nudgeStepEl.value, 10) || 1, 1, 32) : 1;
        const touchDraw = dialog.querySelector('#pref-touch-draw');
        const touchNoDouble = dialog.querySelector('#pref-touch-no-double');
        const touchLockoutEl = dialog.querySelector('#pref-touch-lockout');
        const touchLockout = touchLockoutEl
            ? TouchPolicy.normalizeLockout(touchLockoutEl.value)
            : TOUCH_DEFAULTS.lockoutMs;
        const pressureEnabled = dialog.querySelector('#pref-pressure-sensitivity');
        const pressureStrengthEl = dialog.querySelector('#pref-pressure-strength');
        // 0 is a real, meaningful value (pressure has no effect) so it must
        // survive - unlike nudgeStep's `|| 1` above, NaN is the only fallback case.
        const parsedStrength = pressureStrengthEl ? parseInt(pressureStrengthEl.value, 10) : NaN;
        const pressureStrength = clamp(Number.isNaN(parsedStrength) ? 100 : parsedStrength, 0, 200);

        // Minutes, 0 = off. Clamped rather than rejected: a number field can
        // be typed into, and a silently ignored entry is worse than a capped one.
        if (autosaveEl) {
            StateManager.setAutosaveMinutes(clamp(parseInt(autosaveEl.value, 10) || 0, 0, 60));
        }
        if (defaultScreenModeEl) StateManager.set('defaultScreenMode', defaultScreenModeEl.value);
        if (restoreOnBoot) StateManager.set('restoreOnBoot', restoreOnBoot.checked);
        if (confirmClear) StateManager.set('confirmClear', confirmClear.checked);
        if (resetDrawMode) StateManager.set('resetDrawModeOnTool', resetDrawMode.checked);
        if (nudgeStepEl) StateManager.set('nudgeStep', nudgeStep);
        // The custom snap step has its own storage key (see CanvasControls), written when the step changes.
        const snapXEl = dialog.querySelector('#pref-snap-x');
        const snapYEl = dialog.querySelector('#pref-snap-y');
        if (snapXEl && snapYEl) StateManager.setGridSnapStep({ x: parseInt(snapXEl.value, 10), y: parseInt(snapYEl.value, 10) });
        // Inverse is remembered under its own key (DrawModeBar), like grid snap, so it is not in `stored`.
        if (inverseEl && inverseEl.checked !== StateManager.getInverse()) StateManager.setInverse(inverseEl.checked);
        // The drawing switch has a second home in the status bar, so it goes
        // through InputHandler — the single writer — rather than being set here
        // and left to drift out of step with the button.
        if (touchDraw) InputHandler.setTouchDrawing(touchDraw.checked);
        if (touchNoDouble) StateManager.set('touchBlockWhileContact', touchNoDouble.checked);
        if (touchLockoutEl) StateManager.set('touchLockoutMs', touchLockout);
        // Saving here is always an explicit choice, whichever way the
        // checkbox lands - it must outrank InputHandler's auto-enable-on-
        // first-pen-event for the rest of this session too, not just after
        // the next reload (see _maybeAutoEnablePressure).
        if (pressureEnabled) {
            StateManager.set('pressureSensitivity', pressureEnabled.checked);
            StateManager.set('pressureSensitivityExplicit', true);
        }
        if (pressureStrengthEl) StateManager.set('pressureStrength', pressureStrength);

        // Pointer readout and grid colours. The select values are checked by
        // getReadout, which falls back to the defaults on anything else.
        const readoutDetailEl = dialog.querySelector('#pref-readout-detail');
        const yDirectionEl = dialog.querySelector('#pref-y-direction');
        if (readoutDetailEl && yDirectionEl) StateManager.setReadout(readoutDetailEl.value, yDirectionEl.value);
        // Standard colours: applied only if they changed, so OK on an untouched dialog recomposes nothing.
        if (dialog.querySelector('#pref-standard-colours') && this._stdWork) {
            const now = ColorManager.getStandardColours();
            if (this._stdWork.some((c, i) => c.toUpperCase() !== now[i])) {
                ColorManager.setStandardColours(this._stdWork);
                if (window.LayerManager) LayerManager.composeToCanvas();
            }
        }
        const gridColours = dialog.querySelector('#pref-grid-colours') ? this._readGridColours(dialog) : null;
        if (gridColours && window.GridOverlay) GridOverlay.setGridColorOverrides(gridColours);

        // The folder itself was set by its own button (it needs the click as a
        // gesture); only the count is an ordinary field. BackupService owns
        // this one - it is not a StateManager preference.
        const keepEl = dialog.querySelector('#pref-backup-keep');
        if (keepEl) BackupService.setKeepVersions(parseInt(keepEl.value, 10) || 0);

        const pen = this._readPenPreferences(dialog);
        if (pen) {
            StateManager.set('pen.profile', pen.profile);
            StateManager.set('pen.custom', pen.custom);
            StateManager.set('pen.actions', pen.actions);
        }

        const stored = {
            autosaveMinutes: StateManager.getAutosaveMinutes(),
            defaultScreenMode: defaultScreenModeEl?.value,
            restoreOnBoot: restoreOnBoot?.checked,
            confirmClear: confirmClear?.checked,
            // No checkbox of its own — the View menu's Tool Presets toggle
            // is the only control now, and it already writes straight
            // through to StateManager, which is the live truth here.
            showPresetsPanel: StateManager.get('showPresetsPanel') === true,
            resetDrawModeOnTool: resetDrawMode?.checked,
            nudgeStep,
            // touchDrawing is deliberately absent: it persists under its own
            // Storage key because the status-bar toggle writes it outside this
            // dialog, and this whole-object write would clobber that.
            touchBlockWhileContact: touchNoDouble?.checked,
            touchLockoutMs: touchLockout,
            pressureSensitivity: pressureEnabled?.checked,
            pressureStrength,
            readoutDetail: StateManager.getReadout().detail,
            yDirection: StateManager.getReadout().yDirection,
            gridColors: gridColours || undefined,
            // Only when edited, so the record stays as it was for everybody else.
            standardColours: ColorManager.isStandardEdited() ? ColorManager.getStandardColours() : undefined,
            penProfile: pen?.profile,
            penCustom: pen?.custom,
            penActions: pen?.actions
        };

        // Undo steps: stored under its own key by UndoRedo, and only when it changed, so an untouched
        // dialog leaves a never-set depth following DEFAULT_UNDO_LIMIT. A typed value is held to the
        // range like the other number fields; an emptied field keeps the depth it had. The number is
        // read as the browser reads it (valueAsNumber), not with parseInt, which takes 1e3 for 1 and
        // would throw away all but one step; a fraction rounds to the nearest whole step.
        const undoLimitEl = dialog.querySelector('#pref-undo-limit');
        const typedDepth = undoLimitEl ? Math.round(undoLimitEl.valueAsNumber) : NaN;
        const depth = !Number.isFinite(typedDepth) ? UndoRedo.getMaxStates()
            : clamp(typedDepth, ZX_SPECTRUM.MIN_UNDO_LIMIT, ZX_SPECTRUM.MAX_UNDO_LIMIT);
        let depthStored = true;
        if (depth !== UndoRedo.getMaxStates()) depthStored = await UndoRedo.setMaxStates(depth);

        try {
            await Storage.set('preferences', stored);
            if (!depthStored) throw new Error('Undo steps not stored');
            Logger.info('PreferencesDialog', 'Preferences saved');
        } catch (error) {
            // The new values are live for this session either way; only the
            // copy for the next visit is missing, and the artist should know.
            Logger.error('PreferencesDialog', 'Preferences could not be stored', error);
            alert(this._t('msg.prefsSaveFailed',
                'Your preferences apply now, but could not be stored for next time.'));
        }
    }

    /** Settings > Reset All Preferences */
    resetAll() {
        if (confirm(this._t('msg.confirmResetAll', 'Reset all preferences to defaults and reload?'))) {
            if (window.ThemeManager) ThemeManager.setTheme('dark');
            StateManager.setAutosaveMinutes(StateManager.AUTOSAVE_DEFAULT_MINUTES);
            Logger.info('PreferencesDialog', 'All preferences reset');
            // Finish the async deletes before reloading so they aren't cut off
            Promise.allSettled([
                Storage.delete('preferences'),
                Storage.delete('theme'),
                Storage.delete('gridSnap'),
                Storage.delete('gridSnapStep'),
                Storage.delete('pref.undoLimit'),
                Storage.delete('backupKeepVersions'),
                Storage.delete('ttsEnabled'),
                Storage.delete('gridState'),
                Storage.delete('inverse', Storage.STORES.PREFERENCES),
                Storage.delete('viewColoursOff'),
                Storage.delete('viewStopFlashing'),
                Storage.delete('viewColourGrid'),
                Storage.delete('touchDrawing'),
                Storage.delete('colorrailCollapsed'),
                Storage.delete('panelCollapse', Storage.STORES.WINDOW_STATE),
                Storage.delete('panelVisibility', Storage.STORES.WINDOW_STATE),
                Storage.delete('panelOrder', Storage.STORES.WINDOW_STATE)
            ]).then(() => location.reload());
        }
    }
}

window.PreferencesDialog = new PreferencesDialogClass();

Logger.debug('PreferencesDialog', 'Preferences dialog loaded');

})(); // End IIFE
