'use strict';
(function() {

/**
 * AutosaveSign - the word in the top line that says when the drawing was last
 * autosaved, or that the last autosave did not work.
 *
 * It says only what happened (EVENTS.AUTOSAVE_DONE): nothing before the first
 * autosave of this drawing, and nothing after another drawing takes its place.
 */
class AutosaveSignClass {
    constructor() {
        this._el = null;
        this._last = null;   // { ok, time }
    }

    init() {
        this._el = document.getElementById('autosave-sign');
        if (!this._el) {
            Logger.error('AutosaveSign', '#autosave-sign not found');
            return;
        }
        EventBus.on(EVENTS.AUTOSAVE_DONE, ({ ok }) => {
            this._last = { ok, time: new Date() };
            this._render();
        });
        for (const fact of [EVENTS.FILE_NEW, EVENTS.FILE_OPEN]) {
            EventBus.on(fact, () => { this._last = null; this._render(); });
        }
        EventBus.on(EVENTS.UI_LANGUAGE_CHANGE, () => this._render());
        this._render();
        Logger.info('AutosaveSign', 'Initialized');
    }

    /** @private */
    _render() {
        const { ok = true, time = null } = this._last || {};
        const word = this._el.querySelector('.header-btn-word');
        const clock = time ? time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '00:00';
        // While nothing has happened the text is still there, unseen, so the
        // header is measured with it (HeaderFit) and never moves when it comes.
        this._el.classList.toggle('is-waiting', !time);
        this._el.classList.toggle('is-failed', !ok);
        this._el.setAttribute('aria-hidden', String(!time));
        word.textContent = ok
            ? Helpers.localizedMessage('autosave.done', 'Autosaved {time}', { time: clock })
            : Helpers.tr('autosave.failed', 'Not autosaved');
        this._el.title = !time ? '' : ok
            ? Helpers.localizedMessage('autosave.done.hint', 'Autosaved in this browser at {time}. Save Project keeps a file of your own', { time: clock })
            : Helpers.tr('autosave.failed.hint', 'The last autosave did not work. Save Project to keep your drawing');
    }
}

window.AutosaveSign = new AutosaveSignClass();

})();
