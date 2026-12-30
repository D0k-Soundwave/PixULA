'use strict';
(function() {

/**
 * ScreenModeButton - the machine and screen mode in force, in the top line.
 *
 * Which machine the picture is for decides its size, its colours and what can
 * be saved, so it is always on show. The button opens a list of every screen
 * mode under the name of its machine, built from SCREEN_MACHINES and
 * SCREEN_MODES (js/core/constants.js): a new machine is a new row there and
 * appears here by itself. Picking one goes the same way as Image > Screen
 * Mode, with the same question before a change that loses colours.
 */
class ScreenModeButtonClass {
    init() {
        const host = document.getElementById('screen-mode-host');
        if (!host) {
            Logger.error('ScreenModeButton', '#screen-mode-host not found');
            return;
        }
        this._selector = new StripSelector({
            host,
            id: 'screen-mode-select',
            layout: 'list',
            group: ['menu.image.screenMode', 'Screen Mode'],
            caption: ['strip.screen', 'Screen'],
            options: () => this._options(),
            current: () => ScreenModeService.getModeId(),
            select: (id) => {
                if (id !== ScreenModeService.getModeId()) MenuSystem.requestScreenMode(id);
            },
            events: [EVENTS.SCREEN_MODE_CHANGED]
        });
        Logger.info('ScreenModeButton', 'Initialized');
    }

    /** Every screen mode, machine by machine. @private */
    _options() {
        const t = (key) => Helpers.localizedMessage(key, key);
        return SCREEN_MACHINES.flatMap((machine) => machine.modes.map((id) => {
            const mode = getScreenModeById(id);
            const size = `${mode.width} \u00d7 ${mode.height}`;
            // Some names carry their size already ("Layer 2 256x192")
            const name = () => (t(mode.i18n).includes(`${mode.width}\u00d7${mode.height}`)
                ? t(mode.i18n) : `${t(mode.i18n)}, ${size}`);
            return {
                value: id,
                icon: 'icon-screen-mode',
                domId: `screen-mode-${id}`,
                heading: [machine.i18n, machine.en],
                name,
                label: () => `${t(machine.i18n)}: ${name()}`,
                title: () => Helpers.describeScreenMode(mode)
            };
        }));
    }
}

window.ScreenModeButton = new ScreenModeButtonClass();

Logger.debug('ScreenModeButton', 'Screen mode button loaded');

})(); // End IIFE
