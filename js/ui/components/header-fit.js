'use strict';
(function() {

/**
 * HeaderFit - keeps the top line one row that never runs off the window.
 *
 * The header carries the menus, the three drawing choices (#color-bar) and
 * the buttons on the right (#header-controls). At 100% on a wide window all
 * of it fits with its words. When it does not - a narrower window, a larger
 * interface size, a longer language - this component gives room back in
 * steps, least useful words first, by writing a level on the header as
 * data-fit; css/layout.css says what each level leaves out:
 *
 *   0  everything
 *   1  the words of the quiet buttons on the right
 *   2  the app's name, and the word before the screen mode
 *   3  the short word before each drawing choice ("Draw", "Cells", "Mirror")
 *   4  all words: icons only, and the app's mark
 *
 * Only when icons alone are still too wide does it shrink them, with
 * --colorbar-scale on the two groups (the menus keep the size the artist
 * chose). That is an interface size of 200% on a small window.
 *
 * The level must never depend on which choice is in force, or picking a draw
 * mode would move the buttons under the pointer. The drawing choices have a
 * fixed width; the screen mode's name does not, so it is measured at its
 * widest (.header-measuring).
 *
 * Until 2026-12-29 the drawing choices had a strip of their own above the
 * picture and this was ColorBarFit, which shrank that strip to one row.
 */
class HeaderFitClass {
    constructor() {
        this.LEVELS = 4;
        // The smallest shrink worth trying: below it an icon is a speck, and
        // the header is let run over instead.
        this.FLOOR = 0.15;
        this.PRECISION = 0.01;
        // Kept back from the edge the search finds. At a fractional
        // devicePixelRatio (Windows at 125% or 150%) every small box is
        // rounded on its own, so what "just fits" when measured can be a few
        // pixels over when painted.
        this.BASE_MARGIN = 0.02;
        this.DPR_MARGIN_FACTOR = 0.1;
        this._header = null;
        this._bar = null;
        this._controls = null;
    }

    init() {
        this._header = document.getElementById('header');
        this._bar = document.getElementById('color-bar');
        this._controls = document.getElementById('header-controls');
        if (!this._header || !this._bar || !this._controls) {
            Logger.error('HeaderFit', 'header parts not found');
            return;
        }

        const refit = Helpers.debounce(() => this.refit(), 120);
        window.addEventListener('resize', refit);
        // A new language or interface size is fitted before it is painted. Fitted
        // later, the header first runs over the window and then jumps, and a menu
        // opened in between is swapped for the one that lands under the pointer.
        // As a microtask, so the listeners after this one have changed their
        // words first.
        const refitNow = () => queueMicrotask(() => this.refit());
        EventBus.on(EVENTS.UI_SCALE_CHANGED, refitNow);
        EventBus.on(EVENTS.UI_LANGUAGE_CHANGE, refitNow);
        // A window moved to a screen with other display scaling, or brought
        // back from being minimised, can hold a stale layout until something
        // measures it again.
        window.addEventListener('focus', refit);
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) refit();
        });

        this.refit();
        // Once more after the first real paint: this runs mid-boot, before
        // the interface font has settled.
        setTimeout(() => this.refit(), 300);
        Logger.info('HeaderFit', 'Initialized');
    }

    /** Pick the lowest level that fits; shrink only below the last one. */
    refit() {
        if (!this._controls) return;
        this._header.classList.add('header-measuring');
        this._setScale(1);
        let level = 0;
        this._header.dataset.fit = '0';
        while (level < this.LEVELS && !this._fits()) {
            level++;
            this._header.dataset.fit = String(level);
        }
        if (!this._fits()) this._shrinkToFit();
        this._header.classList.remove('header-measuring');
    }

    /** Binary search for the largest scale that fits. @private */
    _shrinkToFit() {
        this._setScale(this.FLOOR);
        if (!this._fits()) return;
        let lo = this.FLOOR, hi = 1;
        while (hi - lo > this.PRECISION) {
            const mid = (lo + hi) / 2;
            this._setScale(mid);
            if (this._fits()) lo = mid; else hi = mid;
        }
        this._setScale(Math.max(this.FLOOR, lo * (1 - this._margin())));
    }

    /** @private */
    _margin() {
        const dpr = window.devicePixelRatio || 1;
        return this.BASE_MARGIN + Math.abs(dpr - Math.round(dpr)) * this.DPR_MARGIN_FACTOR;
    }

    /** @private */
    _setScale(scale) {
        this._header.style.setProperty('--colorbar-scale', String(scale));
    }

    /**
     * Nothing in the header may shrink (css: flex none), so when it is too
     * full its last group simply ends past the header's own edge.
     * @private
     */
    _fits() {
        const edge = this._header.getBoundingClientRect().right;
        return this._controls.getBoundingClientRect().right <= edge - 4;
    }
}

window.HeaderFit = new HeaderFitClass();

Logger.debug('HeaderFit', 'Header fit component loaded');

})(); // End IIFE
