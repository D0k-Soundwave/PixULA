'use strict';
(function() {

/**
 * DisplaySettings - the button at the right end of the top line that opens
 * Language, Interface size and Border.
 *
 * They are set now and then, not while drawing, so they stand behind one
 * button instead of holding the header's width. The selectors themselves are
 * in index.html and wired by AppSettings and BorderControl; this component
 * only opens and closes the box they are in.
 */
class DisplaySettingsClass {
    constructor() {
        this._button = null;
        this._panel = null;
        this._onDown = (e) => {
            if (!this._panel.contains(e.target) && !this._button.contains(e.target)) this.close();
        };
        // A press inside the picture never reaches this document (it is a
        // frame), but it takes the focus there.
        this._onBlur = () => {
            const el = document.activeElement;
            if (el && el.tagName === 'IFRAME') this.close();
        };
        // Escape closes the box and nothing else (see StripSelector).
        this._onEscape = (e) => {
            if (e.key !== 'Escape') return;
            e.preventDefault();
            e.stopImmediatePropagation();
            this.close();
            this._button.focus({ preventScroll: true });
        };
    }

    init() {
        this._button = document.getElementById('display-settings-btn');
        this._panel = document.getElementById('display-settings-panel');
        if (!this._button || !this._panel) {
            Logger.error('DisplaySettings', 'button or panel not found');
            return;
        }
        this._button.addEventListener('click', () => (this.isOpen() ? this.close() : this.open()));
        Logger.info('DisplaySettings', 'Initialized');
    }

    isOpen() {
        return !this._panel.hidden;
    }

    open() {
        if (this.isOpen()) return;
        this._panel.hidden = false;
        this._button.setAttribute('aria-expanded', 'true');
        document.addEventListener('pointerdown', this._onDown, true);
        document.addEventListener('keydown', this._onEscape, true);
        window.addEventListener('blur', this._onBlur);
    }

    close() {
        if (!this.isOpen()) return;
        this._panel.hidden = true;
        this._button.setAttribute('aria-expanded', 'false');
        document.removeEventListener('pointerdown', this._onDown, true);
        document.removeEventListener('keydown', this._onEscape, true);
        window.removeEventListener('blur', this._onBlur);
    }
}

window.DisplaySettings = new DisplaySettingsClass();

Logger.debug('DisplaySettings', 'Display settings loaded');

})(); // End IIFE
