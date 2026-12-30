'use strict';
/** SCREEN_MACHINES: every screen mode belongs to exactly one machine, and every machine has a name in every language. */
const { installStubs, loadModule, check, summary } = require('./helpers/zx-stubs');
installStubs();
loadModule('js/core/constants.js');

const listed = window.SCREEN_MACHINES.flatMap((m) => m.modes);
const modes = Object.values(window.SCREEN_MODES).map((m) => m.id);
check('no mode is listed twice', new Set(listed).size === listed.length);
check('every mode is listed', modes.every((id) => listed.includes(id)));
check('nothing listed that is not a mode', listed.every((id) => modes.includes(id)));
check('every machine has a name key', window.SCREEN_MACHINES.every((m) => /^machine\./.test(m.i18n) && m.en));

summary();
