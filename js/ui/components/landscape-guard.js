'use strict';
(function() {

/**
 * LandscapeGuard - on a tablet PixULA is always used sideways.
 *
 * What the browsers allow (MDN browser-compat-data, read 2026-12-30): Chrome,
 * Edge, Samsung Internet and Firefox 144+ on Android let a page hold
 * landscape, but only while it fills the screen, and a page may only fill the
 * screen after a tap. Safari on the iPad and every browser on a computer
 * refuse. So while the tablet is upright, #rotate-notice covers the app and
 * asks for it to be turned; where holding is possible the notice also has a
 * button that fills the screen and holds it sideways.
 *
 * Whether the tablet is upright is asked of the SCREEN, never of the window's
 * shape: half of a split screen is a tall window on a tablet held sideways,
 * and an on-screen keyboard makes an upright window look wide. A computer,
 * whatever its window or monitor looks like, fails the finger test.
 *
 * While it shows, the notice stands in a modal <dialog> of its own: that
 * covers whatever dialog is open, and the browser gives focus back to it
 * afterwards. While it is up the
 * app keeps the size it had held sideways, so nothing is laid out again and
 * the zoom, the place on the picture and every open panel are as they were.
 */

/** Waiting for the window to follow the screen; both turn within a frame or two. */
const SETTLE_MS = 500;

class LandscapeGuardClass {
    constructor() {
        this._notice = null;
        this._cover = null;        // the modal dialog, while the notice shows
        this._hold = null;
        this._app = null;
        this._touch = null;
        this._phone = null;
        this._sideways = null;     // { w, h }: the window as last seen sideways
        this._settleTimer = 0;
    }

    init() {
        this._notice = document.getElementById('rotate-notice');
        this._hold = document.getElementById('rotate-hold');
        this._app = document.getElementById('app');
        if (!this._notice || !this._hold || !this._app) {
            Logger.error('LandscapeGuard', 'notice not found');
            return;
        }
        this._touch = window.matchMedia('(hover: none) and (pointer: coarse)');
        // The same test as #phone-notice in css/layout.css, which wins.
        this._phone = window.matchMedia('(pointer: coarse) and (max-device-width: 599px), (pointer: coarse) and (max-device-height: 599px)');

        const check = () => this.check();
        window.addEventListener('resize', check);
        window.addEventListener('orientationchange', check);
        if (screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener('change', check);
        for (const query of [this._touch, this._phone]) {
            if (query.addEventListener) query.addEventListener('change', check);
        }
        this._hold.addEventListener('click', () => this._holdSideways());
        this._hold.hidden = !this._canHold();
        this.check();
        Logger.info('LandscapeGuard', 'Initialized');
    }

    /** @returns {boolean} a finger-driven tablet whose screen is upright */
    isUpright() {
        if (!this._touch || !this._touch.matches || this._phone.matches) return false;
        const orientation = window.screen && screen.orientation;
        if (orientation && orientation.type) return orientation.type.startsWith('portrait');
        // Safari before 16.4: an angle, 0 or 180 being upright on an iPad.
        if (typeof window.orientation === 'number') return window.orientation % 180 === 0;
        return window.matchMedia('(orientation: portrait)').matches;
    }

    /** Show or take away the notice, as the screen now stands. */
    check() {
        if (!this._notice) return;
        if (this.isUpright()) {
            this._freeze();
            this._show();
            return;
        }
        this._hide();
        this._thaw();
    }

    /** @private */
    _show() {
        if (this._cover) return;
        const cover = document.createElement('dialog');
        cover.id = 'rotate-cover';
        cover.setAttribute('aria-labelledby', 'rotate-title');
        cover.setAttribute('aria-describedby', 'rotate-text');
        // Escape must not uncover an app that has no room - nor a second
        // Escape, which closes a dialog whatever 'cancel' said.
        cover.addEventListener('cancel', (e) => e.preventDefault());
        cover.addEventListener('close', () => {
            if (this._cover !== cover) return;
            this._hide();
            this.check();
        });
        this._notice.after(cover);
        cover.appendChild(this._notice);
        this._cover = cover;
        cover.showModal();
    }

    /** @private */
    _hide() {
        const cover = this._cover;
        if (!cover) return;
        this._cover = null;
        if (cover.open) cover.close();
        cover.replaceWith(this._notice);
    }

    /** A dialog opened while the notice was up went on top of it: cover it again. */
    raise() {
        if (!this._cover) return;
        this._hide();
        this._show();
    }

    /** Keep the app the size it had sideways. A page opened upright has none yet. @private */
    _freeze() {
        clearTimeout(this._settleTimer);
        this._settleTimer = 0;
        if (!this._sideways) return;
        this._app.style.width = `${this._sideways.w}px`;
        this._app.style.height = `${this._sideways.h}px`;
    }

    /**
     * Let the app fill the window again - once the window itself has turned,
     * which can be a moment after the screen says so.
     * @private
     */
    _thaw() {
        const free = () => {
            clearTimeout(this._settleTimer);
            this._settleTimer = 0;
            this._app.style.width = '';
            this._app.style.height = '';
            this._sideways = { w: window.innerWidth, h: window.innerHeight };
        };
        if (!this._app.style.width || window.innerWidth > window.innerHeight) {
            free();
        } else if (!this._settleTimer) {
            this._settleTimer = setTimeout(free, SETTLE_MS);
        }
    }

    /** @private */
    _canHold() {
        return !!(document.fullscreenEnabled && screen.orientation && typeof screen.orientation.lock === 'function');
    }

    /**
     * Fill the screen and hold it sideways. A browser that has the call but
     * refuses it (Chrome on Windows, Firefox before 144) gets its screen back,
     * and the button goes: turning the tablet is then the only way.
     * @private
     */
    async _holdSideways() {
        try {
            if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
            await screen.orientation.lock('landscape');
        } catch (e) {
            Logger.info('LandscapeGuard', 'This browser cannot hold landscape', e && e.name);
            this._hold.hidden = true;
            if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
        }
        this.check();
    }
}

window.LandscapeGuard = new LandscapeGuardClass();

Logger.debug('LandscapeGuard', 'Landscape guard loaded');

})(); // End IIFE
