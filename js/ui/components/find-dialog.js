'use strict';
(function() {

/**
 * FindDialog - the Find box (Ctrl+K): type part of a command's name, press
 * Enter. It searches the menu bar itself (MenuSystem.listCommands), so a new
 * menu entry is found without being listed anywhere else, in the language in
 * use, and an entry that is shut in the menu is shut here. When no command
 * matches, its one row searches the manual for what was typed.
 */
class FindDialogClass {
    constructor() {
        this.ID = 'find-command';
    }

    init() {
        const button = document.getElementById('find-btn');
        if (button) button.addEventListener('click', () => this.open());
        Logger.info('FindDialog', 'Initialized');
    }

    /**
     * The commands that hold every typed word, best first: the name starts
     * with what was typed, then a word of the name does, then the rest, each in
     * menu order.
     * @param {Array<{label: string, path: string}>} commands
     * @param {string} typed
     */
    static match(commands, typed) {
        const query = TextSearch.plain(typed).trim();
        if (!query) return commands;
        const words = query.split(/\s+/);
        const ranked = [];
        for (const command of commands) {
            const name = TextSearch.plain(command.label);
            const all = name + ' ' + TextSearch.plain(command.path);
            if (!words.every(w => all.includes(w))) continue;
            const rank = name.startsWith(query) ? 0
                : (' ' + name).includes(' ' + query) ? 1
                : words.every(w => name.includes(w)) ? 2 : 3;
            ranked.push({ command, rank });
        }
        return ranked.sort((a, b) => a.rank - b.rank).map(r => r.command);
    }

    open() {
        const commands = MenuSystem.listCommands();
        const content = document.createElement('div');
        content.className = 'find-box';
        let shown = [];
        const run = (command) => {
            if (!command || command.disabled) return;
            Dialog.close(this.ID);
            MenuSystem.runCommand(command);
        };
        const render = (typed) => {
            shown = FindDialogClass.match(commands, typed);
            if (!shown.length) {
                const row = document.createElement('div');
                row.className = 'find-row find-manual';
                row.textContent = Helpers.localizedMessage('find.manual', 'Search the manual for "{text}"', { text: typed.trim() });
                search.show([row], 0);
                search.none.hidden = false;
                return;
            }
            search.show(shown.map((command) => {
                const row = document.createElement('div');
                row.className = 'find-row' + (command.disabled ? ' disabled' : '');
                row.setAttribute('aria-disabled', String(command.disabled));
                if (command.reason) row.title = command.reason;
                const name = document.createElement('span');
                name.className = 'find-name';
                name.textContent = command.label;
                const path = document.createElement('span');
                path.className = 'find-path';
                path.textContent = command.path;
                const keys = document.createElement('span');
                keys.className = 'menu-shortcut';
                keys.textContent = command.checked ? Helpers.tr('find.on', 'On') : command.shortcut;
                row.append(name, path, keys);
                return row;
            }), shown.findIndex(c => !c.disabled));
        };
        const search = new SearchList({
            id: 'find',
            label: Helpers.tr('find.title', 'Find a Command'),
            placeholder: Helpers.tr('find.placeholder', 'Type part of a name'),
            onInput: render,
            onChoose: (i) => {
                if (shown.length) { run(shown[i]); return; }
                const typed = search.input.value.trim();
                Dialog.close(this.ID);
                ManualDialog.open(null, typed);
            }
        });
        content.append(search.field, search.none, search.list);

        render('');
        Dialog.open({ id: this.ID, titleI18n: 'find.title', title: 'Find a Command', content, className: 'find-dialog' });
        search.input.focus();
    }
}

window.FindDialogClass = FindDialogClass;
window.FindDialog = new FindDialogClass();

})();
