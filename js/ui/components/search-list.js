'use strict';
(function() {

/**
 * SearchList - a search field and the list of what it found, worked by keyboard
 * (arrows, Page Up/Down, Enter) or by clicking. Shared by the Find box and the
 * manual's search; the owner decides what is found and what choosing it does.
 */
class SearchListClass {
    /**
     * @param {Object} opts
     * @param {string} opts.id - prefix of the ids of the list and its rows
     * @param {string} opts.label - what is searched, for screen readers
     * @param {string} opts.placeholder
     * @param {function(string)} opts.onInput - the text changed
     * @param {function(number, KeyboardEvent=)} opts.onChoose - a row was clicked, or Enter pressed on it
     * @param {function(number)} [opts.onPoint] - the pointed row changed
     */
    constructor({ id, label, placeholder, onInput, onChoose, onPoint }) {
        this.id = id;
        this.at = -1;
        /** @type {HTMLElement[]} */
        this.rows = [];
        this._onChoose = onChoose;
        this._onPoint = onPoint;

        this.input = document.createElement('input');
        this.input.type = 'text';
        this.input.id = id + '-input';
        this.input.className = 'find-input';
        this.input.autocomplete = 'off';
        this.input.spellcheck = false;
        this.input.placeholder = placeholder;
        this.input.setAttribute('aria-label', label);
        this.input.setAttribute('role', 'combobox');
        this.input.setAttribute('aria-expanded', 'true');
        this.input.setAttribute('aria-controls', id + '-list');

        /** The input with its magnifying glass, as it goes into the page. */
        this.field = document.createElement('div');
        this.field.className = 'find-field';
        this.field.innerHTML = '<svg class="find-icon" aria-hidden="true"><use href="#icon-find"/></svg>';
        this.field.append(this.input);

        this.list = document.createElement('div');
        this.list.id = id + '-list';
        this.list.className = 'find-list';
        this.list.setAttribute('role', 'listbox');
        this.list.setAttribute('aria-label', label);

        this.none = document.createElement('p');
        this.none.className = 'find-none';
        this.none.textContent = Helpers.tr('find.none', 'Nothing found');

        this.input.addEventListener('input', () => onInput(this.input.value));
        this.input.addEventListener('keydown', (e) => this._onKey(e));
        this.list.addEventListener('click', (e) => {
            const i = this.rows.indexOf(e.target.closest('[role="option"]'));
            if (i >= 0) this._onChoose(i);
        });
    }

    /** @private */
    _onKey(e) {
        const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10 }[e.key];
        if (step && this.rows.length) {
            e.preventDefault();
            this.point(Helpers.clamp(this.at + step, 0, this.rows.length - 1));
        } else if (e.key === 'Enter' && !e.isComposing) {
            e.preventDefault();
            if (this.rows[this.at]) this._onChoose(this.at, e);
        }
    }

    /**
     * Show what was found.
     * @param {HTMLElement[]} rows - the rows that can be chosen
     * @param {number} start - the row to point at, -1 for none
     * @param {HTMLElement[]} [nodes=rows] - what goes into the list, when it
     *   holds more than the rows
     */
    show(rows, start, nodes = rows) {
        this.rows = rows;
        rows.forEach((row, i) => {
            row.id = `${this.id}-row-${i}`;
            row.setAttribute('role', 'option');
            row.setAttribute('aria-selected', 'false');
        });
        this.list.replaceChildren(...nodes);
        this.list.scrollTop = 0;
        this.none.hidden = rows.length > 0;
        this.at = -1;
        this.point(start);
    }

    /** Point at a row. @param {number} i */
    point(i) {
        const before = this.rows[this.at];
        if (before) {
            before.classList.remove('active');
            before.setAttribute('aria-selected', 'false');
        }
        this.at = i;
        const row = this.rows[i];
        if (row) {
            row.classList.add('active');
            row.setAttribute('aria-selected', 'true');
            row.scrollIntoView({ block: 'nearest' });
            this.input.setAttribute('aria-activedescendant', row.id);
        } else {
            this.input.removeAttribute('aria-activedescendant');
        }
        if (this._onPoint) this._onPoint(i);
    }
}

window.SearchList = SearchListClass;

})();
